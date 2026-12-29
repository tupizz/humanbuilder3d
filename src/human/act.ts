/** What a person can be told to do, and what came of it. */
/** Meters along x, y and z. `y` is up from the floor. To a camera that stands at +Z, as the one of the studio does at first, +X is on the right, and +Z comes toward it. */
export type Vec3 = readonly [x: number, y: number, z: number]
/** A place in the world, or anything whose `at` is read again as it moves, such as another human. */
export type Target = Vec3 | { readonly at: Vec3 }
/** Where somebody stands: meters, and the way they face in radians, 0 along +Z and a quarter turn along +X. */
export interface Spot { at?: Vec3; facing?: number }

export interface Actions {
  /** Walks to a place and stops there, or in a direction until told otherwise. `speed` in meters a second; left out, this person's own pace. */
  walk: { to?: Target; heading?: number; speed?: number }
  /** The same, running. */
  run: { to?: Target; heading?: number; speed?: number }
  /** Turns on the spot toward a direction or a place. */
  turn: { to: Target | number }
  /** Goes down and stays there until told otherwise. `depth` from 0 to 1. */
  crouch: { depth?: number }
  /** Experimental. A flight begins ahead of the person; draw it from `human.stairs`. */
  stairs: { direction: 'up' | 'down'; riser?: number; count?: number }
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
  /** Resolves with how it ended, and never rejects. Walking in a direction and crouching only end when something else begins. */
  readonly done: Promise<'done' | 'interrupted'>
  /** Why it could not be done: the files it needs did not come, and asking again asks for them again, or they could not get to the place. It ended as `'interrupted'`. */
  readonly error?: Error
  stop(): void
}

/** A flight of stairs in the world: the foot of its first riser, the way it goes, and its measures in meters. A riser below 0 goes down. */
export interface Flight { readonly at: Vec3; readonly facing: number; readonly riser: number; readonly tread: number; readonly count: number }
