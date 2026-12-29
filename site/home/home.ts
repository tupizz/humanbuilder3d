/** The start: words and picture stand first, then the scene comes in behind them, ready in every part before anybody sees it. */
import '../copy.ts'
import { early } from 'humanbuilder3d/early'
import { createMaking, soon } from './making.ts'

// the longest part of the wait is work on other threads, which need neither the page nor three.js
early()

const root = document.documentElement, hero = document.querySelector<HTMLElement>('.hero')!, failed = hero.querySelector<HTMLElement>('.failed')!
const making = createMaking(hero)
const KEPT = 'made-1'
try { if (localStorage.getItem(KEPT)) root.classList.add('back') } catch { /* a browser that keeps nothing sees the bones at once */ }

const panel = hero.querySelector<HTMLElement>('.panel')!
/** Somebody who waited this long sees the finished picture. The living person takes its place whenever they come. */
const LIMIT = 12_000
const settle = () => root.classList.remove('making')

// after the first picture is on the screen
requestAnimationFrame(() => setTimeout(async () => {
  soon()
  making.progress({ part: 'files', share: 0 })
  const enough = setTimeout(() => void making.done().then(settle), LIMIT)
  try {
    const { open } = await import('./scene.ts')
    const show = await Promise.race([open(hero, making.progress), making.patience()])
    clearTimeout(enough)
    // the picture is finished while the person comes in over it
    root.classList.add('shown')
    // they move only once it is covered, so that nobody is seen twice
    await making.done()
    root.classList.add('gone')
    show()
    settle()
    panel.inert = false
    try { localStorage.setItem(KEPT, '1') } catch { /* next time as this time */ }
    Object.assign(window, { SHOWN: performance.now() })
  } catch (why) {
    clearTimeout(enough)
    await making.done()
    settle()
    failed.hidden = false
    failed.querySelector('.why')!.textContent = why instanceof Error ? why.message : ''
    failed.querySelector('button')!.onclick = () => location.reload()
    console.error(why)
  }
}))

// films play while somebody can see them, and stand still for whoever asked for less movement
const films = document.querySelectorAll('video')
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const seen = new IntersectionObserver((list) => { for (const { target, isIntersecting } of list) isIntersecting ? void (target as HTMLVideoElement).play().catch(() => {}) : (target as HTMLVideoElement).pause() }, { threshold: 0.3 })
  films.forEach((film) => seen.observe(film))
} else films.forEach((film) => (film.controls = true))
