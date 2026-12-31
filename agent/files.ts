import { randomUUID } from 'node:crypto'
import { constants, type Stats } from 'node:fs'
import { copyFile, link, lstat, open, rename, unlink } from 'node:fs/promises'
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
  await existing(value)
  return value
}

async function existing(file: string) {
  const stat = await lstat(file).catch((why) => {
    if (why.code !== 'ENOENT') throw new RequestError('Cannot check that file in the chosen folder.')
  })
  if (stat) regular(stat)
  return stat
}

export async function load(file: string, replacing = false) {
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
  } catch (why) {
    if (replacing) throw new RequestError('That file is not a character. Choose another name.')
    throw why
  } finally {
    await handle.close()
  }
}

/** Replacing the directory entry never writes through a link or truncates a good file on failure. */
export async function save(file: string, data: string | Buffer) {
  const previous = await existing(file)
  if (previous && file.endsWith('.json')) await load(file, true)
  const mode = previous ? previous.mode & 0o777 : undefined
  const temp = '.save-' + randomUUID()
  const handle = await open(temp, 'wx', mode)
    .catch(() => { throw new RequestError('Cannot create a file. Check write permission on the chosen folder.') })
  try {
    try {
      await handle.writeFile(data)
      // The umask applies to new files. Restore all permission bits on replacement.
      if (mode !== undefined) await handle.chmod(mode)
    } finally { await handle.close() }
    if (previous) {
      const now = await existing(file)
      if (!now || now.dev !== previous.dev || now.ino !== previous.ino || now.ctimeMs !== previous.ctimeMs)
        throw new RequestError('The file changed while saving. Check the file and try again.')
      await rename(temp, file)
    } else {
      // Publish only if the name is still free.
      try {
        await link(temp, file)
      } catch (why) {
        // Removable volumes such as exFAT may not support hard links.
        const { code } = why as NodeJS.ErrnoException
        if (!code || !['ENOTSUP', 'EOPNOTSUPP', 'EPERM', 'ENOSYS'].includes(code)) throw why
        await copyFile(temp, file, constants.COPYFILE_EXCL)
      }
      await unlink(temp)
    }
  } catch (why) {
    await unlink(temp).catch(() => {})
    if (why instanceof RequestError) throw why
    throw new RequestError('Cannot save the file. Check permissions and free space.')
  }
}
