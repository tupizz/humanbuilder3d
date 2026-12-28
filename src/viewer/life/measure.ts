/** &measure=1: how many people, what each part of a picture costs on this device, and a way to send it. */
import type { Stage } from '../../render/stage.ts'
import { choices } from '../shell/controls.ts'
import { locale, say } from '../shell/language.ts'

export function measureBar(panel: HTMLElement, stage: Stage, gather: (count: number) => void) {
  let count = Number(new URLSearchParams(location.search).get('measure')) || 3
  if (![1, 3, 10].includes(count)) count = 3
  let life = 0, move = 0, every: number[] = [], shown = 0
  const row = choices(panel, [1, 3, 10].map((n) => ({ id: String(n), label: String(n) })), String(count), (id) => {
    count = Number(id)
    every = []
    gather(count)
  })
  const copy = document.createElement('button')
  copy.type = 'button'
  copy.textContent = say('Copiar')
  copy.addEventListener('click', () => void navigator.clipboard.writeText(text()))
  row.append(copy)
  const out = document.createElement('div')
  out.className = 'readout'
  panel.append(out)
  const quantile = (q: number) => [...every].sort((a, b) => a - b)[Math.floor(q * (every.length - 1))] ?? 0
  const ms = (v: number) => v.toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const line = () => `${say('vida')} ${ms(life)} | ${say('movimento')} ${ms(move)} | ${say('conta')} ${ms(stage.stats.frameMs)} | ${say('quadro')} ${ms(quantile(0.5))} ${say('a')} ${ms(quantile(0.95))} ms`
  const text = () => `${count} ${say('pessoas')} | ${line()} | ${stage.stats.triangles} ${say('triângulos')} | ${'isWebGPUBackend' in stage.renderer.backend ? 'WebGPU' : 'WebGL 2'} | ${canvasSize(stage)} | ${navigator.userAgent}`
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
