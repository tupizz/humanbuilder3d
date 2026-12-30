/** node tools/library/try/pages.ts <folder> : writes a project with one page for every piece of code in the public pages. setup.sh installs and builds it. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { program, snippets } from '../snippets.ts'

/** What the machines of GitHub run too: without a graphics card only these came to their end well within two minutes. Everything runs on a computer with one. CONTRIBUTING.md names them. */
const SOFT = [
  ['docs/api.md', 'createPerson({ seed: 7, sex'],
  ['docs/install.md', '// main.ts'],
  ['docs/install.md', "import { Canvas } from '@react-three/fiber'"],
  ['docs/troubleshooting.md', "const sun = new THREE.DirectionalLight('#fff', 3)"],
  ['docs/webgl-renderer.md', "import * as THREE from 'three/webgpu'"],
]
const to = resolve(process.argv[2]), write = (name: string, text: string) => writeFileSync(join(to, name), text)
mkdirSync(to, { recursive: true })
// no package has the people of a crowd: setup.sh is told where they are
const all = snippets().filter((s) => ['ts', 'tsx'].includes(s.lang) && (process.env.STREET || !program(s).includes('street.bin'))), input = all.map((s, i) => {
  // a component is only a program once somebody shows it
  const shown = s.lang === 'tsx' ? `\nimport { createRoot } from 'react-dom/client'\ncreateRoot(document.body.appendChild(Object.assign(document.createElement('div'), { style: 'height:100vh' }))).render(<Scene />)\nawait new Promise((ok) => setTimeout(ok, 1500))\n` : ''
  write(`${i}.${s.lang}`, program({ ...s, code: s.code + shown }))
  write(`${i}.html`, `<!doctype html><meta charset="utf-8"><style>body{margin:0}canvas{display:block;width:100%;height:100vh}</style>${s.lang === 'tsx' ? '' : '<canvas></canvas><input id="weight" type="range" min="50" max="90"><progress></progress>'}<script type="module" src="./${i}.${s.lang}"></script>\n`)
  return `${i}.html`
})
write('list.json', JSON.stringify(all.map(({ page, line }) => `${page}:${line}`)))
write('soft.json', JSON.stringify(SOFT.map(([page, start]) => {
  const one = all.find((s) => s.page === page && s.code.startsWith(start))
  if (!one) throw new Error(`${page} has no code that starts with ${start}: choose another for the machines without a graphics card`)
  return `${page}:${one.line}`
})))
write('package.json', JSON.stringify({ name: 'snippets', private: true, type: 'module', dependencies: { '@react-three/fiber': '^9.8.2', humanbuilder3d: 'file:../pack/humanbuilder3d.tgz', react: '^19.3.1', 'react-dom': '^19.3.1', three: '^0.188.0' }, devDependencies: { '@types/react': '^19.3.4', '@types/react-dom': '^19.3.0', '@types/three': '^0.188.0', '@vitejs/plugin-react': '^6.4.0', typescript: '^7.1.2', vite: '^8.4.6' } }))
write('tsconfig.json', JSON.stringify({ compilerOptions: { target: 'ES2023', module: 'ESNext', moduleResolution: 'bundler', jsx: 'react-jsx', strict: true, noEmit: true, skipLibCheck: true, types: [], lib: ['ES2023', 'DOM', 'DOM.Iterable'] }, include: ['*.ts', '*.tsx'] }))
write('vite.config.js', `import react from '@vitejs/plugin-react'\nexport default { plugins: [react()], build: { target: 'es2022', rollupOptions: { input: ${JSON.stringify(input)} } } }\n`)
