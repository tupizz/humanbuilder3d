/** A group as the page sees it: two ticks to draw between, and a few more already on their way. */
import type { Fit } from '../../life/touch.ts'
import { TICK } from '../../life/tick.ts'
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
  /** there is something to draw, or never will be since the group was stopped; what comes with it is why they can only stand */
  readonly ready: Promise<string | undefined>
  private halt!: () => void
  private readonly worker = new Worker(new URL('./group.worker.ts', import.meta.url), { type: 'module' })
  private next: Tick[] = []
  private coming = 0
  private readonly asked = new Map<number, (version?: string) => void>()

  constructor(start: Start) {
    this.start = start
    this.ready = new Promise((done, fail) => {
      this.halt = () => done(undefined)
      this.worker.onerror = ({ message }) => fail(new Error(message))
      this.worker.onmessage = ({ data }: MessageEvent<Sent>) => {
        if ('who' in data) return this.asked.get(data.who)?.(data.unknown)
        const { ticks, first, missing } = data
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
    // whoever waits for it hears of a failure, even if they begin to wait later
    this.ready.catch(() => {})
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

  /** Whether what was kept of one of them is of this very body and these clothes, or the group was stopped; if not, the version to keep a new fit by. */
  unknown(who: number, mark: number[]): Promise<string | undefined> {
    return new Promise((done) => {
      this.asked.set(who, done)
      this.tell({ who, mark })
    })
  }

  /** How the hands of one of them lie. */
  hands(who: number, fit: Fit): void {
    this.tell({ who, fit })
  }

  stop(): void {
    this.worker.terminate()
    this.halt()
    for (const answer of this.asked.values()) answer()
  }
}
