/** The fits a device has worked out, kept on it. For the threads, never the page itself. */
import type { Kept } from '../../life/kept.ts'
import type { Fit } from '../../life/touch.ts'

/** how many people a device remembers */
const MOST = 24

const asked = <T>(request: IDBRequest<T>) => new Promise<T>((done, failed) => {
  request.onsuccess = () => done(request.result)
  request.onerror = () => failed(request.error)
})

async function shelf(mode: IDBTransactionMode): Promise<IDBObjectStore> {
  const open = indexedDB.open('gente', 1)
  open.onupgradeneeded = () => open.result.createObjectStore('fits', { keyPath: 'key' })
  return (await asked(open)).transaction('fits', mode).objectStore('fits')
}

/** Nothing where a device keeps nothing, or keeps it from another version. */
export async function found(key: string, version: string): Promise<Kept | undefined> {
  const kept = await shelf('readonly').then((s) => asked<(Kept & { version: string }) | undefined>(s.get(key))).catch(() => undefined)
  return kept?.version === version ? kept : undefined
}

/** Done once it is on the device: the thread that keeps it ends right after. */
export async function keep(key: string, mark: number[], fit: Fit, version: string): Promise<void> {
  const store = await shelf('readwrite')
  store.put({ key, mark, fit, version, at: Date.now() })
  const all = await asked<{ key: string; version: string; at: number }[]>(store.getAll()), fresh = all.filter((k) => k.version === version).sort((a, b) => b.at - a.at)
  for (const { key } of [...all.filter((k) => k.version !== version), ...fresh.slice(MOST)]) store.delete(key)
  await new Promise<void>((done, failed) => {
    store.transaction.oncomplete = () => done()
    store.transaction.onabort = () => failed(store.transaction.error)
  })
}
