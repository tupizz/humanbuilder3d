/** RGBA PNG in a browser, worker or Node, without a canvas. */
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  let c = i
  for (let k = 0; k < 8; k++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0)
  return c
})

export async function png(width: number, height: number, rgba: Uint8Array) {
  const stride = 4 * width + 1, rows = new Uint8Array(stride * height)
  for (let y = 0; y < height; y++) rows.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * stride + 1)
  const stream = new Blob([rows]).stream().pipeThrough(new CompressionStream('deflate'))
  const pixels = new Uint8Array(await new Response(stream).arrayBuffer())
  const header = new Uint8Array(13), size = new DataView(header.buffer)
  size.setUint32(0, width)
  size.setUint32(4, height)
  header.set([8, 6], 8)
  const out = new Uint8Array(8 + 36 + 13 + pixels.length), bytes = new DataView(out.buffer)
  out.set([137, 80, 78, 71, 13, 10, 26, 10])
  let at = 8
  function chunk(name: string, data: Uint8Array) {
    bytes.setUint32(at, data.length)
    out.set(new TextEncoder().encode(name), at + 4)
    out.set(data, at + 8)
    let crc = -1
    for (let i = at + 4; i < at + 8 + data.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ out[i]) & 255]
    bytes.setUint32(at + 8 + data.length, ~crc)
    at += 12 + data.length
  }
  chunk('IHDR', header)
  chunk('IDAT', pixels)
  chunk('IEND', new Uint8Array())
  return out
}
