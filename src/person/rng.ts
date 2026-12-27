/** One seeded generator (sfc32). The core never calls Math.random. */
export interface Rng {
  next(): number
  normal(): number
  range(min: number, max: number): number
}

function splitmix(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x9e3779b9) >>> 0
    let z = s
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad)
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97)
    return (z ^ (z >>> 15)) >>> 0
  }
}

/**
 * `stream` separates independent draws of one seed, so adding one never shifts another. Names must differ after their
 * first letter: seed and first letter meet in one xor, so "a/x" and "b/x" repeat between neighbouring seeds. This stays,
 * because a mend would turn every person into somebody else; rng.test.ts holds the names to it.
 */
export function createRng(seed: number, stream = ''): Rng {
  let h = seed >>> 0
  for (let i = 0; i < stream.length; i++) h = Math.imul(h ^ stream.charCodeAt(i), 0x01000193) >>> 0
  const mix = splitmix(h)
  let a = mix(), b = mix(), c = mix(), d = mix()
  const next = () => {
    const t = (((a + b) >>> 0) + d) >>> 0
    d = (d + 1) >>> 0
    a = b ^ (b >>> 9)
    b = (c + (c << 3)) >>> 0
    c = (((c << 21) | (c >>> 11)) + t) >>> 0
    return t / 4294967296
  }
  for (let i = 0; i < 12; i++) next()
  return {
    next,
    normal: () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()),
    range: (min, max) => min + (max - min) * next(),
  }
}
