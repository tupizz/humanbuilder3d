import { readFolds } from '../body/folds.ts'
import { readSkin } from '../body/skin.ts'
import { middleCut } from '../clothes/middle.ts'
import { prepareBase } from '../head/base/face.ts'
import { unpack } from '../head/base/file.ts'
import { readLevels } from '../levels/file.ts'
import { misfits, signed } from '../levels/sign.ts'
import { beside } from '../motion/where.ts'
import type { CurveFile } from '../motion/moves.ts'
import { refineNeck } from '../person/band.ts'
import { freeFiles } from './licences.ts'
import { planNeck } from '../person/join.ts'

async function bytes(url: URL) {
  if (url.protocol === 'file:' && typeof process !== 'undefined' && process.versions?.node) {
    const fs = 'node:fs/promises'
    return (await import(/* @vite-ignore */ fs) as typeof import('node:fs/promises')).readFile(url)
  }
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Could not read ${url.pathname} (HTTP ${res.status}).`)
  return new Uint8Array(await res.arrayBuffer())
}

const text = async (url: URL) => new TextDecoder().decode(await bytes(url))
let licences: Promise<Set<string>> | undefined
export const allowed = () => licences ??= text(new URL('../../docs/SOURCES.md', import.meta.url)).then(freeFiles).catch(error => { licences = undefined; throw error })
export const curve = async (name: CurveFile) => JSON.parse(await text(new URL(beside()[name])))

export const copyright = [
  'humanbuilder3d. Body and head adapted and joined for this character.',
  'MHR 1.2.2, Copyright (c) Meta Platforms, Inc. and affiliates, Apache License 2.0, changed.',
  'GNM Head 4.0, Copyright 2026 Google LLC, Apache License 2.0, changed.',
  'Tongue by Salvador Medina, MIT License. Keep the accompanying credits with this file.',
].join('\n')

async function open() {
  const [body, base, neck, folds, { levels, signs }, ...terms] = await Promise.all([
    bytes(new URL('../body/data/person-2.bin', import.meta.url)).then(readSkin),
    bytes(new URL('../head/data/head-1.bin', import.meta.url)).then(unpack).then(prepareBase),
    bytes(new URL('../person/data/neck-1.bin', import.meta.url)).then(unpack),
    bytes(new URL('../body/data/folds-2.bin', import.meta.url)).then(readFolds),
    bytes(new URL('../levels/data/levels-1.bin', import.meta.url)).then(readLevels),
    text(new URL('../../docs/licences/mhr.txt', import.meta.url)),
    text(new URL('../../docs/licences/gnm-head.txt', import.meta.url)),
    text(new URL('../../docs/licences/data.txt', import.meta.url)),
    text(new URL('../../docs/licences/cc-by-4.0.txt', import.meta.url)),
  ] as const)
  const plan = refineNeck(planNeck(neck, base.surfaces.skin, body), body)
  const cut = middleCut(body), wrong = misfits(signs, signed(body, base, plan, cut))
  if (wrong.length) throw new Error(`levels-1.bin does not match ${wrong.join(', ')}.`)
  return { body, plan, base, cut, folds, levels, credits: [copyright, ...terms].join('\n\n') }
}

let shared: ReturnType<typeof open> | undefined
export const assets = () => shared ??= open().catch(error => { shared = undefined; throw error })
