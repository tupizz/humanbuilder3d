/** Makes every face of a mesh turn the same way as its neighbours. */
export function orient(faces: number[][]): boolean[] {
  const owners = new Map<number, { face: number; forward: boolean }[]>()
  const key = (a: number, b: number) => Math.min(a, b) * 1e6 + Math.max(a, b)
  faces.forEach((face, f) => {
    face.forEach((a, i) => {
      const b = face[(i + 1) % face.length]
      const list = owners.get(key(a, b)) ?? []
      list.push({ face: f, forward: a < b })
      owners.set(key(a, b), list)
    })
  })
  const flip: boolean[] = new Array(faces.length)
  for (let start = 0; start < faces.length; start++) {
    if (flip[start] !== undefined) continue
    flip[start] = false
    const stack = [start]
    while (stack.length) {
      const f = stack.pop()!
      faces[f].forEach((a, i) => {
        const b = faces[f][(i + 1) % faces[f].length]
        const list = owners.get(key(a, b))!
        if (list.length > 2) throw new Error(`edge ${a}-${b} has ${list.length} faces`)
        for (const other of list) {
          if (other.face === f) continue
          // two faces agree when they run the shared edge in opposite directions
          const same = other.forward === (a < b)
          const wanted = same ? !flip[f] : flip[f]
          if (flip[other.face] === undefined) {
            flip[other.face] = wanted
            stack.push(other.face)
          } else if (flip[other.face] !== wanted) throw new Error('surface cannot be oriented')
        }
      })
    }
  }
  return flip
}

export function signedVolume(positions: ArrayLike<number>, indices: ArrayLike<number>): number {
  let v = 0
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3
    v += positions[a] * (positions[b + 1] * positions[c + 2] - positions[b + 2] * positions[c + 1])
    v -= positions[a + 1] * (positions[b] * positions[c + 2] - positions[b + 2] * positions[c])
    v += positions[a + 2] * (positions[b] * positions[c + 1] - positions[b + 1] * positions[c])
  }
  return v / 6
}

/** Edges used by one triangle only, as pairs. */
export function openEdges(indices: ArrayLike<number>): [number, number][] {
  const seen = new Map<number, [number, number] | null>()
  for (let i = 0; i < indices.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = indices[i + k], b = indices[i + ((k + 1) % 3)]
      const key = Math.min(a, b) * 1e6 + Math.max(a, b)
      seen.set(key, seen.has(key) ? null : [a, b])
    }
  }
  return [...seen.values()].filter((e): e is [number, number] => e !== null)
}
