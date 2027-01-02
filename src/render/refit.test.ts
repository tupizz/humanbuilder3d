import { Spherical, Vector3 } from 'three/webgpu'
import { expect, test } from 'vitest'
import { refit } from './refit.ts'

/** What a visitor chose: from which side, from how high, and how near for the picture they are in. */
const chosen = (camera: Vector3, target: Vector3, frame: number) => {
  const { theta, phi, radius } = new Spherical().setFromVector3(camera.clone().sub(target))
  return { theta, phi, zoom: radius / frame }
}

test.each([0.4, 1, 1.6])('keeps the side and the zoom %f of a visitor through many moves, and comes back to the same place', zoom => {
  const from = new Vector3(0, 0.95, 0), target = from.clone(), frame = 8.7
  const camera = new Vector3().setFromSphericalCoords(frame * zoom, 1.35, -2.2).add(target), start = camera.clone(), wanted = chosen(camera, target, frame)
  // a wave aims beside the person, a sprint is seen from far away, and the last frame is the first one again
  const goals: [Vector3, number][] = [[new Vector3(-0.1, 1.02, 0.12), 11.9], [new Vector3(0, 0.95, 0), 15.4], [from, frame]]
  let was = frame
  for (let round = 0; round < 50; round++) for (const [goal, far] of goals) {
    const at = target.clone(), before = was
    for (let i = 1; i <= 18; i++) {
      const now = before + (far - before) * i / 18
      const radius = refit(camera, target, at.clone().lerp(goal, i / 18), was, now)
      expect(radius).toBeCloseTo(now * zoom, 8)
      was = now
    }
    const seen = chosen(camera, target, was)
    for (const key of ['theta', 'phi', 'zoom'] as const) expect(seen[key]).toBeCloseTo(wanted[key], 8)
    expect(target.distanceTo(goal)).toBeLessThan(1e-12)
  }
  expect(camera.distanceTo(start)).toBeLessThan(1e-8)
})
