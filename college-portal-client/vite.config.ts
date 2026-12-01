import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

// Каждая сборка получает уникальную версию. Клиент сравнивает её со значением
// из /version.json: если они разошлись, приложение сбрасывает кеш service
// worker'а и перезагружается (аналог Ctrl+F5, но без потери cookies).
const buildVersion = process.env.APP_VERSION?.trim() || `${Date.now()}`

/**
 * Кладёт `/version.json` в готовый билд. Файл не попадает в precache
 * (globPatterns не включает json), поэтому клиент всегда читает его из сети.
 */
function appVersionPlugin(): Plugin {
  let versionFile = ''

  return {
    name: 'app-version',
    apply: 'build',
    configResolved(config) {
      versionFile = resolve(config.root, config.build.outDir, 'version.json')
    },
    closeBundle() {
      mkdirSync(dirname(versionFile), { recursive: true })
      writeFileSync(versionFile, JSON.stringify({ version: buildVersion }), 'utf8')
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(buildVersion),
  },
  plugins: [
    react(),
    appVersionPlugin(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'KKEP.ka — портал студента колледжа',
        short_name: 'KKEP.ka',
        description: 'Расписание, оценки, задания, новости и кружки колледжа',
        lang: 'ru',
        id: '/',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#0f172a',
        theme_color: '#0f172a',
        // Приём Android-«поделиться → KKEP.ka»: текст/ссылки приходят на /share.
        share_target: {
          action: '/share',
          method: 'GET',
          enctype: 'application/x-www-form-urlencoded',
          params: {
            title: 'title',
            text: 'text',
            url: 'url',
          },
        },
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      injectManifest:{globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024},
      
      devOptions: {
        enabled: true,
      },
    }),
  ],
})
