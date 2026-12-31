import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TestContext } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { CallToolResultSchema, type CallToolResult } from '@modelcontextprotocol/sdk/types.js'

export const teacher = { person: { seed: 31, age: 58, height: 1.51, sex: 0, hair: { style: 'bun', color: 'gray' } } } as const

export async function session(t: TestContext, probe = false) {
  const dir = await mkdtemp(join(tmpdir(), 'characters-')), root = join(dir, 'my sheets')
  await mkdir(root)
  const client = new Client({ name: 'studio-test', version: '1' })
  const transport = new StdioClientTransport({
    command: process.execPath, args: [
      ...(probe ? ['--import', join(import.meta.dirname, 'probe.ts')] : []),
      join(import.meta.dirname, '../server.ts'), root,
    ],
    // The software renderer on a machine with no GPU is installed by a Node preload.
    env: { NODE_OPTIONS: process.env.NODE_OPTIONS ?? '', SO_NA_FOTO: process.env.SO_NA_FOTO ?? '' },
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
  return { client, ok, error, root, dir }
}
