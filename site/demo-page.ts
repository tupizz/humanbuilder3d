/** The demo with its loading in front of it. */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Figure } from './bones.ts'
import { read } from './markdown.ts'

export function demoPage(): string {
  const file = join(import.meta.dirname, 'demo-figure.json')
  if (!existsSync(file)) return read('site/demo.html')
  const f = JSON.parse(readFileSync(file, 'utf8')) as Figure
  return read('site/demo.html').replace('<div id="sheet">', `<div id="making" class="making" style="--top:${(f.hair / f.height).toFixed(4)};--feet:${(f.feet / f.height).toFixed(4)};--shape:${f.width}/${f.height}">
      <div class="figure" aria-hidden="true">
        <img class="shade" src="/src/viewer/shell/first.webp" alt="" />
        <svg class="bones" viewBox="0 0 ${f.width} ${f.height}"><path d="${f.bones}"/></svg>
        <div class="clip"><img src="/src/viewer/shell/first.webp" alt="" /></div>
        <i class="line"></i>
      </div>
      <p class="said" role="status" data-making="Making a person" data-ready="The person is ready"></p>
      <p class="failed" role="alert" hidden><span>The 3D person did not load.</span> <span class="why"></span> <button type="button">Try again</button></p>
      <script>if (!document.querySelector('#poster')) for (const part of document.querySelectorAll('#making :is(.clip, .shade)')) part.classList.add('none')</script>
    </div>
    <div id="sheet">`)
}
