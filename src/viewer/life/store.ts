/** Fits made earlier: those of the page's own people come with it, the others stay on this device. For the threads, never the page itself. */
import { unpack, type Kept } from '../../life/kept.ts'
import type { Fit } from '../../life/touch.ts'
import { bytes } from '../body/bytes.ts'

/** how many people a device remembers */
const MOST = 24

const file = bytes(new URL('../../life/data/fits-1.bin', import.meta.url)).then(unpack).catch(() => ({ version: '', kept: [] as Kept[] }))

const asked = <T>(request: IDBRequest<T>) => new Promise<T>((done, failed) => {
  request.onsuccess = () => done(request.result)
  request.onerror = () => failed(request.error)
})

async function shelf(mode: IDBTransactionMode): Promise<IDBObjectStore> {
  const open = indexedDB.open('gente', 1)
  open.onupgradeneeded = () => open.result.createObjectStore('fits', { keyPath: 'key' })
  return (await asked(open)).transaction('fits', mode).objectStore('fits')
}

/** What is kept of somebody, from the page or from this device; nothing where a device keeps nothing. */
export async function kept(key: string): Promise<Kept | undefined> {
  const { version, kept } = await file, own = kept.find((k) => k.key === key)
  if (own || !version) return own
  const found = await shelf('readonly').then((s) => asked<(Kept & { version: string }) | undefined>(s.get(key))).catch(() => undefined)
  return found?.version === version ? found : undefined
}

export async function keep(key: string, mark: number[], fit: Fit): Promise<void> {
  const { version } = await file
  if (!version) return
  const store = await shelf('readwrite')
  store.put({ key, mark, fit, version, at: Date.now() })
  const all = await asked<{ key: string; version: string; at: number }[]>(store.getAll()), fresh = all.filter((k) => k.version === version).sort((a, b) => b.at - a.at)
  for (const { key } of [...all.filter((k) => k.version !== version), ...fresh.slice(MOST)]) store.delete(key)
}
