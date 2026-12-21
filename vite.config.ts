import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { VitePWA } from 'vite-plugin-pwa'
import { workboxConfig } from './src/lib/swReglas'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // Service worker generado por workbox (generateSW). El manifest es el archivo
    // estático public/manifest.webmanifest (así se puede probar sin build).
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: false,
      workbox: workboxConfig,
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Librerías en chunks propios: cambian poco (mejor caché entre
        // despliegues) y recharts solo lo descargan las páginas que grafican.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          // El registro del service worker (workbox-window) va con el código de la app.
          if (/workbox|vite-plugin-pwa/.test(id)) return undefined
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom|@remix-run)[\\/]/.test(id)) {
            return 'react'
          }
          // Las únicas otras dependencias son recharts y sus transitivas (d3,
          // redux toolkit, immer, es-toolkit…): todas al chunk de gráficas.
          return 'recharts'
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
  server: {
    port: 5173,
    strictPort: true,
  },
})
