/** Only the test client loads this file. Observe real browser lifetimes and interrupt a capture. */
import { appendFileSync, existsSync, unlinkSync } from 'node:fs'
import { chromium } from 'playwright'
import type { OnStage } from '../../src/viewer/person/figure.ts'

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
    if (existsSync('timing')) {
      context.on('console', (msg) => {
        if (msg.text().startsWith('time ')) record(msg.text())
      })
      await context.addInitScript(() => {
        let take: typeof window.take
        Object.defineProperty(window, 'take', {
          get: () => take,
          set(render: typeof window.take) {
            take = (shot) => {
              console.log('time ' + shot.seconds)
              return render(shot)
            }
          },
        })
      })
    }
    if (existsSync('redraw')) {
      context.on('console', (msg) => {
        if (['redraw', 'mouth'].includes(msg.text())) record(msg.text())
      })
      // A density change clears the canvas between adding the body and
      // human.ready. Trigger one while the real worker fits the eyelids.
      await context.addInitScript(() => {
        window.Worker = class extends Worker {
          constructor(...args: ConstructorParameters<typeof Worker>) {
            super(...args)
            this.addEventListener('message', ({ data }) => {
              if ('mouth' in data) console.log('mouth')
              if ('lids' in data) {
                const canvas = document.querySelector('canvas')!
                canvas.width = canvas.width
                console.log('redraw')
              }
            })
          }
        }
      })
    }
    const newPage = context.newPage.bind(context)
    context.newPage = async () => {
      const page = await newPage()
      const shot = page.screenshot.bind(page)
      page.screenshot = async (args) => {
        if (existsSync('eyes')) {
          const eyes = await page.evaluate(() => {
            const stage = (window as unknown as { ONSTAGE: OnStage }).ONSTAGE
            const { body, built } = Object.values(stage).find(({ body }) => body.object.parent)!
            return built.whole.head.eyes.map((eye, i) => eye[2] - body.object.getObjectByName('eye' + i)!.position.z)
          })
          record('eyes ' + eyes.join(' '))
        }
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
