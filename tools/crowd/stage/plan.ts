/** Who stands where and does what, for the page and for the film made without a browser. */
import type { CrowdFile } from '../../../src/crowd/format.ts'
import { clipsOf, Player, type Part } from '../../../src/crowd/play.ts'

export interface Actor { player: Player; person: number; shift: number }
export interface Eye { at: [number, number, number]; to: [number, number, number]; fov: number }
export interface Scene { eye: Eye; actors: Actor[] }
/** Metres of a lane that belong to one person, and how many of them they may walk. */
const LANE = 12, WALK = 8.5

/** `joints` are the resting places of the bones of each person. */
export function acts(file: CrowdFile, moves: Int16Array, joints: Float32Array[], count: number, from = 0): Scene {
  const actors = Array.from({ length: count }, (_, i): Actor => {
    const person = (from + i) % joints.length, clips = clipsOf(file, person), one = (name: string, turns = 1): Part => ({ clip: clips.get(name)!, turns })
    const low = [one('crouch-down'), one('crouch'), one('crouch-up')], box = [one('lift'), one('put-down')]
    return { person, shift: 0, player: new Player(moves, joints[person], i % 2 ? [...low, one('stand'), ...box, one('stand', 4)] : [...box, one('stand'), ...low, one('stand', 4)], { x: ((i % 2) - 0.5) * 1.5 + (i % 4 > 1 ? 0.25 : 0), z: 1.6 - Math.floor(i / 2) * 2.2, yaw: 0.6 * (i % 2 ? -1 : 1) }) }
  })
  return { eye: { at: [0, 2.1, 9.4], to: [0, 0.78, 0], fov: 25 }, actors }
}

/** People in lanes from near to far, seen by the camera of the game: 40 degrees, on a phone held upright. Each stands, sets off, walks and stops at a time of their own for `seconds`. */
export function street(file: CrowdFile, moves: Int16Array, joints: Float32Array[], count: number, aspect: number, seconds = 24): Scene {
  let state = 7
  const chance = () => { state = (state * 1103515245 + 12345) % 2147483648; return state / 2147483648 }, actors: Actor[] = []
  for (let z = 22; actors.length < count; z += LANE) {
    const half = Math.floor((Math.min(40, 2 * z * Math.tan((20 * Math.PI) / 180) * aspect * 0.94) / 1.1 - 1) / 2)
    for (let lane = -half; lane <= half && actors.length < count; lane++) {
      const person = actors.length % joints.length, clips = clipsOf(file, person), one = (name: string, turns = 1): Part => ({ clip: clips.get(name)!, turns }), list: Part[] = []
      const sum = (of: 'seconds' | 'metres') => list.reduce((s, p) => s + p.clip[of] * p.turns, 0)
      if (chance() < 0.4) list.push(one('walk', 2), one('stop'))
      while (sum('seconds') < seconds + 5) {
        list.push(...(chance() < 0.35 ? [one('to-other'), one('stand-other'), one('from-other')] : [one('stand')]))
        if (sum('metres') > WALK - 3) continue
        const gait = chance()
        list.push(one(chance() < 0.5 ? 'start-left' : 'start-right'), one('walk', 1), ...(gait < 0.3 ? [one('walk-fast', 1)] : gait < 0.55 ? [one('walk-slow', 1)] : [one('walk', 1)]), one('stop'))
      }
      // in one lane everybody goes the same way, and the nearest ones go away from the camera
      const away = z < 23 || lane % 2 === 0
      actors.push({ person, shift: chance() * 5, player: new Player(moves, joints[person], list, { x: lane * 1.1 + (chance() - 0.5) * 0.25, z: -z + (away ? 2 : -2), yaw: away ? Math.PI : 0 }) })
    }
  }
  return { eye: { at: [0, 9, 0], to: [0, -5.5, -60], fov: 40 }, actors }
}
