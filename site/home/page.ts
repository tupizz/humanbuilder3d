/** The start: a person, what makes them, and how to have them. Everything but the scene is here before any script runs. */
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { createPerson, describe, weigh, weightLimits } from '../../src/index.ts'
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
    title: 'humanbuilder3d: 3D people for three.js', h1: '3D people for three.js', about: 'Set height, weight, age, face and hair. Each person walks, looks around and blinks.',
    another: 'Another person', walk: 'Walk', stand: 'Stand', height: 'Height', weight: 'Weight', age: 'Age', years: 'years', code: 'The code of this person', copy: 'Copy', more: 'Change everything in the demo',
    making: 'Making a person', ready: 'The person is ready', failed: 'The 3D person did not load.', again: 'Try again', install: 'Install', start: 'Start in five minutes', does: 'What changes',
    numbers: 'Measured', limits: 'Limits', license: 'License',
  },
  pt: {
    title: 'humanbuilder3d: pessoas 3D para three.js', h1: 'Pessoas 3D para three.js', about: 'Você diz altura, peso, idade, rosto e cabelo. Cada pessoa anda, olha em volta e pisca.',
    another: 'Outra pessoa', walk: 'Andar', stand: 'Em pé', height: 'Altura', weight: 'Peso', age: 'Idade', years: 'anos', code: 'O código desta pessoa', copy: 'Copiar', more: 'Mudar tudo na demo',
    making: 'Fazendo uma pessoa', ready: 'A pessoa está pronta', failed: 'A pessoa 3D não carregou.', again: 'Tentar de novo', install: 'Instalar', start: 'Começar em cinco minutos', does: 'O que muda',
    numbers: 'Medido', limits: 'Limites', license: 'Licença',
  },
} satisfies Record<Lang, Record<string, string>>

/** What a person can be, in pictures of people made by the library. A picture that is not there yet leaves its part out. */
interface Show { id: string; to: string; files: string[]; en: [title: string, text: string]; pt: [title: string, text: string]; film?: [number, number] }
/** counted when the site is built, so the text follows the library */
const DONE = describe().finishedStyles.length
const HAIR = ['long', 'crop', 'sidepart', 'quiff', 'curlytop', 'pixie', 'curlycrop', 'afro', 'bob', 'cornrows']
const SHOWS: Show[] = [
  { id: 'walk', to: '/docs/movement', files: ['walk.mp4', 'walk.webp'], film: [960, 720], en: ['Walk', 'To a place or in a direction, at their own pace or yours. No clip is played: each step is worked out for that body.'], pt: ['Andar', 'Até um lugar ou numa direção, no passo da pessoa ou no seu. Não há animação gravada: cada passo é calculado para aquele corpo.'] },
  { id: 'age', to: '/docs/people', files: [22, 45, 75].map((a) => `age-${a}.webp`), en: ['Age', 'The same woman at 22, 45 and 75. Skin, hair and face change with the years.'], pt: ['Idade', 'A mesma mulher aos 22, 45 e 75 anos. Pele, cabelo e rosto mudam com o tempo.'] },
  { id: 'body', to: '/docs/people', files: ['bodies.webp'], en: ['Body', '1.40 to 2.08 m, 18 to 90 years. Weight becomes fat and muscle in the places where people of that sex and age carry them.'], pt: ['Corpo', 'De 1,40 a 2,08 m, de 18 a 90 anos. O peso vira gordura e músculo nos lugares em que pessoas daquele sexo e daquela idade os têm.'] },
  { id: 'face', to: '/docs/face', files: [1, 2, 3, 4].map((n) => `face-${n}.webp`), en: ['Face', 'The seed draws a face. You can say the age, the skin and where the ancestors lived.'], pt: ['Rosto', 'A semente sorteia um rosto. Você pode dizer a idade, a pele e de onde vieram os antepassados.'] },
  { id: 'hair', to: '/docs/face', files: HAIR.map((h) => `hair-${h}.webp`), en: ['Hair', `35 cuts, straight to coily. These ten are among the ${DONE} that are finished; the others work and still look rough.`], pt: ['Cabelo', `35 cortes, do liso ao crespo. Estes dez estão entre os ${DONE} prontos; os outros funcionam, mas ainda têm defeitos à vista.`] },
  { id: 'skin', to: '/docs/face', files: [1, 2, 3, 4, 5].map((n) => `skin-${n}.webp`), en: ['Skin', 'From very light to very dark, with blood, tan and freckles of their own.'], pt: ['Pele', 'Da mais clara à mais escura, com vermelhidão, sol e sardas à parte.'] },
  { id: 'clothes', to: '/docs/face', files: ['clothes.webp'], en: ['Clothes', 'A shirt and trousers that fold with the body, in the colors you give.'], pt: ['Roupa', 'Camisa e calça que dobram com o corpo, nas cores que você der.'] },
  { id: 'look', to: '/docs/life', files: ['look.mp4', 'look.webp'], film: [720, 720], en: ['Look and blink', 'Eyes and head follow a point, an object or another person. Left alone, people look around and blink.'], pt: ['Olhar e piscar', 'Olhos e cabeça seguem um ponto, um objeto ou outra pessoa. Sem ordem nenhuma, a pessoa olha em volta e pisca.'] },
]
const show = ({ id, to, files, film, ...told }: Show, lang: Lang) => {
  const [title, text] = told[lang], image = (file: string, w: number, h: number) => `<img src="/site/media/${file}" alt="${title}${files.length > 2 && !film ? ` ${file.replace(/^\w+-|\.webp/g, '')}` : ''}" width="${w}" height="${h}" loading="lazy" />`
  const seen = film ? `<video src="/site/media/${files[0]}" poster="/site/media/${files[1]}" width="${film[0]}" height="${film[1]}" muted loop playsinline preload="none" aria-label="${title}"></video>` : files.length > 1 ? `<div class="heads" tabindex="0">${files.map((f) => image(f, 480, 600)).join('')}</div>` : image(files[0], 1440, 720)
  return `<section class="show ${id}">${seen}<div><h2>${title}</h2><p>${text}</p><a href="${to}">${lang === 'pt' ? 'Como fazer' : 'How to'}</a></div></section>`
}
const NUMBERS: [value: Record<Lang, string>, en: string, pt: string][] = [
  [{ en: '5.8 ms', pt: '5,8 ms' }, 'to draw one frame with two people at 1400 x 1600 pixels. Median of 240 frames in Chrome with WebGPU, on a Mac with an M5 Max.', 'para desenhar um quadro com duas pessoas em 1400 x 1600 pixels. Mediana de 240 quadros no Chrome com WebGPU, num Mac com M5 Max.'],
]
const LIMITS: Record<Lang, string[]> = {
  en: ['Adults only, from 18 to 90.', 'The renderer must be a <code>WebGPURenderer</code>. It also runs in browsers that only have WebGL 2.', 'Nothing has been measured on a phone yet.', 'Carrying things and crowds are planned, not made.'],
  pt: ['Só adultos, de 18 a 90 anos.', 'O renderizador precisa ser um <code>WebGPURenderer</code>. Ele também roda em navegadores que só têm WebGL 2.', 'Nada foi medido em celular ainda.', 'Carregar objetos e multidões estão planejados, não feitos.'],
}
const LICENSE: Record<Lang, string> = {
  en: `<p>Our code is under the <a href="${REPO}/blob/main/LICENSE">MIT License</a>. The shape of the body is learned from MHR (Meta) and the shape of the head from GNM Head (Google), both under Apache 2.0. No generated person copies a real one.</p><p>In your product, put the files <code>LICENSE</code> and <code>THIRD_PARTY_NOTICES.txt</code> of the package where people can find them, for example behind a link called Licenses.</p><p>Some movement data comes from the CMU motion capture database. You may use it in a product you sell, but you may not sell the data itself, even converted.</p><p><a href="/licenses">All licenses and credits</a></p>`,
  pt: `<p>O nosso código está sob a <a href="${REPO}/blob/main/LICENSE">licença MIT</a>. A forma do corpo foi aprendida do MHR (Meta) e a da cabeça, do GNM Head (Google), os dois sob Apache 2.0. Nenhuma pessoa gerada copia uma pessoa real.</p><p>No seu produto, ponha os arquivos <code>LICENSE</code> e <code>THIRD_PARTY_NOTICES.txt</code> do pacote onde as pessoas possam achá-los, por exemplo atrás de um link chamado Licenças.</p><p>Parte dos dados de movimento vem do banco de captura da CMU. Você pode usá-los num produto que vende, mas não pode vender os dados em si, nem convertidos.</p><p><a href="/licenses">Todas as licenças e créditos</a></p>`,
}

const slider = (id: string, label: string, min: number, max: number, step: number, value: number, shown: string) => `<label class="row"><span>${label}</span><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${value}" aria-valuetext="${shown}" /><output for="${id}">${shown}</output></label>`

export function homePage(lang: Lang): string {
  const w = WORDS[lang], person = createPerson(FIRST), f = figure(), number = (v: number, digits: number) => v.toLocaleString(lang === 'pt' ? 'pt-BR' : 'en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
  const [light, heavy] = weightLimits(person), tall = (y: number) => f.feet - ((f.feet - f.top) * y) / person.height
  const ticks = Array.from({ length: Math.floor(person.height * 10) + 1 }, (_, i) => i / 10)
  const ruler = ticks.map((y, i) => `<path d="M0 ${tall(y).toFixed(1)}h${i % 5 ? -10 : -22}"/>${i % 5 || !i ? '' : `<text x="-30" text-anchor="end" y="${(tall(y) + 5).toFixed(1)}">${number(y, 1)} m</text>`}`).join('')
  return shell({
    lang, kind: 'home', title: w.title, about: w.about, other: lang === 'en' ? '/pt' : '/',
    head: `<link rel="preload" as="image" href="/site/media/first.webp" fetchpriority="high" />
    <link rel="stylesheet" href="/site/home/making.css" />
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
            <img class="shade" src="/site/media/first.webp" alt="" />
            <svg class="bones" viewBox="0 0 ${f.width} ${f.height}"><path d="${f.bones}"/></svg>
            <div class="clip"><img src="/site/media/first.webp" alt="" width="${f.width}" height="${f.height}" /></div>
            <svg class="ruler" viewBox="0 0 ${f.width} ${f.height}"><g transform="translate(${Math.round(f.width * 0.22)} 0)">${ruler}</g></svg>
            <i class="line"></i>
          </div>
          <canvas aria-label="${w.h1}" role="img"></canvas>
        </div>
        <div class="words"><h1>${w.h1}</h1><p>${w.about}</p></div>
        <p class="said" role="status" data-making="${w.making}" data-ready="${w.ready}"></p>
        <p class="failed" hidden><span>${w.failed}</span> <span class="why"></span> <button type="button">${w.again}</button></p>
        <div class="panel" inert>
          <div class="acts"><button id="walk" type="button" aria-pressed="false" data-on="${w.stand}" data-off="${w.walk}">${w.walk}</button><button id="another" type="button">${w.another}</button></div>
          ${slider('height', w.height, 1.4, 1.92, 0.01, person.height, `${number(person.height, 2)} m`)}
          ${slider('weight', w.weight, Math.ceil(light), Math.floor(heavy), 1, Math.round(weigh(person)), `${number(weigh(person), 0)} kg`)}
          ${slider('age', w.age, 18, 90, 1, person.age, `${person.age} ${w.years}`)}
        </div>
        <div class="made"><h2>${w.code}</h2>${box(paint(program(person, FIRST), 'ts'), w.copy, ' id="made"')}<a href="/demo${lang === 'pt' ? '?lang=pt' : ''}">${w.more}</a></div>
      </section>
      <section class="get"><h2>${w.install}</h2>${box(paint(INSTALL, 'sh'), w.copy, ' data-kind="sh"')}<a href="${lang === 'pt' ? '/pt/docs' : '/docs'}">${w.start}</a></section>
      ${SHOWS.filter((one) => one.files.every((file) => media(file))).map((one) => show(one, lang)).join('')}
      <section class="facts">
        <div><h2>${w.numbers}</h2><dl>${NUMBERS.map(([value, en, pt]) => `<div><dt>${value[lang]}</dt><dd>${lang === 'pt' ? pt : en}</dd></div>`).join('')}</dl></div>
        <div><h2>${w.limits}</h2><ul>${LIMITS[lang].map((l) => `<li>${l}</li>`).join('')}</ul></div>
        <div><h2>${w.license}</h2>${LICENSE[lang]}</div>
      </section>
    </main>`,
  })
}
