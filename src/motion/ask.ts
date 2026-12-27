/** The one door between behaviour and movement: what a person wishes in this tick, and what really happened. */
import type { Side, Step } from './mover.ts'

/** An absent field leaves the engine exactly as it is. Headings are of the world the person moves in, 0 along +Z. */
export interface Ask {
  /** heading the feet should end at */
  face?: number
  /** headings wanted now, each already delayed by behaviour */
  lead?: { chest: number; hips: number }
  look?: { yaw: number; pitch: number; tilt?: number }
  stand?: {
    /** share of the weight on the left foot */
    left: number
    /** metres to the left and ahead */
    sway?: [number, number]
    free?: FreeFoot
  }
  rest?: Record<Side, ArmRest>
  /** how this person turns round on the spot */
  turn?: TurnWay
  /** phase from 0 to 1, the breath going in first */
  breath?: { phase: number; depth: number }
}

/** Where the foot without weight goes: ahead of the loaded one, further out than usual, and turned out, metres and radians. */
export interface FreeFoot { ahead: number; out: number; turn: number }

/** A named place for an arm to rest; `loose` from 0 to 1 is how far it hangs open. */
export interface ArmRest { kind: 'side' | 'front'; loose: number; hand?: Hand }

/** How a hand hangs: fingers from open 0 to a fist 1, the rest in radians on top of what the arm already does. */
export interface Hand { curl: number; wrist: number; deviation: number; turn: number }

/** Shares of what anybody does: how far one step goes round, how long it takes and how much the arms trail. */
export interface TurnWay { wide: number; pace: number; arms: number; first: 'near' | 'far' }

export interface Told {
  /** standing, and facing the way that was asked */
  arrived: boolean
  /** how far the finished pose left each foot from its place, metres */
  missed: Record<Side, number>
  /** the steps that touched down in this tick */
  landed: Step[]
  refused: { what: keyof Ask; why: string }[]
}
