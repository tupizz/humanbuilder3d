/** The test server still reads and writes real files. Simulate a volume that rejects link(). */
import fs from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'

fs.link = async (_, destination) => {
  const code = await fs.readFile('link-error', 'utf8')
  if (destination === 'race.json') await fs.writeFile(destination, 'claimed', { flag: 'wx' })
  throw Object.assign(new Error('Hard link failed'), { code })
}
syncBuiltinESMExports()
