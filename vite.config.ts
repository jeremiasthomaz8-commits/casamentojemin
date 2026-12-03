import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const origin = env.VITE_PUBLIC_URL ? new URL(env.VITE_PUBLIC_URL).origin : ''
  return {
    plugins: [react(), tailwind(), {
      name: 'canonical-invitation',
      transformIndexHtml(html) { return html.replaceAll('__PUBLIC_ORIGIN__', origin) }
    }],
  }
})
