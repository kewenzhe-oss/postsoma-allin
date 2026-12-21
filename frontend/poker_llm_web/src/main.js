import { createApp, nextTick } from 'vue'
import { createPinia } from 'pinia'
import {
  ElAlert,
  ElButton,
  ElCollapse,
  ElCollapseItem,
  ElCollapseTransition,
  ElIcon,
  ElInput,
  ElInputNumber,
  ElOption,
  ElSelect,
  ElSlider,
  ElTabPane,
  ElTabs
} from 'element-plus'
import 'element-plus/es/components/alert/style/css'
import 'element-plus/es/components/base/style/css'
import 'element-plus/es/components/button/style/css'
import 'element-plus/es/components/collapse/style/css'
import 'element-plus/es/components/collapse-item/style/css'
import 'element-plus/es/components/collapse-transition/style/css'
import 'element-plus/es/components/config-provider/style/css'
import 'element-plus/es/components/icon/style/css'
import 'element-plus/es/components/input/style/css'
import 'element-plus/es/components/input-number/style/css'
import 'element-plus/es/components/message/style/css'
import 'element-plus/es/components/option/style/css'
import 'element-plus/es/components/select/style/css'
import 'element-plus/es/components/slider/style/css'
import 'element-plus/es/components/tab-pane/style/css'
import 'element-plus/es/components/tabs/style/css'
import App from './App.vue'
import router from './router'
import { initAnalytics, trackPageView } from './services/analyticsService'
import { scrubLegacyByokStorage } from './services/byokStorage.js'
import './style.css'

const app = createApp(App)

const elementPlusComponents = [
  ElAlert,
  ElButton,
  ElCollapse,
  ElCollapseItem,
  ElCollapseTransition,
  ElIcon,
  ElInput,
  ElInputNumber,
  ElOption,
  ElSelect,
  ElSlider,
  ElTabPane,
  ElTabs
]

for (const component of elementPlusComponents) {
  app.component(component.name, component)
}

app.use(createPinia())
app.use(router)

scrubLegacyByokStorage()
initAnalytics(router)

router.afterEach((to, _from, failure) => {
  if (failure) return
  nextTick(() => {
    trackPageView(to.fullPath, typeof document !== 'undefined' ? document.title : undefined)
  })
})

app.mount('#app')
