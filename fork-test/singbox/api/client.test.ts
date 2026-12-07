import { probe, serverStream, type StartedServiceClient } from '@/assembly/singbox/api/client'
import { StartedService } from '@/assembly/singbox/api/gen/daemon/started_service_pb'
import { wsServerStream } from '@/assembly/singbox/api/websocket'
import { language } from '@/store/settings'
import { backendList, setActiveBackend } from '@/store/setup'
import { createClient } from '@connectrpc/connect'
import { createGrpcWebTransport } from '@connectrpc/connect-web'
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest'

vi.mock('@connectrpc/connect', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@connectrpc/connect')>()

  return { ...actual, createClient: vi.fn() }
})
vi.mock('@connectrpc/connect-web', () => ({ createGrpcWebTransport: vi.fn() }))
vi.mock('@/assembly/singbox/api/websocket', () => ({ wsServerStream: vi.fn() }))

const mockedCreateClient = createClient as unknown as Mock

const endpoint = { baseUrl: 'http://127.0.0.1:9090', secret: '' }

beforeEach(() => {
  mockedCreateClient.mockReset()
})

describe('probe', () => {
  it('uses 0 as startedAt when GetStartedAt fails', async () => {
    mockedCreateClient.mockReturnValue({
      getVersion: vi.fn().mockResolvedValue({ version: '1.15.0-moonfruit', apiVersion: 5 }),
      getStartedAt: vi.fn().mockRejectedValue(new Error('unimplemented')),
    } satisfies Partial<StartedServiceClient>)

    const result = await probe(endpoint)

    expect(result).toEqual({
      ok: true,
      info: { version: '1.15.0-moonfruit', apiVersion: 5 },
      startedAt: 0,
    })
  })

  it('uses the returned startedAt when GetStartedAt succeeds', async () => {
    mockedCreateClient.mockReturnValue({
      getVersion: vi.fn().mockResolvedValue({ version: 'x', apiVersion: 1 }),
      getStartedAt: vi.fn().mockResolvedValue({ startedAt: 1234n }),
    } satisfies Partial<StartedServiceClient>)

    const result = await probe(endpoint)

    expect(result).toEqual({ ok: true, info: { version: 'x', apiVersion: 1 }, startedAt: 1234 })
  })
})

describe('serverStream', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    backendList.value = [
      {
        type: 'clash',
        protocol: 'http',
        host: '127.0.0.1',
        port: '9090',
        secondaryPath: '',
        password: 'pw',
        uuid: 'a',
      },
    ]
    setActiveBackend('a')
    language.value = 'zh' as typeof language.value
  })

  const method = StartedService.method.subscribeClashMode

  it('uses only websocket when the subscription succeeds', async () => {
    vi.mocked(wsServerStream).mockImplementation(async function* () {
      yield { $typeName: 'daemon.ClashMode', mode: 'Rule' }
    })
    const signal = new AbortController().signal
    const stream = serverStream(StartedService.method.subscribeClashMode, {}, signal)

    expect((await stream.next()).value).toMatchObject({ mode: 'Rule' })
    expect((await stream.next()).done).toBe(true)
    expect(createGrpcWebTransport).not.toHaveBeenCalled()
    expect(wsServerStream).toHaveBeenCalledWith(
      { baseUrl: 'http://127.0.0.1:9090', secret: 'pw' },
      StartedService.method.subscribeClashMode,
      {},
      signal,
      {
        headers: { 'accept-language': 'zh' },
        onOpen: expect.any(Function),
        onEarlyDisconnect: expect.any(Function),
      },
    )
  })

  it('opens a streaming POST after a failed websocket handshake', async () => {
    vi.mocked(wsServerStream).mockImplementation(() => {
      throw new Error('handshake rejected')
    })
    const post = vi.fn().mockResolvedValue({ message: [{ mode: 'Rule' }, { mode: 'Global' }] })
    vi.mocked(createGrpcWebTransport).mockReturnValue({ unary: vi.fn(), stream: post })
    const signal = new AbortController().signal
    const stream = serverStream(method, {}, signal)
    expect((await stream.next()).value).toMatchObject({ mode: 'Rule' })
    expect((await stream.next()).value).toMatchObject({ mode: 'Global' })
    expect(post).toHaveBeenCalledExactlyOnceWith(
      method,
      signal,
      undefined,
      undefined,
      expect.anything(),
    )
  })

  it('shares one POST transport across RPCs and replaces it when credentials change', async () => {
    vi.mocked(wsServerStream).mockImplementation(() => {
      throw new Error('handshake rejected')
    })
    const post = vi.fn().mockResolvedValue({ message: [] })
    vi.mocked(createGrpcWebTransport).mockReturnValue({ unary: vi.fn(), stream: post })
    const { signal } = new AbortController()
    await serverStream(method, {}, signal).next()
    await serverStream(StartedService.method.subscribeGroups, {}, signal).next()
    expect(createGrpcWebTransport).toHaveBeenCalledTimes(1)
    expect(post.mock.calls.map(([rpc]) => rpc.name)).toEqual([
      'SubscribeClashMode',
      'SubscribeGroups',
    ])
    backendList.value[0]!.password = 'new'
    await serverStream(method, {}, signal).next()
    expect(createGrpcWebTransport).toHaveBeenCalledTimes(2)
  })

  it('retries a subscription closed after upgrade but before the first message', async () => {
    vi.mocked(wsServerStream).mockImplementation(
      (_endpoint, _method, _request, _signal, options) => {
        options?.onOpen?.()
        options?.onEarlyDisconnect?.()
        throw new Error('socket closed')
      },
    )
    const post = vi.fn().mockResolvedValue({ message: [{ mode: 'Rule' }] })
    vi.mocked(createGrpcWebTransport).mockReturnValue({ unary: vi.fn(), stream: post })
    expect(
      (await serverStream(method, {}, new AbortController().signal).next()).value,
    ).toMatchObject({ mode: 'Rule' })
    expect(post).toHaveBeenCalledTimes(1)
    await expect(
      serverStream(StartedService.method.startSTUNTest, {}, new AbortController().signal).next(),
    ).rejects.toThrow('socket closed')
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('propagates errors after upgrade without replaying the RPC', async () => {
    vi.mocked(wsServerStream).mockImplementation(
      (_endpoint, _method, _request, _signal, options) => {
        options?.onOpen?.()
        throw new Error('RPC rejected')
      },
    )
    await expect(serverStream(method, {}, new AbortController().signal).next()).rejects.toThrow(
      'RPC rejected',
    )
    expect(createGrpcWebTransport).not.toHaveBeenCalled()
  })

  it('does not fall back when canceled during the handshake', async () => {
    const controller = new AbortController()
    vi.mocked(wsServerStream).mockImplementation(() => {
      controller.abort()
      throw new Error('closed')
    })
    expect((await serverStream(method, {}, controller.signal).next()).done).toBe(true)
    expect(createGrpcWebTransport).not.toHaveBeenCalled()
  })
})
