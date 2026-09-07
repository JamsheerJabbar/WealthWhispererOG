import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The LLM extraction call (Screen 2) lives in server/ — a FastAPI/Python
// backend that holds the Anthropic API key. The dev and preview servers
// proxy /api/* to it so the browser only ever talks to same-origin routes.
// Run it separately: cd server && uvicorn main:app --reload --port 8000
const apiProxy = {
  '/api': {
    target: 'http://localhost:8000',
    changeOrigin: true,
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: { proxy: apiProxy },
  preview: { proxy: apiProxy },
})
