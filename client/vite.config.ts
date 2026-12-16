import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  if (command === 'build') {
    const apiUrl = (env.VITE_API_URL || '').trim()
    if (!apiUrl) {
      throw new Error(
        'VITE_API_URL is required for production builds. Set it in client/.env or Vercel environment variables.'
      )
    }
    if (
      env.VERCEL === '1' &&
      /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(apiUrl)
    ) {
      throw new Error(
        'VITE_API_URL cannot point to localhost when deploying on Vercel.'
      )
    }
  }

  return {
    plugins: [react(), tailwindcss()],
  }
})
