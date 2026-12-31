import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TestContext } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { CallToolResultSchema, type CallToolResult } from '@modelcontextprotocol/sdk/types.js'

export const teacher = { person: { seed: 31, age: 58, height: 1.51, sex: 0, hair: { style: 'bun', color: 'gray' } } } as const

export async function session(t: TestContext, probe: boolean | 'no-links' = false) {
  const dir = await mkdtemp(join(tmpdir(), 'characters-')), root = join(dir, 'my sheets')
  await mkdir(root)
  const client = new Client({ name: 'studio-test', version: '1' })
  const transport = new StdioClientTransport({
    command: process.execPath, args: [
      ...(probe ? ['--import', join(import.meta.dirname, probe === true ? 'probe.ts' : 'no-links.ts')] : []),
      join(import.meta.dirname, '../server.ts'), root,
    ],
    env: process.env as Record<string, string>,
  })
  t.after(async () => {
    await client.close()
    await rm(dir, { recursive: true, force: true })
  })
  await client.connect(transport)
  const call = (name: string, args: Record<string, unknown> = {}) =>
    client.callTool({ name, arguments: args }, CallToolResultSchema, { timeout: 180_000 }) as Promise<CallToolResult>
  async function ok(...args: Parameters<typeof call>) {
    const result = await call(...args)
    assert(!result.isError, JSON.stringify(result.content))
    return result.content
  }
  async function error(pattern: RegExp, ...args: Parameters<typeof call>) {
    const result = await call(...args)
    assert.equal(result.isError, true, args[0])
    assert.match(JSON.stringify(result.content), pattern)
  }
  const proof = process.env.AGENT_PROOF ?? root
  await mkdir(proof, { recursive: true })
  const capture = async (name: string, args: Record<string, unknown>, stem: string, count = 1) => {
    const start = performance.now()
    const images = (await ok(name, args)).filter((item) => item.type === 'image')
    console.log(stem, Math.round(performance.now() - start), 'ms')
    assert.equal(images.length, count)
    assert.equal(new Set(images.map((im) => im.data)).size, count)
    for (const [i, im] of images.entries()) {
      assert.equal(im.mimeType, 'image/png')
      const png = Buffer.from(im.data, 'base64')
      assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a')
      assert(png.length > 30000)
      if (typeof args.file === 'string') assert.deepEqual(await readFile(join(root, args.file)), png)
      await writeFile(join(proof, stem + (count > 1 ? '-' + i : '') + '.png'), png)
    }
    return images[0].data
  }
  return { client, ok, error, root, dir, proof, capture }
}
