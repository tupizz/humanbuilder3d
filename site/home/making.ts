/**
 * The person that forms while the page loads. How far they have come is how much is done: the finished picture rises from the floor to the top of the head.
 * It is always on its way to a place a little short of the end of the part that is being done, on the compositor: slower and slower, never still, never back, and never at the top before the person is there.
 */
export type Part = 'files' | 'people' | 'all' | 'frames'
/** Share of the whole wait and usual milliseconds of each part, measured on a Mac. */
const PARTS: Record<Part, { from: number; to: number; usual: number }> = {
  files: { from: 0, to: 0.5, usual: 1500 },
  people: { from: 0.5, to: 0.95, usual: 2000 },
  all: { from: 0, to: 0.95, usual: 3500 },
  frames: { from: 0.95, to: 1, usual: 500 },
}
const AFTER: Record<Part, Part> = { files: 'people', people: 'frames', all: 'frames', frames: 'frames' }
/** Half of the way in the usual time, two thirds in twice that, and still moving after this long. */
const LONG = 60_000
const slowing = (usual: number) => {
  const at = (ms: number) => ms / (ms + usual), points = Array.from({ length: 41 }, (_, i) => (i / 40) ** 3)
  return `linear(${points.map((t) => `${(at(t * LONG) / at(LONG)).toFixed(4)} ${(t * 100).toFixed(3)}%`).join(', ')})`
}
/** the demo changes its language */
const pt = () => document.documentElement.lang === 'pt-BR', calm = matchMedia('(prefers-reduced-motion: reduce)')

/** When each step came, for whoever measures the wait. */
const steps: [ms: number, part: Part, share: number][] = []
Object.assign(window, { STEPS: steps })

export function createMaking(hero: HTMLElement) {
  const style = getComputedStyle(hero), top = Number(style.getPropertyValue('--top')), feet = Number(style.getPropertyValue('--feet'))
  // what rises: a window that comes up, and what is seen through it, which stays where it is
  const moved = [...hero.querySelectorAll<HTMLElement>('.clip')].flatMap((clip): [HTMLElement, number][] => [[clip, 1], [clip.firstElementChild as HTMLElement, -1]]), line = hero.querySelector<HTMLElement>('.line')
  if (line) moved.push([line, 1])
  let ended = false, reached = 0, heard = performance.now()
  const slide = (share: number, ms: number, course = 'cubic-bezier(0.2, 0.6, 0.3, 1)') => {
    if (calm.matches) return
    const at = (feet + (top - feet) * share) * 100
    for (const [element, way] of moved) {
      element.style.transition = ms ? `transform ${ms}ms ${course}, opacity 0.4s` : 'none'
      element.style.transform = `translateY(${at * way}%)`
    }
  }
  /** On toward the end of a part, of which `share` is done. */
  const go = (part: Part, share: number) => {
    const { from, to, usual } = PARTS[part], now = from + (to - from) * share
    slide(now + (to - now) * 0.94, LONG, slowing(Math.max(300, usual * (1 - share))))
  }
  slide(0, 0)
  void hero.offsetWidth
  go('files', 0)
  const said = hero.querySelector<HTMLElement>('[role=status]')!
  said.textContent = said.dataset.making!
  return {
    progress({ part, share }: { part: Part; share: number }): void {
      steps.push([Math.round(performance.now()), part, Number(share.toFixed(3))])
      const { from, to } = PARTS[part], now = from + (to - from) * share
      heard = performance.now()
      if (ended || now <= reached) return
      reached = now
      // the next part begins where this one ends, whether or not anything has been heard of it
      if (share < 1) go(part, share)
      else go(AFTER[part], part === 'frames' ? share : 0)
    },
    /** Ends in an error once nothing has been heard for so long that nobody should be kept waiting. One person is a single step of the worker, many seconds on a slow machine. */
    patience(ms = 60_000): Promise<never> {
      return new Promise((_, no) => {
        const look = setInterval(() => {
        // a tab that nobody sees draws nothing, and its wait begins when somebody comes
        if (document.hidden) return void (heard = performance.now())
          if (performance.now() - heard < ms) return
          clearInterval(look)
          no(new Error(pt() ? 'Está demorando demais.' : 'It is taking too long.'))
        }, 1000)
      })
    },
    /** Finishes the picture, whether by the last part or because it took long enough. Whether the person is there says `ended`. */
    async done(): Promise<void> {
      if (ended) return
      ended = true
      slide(1, 300)
      if (!calm.matches) await new Promise((next) => setTimeout(next, 320))
    },
    /** For whoever hears the page: the person is there, or nobody came. */
    ended(there: boolean): void {
      said.textContent = there ? said.dataset.ready! : ''
    },
  }
}

/** Four pictures in a row in time, behind the picture that is still there; a slow machine is not kept waiting for them. */
export const steady = (progress: (step: { part: Part; share: number }) => void) => new Promise<void>((done) => {
  const GOOD = 4, SLOW = 1000 / 45, LONGEST = 4000, began = performance.now()
  let good = 0, last = began
  const count = (now: number) => {
    good = now - last < SLOW ? good + 1 : 0
    last = now
    progress({ part: 'frames', share: Math.min(1, good / GOOD) })
    if (good >= GOOD || now - began > LONGEST) done()
    else requestAnimationFrame(count)
  }
  requestAnimationFrame(count)
})

/** Fetches what the scene will ask for one after the other: site/build.ts wrote the list into the page. */
export function soon(): void {
  const list = document.querySelector('#soon')?.textContent
  if (!list) return
  const { scripts, data } = JSON.parse(list) as { scripts: string[]; data: string[] }
  for (const href of scripts) document.head.append(Object.assign(document.createElement('link'), { rel: 'modulepreload', href }))
  // a failure shows where the file is really used
  for (const file of data) fetch(file).then((r) => r.arrayBuffer()).catch(() => {})
}
