/** The copy buttons, on every page that shows code. */
document.documentElement.classList.add('live')
const portuguese = () => document.documentElement.lang === 'pt-BR'

/** Copies and says so on the button that was pressed. */
export async function copy(text: string, button: HTMLElement): Promise<void> {
  const name = (button.dataset.name ??= button.textContent!)
  const done = await navigator.clipboard.writeText(text).then(() => true, () => false)
  button.textContent = done ? (portuguese() ? 'Copiado' : 'Copied') : portuguese() ? 'Selecione e copie' : 'Select and copy'
  clearTimeout(Number(button.dataset.back))
  button.dataset.back = String(window.setTimeout(() => (button.textContent = name), 1600))
}
document.addEventListener('click', ({ target }) => {
  const button = (target as Element).closest?.<HTMLElement>('.copy')
  if (button) void copy(button.parentElement!.querySelector('code')!.textContent!.replace(/\n$/, ''), button)
})
