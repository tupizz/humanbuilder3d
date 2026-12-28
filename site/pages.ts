/** Every page of the documentation: its address, its file in the repository and its name in the list. */
import type { Lang } from './layout.ts'

export interface Doc { path: string; file: string; name: string; pt?: { file: string; name: string } }
export const DOCS: { group: string; pt: string; pages: Doc[] }[] = [
  { group: 'Begin', pt: 'Começo', pages: [
    { path: '/docs', file: 'docs/guide/start.md', name: 'Start in five minutes', pt: { file: 'docs/guide/pt/start.md', name: 'Começar em cinco minutos' } },
    { path: '/docs/install', file: 'docs/install.md', name: 'Install', pt: { file: 'docs/pt/install.md', name: 'Instalar' } },
  ] },
  { group: 'People', pt: 'Pessoas', pages: [
    { path: '/docs/people', file: 'docs/guide/people.md', name: 'Create people' },
    { path: '/docs/face', file: 'docs/guide/face.md', name: 'Face, skin, hair and clothes' },
    { path: '/docs/movement', file: 'docs/guide/movement.md', name: 'Movement' },
    { path: '/docs/life', file: 'docs/guide/life.md', name: 'Life and gaze' },
  ] },
  { group: 'Scene', pt: 'Cena', pages: [
    { path: '/docs/light', file: 'docs/guide/light.md', name: 'Light and shadow' },
    { path: '/docs/many', file: 'docs/guide/many.md', name: 'Several people' },
    { path: '/docs/webgl-renderer', file: 'docs/webgl-renderer.md', name: 'With a WebGLRenderer' },
    { path: '/docs/serving-files', file: 'docs/serving-files.md', name: 'Serve the files' },
    { path: '/docs/troubleshooting', file: 'docs/troubleshooting.md', name: 'Common problems' },
  ] },
  { group: 'Reference', pt: 'Referência', pages: [
    { path: '/docs/parameters', file: 'docs/parameters.md', name: 'Options of a person' },
    { path: '/docs/api', file: 'docs/api.md', name: 'Classes and functions' },
  ] },
]
export const docs = DOCS.flatMap((g) => g.pages)
/** Address of a documentation page in a language; what is not translated yet stays in English. */
export const addressOf = (doc: Doc, lang: Lang) => (lang === 'pt' && doc.pt ? `/pt${doc.path}` : doc.path)
export const EXAMPLES = ['vite', 'own-lights', 'react-three-fiber', 'next', 'html'] as const
