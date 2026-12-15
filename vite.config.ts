import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'

// base 用相对路径 + hash 路由，这样 `dist/` 可以直接丢到任意静态托管的任意子路径下，
// 不需要服务端 rewrite 配置。
export default defineConfig({
  base: './',
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  plugins: [
    vue(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.png'],
      manifest: {
        name: '背单词',
        short_name: '背单词',
        description: '给孩子用的英语单词卡：随机出词、随机字母、发音、中文释义。',
        lang: 'zh-CN',
        theme_color: '#ff8a4c',
        background_color: '#fff6ec',
        display: 'standalone',
        orientation: 'any',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // 只预缓存 app shell（约 200KB）。词库有 4.7MB，全量预缓存会让
        // 首次安装在弱网下非常痛苦（国内访问 GitHub 尤其明显）。
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        globIgnores: ['**/lexicons/**'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // 词库按需下载并长期缓存：首次只需当前这一套，
            // 其余在后台逐个补齐，补完后同样完全离线
            urlPattern: /\/lexicons\/[^/]+\.json$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'ai-study-lexicons',
              cacheableResponse: { statuses: [0, 200] },
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
            },
          },
        ],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  server: {
    host: true,
    port: 5173,
  },
  preview: {
    host: true,
    port: 4173,
  },
})
