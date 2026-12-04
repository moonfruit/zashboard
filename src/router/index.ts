import { can } from '@/assembly/backend'
import { coreReady } from '@/assembly/version'
import { ROUTE_NAME } from '@/constant'
import { resolvePageTransition } from '@/helper/page-transition'
import { i18n } from '@/i18n'
import { language } from '@/store/settings'
import { activeBackend } from '@/store/setup'
import ConnectionsPage from '@/views/ConnectionsPage.vue'
import HomePage from '@/views/HomePage.vue'
import LogsPage from '@/views/LogsPage.vue'
import OverviewPage from '@/views/OverviewPage.vue'
import ProxiesPage from '@/views/ProxiesPage.vue'
import RulesPage from '@/views/RulesPage.vue'
import SettingsPage from '@/views/SettingsPage.vue'
import SetupPage from '@/views/SetupPage.vue'
import { useTitle } from '@vueuse/core'
import { watch } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'

const childrenRouter = [
  {
    path: 'proxies',
    name: ROUTE_NAME.proxies,
    component: ProxiesPage,
  },
  {
    path: 'overview',
    name: ROUTE_NAME.overview,
    component: OverviewPage,
  },
  {
    path: 'connections',
    name: ROUTE_NAME.connections,
    component: ConnectionsPage,
  },
  {
    path: 'logs',
    name: ROUTE_NAME.logs,
    component: LogsPage,
  },
  {
    path: 'rules',
    name: ROUTE_NAME.rules,
    component: RulesPage,
  },
  {
    path: 'tools',
    name: ROUTE_NAME.tools,
    component: () => import('@/views/ToolsPage.vue'),
  },
  {
    path: 'settings',
    name: ROUTE_NAME.settings,
    component: SettingsPage,
  },
]

const router = createRouter({
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      redirect: ROUTE_NAME.proxies,
      component: HomePage,
      children: childrenRouter,
    },
    {
      path: '/setup',
      name: ROUTE_NAME.setup,
      component: SetupPage,
    },
    {
      path: '/:catchAll(.*)',
      redirect: ROUTE_NAME.proxies,
    },
  ],
})

const title = useTitle('zashboard')
const setTitleByName = (name: string | symbol | undefined) => {
  if (typeof name === 'string' && activeBackend.value) {
    const backend = activeBackend.value
    const prefix = backend.label || `${backend.host}:${backend.port}`
    title.value = `${prefix} | ${i18n.global.t(name)}`
  } else {
    title.value = 'zashboard'
  }
}

router.beforeEach((to, from) => {
  resolvePageTransition(to, from)

  if (!activeBackend.value && to.name !== ROUTE_NAME.setup) {
    router.push({ name: ROUTE_NAME.setup, query: to.query })
  }
})

router.beforeEach(async (to) => {
  if (!activeBackend.value || (to.name !== ROUTE_NAME.rules && to.name !== ROUTE_NAME.tools)) return
  await coreReady()
  if (to.name === ROUTE_NAME.rules && can('officialSingboxApi')) return { name: ROUTE_NAME.proxies }
  if (to.name === ROUTE_NAME.tools && !can('tools')) return { name: ROUTE_NAME.proxies }
})

router.afterEach((to) => {
  setTitleByName(to.name)
})

watch([language, activeBackend], () => {
  setTimeout(() => {
    setTitleByName(router.currentRoute.value.name)
  })
})

watch(
  () => can('officialSingboxApi'),
  (active) => {
    if (active && router.currentRoute.value.name === ROUTE_NAME.rules)
      router.replace({ name: ROUTE_NAME.proxies })
  },
)

watch(
  () => can('tools'),
  async (available) => {
    if (available || !activeBackend.value) return
    await coreReady()
    if (!activeBackend.value) return
    if (!can('tools') && router.currentRoute.value.name === ROUTE_NAME.tools) {
      router.push({ name: ROUTE_NAME.proxies })
    }
  },
)

export default router
