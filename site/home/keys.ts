/** The camera of the start from the keyboard: the arrows turn the person the way a finger does, + and - bring them closer and further, and Home goes back to where the page began. */
import type { Studio } from 'humanbuilder3d/three'

/** Radians that one press turns, and the share of a press that each repeat of a key held down counts for. */
const TURN = Math.PI / 12, HELD = 1 / 3
/** One press brings the camera this much closer, as far as a face that fills a third of the picture. All are shares of the distance the picture was framed from. */
const CLOSER = 0.85, CLOSEST = 0.3, FURTHEST = 1.3
/** Meters for the hair above the top of the head. */
const HAIR = 0.08
/** Radians from straight above, where a camera no longer knows which side it is on. */
const ABOVE = 0.01
/** Two thirds of the way that is left go in this many milliseconds. */
const PACE = 100

interface View { side: number; rise: number; far: number }
type Key = (from: View, presses: number, start: View) => Partial<View>
const closer: Key = ({ far }, n) => ({ far: far * CLOSER ** n })
const KEYS: Record<string, Key> = {
  ArrowLeft: ({ side }, n) => ({ side: side + TURN * n }),
  ArrowRight: ({ side }, n) => ({ side: side - TURN * n }),
  ArrowUp: ({ rise }, n) => ({ rise: rise + TURN * n }),
  ArrowDown: ({ rise }, n) => ({ rise: rise - TURN * n }),
  '+': closer,
  // the same key without Shift
  '=': closer,
  '-': ({ far }, n) => ({ far: far / CLOSER ** n }),
  // the short way round
  Home: ({ side }, _, start) => ({ ...start, side: start.side + Math.round((side - start.side) / (2 * Math.PI)) * 2 * Math.PI }),
}
const within = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value))

/** Call it while the camera stands where Home shall bring it back to; `top` is how high the head of the person reaches. Returns what to call after the picture was framed anew. */
export function moveByKeys(canvas: HTMLCanvasElement, { camera, controls, onFrame }: Studio, top: () => number): () => void {
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  let far = 1
  const here = (): View => ({ side: controls.getAzimuthalAngle(), rise: controls.getPolarAngle(), far }), start = here()
  /** Where the camera is and where it goes, for as long as a key moves it. */
  let going: { at: View; to: View } | undefined, last = 0, lowered = false
  const move = (passed: number) => {
    if (!going) return
    const { at, to } = going, left = Math.abs(to.side - at.side) + Math.abs(to.rise - at.rise) + Math.abs(to.far - at.far), share = calm.matches || left < 1e-3 ? 1 : 1 - Math.exp(-passed / PACE)
    for (const part of ['side', 'rise', 'far'] as const) at[part] += (to[part] - at[part]) * share
    camera.position.setFromSphericalCoords((controls.getDistance() * at.far) / far, at.rise, at.side).add(controls.target)
    far = at.far
    if (share === 1) going = undefined
  }
  /** Whoever comes closer comes closer to the face: the place above the head stays where it is in the picture, below the words of a narrow page, and the legs leave it. */
  const lower = () => {
    if (far >= 1 && !lowered) return
    const { clientWidth: w, clientHeight: h } = canvas, shows = 2 * Math.tan((camera.fov * Math.PI) / 360) * controls.getDistance()
    const down = ((top() + HAIR - controls.target.y) * Math.sin(controls.getPolarAngle()) * Math.max(0, 1 - far)) / shows
    lowered = down > 0
    camera.setViewOffset(w, h, 0, -down * h, w, h)
  }
  onFrame((ms) => {
    move(Math.min(50, ms - last))
    last = ms
    lower()
  })
  const rest = () => void (going = undefined)
  // a finger takes over from the keys
  controls.addEventListener('start', rest)
  canvas.addEventListener('keydown', (event) => {
    const key = KEYS[event.key]
    // together with one of these it belongs to the browser
    if (!key || event.ctrlKey || event.metaKey || event.altKey) return
    event.preventDefault()
    const at = going?.at ?? here(), from = going?.to ?? at, to = { ...from, ...key(from, event.repeat ? HELD : 1, start) }
    // the swing that a finger left behind ends here
    controls.enableDamping = false
    controls.update()
    controls.enableDamping = true
    // the side belongs to the visitor from now on, as it does after a finger
    controls.dispatchEvent({ type: 'start' })
    to.rise = within(to.rise, Math.max(ABOVE, controls.minPolarAngle), controls.maxPolarAngle)
    to.far = within(to.far, CLOSEST, Math.min(FURTHEST, (controls.maxDistance * far) / controls.getDistance()))
    going = { at: { ...at }, to }
  })
  return () => {
    rest()
    far = 1
  }
}
