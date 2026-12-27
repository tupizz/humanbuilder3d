import type { Picture } from './raster.ts'

// 3x5 glyphs, one row per 3 bits, for cell labels
const GLYPHS: Record<string, string> = {
  '0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111', '4': '101101111001001', '5': '111100111001111', '6': '111100111101111', '7': '111001001001001', '8': '111101111101111', '9': '111101111001111',
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010', K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '101111111111101', O: '010101101101010', P: '110101110100100', Q: '010101101111011', R: '110101110101101', S: '011100010001110', T: '111010010010010', U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010', Z: '111001010100111',
  '.': '000000000000010', '-': '000000111000000', '%': '101001010100101', '/': '001001010100100', ' ': '000000000000000', '_': '000000000000111', '=': '000111000111000',
}

export function label(picture: Picture, text: string, x = 8, y = 8, size = 3): void {
  let cx = x
  for (const char of text.toUpperCase()) {
    const glyph = GLYPHS[char] ?? GLYPHS[' ']
    for (let i = 0; i < 15; i++) {
      if (glyph[i] !== '1') continue
      for (let dy = 0; dy < size; dy++) {
        for (let dx = 0; dx < size; dx++) {
          const px = cx + (i % 3) * size + dx, py = y + Math.floor(i / 3) * size + dy
          if (px < picture.width && py < picture.height) picture.rgb.set([25, 25, 28], (py * picture.width + px) * 3)
        }
      }
    }
    cx += 4 * size
  }
}

/** Lays cells of one size out in rows. */
export function sheet(rows: Picture[][], gap = 4): Picture {
  const cw = rows[0][0].width, ch = rows[0][0].height
  const columns = Math.max(...rows.map((r) => r.length))
  const width = columns * cw + (columns - 1) * gap
  const height = rows.length * ch + (rows.length - 1) * gap
  const rgb = new Uint8Array(width * height * 3).fill(255)
  rows.forEach((row, j) => {
    row.forEach((cell, i) => {
      for (let y = 0; y < ch; y++) rgb.set(cell.rgb.subarray(y * cw * 3, (y + 1) * cw * 3), ((j * (ch + gap) + y) * width + i * (cw + gap)) * 3)
    })
  })
  return { width, height, rgb }
}
