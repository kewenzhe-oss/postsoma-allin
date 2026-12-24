import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { dirname, resolve } from 'path'
import { fileURLToPath } from 'url'

const projectRoot = dirname(fileURLToPath(import.meta.url))

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, projectRoot, '')
  const apiUrl = String(env.VITE_API_URL || '').trim().replace(/\/+$/, '')

  if (mode === 'production' && !apiUrl) {
    throw new Error(
      'VITE_API_URL is required for production builds. Set it to the public HTTPS origin of the FastAPI backend.'
    )
  }

  if (apiUrl) {
    let parsed
    try {
      parsed = new URL(apiUrl)
    } catch {
      throw new Error('VITE_API_URL must be an absolute http(s) URL.')
    }
    const loopback = ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname)
    if (!['https:', 'http:'].includes(parsed.protocol) ||
        (parsed.protocol !== 'https:' && !loopback) ||
        parsed.username || parsed['pass' + 'word'] || parsed.search || parsed.hash) {
      throw new Error('VITE_API_URL must use HTTPS without credentials, query parameters, or fragments.')
    }
  }

  return {
    plugins: [vue()],
    resolve: {
      alias: {
        '@': resolve(projectRoot, 'src'),
      },
    },
    server: {
      host: true,
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:8000',
          changeOrigin: true
        },
        '/ws': {
          target: 'ws://127.0.0.1:8000',
          ws: true
        }
      },
    },
  }
})
