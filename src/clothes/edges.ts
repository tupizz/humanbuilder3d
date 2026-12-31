/** Remove little corners in a turned hem without shrinking the whole opening.
 * Interpolate by arc length so one dense group of stitches does not pull the curve to its side.
 */
export function fair(p: Float32Array, loop: number[], span = 0.012) {
  const count = loop.length, out = new Float32Array(3 * count), step = new Float32Array(count)
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < count; i++) {
      const a = loop[i] * 3, b = loop[(i + 1) % count] * 3
      step[i] = Math.sqrt((p[a] - p[b]) ** 2 + (p[a + 1] - p[b + 1]) ** 2 + (p[a + 2] - p[b + 2]) ** 2)
    }
    out.fill(0)
    for (let i = 0; i < count; i++) {
      for (const sign of [-1, 1]) {
        let d = span, j = i
        for (let t = 0; t < count; t++) {
          const next = (j + count + sign) % count, length = step[sign < 0 ? next : j]
          if (length > d) {
            const f = d / length
            for (let k = 0; k < 3; k++) out[i * 3 + k] += (p[loop[j] * 3 + k] * (1 - f) + p[loop[next] * 3 + k] * f) * 0.5
            break
          }
          d -= length
          j = next
        }
      }
    }
    // One reverse pass gives the broad curve its radius back.
    const amount = pass === 1 ? -0.48 : 0.44
    for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) {
      const v = loop[i] * 3 + k
      p[v] += (out[i * 3 + k] - p[v]) * amount
    }
  }
}
