/** A flat floor with flights of stairs and kerbs on it. Each flight runs along its own heading. */
export interface Flight {
  /** where the first riser is, and which way the flight goes */
  x: number
  z: number
  heading: number
  /** metres; negative goes down */
  riser: number
  tread: number
  count: number
}

export const along = (f: Flight, x: number, z: number) => (x - f.x) * Math.sin(f.heading) + (z - f.z) * Math.cos(f.heading)

/** The same flight for whoever comes back over it: its last riser is their first, and it goes the other way. */
export function back(f: Flight): Flight {
  const far = f.tread * (f.count - 1)
  return { ...f, x: f.x + Math.sin(f.heading) * far, z: f.z + Math.cos(f.heading) * far, heading: f.heading + Math.PI, riser: -f.riser }
}

export function ground(flights: Flight[], x: number, z: number): number {
  let y = 0
  for (const f of flights) {
    const s = along(f, x, z)
    if (s >= 0) y += f.riser * Math.min(f.count, Math.floor(s / f.tread + 1e-9) + 1)
  }
  return y
}

/** Tread that goes with a riser, by Blondel's rule for comfortable stairs (2 risers + 1 tread = 63 cm). */
export const treadFor = (riser: number) => Math.min(0.34, Math.max(0.24, 0.63 - 2 * Math.abs(riser)))
