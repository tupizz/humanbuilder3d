import { createCharacter, fromLink, readCharacter, type Character } from '../index.ts'
import type { Progress, Studio } from '../three/index.ts'
import { controls } from './controls.ts'
import { catalog, historyOf, parts, randomize, type Part } from './edit.ts'
import { buttons, element, icon, translateButtons } from './elements.ts'
import { files } from './files.ts'
import { nameField } from './name.ts'
import type { preview } from './preview.ts'
import { style } from './style.ts'
import { words, type Language } from './words.ts'

export type { Part, Language }

export interface BuilderOptions {
  /** A character, JSON file or link. The initial character takes no undo step. */
  character?: Character | string
  /** Called for every edit, including each step of a drag, undo, redo and open. */
  onChange?(character: Character): void
  language?: Language
  /** Only the listed tabs are shown, in this order. */
  parts?: readonly Part[]
  initialPart?: Part
  /** Optional loading artwork from the host page. It stays in the light DOM, over the preview only. */
  loading?: HTMLElement
  /** Progress of the initial preview, from 0 to 1 across files, model, materials and upload. */
  onProgress?(progress: Progress): void
  /** Handle a failed initial preview in the host's loading element. */
  onLoadError?(error: unknown): void
  /** The person stays still until the host finishes revealing the studio. */
  onReady?(studio: Studio): void | Promise<void>
  /** Key for the explicit save and open actions on this device. */
  storageKey?: string
  forceWebGL?: boolean
}
export interface Builder {
  /** A copy. Pass it to open to apply any changes you make. */
  readonly character: Character
  /** Change labels in place, keeping the history, current tab and preview. */
  language: Language
  /** Shows file and link errors as text, returns false and keeps the last valid character. */
  open(character: Character | string): boolean
  dispose(): void
}

/** Mount in an element with a width and height. Removing the builder leaves the element and its other children alone. */
export function createBuilder(element: HTMLElement, options: BuilderOptions = {}): Builder {
  let mounted: Builder | undefined = mount(element, options)
  let last: Character | undefined, language = mounted.language
  return {
    get character() { return mounted?.character ?? structuredClone(last!) },
    get language() { return mounted?.language ?? language },
    set language(next) { if (mounted) mounted.language = next },
    open: (next) => mounted?.open(next) ?? false,
    dispose() {
      if (!mounted) return
      last = mounted.character
      language = mounted.language
      mounted.dispose()
      mounted = undefined
    },
  }
}

function read(value: Character | string): Character {
  if (typeof value === 'string') {
    const text = value.trimStart()
    if (!text.startsWith('{') && /(?:^|[?&])(?:character|s)=/.test(text)) return fromLink(text)
  }
  return readCharacter(value)
}

function mount(parent: HTMLElement, options: BuilderOptions): Builder {
  let language = options.language ?? 'en', translate = words(language)
  const say = (key: string) => translate(key)
  const button = buttons(say)
  const available = [...new Set(options.parts ?? parts)]
  if (!available.length || available.some((key) => !parts.includes(key))) throw new RangeError(`Choose one or more parts from ${parts.join(', ')}.`)
  let part = options.initialPart && available.includes(options.initialPart) ? options.initialPart : available[0]
  let initial: Character | undefined, invalid: unknown
  if (options.character !== undefined) {
    try { initial = read(options.character) } catch (why) { invalid = why }
  }
  const edits = historyOf(initial ?? createCharacter({ person: { seed: 7 } }))
  const current = () => edits.current
  const host = element('div')
  const shadow = host.attachShadow({ mode: 'open' })
  const root = element('div', 'builder'), header = element('div', 'bar'), stage = element('div', 'stage')
  root.lang = language === 'en' ? 'en' : 'pt-BR'
  root.dir = 'ltr'
  root.tabIndex = -1
  const focus = () => root.focus({ preventScroll: true })
  const canvas = element('canvas')
  canvas.setAttribute('aria-label', say('3D preview'))
  canvas.setAttribute('role', 'img')
  canvas.onpointerdown = focus
  canvas.setAttribute('aria-busy', 'true')
  const loading = element('div', 'loading', say('Loading'))
  loading.setAttribute('role', 'status')
  stage.append(canvas, loading)
  if (options.loading) {
    loading.hidden = true
    stage.append(element('slot'))
    host.append(options.loading)
  }
  const sheet = element('div', 'sheet'), editor = element('div', 'editor'), tabs = element('div', 'tabs')
  const heading = element('div', 'heading'), title = element('h2'), panel = element('div', 'panel')
  const called = nameField(header), name = called.field
  name.placeholder = say('Name')
  name.setAttribute('aria-label', say('Name'))
  const rename = () => {
    name.value = current().name ?? ''
    called.fit()
  }
  const undo = button('Undo', () => step(false), 'undo', false)
  const redo = button('Redo', () => step(true), 'redo', false)
  const all = button('Randomize all', () => set(view?.roll() ?? randomize(current(), available)), 'dice', false)
  const roll = button('Randomize', () => set(randomize(current(), [part])), 'random')
  heading.append(title, roll)
  editor.append(tabs, heading, panel)
  sheet.append(editor)
  root.append(header, stage, sheet)
  const actions = files(root, editor, { current, say, open, key: options.storageKey ?? 'humanbuilder3d:character' })
  const label = element('label', 'identity')
  label.append(icon('edit'), name)
  header.append(label, undo, redo, all, actions.trigger)
  shadow.append(element('style', '', style), root)
  parent.append(host)
  rename()

  let view: ReturnType<typeof preview> | undefined, disposed = false
  const unlock = () => { header.inert = sheet.inert = false }
  function failed(why: unknown) {
    if (disposed) return
    if (options.loading?.isConnected && options.onLoadError) {
      options.onLoadError(why)
      return
    }
    unlock()
    loading.hidden = false
    options.loading?.remove()
    loading.replaceChildren(button('Try again', () => {
      view?.dispose()
      view = undefined
      actions.close()
      loading.textContent = say('Loading')
      void start().catch(failed)
    }))
    actions.error(why)
  }
  async function start() {
    header.inert = sheet.inert = !!options.onReady && !!options.loading?.isConnected
    const { preview } = await import('./preview.ts')
    if (disposed) return
    view = preview(canvas, current(), part, {
      parts: available, forceWebGL: options.forceWebGL,
      onProgress: options.onProgress,
      onReady: options.onReady && (async (studio) => { await options.onReady!(studio); unlock() }),
    }, failed)
  }
  void start().catch(failed)
  const panelEditor = { current, say, set, end }
  let fields: ReturnType<typeof controls>
  function select(next: Part) {
    end()
    if (part !== next) options.loading?.remove()
    part = next
    for (const [i, tab] of [...tabs.children].entries()) tab.setAttribute('aria-pressed', String(available[i] === part))
    title.textContent = say(part)
    panel.replaceChildren()
    panel.scrollTop = 0
    fields = controls(panel, part, panelEditor)
    view?.focus(part)
  }
  for (const key of available) tabs.append(button(key, () => select(key), key))
  tabs.hidden = available.length === 1
  select(part)
  if (invalid) actions.error(invalid)

  function end() {
    edits.end()
    historyButtons()
  }
  function historyButtons() {
    const active = shadow.activeElement
    undo.disabled = !edits.canUndo
    redo.disabled = !edits.canRedo
    if ((active === undo && undo.disabled) || (active === redo && redo.disabled)) focus()
  }
  function publish(before: Character, group?: string) {
    const next = current()
    if (before === next) return
    if (group !== 'name') rename()
    if (group) fields.update()
    else fields.refresh()
    historyButtons()
    options.loading?.remove()
    view?.change(before, next)
    options.onChange?.(structuredClone(next))
  }
  function set(next: Character, group?: string) {
    const before = current()
    try { edits.set(next, group) } catch (why) { actions.error(why); return false }
    publish(before, group)
    return true
  }
  function open(value: Character | string) {
    let next: Character
    try { next = read(value) } catch (why) { actions.error(why); return false }
    actions.close()
    return set(next)
  }
  function step(forward: boolean) {
    const before = current()
    if (forward) edits.redo()
    else edits.undo()
    publish(before)
  }
  name.oninput = () => {
    // a name is one line, however it was pasted
    if (/[\r\n]/.test(name.value)) name.value = name.value.replace(/\s*[\r\n]+\s*/g, ' ')
    if ([...name.value].length > catalog.nameLength) name.value = [...name.value].slice(0, catalog.nameLength).join('')
    if (!set({ ...current(), name: name.value.trim() ? name.value : undefined }, 'name')) name.value = current().name ?? ''
    called.fit()
  }
  name.onblur = () => { end(); rename() }
  root.onkeydown = (event) => {
    if (event.key === 'Escape') { actions.close(); return }
    if (event.target === name && event.key === 'Enter' && !event.isComposing) {
      event.preventDefault()
      name.blur()
    }
    if (event.defaultPrevented || event.isComposing || !(event.metaKey || event.ctrlKey) || event.altKey) return
    const key = event.key.toLowerCase()
    if (key !== 'z' && key !== 'y') return
    event.preventDefault()
    event.stopPropagation()
    actions.close()
    step(key === 'y' || event.shiftKey)
  }
  return {
    get character() { return structuredClone(current()) },
    get language() { return language },
    set language(next) {
      if (language === next) return
      language = next
      translate = words(language)
      root.lang = language === 'en' ? 'en' : 'pt-BR'
      canvas.setAttribute('aria-label', say('3D preview'))
      if (!loading.firstElementChild) loading.textContent = say('Loading')
      name.placeholder = say('Name')
      name.setAttribute('aria-label', say('Name'))
      title.textContent = say(part)
      translateButtons(root, say)
      actions.translate()
      called.fit()
      fields.refresh()
    },
    open,
    dispose() { disposed = true; called.dispose(); actions.dispose(); view?.dispose(); host.remove() },
  }
}
