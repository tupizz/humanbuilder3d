/** Reads what convert.py wrote. */
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const BASES = process.env.GENTE3D_BASES ?? join(homedir(), 'Downloads', 'gente-3d-bases')

export interface Flat {
  floats: (name: string) => Float32Array
  ints: (name: string) => Int32Array
  names: (key: string) => string[]
}

export function readFlat(name: string): Flat {
  const folder = join(BASES, 'flat', name)
  const index = JSON.parse(readFileSync(join(folder, 'index.json'), 'utf8'))
  const bytes = (key: string) => {
    const b = readFileSync(join(folder, `${key}.bin`))
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
  }
  return { floats: (key) => new Float32Array(bytes(key)), ints: (key) => new Int32Array(bytes(key)), names: (key) => index[key] }
}
