import { randomUUID } from 'node:crypto'
import { constants, type Stats } from 'node:fs'
import { lstat, open, rename, unlink } from 'node:fs/promises'
import { readCharacter } from '../src/index.ts'
import { LONGEST } from '../src/character/check.ts'

/** Only messages intended for a tool caller cross the stdio boundary. */
export class RequestError extends Error {}

// The process stays in the directory it entered at startup. No intermediate path
// components to follow, even if someone replaces that directory with a symlink.
function regular(stat: Stats) {
  if (!stat.isFile() || stat.nlink !== 1) throw new RequestError('Use a regular file with no links.')
}

export async function filename(value: unknown, extension: 'json' | 'png') {
  if (typeof value !== 'string' || !/^[\p{L}\p{N}][\p{L}\p{N} _-]{0,99}\.(json|png)$/u.test(value) || !value.endsWith('.' + extension))
    throw new RequestError(`Use a file name like person.${extension} in the chosen folder. Leave out paths and extra dots.`)
  const stat = await lstat(value).catch((why) => {
    if (why.code !== 'ENOENT') throw new RequestError('Cannot check that file in the chosen folder.')
  })
  if (stat) regular(stat)
  return value
}

export async function load(file: string) {
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    .catch(() => { throw new RequestError('Cannot open that file. Check the name and read permission.') })
  try {
    const stat = await handle.stat()
    regular(stat)
    // Also bound the read if the file grows between stat and read.
    const bytes = Buffer.alloc(3 * LONGEST + 1)
    if (stat.size >= bytes.length) throw new RequestError('The character file is too large.')
    let n = 0
    while (n < bytes.length) {
      const { bytesRead } = await handle.read(bytes, n, bytes.length - n)
      if (!bytesRead) break
      n += bytesRead
    }
    if (n === bytes.length) throw new RequestError('The character file is too large.')
    return readCharacter(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, n)))
  } finally {
    await handle.close()
  }
}

/** Replacing the directory entry never writes through a link or truncates a good file on failure. */
export async function save(file: string, data: string | Buffer) {
  const temp = '.save-' + randomUUID()
  const handle = await open(temp, 'wx', 0o600)
    .catch(() => { throw new RequestError('Cannot create a file. Check write permission on the chosen folder.') })
  try {
    try { await handle.writeFile(data) } finally { await handle.close() }
    await rename(temp, file)
  } catch {
    await unlink(temp).catch(() => {})
    throw new RequestError('Cannot save the file. Check permissions and free space.')
  }
}
