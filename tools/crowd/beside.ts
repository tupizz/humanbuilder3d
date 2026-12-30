/** Puts two pictures of the same people and camera above each other, and says how far they are apart. */
import type { Page } from 'playwright'

export interface Apart { /** points on people and their shadows */ pixels: number; half: number; most95: number; most99: number; /** share of them, in percent, that is more than 16 steps off */ over16: number }
/** `a` comes first, then `b`, and below them eight times what they differ by. `bare` is the same place with nobody in it: only where `b` shows more than that is counted. Steps are of 255. Any page will do to work it out. */
export async function beside(page: Page, a: Buffer, b: Buffer, bare: Buffer, enlarge = 1): Promise<{ apart: Apart; picture: Buffer }> {
  const { picture, ...apart } = await page.evaluate(async ([a, b, bare, k]) => {
    const read = async (src: string) => { const i = new Image(); i.src = `data:image/png;base64,${src}`; await i.decode(); const c = new OffscreenCanvas(i.width, i.height).getContext('2d')!; c.drawImage(i, 0, 0); return { i, d: c.getImageData(0, 0, i.width, i.height).data } }
    const [y, x, z] = await Promise.all([a, b, bare].map(read)), { width: w, height: h } = x.i, off: number[] = [], differ = new ImageData(w, h)
    for (let p = 0; p < w * h * 4; p += 4) {
      const of = (o: Uint8ClampedArray) => Math.max(...[0, 1, 2].map((c) => Math.abs(x.d[p + c] - o[p + c])))
      if (of(z.d) > 2) off.push(of(y.d))
      for (let c = 0; c < 3; c++) differ.data[p + c] = 8 * Math.abs(x.d[p + c] - y.d[p + c])
      differ.data[p + 3] = 255
    }
    const c = document.createElement('canvas'), flat = new OffscreenCanvas(w, h)
    flat.getContext('2d')!.putImageData(differ, 0, 0)
    c.width = w * k; c.height = h * k * 3
    const to = c.getContext('2d')!
    to.imageSmoothingEnabled = false
    ;[y.i, x.i, flat].forEach((i, n) => to.drawImage(i, 0, n * h * k, w * k, h * k))
    off.sort((p, q) => p - q)
    const at = (q: number) => off[Math.floor(off.length * q)]
    return { pixels: off.length, half: at(0.5), most95: at(0.95), most99: at(0.99), over16: +((off.filter((v) => v > 16).length / off.length) * 100).toFixed(2), picture: c.toDataURL('image/png').split(',')[1] }
  }, [a.toString('base64'), b.toString('base64'), bare.toString('base64'), enlarge] as [string, string, string, number])
  return { apart, picture: Buffer.from(picture, 'base64') }
}
