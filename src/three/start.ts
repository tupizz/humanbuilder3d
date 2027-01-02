/** Starts the workers and tells them where the data files are. It is small and needs nothing else, so a page can do it before three.js is there. */
import { beside as movementBeside, CURVE_FILES } from '../motion/where.ts'
import type { CurveFile } from '../motion/moves.ts'
import type { Asked, FileName } from '../worker/people.ts'
import type { WorkshopOptions } from './options.ts'

// Each address stands here whole, because that is what bundlers look for.
const beside = (): Record<FileName, URL> => ({
  'person-2.bin': new URL('../body/data/person-2.bin', import.meta.url),
  'folds-2.bin': new URL('../body/data/folds-2.bin', import.meta.url),
  'head-2.bin': new URL('../head/data/head-2.bin', import.meta.url),
  'neck-1.bin': new URL('../person/data/neck-1.bin', import.meta.url),
  'levels-1.bin': new URL('../levels/data/levels-1.bin', import.meta.url),
})
function own(): Worker {
  try {
    return new Worker(new URL('../worker/people.ts', import.meta.url), { type: 'module' })
  } catch {
    // a browser refuses a worker from another address, such as a CDN, unless a page of its own fetches it
    const from = URL.createObjectURL(new Blob([`import ${JSON.stringify(new URL('../worker/people.ts', import.meta.url).href)}`], { type: 'text/javascript' }))
    return new Worker(from, { type: 'module' })
  }
}

/** `worker` makes people. `helper` paints the hair and cuts the clothes, which are the same for everybody, while the other opens its files; it ends by itself. */
function start({ base, worker: make = own }: WorkshopOptions) {
  const folder = base === undefined ? undefined : new URL(String(base).replace(/\/?$/, '/'), document.baseURI)
  const files = Object.fromEntries(Object.entries(beside()).map(([name, url]) => [name, (folder ? new URL(name, folder) : url).href])) as Record<FileName, string>
  /** addresses of the movement, when they are not those of the package */
  const placed = folder && (Object.fromEntries(CURVE_FILES.map((name) => [name, new URL(name, folder).href])) as Record<CurveFile, string>)
  const worker = make(), helper = make()
  if (worker === helper) throw new TypeError('`worker` must make a new Worker each time it is called.')
  const { port1, port2 } = new MessageChannel(), heard: (() => void)[] = []
  for (const one of [worker, helper]) {
    one.onmessage = (e) => heard.push(() => one.onmessage!(e))
    one.onerror = (e) => heard.push(() => one.onerror!(e))
  }
  helper.postMessage({ helps: port1 } satisfies Asked, [port1])
  worker.postMessage({ files, curves: placed ?? movementBeside(), helper: port2 } satisfies Asked, [port2])
  return {
    make, files, placed, worker, helper,
    /** Says again what they said before somebody listened. */
    replay: () => heard.splice(0).forEach((say) => say()),
  }
}

/** The ones that nobody has asked for yet. */
let ahead: { options: WorkshopOptions; started: ReturnType<typeof start> } | undefined

/**
 * Starts the workers and gets the data files, while three.js and your scene are still on their way. The next `People.create` with the same options goes on from there.
 * @example import { early } from 'humanbuilder3d/early'; early()
 */
export function early(options: WorkshopOptions = {}): void {
  ahead ??= { options, started: start(options) }
}

/** What `early` started with these options, or a new start. */
export function started({ base, worker }: WorkshopOptions): ReturnType<typeof start> {
  const had = ahead, folder = (at: WorkshopOptions['base']) => String(at).replace(/\/$/, '')
  ahead = undefined
  if (had && (folder(had.options.base) !== folder(base) || had.options.worker !== worker)) {
    // nobody will ever ask for these
    had.started.worker.terminate()
    had.started.helper.terminate()
    console.warn('humanbuilder3d: early() was given another `base` or `worker` than People.create, so its work is thrown away. `worker` has to be the same function.')
  } else if (had) return had.started
  return start({ base, worker })
}
