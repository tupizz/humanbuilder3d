/**
 * The person that forms while the page loads. How far they have come is how much is done: the finished picture rises from the floor to the top of the head.
 * Each step slides on toward the place it will reach, on the compositor, and never past it, so it neither stops nor goes back.
 */
export type Part = 'files' | 'person' | 'materials' | 'upload' | 'frames'
/** Share of the whole wait and usual milliseconds of each part, measured on a Mac. */
const PARTS: Record<Part, { from: number; to: number; usual: number }> = {
  files: { from: 0, to: 0.55, usual: 1500 },
  person: { from: 0.55, to: 0.72, usual: 900 },
  materials: { from: 0.72, to: 0.92, usual: 1200 },
  upload: { from: 0.92, to: 0.96, usual: 200 },
  frames: { from: 0.96, to: 1, usual: 500 },
}
const calm = matchMedia('(prefers-reduced-motion: reduce)')

export function createMaking(hero: HTMLElement) {
  const style = getComputedStyle(hero), top = Number(style.getPropertyValue('--top')), feet = Number(style.getPropertyValue('--feet'))
  const clip = hero.querySelector<HTMLElement>('.clip')!, image = clip.firstElementChild as HTMLElement, line = hero.querySelector<HTMLElement>('.line')!
  let reached = 0
  const slide = (share: number, ms: number) => {
    if (calm.matches) return
    const at = (feet + (top - feet) * share) * 100
    for (const [element, y] of [[clip, at], [image, -at], [line, at]] as const) {
      element.style.transition = ms ? `transform ${ms}ms cubic-bezier(0.2, 0.6, 0.3, 1), opacity 0.4s` : 'none'
      element.style.transform = `translateY(${y}%)`
    }
  }
  slide(0, 0)
  void clip.offsetWidth
  const said = hero.querySelector<HTMLElement>('.said')!
  said.textContent = said.dataset.making!
  return {
    progress({ part, share }: { part: Part; share: number }): void {
      const { from, to, usual } = PARTS[part], now = from + (to - from) * share
      if (now < reached) return
      reached = now
      // on toward the end of this part, a little short of it
      const ahead = now + (to - now) * 0.7
      slide(share >= 1 ? now : ahead, share >= 1 ? 250 : Math.max(300, usual * (1 - share)))
    },
    async done(): Promise<void> {
      slide(1, 320)
      if (!calm.matches) await new Promise((next) => setTimeout(next, 340))
      said.textContent = said.dataset.ready!
    },
  }
}
