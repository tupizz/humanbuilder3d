/** The fits of the page's own people, which come with it. Only the thread of the group fetches them. */
import { unpack, type Kept } from '../../life/kept.ts'
import { bytes } from '../body/bytes.ts'
import { found } from './shelf.ts'

const file = bytes(new URL('../../life/data/fits-1.bin', import.meta.url)).then(unpack).catch(() => ({ version: '', kept: [] as Kept[] }))

/** What the fits of this page are called: empty where the file did not come, and then nothing is kept. */
export const version = file.then((f) => f.version)

/** What is kept of somebody, from the page or from this device. */
export async function kept(key: string): Promise<Kept | undefined> {
  const { version, kept } = await file
  return kept.find((k) => k.key === key) ?? (version ? found(key, version) : undefined)
}
