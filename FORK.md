# moonfruit/zashboard fork

在 [Zephyruso/zashboard](https://github.com/Zephyruso/zashboard) 之上维护的自有版本。

## 分支

| 分支        | 内容                          | 更新方式                        |
| ----------- | ----------------------------- | ------------------------------- |
| `main`      | 上游 `main` 的镜像            | 按需手动快进，不提交            |
| `upstream`  | 上游最新 release tag          | 只快进，不提交                  |
| `moonfruit` | 发行分支：上游版本 + 自有补丁 | 合并 `upstream`、`feat/*` 的 PR |
| `feat/*`    | 新特性                        | 从 `moonfruit` 拉出             |

- 上游只在发版后合入 `moonfruit`。上游未发版的紧急修复用 `git cherry-pick -x` 先挑进来。
- 同步 PR 必须用 **Create a merge commit** 合并；squash / rebase 会丢掉上游祖先，下次同步会冲突。
- 想回馈上游的改动，先手动同步 `main` 到最新的 `zephyruso/main`，再从 `main` 拉分支。

## 减少冲突的约定

- 新代码尽量放新文件，上游文件只加最少的挂载点。
- 不改 release-please 管理的文件：`CHANGELOG.md`、`package.json` 的 `version`。
- `pnpm-lock.yaml` 冲突时取上游版本后重新 `pnpm i`。
- 不对上游文件做格式化或无关重构。

## 版本

版本号为 `<上游版本>-moonfruit.<N>`，tag 如 `v3.29.1-moonfruit.1`。`package.json` 保持上游版本，构建时通过环境变量注入：

- `APP_VERSION`：覆盖显示的版本号，同时隐藏 commit id
- `APP_REPO`：UI 更新检查和设置页链接使用的 GitHub 仓库，本分支默认 `moonfruit/zashboard`（上游默认 `Zephyruso/zashboard`）

## 面板升级

面板只负责检查：比较 `https://api.github.com/repos/<APP_REPO>/releases/latest` 的 `tag_name` 与当前版本，不同即提示更新。真正的下载由 mihomo 按自身的 `external-ui-url` 完成，所以要让“升级面板”装上本 fork，mihomo 配置需指向本仓库：

```yaml
external-ui: ui
external-ui-url: https://github.com/moonfruit/zashboard/releases/latest/download/dist.zip
# 或无字体版：.../releases/latest/download/dist-no-fonts.zip
```

## 工作流

| 工作流              | 触发                      | 作用                                                                    |
| ------------------- | ------------------------- | ----------------------------------------------------------------------- |
| `fork-ci.yml`       | 推送 / PR 到 `moonfruit`  | type-check、lint、build、fork 测试                                      |
| `sync-upstream.yml` | 每 6 小时、手动           | 快进 `upstream` 到上游最新正式 tag，开 PR 合入 `moonfruit`，冲突则失败  |
| `fork-release.yml`  | 在 `moonfruit` 上手动运行 | 自动编号，发布 Release（`dist.zip`、`dist-no-fonts.zip`）并部署 Pages   |
| `deploy.yml`        | 上游的发布流程            | 在 fork 中已禁用                                                        |

`sync-upstream.yml` 需要 `SYNC_TOKEN` secret：仅授权本仓库的 fine-grained PAT，权限为 Contents、Pull requests、Workflows 读写。

## 连接官方 sing-box API

在后端表单选择「sing-box」，填写 sing-box API service 地址和 secret。面板直接调用 gRPC `GetVersion`。已有纯 gRPC 地址需在编辑后端时改选此类型，URL 参数使用 `type=sing-box`。moonfruit 同端口双 API 继续选择 Clash，由 Clash 版本标记启动 gRPC 探测。反向代理挂在子路径时填写「二级路径」，并转发该路径下的 HTTP 和 WebSocket 请求。

官方纯 gRPC 会话支持概览、日志、连接、代理组、选节点、内核测速和可用的 Clash 模式。工具页按官方 API 版本及实际端点显示。moonfruit 的同端口双 API 继续使用 Clash 接口选节点和测速。

普通 gRPC 服务端流优先 WebSocket，握手失败回退到流式 POST；只读订阅在升级成功但首条消息前异常断开时也可回退。每个 RPC 使用自己的方法路径，同一订阅可供多个组件共享，多个 POST 可由浏览器在 HTTP/2 上复用底层连接。

## sing-box API 代码生成

`fork-proto/` 是独立的 pnpm 项目，vendor 了 sing-box moonfruit 分支的 `daemon/started_service.proto`，用 buf + protoc-gen-es 生成 `src/assembly/singbox/api/gen/`。生成产物提交进仓库，构建不依赖 buf。

```bash
pnpm -C fork-proto i
pnpm -C fork-proto sync       # 从 SINGBOX_SRC（默认 ../../../go/mod/sing-box）拷贝 proto，并记录 commit 到 proto/SOURCE
pnpm -C fork-proto generate
```

`fork-ci.yml` 会重新生成并检查没有差异。

## 测试

fork 自有的测试放在 `fork-test/`，它是一个独立的 pnpm 项目（有自己的 `package.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml`），不改动上游的依赖和 lockfile：

```bash
pnpm i                    # 根项目依赖（被测源码里的 vue 等从这里解析）
pnpm -C fork-test i       # vitest、happy-dom
pnpm -C fork-test type-check
pnpm -C fork-test test
```

- `vitest.config.ts` 把 `@` 指向 `../src`，与应用使用同一套别名，测试文件直接 `import '@/...'`。
- 被测源码依赖的包按 Node 规则向上解析到根目录的 `node_modules`，与应用版本一致。
- 包管理器与根项目一致：`packageManager` 相同，`minimumReleaseAge` 同样是 `10080`。
- `type-check` 使用根目录的 `vue-tsc`，`tsconfig.app.json` 继承根项目配置，一并检查 `src` 与测试文件；`tsconfig.node.json` 只检查 `vitest.config.ts`。vitest 本身不做类型检查。
- 按特性分子目录，例如 `fork-test/singbox/`。

sing-box API 冒烟：`node test/mock-server.mjs --port 19998 --version 'sing-box 1.15.0-alpha.6-reF1nd-moonfruit.2'` 与 `node fork-test/mock-singbox-api.mjs --port 19999 --upstream 19998`，面板连 `127.0.0.1:19999`。mock 的控制端点：`GET /__mock/stall` 让当前的 Status 流停止推送但不断开，`GET /__mock/unauthenticated` 切换流和一元调用返回 Unauthenticated；`ClearLogs` 会向订阅者推送带新行的 reset。

## 手动同步正式版

```bash
git remote add zephyruso https://github.com/Zephyruso/zashboard.git
git remote set-url --push zephyruso DISABLED

git fetch zephyruso --tags
TAG=$(git tag -l 'v*' --sort=-v:refname | rg '^v\d+\.\d+\.\d+$' | head -1)
git switch upstream && git merge --ff-only "${TAG}" && git push
git switch moonfruit && git merge upstream
pnpm i && pnpm type-check && pnpm build
git push
```

不要 `git push --tags`，否则会把上游的全部 tag 推到 fork。
