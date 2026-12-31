import react from '@vitejs/plugin-react'
import { hovertrace } from 'hovertrace/vite'
import { defineConfig } from 'vite'
import { livePrices } from './live.ts'

const api = `http://127.0.0.1:${process.env.EXPRESS_PORT ?? 4492}`

export default defineConfig({
  plugins: [hovertrace(), react(), livePrices()],
  server: { proxy: { '/api/orders': api, '/api/live-order': { target: api, ws: true } } },
})
