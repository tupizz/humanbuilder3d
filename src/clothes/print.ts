/** One dye recipe for shader nodes and texture samples. The renderer supplies
 * pixel derivatives and the viewing ray. The baker works in material space. */
export interface PrintMath<F, C> {
  value(x: number): F
  add(a: F, b: F | number): F
  sub(a: F, b: F | number): F
  mul(a: F, b: F | number): F
  abs(a: F): F
  sign(a: F): F
  max(a: F, b: number): F
  min(a: F, b: number): F
  clamp(a: F, low: number, high: number): F
  smooth(low: number, high: number, x: F): F
  step(edge: number, x: F): F
  oneMinus(x: F): F
  mix(a: F, b: F, share: F): F
  atan(y: F, x: F): F
  stripe(x: F, repeat: number, width: number, turns?: number): F
  is(style: F, index: number): F
  printed(style: F): F
  rgb(r: number, g: number, b: number): C
  dot(a: C, b: C): F
  plus(a: C, b: C): C
  scale(a: C, b: F | number): C
  blend(a: C, b: C, share: F): C
}

interface Point<F> { x: F; y: F; z: F }
const TURN = 2 * Math.PI
export const ROLL = { center: 0.008, width: 0.008, height: 0.0018 }

export function fabricPrint<F, C>(math: PrintMath<F, C>) {
  const { value, add, sub, mul, abs, sign, max, min, clamp, smooth, step, oneMinus, mix, atan, stripe, rgb, dot, plus, scale, blend } = math

  function dye(ink: C, style: F) {
    const bright = dot(ink, rgb(0.2126, 0.7152, 0.0722))
    const second = blend(plus(scale(ink, 0.48), rgb(0.53, 0.48, 0.4)), scale(ink, 0.27), smooth(0.16, 0.42, bright))
    const striped = math.is(style, 1), checked = math.is(style, 2), blocked = math.is(style, 3)
    function bars(theta: F, n: number, v: F, across?: F, along = v) {
      const u = across ?? mul(theta, n * 0.061 / TURN)
      const broad = add(mul(stripe(v, 0.064, 0.2), 0.83), mul(stripe(add(v, 0.014), 0.064, 0.04), 0.64))
      const plaid = (a: F, wrap = 0) => add(mul(stripe(a, 0.061, 0.32, wrap), 0.31), mul(stripe(add(a, 0.016), 0.061, 0.046, wrap), 0.55))
      const checks = min(add(plaid(u, across === undefined ? n : 0), plaid(along)), 1)
      const block = mul(oneMinus(stripe(sub(v, 0.131 * 0.425), 0.425, 0.262)), 0.66)
      return add(add(mul(broad, striped), mul(checks, checked)), mul(block, blocked))
    }

    function woven(at: Point<F>, cut: Point<F>, grain: Point<F> & { w: F }, plane: F, light: F, legs: boolean, turned: boolean, ray?: F) {
      const edge = cut.x, long = turned && !legs
      const neck = atan(at.x, at.z), arm = atan(add(grain.w, 1), grain.y)
      let plain = value(0)
      if (turned) {
        const turn = oneMinus(smooth(0.018, 0.022, edge))
        const shade = oneMinus(smooth(0, 0.004, abs(sub(edge, 0.021))))
        light = sub(sub(light, mul(turn, 0.18)), mul(shade, 0.23))
        if (legs) {
          const middle = mul(mul(oneMinus(smooth(0.0023, 0.0038, abs(at.x))), grain.w), math.printed(style))
          const stitch = mul(mul(middle, stripe(at.y, 0.0042, 0.62)), oneMinus(smooth(0.0001, 0.0009, abs(sub(abs(at.x), 0.002)))))
          plain = middle
          light = mul(light, add(sub(value(1), mul(middle, 0.36)), mul(stitch, 0.45)))
        } else {
          const cuff = mul(oneMinus(smooth(0.044, 0.046, edge)), smooth(0.4, 0.6, mul(grain.w, -1)))
          const collar = smooth(0.9, 0.99, grain.w)
          const ribs = add(mul(stripe(neck, TURN / 105, 0.44, 105), collar), mul(stripe(arm, TURN / 60, 0.48, 60), cuff))
          const armhole = oneMinus(smooth(0.002, 0.018, abs(sub(grain.z, 0.5))))
          const ridge = mul(mul(smooth(0.037, 0.045, edge), cuff), 0.29)
          plain = add(cuff, collar)
          light = sub(sub(sub(light, mul(ribs, 0.21)), ridge), mul(armhole, 0.29))
        }
      }
      const panel = step(0.5, grain.z), y = at.y
      const length = long ? value(0) : legs ? y : mix(y, grain.x, panel)
      let correction = clamp(mul(sub(plane, length), 0.5), -0.002, 0.002)
      let amount: F
      if (legs) amount = bars(atan(grain.y, grain.x), 10, add(y, correction))
      else {
        correction = mul(correction, smooth(long ? 0.55 : 0.06, long ? 1.05 : 0.32, abs(sub(grain.z, 0.5))))
        // Columns stay parallel across the chest and wrap around the sides.
        const side = mul(smooth(0.1, 0.19, abs(at.x)), oneMinus(smooth(0, 0.045, sub(cut.y, y))))
        const around = mul(side, max(sub(value(0.1), abs(at.z)), 0))
        const across = add(at.x, mul(sign(at.x), around))
        const trunk = bars(neck, 18, add(y, correction), across, add(cut.y, correction))
        // Filter the two panels independently, then cross the armhole.
        let course = add(grain.x, correction)
        if (ray !== undefined) course = add(course, mul(clamp(ray, -0.005, 0.005), smooth(0.55, 0.95, grain.z)))
        amount = mix(trunk, bars(arm, 6, course), panel)
      }
      return scale(blend(ink, second, mul(amount, oneMinus(plain))), light)
    }

    function shoeAngle(p: Point<F>, axis: F) {
      return atan(sub(abs(p.x), axis), mix(p.z, sub(p.y, 0.022), smooth(0.04, 0.1, p.z)))
    }
    function leather(p: Point<F>, axis: F) {
      return blend(ink, second, bars(shoeAngle(p, axis), 6, mul(p.z, 2.4)))
    }
    function layer(p: Point<F>, trim: Point<F>, axis: F, sock: boolean) {
      const z = trim.z
      if (sock) {
        const angle = atan(trim.x, trim.y)
        const dyed = blend(ink, second, bars(angle, 5, mul(p.y, 1.6)))
        const rib = oneMinus(smooth(0.03, 0.032, z)), thread = stripe(angle, TURN / 88, 0.36, 88)
        const seam = add(mul(rib, add(mul(thread, 0.28), 0.055)), mul(oneMinus(smooth(0.0001, 0.0014, abs(sub(z, 0.032)))), 0.27))
        return scale(blend(dyed, ink, rib), oneMinus(seam))
      }
      const dyed = leather(p, axis)
      const cap = mul(smooth(0, 0.0015, z), oneMinus(smooth(0.15, 0.25, z)))
      const color = blend(dyed, scale(dyed, 0.64), cap)
      const welt = mul(oneMinus(smooth(0.0004, 0.0016, abs(add(z, 0.005)))), 0.28)
      const stitch = mul(mul(oneMinus(smooth(0.0002, 0.001, abs(sub(z, 0.003)))), stripe(p.x, 0.004, 0.7)), 0.46)
      const upper = scale(blend(color, rgb(0.98, 0.91, 0.78), trim.y), trim.x)
      return scale(upper, oneMinus(add(welt, stitch)))
    }
    return { woven, leather, layer }
  }
  return dye
}
