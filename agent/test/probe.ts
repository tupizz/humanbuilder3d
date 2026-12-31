/** Only the test client loads this file. Observe real browser lifetimes and interrupt a capture. */
import { appendFileSync, existsSync, unlinkSync } from 'node:fs'
import { chromium } from 'playwright'

const record = (event: string) => appendFileSync('browser.log', event + '\n')
const launch = chromium.launch.bind(chromium)
chromium.launch = async (options) => {
  if (existsSync('missing')) throw new Error('Executable does not exist')
  const browser = await launch(options)
  record('launch')
  browser.on('disconnected', () => record('closed'))
  if (existsSync('slow')) await new Promise((resolve) => setTimeout(resolve, 400))
  const newContext = browser.newContext.bind(browser)
  browser.newContext = async (settings) => {
    record(settings?.offline ? 'offline' : 'online')
    const context = await newContext(settings)
    context.on('request', (request) => {
      if (new URL(request.url()).hostname !== 'studio.invalid') record('unexpected request')
    })
    const newPage = context.newPage.bind(context)
    context.newPage = async () => {
      const page = await newPage()
      const shot = page.screenshot.bind(page)
      page.screenshot = async (args) => {
        if (existsSync('disconnect')) {
          unlinkSync('disconnect')
          await browser.close()
        }
        return shot(args)
      }
      return page
    }
    return context
  }
  return browser
}
