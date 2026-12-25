import { createApp, nextTick } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { initAnalytics, trackPageView } from './services/analyticsService'
import { scrubLegacyByokStorage } from './services/byokStorage.js'
import './style.css'

const app = createApp(App)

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
