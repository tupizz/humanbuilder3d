/** The start: a person, what makes them, and how to have them. Everything but the scene is here before any script runs. */
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { createPerson, weigh, weightLimits } from '../../src/index.ts'
import { INSTALL, REPO } from '../address.ts'
import { program } from '../code.ts'
import { box, shell, type Lang } from '../layout.ts'
import { paint } from '../paint.ts'
import { FIRST } from './first.ts'

const media = (name: string) => existsSync(join(import.meta.dirname, '../media', name))
/** Where the person of the picture stands in it: written by site/media.ts together with the picture. */
interface Figure { width: number; height: number; top: number; feet: number; bones: string }
const figure = () => JSON.parse(readFileSync(join(import.meta.dirname, 'figure.json'), 'utf8')) as Figure

const WORDS = {
  en: {
    title: 'humanbuilder3d: 3D people for three.js', h1: '3D people for three.js', about: 'Set height, weight, age, face and hair in TypeScript. Somebody stands there, walks, looks around and blinks.',
    another: 'Another person', walk: 'Walk', stand: 'Stand', height: 'Height', weight: 'Weight', age: 'Age', years: 'years', code: 'The code of this person', copy: 'Copy', more: 'Change everything in the demo',
    making: 'Making a person', ready: 'The person is ready', failed: 'The 3D person did not load.', again: 'Try again', install: 'Install', start: 'Start in five minutes', does: 'What changes',
    numbers: 'Measured', limits: 'Limits', license: 'License',
  },
  pt: {
    title: 'humanbuilder3d: pessoas 3D para three.js', h1: 'Pessoas 3D para three.js', about: 'Você diz altura, peso, idade, rosto e cabelo em TypeScript. A pessoa fica em pé, anda, olha em volta e pisca.',
    another: 'Outra pessoa', walk: 'Andar', stand: 'Em pé', height: 'Altura', weight: 'Peso', age: 'Idade', years: 'anos', code: 'O código desta pessoa', copy: 'Copiar', more: 'Mudar tudo na demo',
    making: 'Fazendo uma pessoa', ready: 'A pessoa está pronta', failed: 'A pessoa 3D não carregou.', again: 'Tentar de novo', install: 'Instalar', start: 'Começar em cinco minutos', does: 'O que muda',
    numbers: 'Medido', limits: 'Limites', license: 'Licença',
  },
} satisfies Record<Lang, Record<string, string>>

const slider = (id: string, label: string, min: number, max: number, step: number, value: number, shown: string) => `<label class="row"><span>${label}</span><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${value}" aria-valuetext="${shown}" /><output for="${id}">${shown}</output></label>`

export function homePage(lang: Lang): string {
  const w = WORDS[lang], person = createPerson(FIRST), f = figure(), number = (v: number, digits: number) => v.toLocaleString(lang === 'pt' ? 'pt-BR' : 'en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
  const [light, heavy] = weightLimits(person), tall = (y: number) => f.feet - ((f.feet - f.top) * y) / person.height
  const ticks = Array.from({ length: Math.floor(person.height * 10) + 1 }, (_, i) => i / 10)
  const ruler = ticks.map((y, i) => `<path d="M0 ${tall(y).toFixed(1)}h${i % 5 ? 10 : 22}"/>${i % 5 || !i ? '' : `<text x="30" y="${(tall(y) + 5).toFixed(1)}">${number(y, 1)} m</text>`}`).join('')
  return shell({
    lang, kind: 'home', title: w.title, about: w.about, other: lang === 'en' ? '/pt' : '/',
    head: `<link rel="preload" as="image" href="/site/media/first.webp" fetchpriority="high" />
    <link rel="stylesheet" href="/site/home/home.css" />
    <script>
      // links from before the site had pages name a person or a tab
      if (/[?&](s|view|do|focus|pose)=/.test(location.search)) location.replace('/demo' + location.search)
      document.documentElement.classList.add('making')
    </script>
    <script type="module" src="/site/home/home.ts"></script>`,
    body: `
    <main id="main">
      <section class="hero" style="--top:${(f.top / f.height).toFixed(4)};--feet:${(f.feet / f.height).toFixed(4)};--shape:${f.width}/${f.height}">
        <div class="stage">
          <div class="figure" aria-hidden="true">
            <svg class="bones" viewBox="0 0 ${f.width} ${f.height}"><path d="${f.bones}"/></svg>
            <div class="clip"><img src="/site/media/first.webp" alt="" width="${f.width}" height="${f.height}" /></div>
            <svg class="ruler" viewBox="0 0 ${f.width} ${f.height}"><g transform="translate(${Math.round(f.width * 0.84)} 0)">${ruler}</g></svg>
            <i class="line"></i>
          </div>
          <canvas aria-label="${w.h1}" role="img"></canvas>
        </div>
        <div class="words"><h1>${w.h1}</h1><p>${w.about}</p></div>
        <p class="said" role="status" data-making="${w.making}" data-ready="${w.ready}"></p>
        <p class="failed" hidden><span>${w.failed}</span> <span class="why"></span> <button type="button">${w.again}</button></p>
        <div class="panel">
          <div class="acts"><button id="walk" type="button" aria-pressed="false" data-on="${w.stand}" data-off="${w.walk}">${w.walk}</button><button id="another" type="button">${w.another}</button></div>
          ${slider('height', w.height, 1.4, 1.92, 0.01, person.height, `${number(person.height, 2)} m`)}
          ${slider('weight', w.weight, Math.ceil(light), Math.floor(heavy), 1, Math.round(weigh(person)), `${number(weigh(person), 0)} kg`)}
          ${slider('age', w.age, 18, 90, 1, person.age, `${person.age} ${w.years}`)}
        </div>
        <div class="made"><h2>${w.code}</h2>${box(paint(program(person, FIRST), 'ts'), w.copy, ' id="made"')}<a href="/demo${lang === 'pt' ? '?lang=pt' : ''}">${w.more}</a></div>
      </section>
      <section class="get"><h2>${w.install}</h2>${box(paint(INSTALL, 'sh'), w.copy)}<a href="${lang === 'pt' ? '/pt/docs' : '/docs'}">${w.start}</a></section>
      ${media('bodies.webp') ? '<!--does-->' : ''}
    </main>`,
  })
}
void REPO
