import { locale, say } from './language.ts'

/** `?measure=1`: what each part costs on this device, to be copied and sent. */
export function meter(names: Record<string, string>): { add(name: string, ms: number): void; remove(): void } | undefined {
  if (new URLSearchParams(location.search).get('measure') !== '1') return undefined
  const box = document.createElement('div'), text = document.createElement('pre'), copy = document.createElement('button'), seen: Record<string, number[]> = {}
  box.className = 'meter'
  copy.type = 'button'
  copy.textContent = say('Copiar')
  box.append(text, copy)
  document.querySelector('#stage')!.append(box)
  const show = () => {
    text.textContent = Object.entries(names).map(([name, label]) => {
      const list = [...(seen[name] ?? [])].sort((a, b) => a - b), at = (share: number) => list[Math.floor((list.length - 1) * share)]?.toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) ?? '-'
      return `${say(label).padEnd(10)} ${at(0.5).padStart(6)} ms  ${say('pior')} ${at(0.95).padStart(6)}`
    }).join('\n')
  }
  copy.addEventListener('click', async () => {
    await navigator.clipboard.writeText(`${text.textContent}\n${innerWidth}x${innerHeight} @${devicePixelRatio}`)
    copy.textContent = say('Copiado')
    setTimeout(() => (copy.textContent = say('Copiar')), 1500)
  })
  show()
  const timer = setInterval(show, 500)
  return {
    add(name, ms) {
      const list = (seen[name] ??= [])
      list.push(ms)
      if (list.length > 240) list.shift()
    },
    remove() {
      clearInterval(timer)
      box.remove()
    },
  }
}
