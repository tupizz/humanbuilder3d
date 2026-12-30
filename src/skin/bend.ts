// How much the skin curves in each of its points, for the light that spreads under it.

/** How many times each point takes the mean of its neighbours: light spreads over some millimetres, about as far as two steps of the mesh of a face. */
const EVEN = 2

type Net = { neighbours: Uint32Array; start: Uint32Array }
const nets = new WeakMap<Uint32Array, Net>()
/** The neighbours of point `v` are listed from `start[v]` on. People share one mesh, so each is worked out once. */
function net(indices: Uint32Array, count: number): Net {
  const known = nets.get(indices)
  if (known) return known
  // each edge leaves its first corner once per triangle, so on a closed surface every neighbour is listed once
  const start = new Uint32Array(count + 1), neighbours = new Uint32Array(indices.length)
  for (const v of indices) start[v + 1]++
  for (let v = 0; v < count; v++) start[v + 1] += start[v]
  const next = start.slice()
  for (let i = 0; i < indices.length; i++) neighbours[next[indices[i]]++] = indices[i % 3 === 2 ? i - 2 : i + 1]
  const made = { neighbours, start }
  nets.set(indices, made)
  return made
}

/**
 * One over the radius, in metres, of the ball on which light would spread as much as here, 0 where the skin is flat. How far the normal turns on the way to each
 * neighbour tells it: squared and taken over all directions that is the mean of both curvatures squared, hollow or round, and light only asks for that.
 */
export function bends(positions: Float32Array, normals: Float32Array, indices: Uint32Array): Float32Array {
  const count = positions.length / 3, { neighbours, start } = net(indices, count)
  let turn = new Float32Array(count), way = new Float32Array(count), other = new Float32Array(count)
  for (let v = 0; v < count; v++) for (let e = start[v]; e < start[v + 1]; e++) for (let k = 0, a = v * 3, b = neighbours[e] * 3; k < 3; k++, a++, b++) {
    turn[v] += (normals[b] - normals[a]) ** 2
    way[v] += (positions[b] - positions[a]) ** 2
  }
  const even = (from: Float32Array<ArrayBuffer>) => {
    for (let v = 0; v < count; v++) {
      other[v] = from[v]
      for (let e = start[v]; e < start[v + 1]; e++) other[v] += from[neighbours[e]]
    }
    const done = other
    other = from
    return done
  }
  for (let i = 0; i < EVEN; i++) {
    turn = even(turn)
    way = even(way)
  }
  return turn.map((t, v) => Math.sqrt(t / (way[v] || 1)))
}
