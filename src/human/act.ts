/** What a person can be told to do, and what came of it. */
/** Meters along x, y and z. `y` is up from the floor. To a camera that stands at +Z, as the one of the studio does at first, +X is on the right, and +Z comes toward it. */
export type Vec3 = readonly [x: number, y: number, z: number]
/** A place in the world, or anything whose `at` is read again as it moves, such as another human. */
export type Target = Vec3 | { readonly at: Vec3 }
/** Where somebody stands: meters, and the way they face in radians, 0 along +Z and a quarter turn along +X. */
export interface Spot { at?: Vec3; facing?: number }

/** Something to carry: meters across, up and deep as it stands before the person, and kilograms. */
export interface Load {
  readonly size: Vec3
  readonly mass: number
  /** A ball and the like, which lies in the palm. */
  readonly round?: boolean
}
/** What somebody has, and where to draw it. `turn` is a unit quaternion, `[x, y, z, w]`. */
export interface Held { readonly thing: Load; readonly at: Vec3; readonly turn: readonly [x: number, y: number, z: number, w: number] }

export interface Actions {
  /** Walks to a place and stops there, or in a direction until told otherwise. `speed` in meters a second; left out, this person's own pace. */
  walk: { to?: Target; heading?: number; speed?: number }
  /** The same, running. */
  run: { to?: Target; heading?: number; speed?: number }
  /** Waves until stopped or replaced. Width goes from 0 (small) to 1 (broad). Give a walking speed in m/s or continue an existing walk. At the destination the feet stop and the wave continues. */
  wave: { width?: number; side?: 'left' | 'right'; speed?: number }
  /** Points until stopped or replaced. Reads the target in world coordinates on each tick and turns to follow it. */
  point: { to: Target }
  /** Gestures while talking until stopped or replaced. Start two people together with turns 0 and 1 to let them take turns. */
  talk: { turn?: number }
  /** Turns on the spot toward a direction or a place. */
  turn: { to: Target | number }
  /** Goes down and stays there until told otherwise. `depth` from 0 to 1. Not with something in their hands. */
  crouch: { depth?: number }
  /** Experimental. A flight begins ahead of the person; draw it from `human.stairs`. */
  stairs: { direction: 'up' | 'down'; riser?: number; count?: number }
  /**
   * Takes something from the floor before the feet: with both hands before the belly, on to a shoulder, or in one hand. Without `thing` it is the one they have, on its way
   * from the belly to the shoulder. `side` is the right one unless told otherwise. What weighs too much ends the job at once, and so does a flight of stairs, up to half a meter from it: `job.error` says the limit, and what they were doing goes on. For the width and the depth of a box they stop first.
   * A lift that is under way is finished whatever comes next.
   */
  take: { thing?: Load; to?: 'belly' | 'shoulder' | 'hand'; side?: 'left' | 'right' }
  /** Puts down on the floor before the feet what they have. Not on stairs, nor within half a meter of them. */
  put: Record<never, never>
  /** Stops and stands. */
  stop: Record<never, never>
}
export type Action = keyof Actions
/** What the body does right now; `up` and `down` are on stairs. */
export type Doing = 'stand' | 'walk' | 'run' | 'up' | 'down' | 'crouch'

/** Something a person was told to do. */
export interface Job {
  readonly action: Action
  readonly status: 'running' | 'done' | 'interrupted'
  /** Resolves with how the order ended and never rejects. Walking or running in a direction, crouching, waving, talking and pointing continue until stopped or replaced. */
  readonly done: Promise<'done' | 'interrupted'>
  /** Why it could not be done: the files it needs did not come, and asking again asks for them again, or they could not get to the place. It ended as `'interrupted'`. */
  readonly error?: Error
  stop(): void
}

/** A flight of stairs in the world: the foot of its first riser, the way it goes, and its measures in meters. A riser below 0 goes down. */
export interface Flight { readonly at: Vec3; readonly facing: number; readonly riser: number; readonly tread: number; readonly count: number }
