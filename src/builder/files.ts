import { toLink, writeCharacter, type Character } from '../index.ts'
import { buttons, element, type Icon } from './elements.ts'

const program = (link: string) => `import { createStudio, fromLink, People } from 'humanbuilder3d/three'

const canvas = document.querySelector('canvas')
if (!canvas) throw new Error('Add a canvas to the page.')
const studio = await createStudio(canvas)
const people = await People.create({ renderer: studio.renderer, camera: studio.camera })
studio.scene.add(people.object)
studio.onFrame((ms) => people.update(ms))
const person = await people.add(fromLink('${link}'))
`

interface Options {
  key: string
  current(): Character
  say(name: string): string
  open(value: Character | string): boolean
}

/** Files and feedback use the controls' space. Nothing covers the preview. */
export function files(root: HTMLElement, editor: HTMLElement, { key, current, say, open }: Options) {
  const button = buttons(say)
  const sheet = element('div', 'files'), body = element('div', 'options'), status = element('div', 'status')
  const input = element('input')
  input.type = 'file'
  input.accept = '.json,application/json'
  input.hidden = sheet.hidden = status.hidden = true
  status.setAttribute('role', 'status')
  let timer: number | undefined, reader: FileReader | undefined, gone = false
  const focused = () => (root.getRootNode() as ShadowRoot).activeElement
  const close = () => {
    const inside = focused()
    sheet.hidden = true
    editor.hidden = false
    trigger.setAttribute('aria-expanded', 'false')
    if (inside) trigger.focus({ preventScroll: true })
    body.replaceChildren()
  }
  const cancel = button('Close', close, 'close', false)
  const show = (...nodes: HTMLElement[]) => {
    const inside = focused()
    body.replaceChildren(...nodes)
    sheet.hidden = false
    editor.hidden = true
    trigger.setAttribute('aria-expanded', 'true')
    if (inside) cancel.focus({ preventScroll: true })
  }
  const error = (why: unknown) => {
    if (gone) return
    const message = element('div', 'message', why instanceof Error ? why.message : String(why))
    message.setAttribute('role', 'alert')
    message.tabIndex = 0
    show(message)
  }
  const tell = (key: string) => {
    if (gone) return
    status.dataset.word = key
    status.textContent = say(key)
    status.hidden = false
    clearTimeout(timer)
    timer = window.setTimeout(() => { status.hidden = true }, 2200)
  }
  function read(file?: File) {
    if (!file) return
    reader?.abort()
    const next = reader = new FileReader()
    next.onerror = () => error(next.error)
    next.onload = () => { if (!gone && open(String(next.result)) && !sheet.hidden) close() }
    // Bound the read itself. Even an all-Unicode file this long exceeds the character reader's limit.
    next.readAsText(file.slice(0, 65536))
  }
  input.onchange = () => { read(input.files?.[0]); input.value = '' }
  root.ondragover = (e) => {
    if (!e.dataTransfer?.types.includes('Files')) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    root.classList.add('drop')
  }
  root.ondragleave = (e) => { if (!root.contains(e.relatedTarget as Node | null)) root.classList.remove('drop') }
  root.ondrop = (e) => {
    if (!e.dataTransfer?.types.includes('Files')) return
    e.preventDefault()
    root.classList.remove('drop')
    read(e.dataTransfer.files[0])
  }
  function save() {
    const a = element('a')
    a.href = 'data:application/json;charset=utf-8,' + encodeURIComponent(writeCharacter(current()))
    a.download = 'character.json'
    a.click()
    tell('Saved')
  }
  function device(write: boolean) {
    try {
      if (write) {
        localStorage.setItem(key, writeCharacter(current()))
        tell('Saved')
      } else {
        const text = localStorage.getItem(key)
        if (text === null) error(say('No saved character'))
        else open(text)
      }
    } catch { error(say('Storage unavailable')) }
  }
  async function copy(code: boolean) {
    const link = toLink(current())
    const text = code ? program(link) : new URL('?' + link, location.href).href
    try {
      await navigator.clipboard.writeText(text)
      tell(code ? 'Code copied' : 'Link copied')
    } catch {
      if (gone) return
      const manual = element('textarea')
      manual.readOnly = true
      manual.value = text
      manual.dataset.word = code ? 'Copy code' : 'Copy link'
      manual.setAttribute('aria-label', say(manual.dataset.word))
      show(manual)
      manual.select()
    }
  }
  const option = (key: string, icon: Icon, act: () => void) => button(key, () => {
    close()
    try { act() } catch (why) { error(why) }
  }, icon)
  const trigger = button('File', () => {
    if (!sheet.hidden) return close()
    show(option('Save file', 'save', save), option('Open file', 'open', () => input.click()),
      option('Save on device', 'device', () => device(true)), option('Open from device', 'file', () => device(false)),
      option('Copy link', 'link', () => void copy(false)), option('Copy code', 'code', () => void copy(true)))
  }, 'file')
  trigger.className = 'file'
  trigger.setAttribute('aria-expanded', 'false')
  const title = element('div', 'heading')
  const heading = element('h2', '', say('File'))
  title.append(heading, cancel)
  sheet.append(title, body)
  editor.after(sheet, input)
  editor.querySelector('.heading')!.append(status)
  return {
    trigger, error, close: () => { if (!sheet.hidden) close() },
    translate() {
      heading.textContent = say('File')
      if (status.dataset.word) status.textContent = say(status.dataset.word)
      const manual = body.querySelector('textarea')
      if (manual) manual.setAttribute('aria-label', say(manual.dataset.word!))
    },
    dispose() { gone = true; clearTimeout(timer); reader?.abort() },
  }
}
