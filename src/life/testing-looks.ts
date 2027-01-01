import { Shape } from './shape.ts'

/** How often an arm is put together to see what it is near to: nearly all the work that hands on bodies are, and the same on a busy computer. */
export function looks(act: () => void): number {
  const { limb } = Shape.prototype
  let count = 0
  Shape.prototype.limb = function (...given) {
    count++
    return limb.apply(this, given)
  }
  try {
    act()
  } finally {
    Shape.prototype.limb = limb
  }
  return count
}
