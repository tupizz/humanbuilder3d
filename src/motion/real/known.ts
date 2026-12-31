/** What everybody shares: the curves of the gaits and the recorded pieces. What few people do comes when somebody first does it. */
import type { Doing } from './doing.ts'
import type { Curves } from './gait.ts'
import type { Library } from './piece.ts'

/** the curves of the run: a file of its own, because they come from another library, under its own terms (data/LICENSE-CMU.txt) */
export type Run = Pick<Curves, 'run'>
/** the curves of going up and down */
export type Stairs = Pick<Curves, 'up' | 'down'>
/** what is done standing: its pieces, and what makes hands and legs of them */
export interface Acts { lib: Library; Doing: typeof Doing }
export interface Fetch { stairs(): Promise<Stairs>; acts(): Promise<Acts> }

export class Known {
  readonly curves: Curves
  readonly lib: Library
  gestures?: import('./gesture.ts').Take[]
  Doing?: typeof Doing
  private readonly fetch?: Fetch
  private readonly asked: Partial<Record<keyof Fetch, Promise<void>>> = {}
  constructor(walk: Curves, { run }: Run, lib: Library, fetch?: Fetch) {
    this.curves = { ...walk, run }
    this.lib = { ...lib }
    this.fetch = fetch
  }
  /** Running study in isolation. No recorded starts or stops and no access to the CMU library. */
  static running({ walk, body, foot, scale, samples, harmonics }: Curves) {
    return new Known({ walk, body, foot, scale, samples, harmonics }, { run: 'fukuchi' }, { pieces: [], names: [] })
  }
  /** Undefined when it is here, or there is nowhere to get it from. After a failure the next one to ask tries again. */
  need(what: keyof Fetch): Promise<void> | undefined {
    const { fetch } = this
    if (!fetch || (what === 'stairs' ? this.curves.up : this.Doing)) return undefined
    const get = async () => void (what === 'stairs' ? this.climb(await fetch.stairs()) : this.act(await fetch.acts()))
    return (this.asked[what] ??= get().finally(() => (this.asked[what] = undefined)))
  }
  climb({ up, down }: Stairs) {
    Object.assign(this.curves, { up, down })
    return this
  }
  act({ lib, Doing }: Acts) {
    if (this.Doing) return this
    // the names of these pieces begin with those of the others
    this.lib.names = lib.names
    this.lib.pieces = [...this.lib.pieces, ...lib.pieces]
    this.Doing = Doing
    return this
  }
}
