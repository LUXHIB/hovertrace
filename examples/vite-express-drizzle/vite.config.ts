import { hovertrace } from 'hovertrace/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [hovertrace(), react()],
  server: {
    host: '127.0.0.1',
    port: 5110,
    strictPort: true,
    proxy: { '/api': { target: 'http://127.0.0.1:5111', ws: true } },
  },
})
