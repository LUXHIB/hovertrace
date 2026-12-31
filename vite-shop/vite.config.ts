import react from '@vitejs/plugin-react'
import { hovertrace } from 'hovertrace/vite'
import { defineConfig } from 'vite'
import { livePrices } from './live.ts'

export default defineConfig({
  plugins: [hovertrace(), react(), livePrices()],
  server: { proxy: { '/api/orders': 'http://127.0.0.1:4492' } },
})
