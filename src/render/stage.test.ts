/** The studio on pages that use it in their own way: the real three.js draws on a card in Node, and the shades are read from what the card was given. */
import { canvas, draws, picture } from './testing.ts'
import * as THREE from 'three/webgpu'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { createStage, type Stage } from './stage.ts'

let stage: Stage, now = 0
beforeEach(async () => {
  stage = await createStage(canvas())
  draws.length = 0
})
afterEach(() => stage.dispose())
/** so many pictures of a sixtieth of a second */
const pictures = (many = 1) => { for (let i = 0; i < many; i++) picture((now += 1000 / 60)) }

test.each<[string, () => void]>([
  ['right after the studio is there', () => stage.renderer.render(stage.scene, stage.camera)],
  ['before every picture of the studio, for a mirror', () => {
    const mirror = new THREE.CubeCamera(0.1, 20, new THREE.CubeRenderTarget(64))
    stage.scene.add(mirror)
    stage.onFrame(() => mirror.update(stage.renderer, stage.scene))
  }],
  ['in a loop of its own', () => stage.renderer.setAnimationLoop(() => stage.renderer.render(stage.scene, stage.camera))],
])('a page may draw %s', (_, draw) => {
  const errors: string[] = [], attempt = (act: () => void) => { try { act() } catch (why) { errors.push(String(why)) } }
  attempt(draw)
  // a page that lives through its error has to see the pictures after it
  const reach = [1, 2, 3].map(() => {
    draws.length = 0
    attempt(pictures)
    return draws.some(({ page }) => page)
  })
  expect({ errors, reach }).toEqual({ errors: [], reach: [true, true, true] })
})
