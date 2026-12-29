/** A group as the page sees it: two ticks to draw between, and a few more already on their way. */
import type { Fit } from '../../life/touch.ts'
import { TICK } from '../../life/waiting.ts'
import type { Sent, Start, Tick, Told } from './group.worker.ts'

/** ticks asked for ahead of the picture, and so how much later a touch is answered */
const AHEAD = 5
/** ticks shown at most in one picture: a long pause is dropped, never caught up with */
const MOST = 5

export class Group {
  /** the two ticks around the moment on screen, and how far from the first to the second that is */
  before!: Tick
  now!: Tick
  share = 0
  readonly start: Start
  /** there is something to draw; what comes with it is why they can only stand */
  readonly ready: Promise<string | undefined>
  private readonly worker = new Worker(new URL('./group.worker.ts', import.meta.url), { type: 'module' })
  private next: Tick[] = []
  private coming = 0

  constructor(start: Start) {
    this.start = start
    this.ready = new Promise((done, fail) => {
      this.worker.onerror = ({ message }) => fail(new Error(message))
      this.worker.onmessage = ({ data: { ticks, first, missing } }: MessageEvent<Sent>) => {
        if (!first) {
          this.coming -= ticks.length
          this.next.push(...ticks)
          return
        }
        ;[this.before, this.now] = ticks
        this.next = []
        this.coming = 0
        done(missing)
      }
    })
    this.tell({ start })
  }

  private tell(told: Told) {
    this.worker.postMessage(told)
  }

  step(delta: number): void {
    this.share += delta / TICK
    for (let i = 0; i < MOST && this.share >= 1 && this.next.length; i++, this.share--) (this.before = this.now), (this.now = this.next.shift()!)
    this.share = Math.min(1, this.share)
    const more = AHEAD - this.next.length - this.coming
    if (more <= 0) return
    this.coming += more
    this.tell({ more })
  }

  roll(x: number, z: number): void {
    this.tell({ roll: [x, z] })
  }

  /** How the hands of one of them lie. `known`: as it had been kept. */
  hands(who: number, fit: Fit, known: boolean): void {
    this.tell({ who, fit, known })
  }

  stop(): void {
    this.worker.terminate()
  }
}
