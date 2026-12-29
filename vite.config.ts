import { defineConfig } from 'vite'
import { site } from './site/build.ts'
import { noticesOnPage } from './tools/library/notices.ts'

export default defineConfig({
  plugins: [site(), noticesOnPage()],
  server: { host: true },
  build: { target: 'es2023' },
})
