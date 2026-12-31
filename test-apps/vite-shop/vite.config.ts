import react from '@vitejs/plugin-react'
import { hovertrace } from 'hovertrace/vite'
import { defineConfig } from 'vite'
import { livePrices } from './live.ts'

const api = (port: string | undefined, fallback: number) => `http://127.0.0.1:${port ?? fallback}`
const data = api(process.env.DATA_PORT, 4498)

export default defineConfig({
  plugins: [hovertrace(), react(), livePrices()],
  server: {
    proxy: {
      '/api/orders': api(process.env.EXPRESS_PORT, 4492),
      '/api/basket': data,
      '/trpc': data,
      '/graphql': data,
      '/api/live-order': { target: api(process.env.EXPRESS_PORT, 4492), ws: true },
    },
  },
})
