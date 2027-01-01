/** The start: words and picture stand first, then the scene comes in behind them, ready in every part before anybody sees it. */
import '../copy.ts'
import { early } from 'humanbuilder3d/early'
import { createMaking, soon } from './making.ts'

// the longest part of the wait is work on other threads, which need neither the page nor three.js
early()

const root = document.documentElement, hero = document.querySelector<HTMLElement>('.hero')!, failed = hero.querySelector<HTMLElement>('.failed')!
const making = createMaking(hero), panel = hero.querySelector<HTMLElement>('.panel')!
/** Somebody who waited this long sees the finished picture. The living person takes its place whenever they come. */
const LIMIT = 12_000
const settle = () => root.classList.remove('making')

addEventListener('scroll', () => root.classList.add('down'), { once: true, passive: true })
// what the browser paints around the page goes along with the person
const theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!
hero.addEventListener('change', () => (theme.content = getComputedStyle(root).getPropertyValue('--field')))

/** Now the line is free: everybody of the cast is there before they are asked for. */
const rest = () => { for (const image of hero.querySelectorAll<HTMLImageElement>('.figure img[loading]')) image.loading = 'eager' }

// after the first picture is on the screen
requestAnimationFrame(() => setTimeout(async () => {
  soon()
  making.progress({ part: 'files', share: 0 })
  const enough = setTimeout(() => void making.done().then(settle), LIMIT), end = new AbortController()
  let fail!: (why: unknown) => void
  /** Ends in an error when the scene does, also long after it came. */
  const broken = new Promise<never>((_, no) => (fail = no))
  broken.catch(() => {})
  try {
    const { open } = await import('./scene.ts')
    const show = await Promise.race([open(hero, { progress: making.progress, fail, end: end.signal }), making.patience(), broken])
    clearTimeout(enough)
    // the picture is finished while the person comes in over it
    root.classList.add('shown')
    // they move only once it is covered, so that nobody is seen twice
    await making.done()
    root.classList.add('gone')
    show()
    settle()
    making.ended(true)
    panel.inert = false
    Object.assign(window, { SHOWN: performance.now() })
    rest()
    await broken
  } catch (why) {
    clearTimeout(enough)
    // what still stands there is behind the picture from now on, and nothing is drawn or made for it any more
    root.classList.remove('shown', 'gone', 'changing')
    end.abort(why)
    panel.inert = true
    await making.done()
    settle()
    making.ended(false)
    // the pictures of the cast still change, and what needs the scene goes
    root.classList.remove('moves')
    failed.hidden = false
    failed.querySelector('button')!.onclick = () => location.reload()
    console.error(why)
    rest()
  }
}))

// films play while somebody can see them, and stand still for whoever asked for less movement
const films = document.querySelectorAll('video')
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const seen = new IntersectionObserver((list) => { for (const { target, isIntersecting } of list) isIntersecting ? void (target as HTMLVideoElement).play().catch(() => {}) : (target as HTMLVideoElement).pause() }, { threshold: 0.3 })
  films.forEach((film) => seen.observe(film))
} else films.forEach((film) => (film.controls = true))
