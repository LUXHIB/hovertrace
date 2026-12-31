import { reactRouter } from '@react-router/dev/vite'
import { hovertrace } from 'hovertrace/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [hovertrace(), reactRouter()],
})
