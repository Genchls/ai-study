import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { registerSW } from 'virtual:pwa-register'
import App from './App.vue'
import { router } from './router'
import { needRefresh, offlineReady } from './composables/useAppUpdate'
import './styles/main.css'

registerSW({
  immediate: true,
  onNeedRefresh() {
    // 检测到新版本，等用户点「刷新」再切换，避免正在使用时被刷掉
    needRefresh.value = true
  },
  onOfflineReady() {
    offlineReady.value = true
  },
})

createApp(App).use(createPinia()).use(router).mount('#app')
