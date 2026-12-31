import react from '@vitejs/plugin-react'
import { hovertrace } from 'hovertrace/vite'
import { defineConfig } from 'vite'
import { livePrices } from './live.ts'

export default defineConfig({
  plugins: [hovertrace(), react(), livePrices()],
})
