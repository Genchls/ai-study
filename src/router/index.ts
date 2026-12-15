import { createRouter, createWebHashHistory } from 'vue-router'

/**
 * 用 hash 路由：这样 `dist/` 丢到任意静态托管的任意子路径都能跑，
 * 不需要服务端 rewrite 配置。
 */
export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/learn' },
    { path: '/learn', name: 'learn', component: () => import('@/views/LearnView.vue') },
    { path: '/game', name: 'game', component: () => import('@/views/GameView.vue') },
    { path: '/lexicon', name: 'lexicon', component: () => import('@/views/LexiconView.vue') },
    { path: '/stats', name: 'stats', component: () => import('@/views/StatsView.vue') },
    { path: '/:pathMatch(.*)*', redirect: '/learn' },
  ],
})
