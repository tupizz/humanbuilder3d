/** &measure=1: how many people, what each part of a picture costs on this device, and a way to send it. */
import type { Stage } from '../../render/stage.ts'
import { choices } from '../shell/controls.ts'

export function measureBar(panel: HTMLElement, stage: Stage, gather: (count: number) => void) {
  let count = Number(new URLSearchParams(location.search).get('measure')) || 3
  if (![1, 3, 10].includes(count)) count = 3
  let life = 0, move = 0, every: number[] = [], shown = 0
  const row = choices(panel, [1, 3, 10].map((n) => ({ id: String(n), label: String(n) })), String(count), (id) => {
    // ten are built without folds, which the page only decides when it opens
    const query = new URLSearchParams(location.search)
    query.set('measure', id)
    query.set('view', 'life')
    if ((id === '10') !== (count === 10)) return void (location.search = String(query))
    count = Number(id)
    every = []
    gather(count)
  })
  const copy = document.createElement('button')
  copy.type = 'button'
  copy.textContent = 'Copiar'
  copy.addEventListener('click', () => void navigator.clipboard.writeText(text()))
  row.append(copy)
  const out = document.createElement('div')
  out.className = 'readout'
  panel.append(out)
  const quantile = (q: number) => [...every].sort((a, b) => a - b)[Math.floor(q * (every.length - 1))] ?? 0
  const ms = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const line = () => `vida ${ms(life)} | movimento ${ms(move)} | conta ${ms(stage.stats.frameMs)} | quadro ${ms(quantile(0.5))} a ${ms(quantile(0.95))} ms`
  const text = () => `${count} pessoas | ${line()} | ${stage.stats.triangles} triângulos | ${'isWebGPUBackend' in stage.renderer.backend ? 'WebGPU' : 'WebGL 2'} | ${canvasSize(stage)} | ${navigator.userAgent}`
  return {
    tick(cost: { life: number; move: number }, delta: number) {
      life = cost.life
      move = cost.move
      every.push(delta * 1000)
      if (every.length > 600) every.shift()
      if (++shown % 30 === 0) out.textContent = line()
    },
  }
}

const canvasSize = ({ renderer }: Stage) => `${renderer.domElement.width}x${renderer.domElement.height}`
