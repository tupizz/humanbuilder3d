import { defineConfig } from 'vite'
import { noticesOnPage } from './tools/library/notices.ts'

export default defineConfig({
  base: './',
  plugins: [noticesOnPage()],
  server: { host: true },
  build: { target: 'es2023' },
})
