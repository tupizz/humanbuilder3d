/** The start: somebody of the cast, what can be changed about them, what people do, and how to have them. Everything but the scene is here before any script runs. */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { personOf, weigh, weightLimits } from '../../src/index.ts'
import { BY_NAME, ON_NPM } from '../../tools/library/install.ts'
import { REPO } from '../address.ts'
import { programFrom } from '../code.ts'
import { box, shell, type Lang } from '../layout.ts'
import { escape, paint } from '../paint.ts'
import { CAST, FIRST, linkOf, type CastMember } from './cast.ts'
import { drawing, lettering } from './letters.ts'
import { nameOf } from './name.ts'
import { FILMS, RANGES, type Poster, type Range } from './posters.ts'
import { tonesOf, type Tones } from './tones.ts'

/** Where everybody stands in their picture: written by site/media.ts together with it. */
interface Figure { width: number; height: number; hair: number; feet: number; bones: string }
const figures = () => JSON.parse(readFileSync(join(import.meta.dirname, 'figures.json'), 'utf8')) as Record<string, Figure>
/** A picture that is not there yet leaves its part out. */
const there = (name: string) => existsSync(join(import.meta.dirname, '../media', name))

const WORDS = {
  en: {
    title: 'humanbuilder3d: 3D characters for three.js', h1: '3D characters for three.js', about: 'Create 3D people and use them in your three.js project. They walk, look around, blink and smile.',
    create: 'Create a character', use: 'Use in your project', cast: 'Characters', change: 'Change them', height: 'Height', weight: 'Weight', age: 'Age', years: 'years', walk: 'Walk', stand: 'Stand',
    making: 'Making a person', ready: 'The person is ready', failed: 'The 3D person did not load.', again: 'Try again', copy: 'Copy', soon: 'It comes to npm with version 0.1.0.', start: 'Start in five minutes', builder: 'Put the builder on your page', examples: 'Examples',
    free: 'Free', license: 'License', terms: 'Free to use, also in products you sell: put this line and the two license files of the package where people can find them.', details: 'Details',
  },
  pt: {
    title: 'humanbuilder3d: personagens 3D para three.js', h1: 'Personagens 3D para three.js', about: 'Crie pessoas 3D e use no seu projeto three.js. Elas andam, olham em volta, piscam e sorriem.',
    create: 'Criar um personagem', use: 'Usar no seu projeto', cast: 'Personagens', change: 'Mudar a pessoa', height: 'Altura', weight: 'Peso', age: 'Idade', years: 'anos', walk: 'Andar', stand: 'Parar',
    making: 'Fazendo uma pessoa', ready: 'A pessoa está pronta', failed: 'A pessoa 3D não carregou.', again: 'Tentar de novo', copy: 'Copiar', soon: 'Chega ao npm com a versão 0.1.0.', start: 'Começar em cinco minutos', builder: 'Pôr o construtor na sua página', examples: 'Exemplos',
    free: 'Livre', license: 'Licença', terms: 'De uso livre, também em produtos que você vende: ponha esta linha e os dois arquivos de licença do pacote onde as pessoas possam achá-los.', details: 'Detalhes',
  },
} satisfies Record<Lang, Record<string, string>>

/** Stays in English in both languages: it goes into products as it is. */
const CREDIT = 'People made with humanbuilder3d (MIT). Body shapes: MHR by Meta. Head shapes: GNM Head by Google. Both Apache 2.0.'
const DETAILS: Record<Lang, string[]> = {
  en: [
    `Our code is under the <a href="${REPO}/blob/main/LICENSE">MIT License</a>. The two files are <code>LICENSE</code> and <code>THIRD_PARTY_NOTICES.txt</code>.`,
    'The shape of the body is learned from MHR and the shape of the head from GNM Head. No generated person copies a real one.',
    'Some movement comes from the CMU motion capture database. You may use it in a product you sell, but you may not sell the data itself, even converted.',
    'It makes adults, from 18 to 90. It needs a <code>WebGPURenderer</code>, which also runs in browsers that only have WebGL 2. Nothing has been measured on a phone yet.',
    '<a href="/licenses">All licenses and credits</a>',
  ],
  pt: [
    `O nosso código está sob a <a href="${REPO}/blob/main/LICENSE">licença MIT</a>. Os dois arquivos são <code>LICENSE</code> e <code>THIRD_PARTY_NOTICES.txt</code>.`,
    'A forma do corpo foi aprendida do MHR e a da cabeça, do GNM Head. Nenhuma pessoa gerada copia uma pessoa real.',
    'Parte do movimento vem do banco de captura da CMU. Você pode usá-lo num produto que vende, mas não pode vender os dados em si, nem convertidos.',
    'Faz adultos, de 18 a 90 anos. Precisa de um <code>WebGPURenderer</code>, que também roda em navegadores que só têm WebGL 2. Nada foi medido em celular ainda.',
    '<a href="/licenses">Todas as licenças e créditos</a>',
  ],
}

const vars = ({ field, ink, text, onInk }: Tones) => `--field:${field};--ink:${ink};--words:${text};--on-ink:${onInk}`
/** Who is chosen is known to the page itself, so name, color and picture change with the tap, before any script has heard of it. */
const choice = ({ id, color, text }: CastMember) => `:root:has(#who-${id}:checked){${vars(tonesOf(color, text))}}:root:not(:has(#who-${id}:checked)) .of-${id}{display:none}`

const slider = (id: string, label: string, min: number, max: number, step: number, value: number, shown: string) => `<div class="dial"><label for="${id}">${label}</label><output for="${id}">${shown}</output><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${value}" aria-valuetext="${shown}" /></div>`
const address = (to: string, lang: Lang) => `${lang === 'pt' ? '/pt' : ''}${to}`
const heading = (text: string, title = text) => `<h2><span class="said">${title}</span>${lettering(text)}</h2>`

const film = (one: Poster, lang: Lang) => {
  const { word, title } = one[lang], [file, still] = ['mp4', 'webp'].map((kind) => `/site/media/${one.id}-${lang}.${kind}`)
  return `<section class="film ${one.id}" style="${vars(tonesOf(one.color))}"><h2 class="said">${word}</h2><img src="${still}" alt="" width="${one.size[0]}" height="${one.size[1]}" loading="lazy" /><video src="${file}" width="${one.size[0]}" height="${one.size[1]}" muted loop playsinline preload="none" aria-label="${title}"></video></section>`
}
const range = (one: Range, lang: Lang) => {
  const { width, height } = drawing(one[lang].word)
  return `<section class="range ${one.id}" style="${vars(tonesOf(one.color))};--high:${(height / width).toFixed(4)}">${heading(one[lang].word, one[lang].title)}<picture class="row"><source media="(max-width: 699px)" srcset="/site/media/${one.id}-narrow.webp" width="${one.narrow.size[0]}" height="${one.narrow.size[1]}" /><img src="/site/media/${one.id}.webp" alt="" width="${one.size[0]}" height="${one.size[1]}" loading="lazy" /></picture></section>`
}

export function homePage(lang: Lang): string {
  const w = WORDS[lang], { id, character, color, text } = FIRST, person = personOf(character), bones = figures(), f = bones[id], number = (v: number, digits: number) => v.toLocaleString(lang === 'pt' ? 'pt-BR' : 'en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
  const [light, heavy] = weightLimits(person), names = CAST.map(({ id, character }) => ({ of: `of-${id}`, ...drawing(character.name!) }))
  const letters = () => names.map(({ of, width, height }) => `<svg class="${of}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMin meet"><use href="#${of}" /></svg>`).join('')
  const films = FILMS.filter(({ id }) => there(`${id}-${lang}.mp4`)).map((one) => film(one, lang)), picture = (id: string) => `/site/media/cast-${id}.webp`
  return shell({
    lang, kind: 'home', title: w.title, about: w.about, other: lang === 'en' ? '/pt' : '/', color: tonesOf(color).field,
    head: `<link rel="preload" as="image" href="${picture(id)}" fetchpriority="high" />
    <link rel="preload" as="font" type="font/woff2" href="/site/home/text.woff2" crossorigin />
    <link rel="stylesheet" href="/site/home/making.css" />
    <link rel="stylesheet" href="/site/home/home.css" />
    <style>:root{${vars(tonesOf(color, text))}}${CAST.map(choice).join('')}</style>
    <script>
      // links from before the site had pages name a person or a tab
      if (/[?&](s|view|do|focus|pose)=/.test(location.search)) location.replace('/demo' + location.search)
      else if (/[?&]lang=pt/.test(location.search) && !location.pathname.startsWith('/pt')) location.replace('/pt')
      document.documentElement.classList.add('making', 'moves')
    </script>
    <script type="module" src="/site/home/home.ts"></script>`,
    body: `
    <main id="main">
      <h1 class="said">${w.h1}</h1>
      <svg class="said" aria-hidden="true"><defs>${names.map(({ of, inner }) => `<g id="${of}">${inner}</g>`).join('')}</defs></svg>
      <section class="hero" style="--top:${(f.hair / f.height).toFixed(4)};--feet:${(f.feet / f.height).toFixed(4)};--shape:${f.width}/${f.height}">
        <div class="stage">
          <div class="lettering still" aria-hidden="true">${letters()}</div>
          <div class="lettering clip" aria-hidden="true"><div>${letters()}</div></div>
          <div class="figure" aria-hidden="true">
            ${CAST.map((one) => `<img class="shade of-${one.id}" src="${picture(one.id)}" alt=""${one === FIRST ? '' : ' loading="lazy"'} /><svg class="bones of-${one.id}" viewBox="0 0 ${f.width} ${f.height}"><path d="${bones[one.id].bones}"/></svg>`).join('')}
            <div class="clip"><div>${CAST.map((one) => `<img class="of-${one.id}" src="${picture(one.id)}" alt="" width="${f.width}" height="${f.height}" decoding="sync"${one === FIRST ? '' : ' loading="lazy"'} />`).join('')}</div></div>
          </div>
          <canvas aria-label="${escape(character.name!)}. ${nameOf(person, false, lang)}" role="img"></canvas>
        </div>
        <div class="sheet">
          <div class="acts">${CAST.map((one) => `<a class="create of-${one.id}" href="${linkOf(one.character, lang).replaceAll('&', '&amp;')}">${w.create}</a>`).join('')}<a href="#use">${w.use}</a></div>
          <fieldset class="cast"><legend class="said">${w.cast}</legend>${CAST.map((one) => `<label style="--own:${tonesOf(one.color).field}"><input class="said" type="radio" name="who" id="who-${one.id}" value="${one.id}" autocomplete="off"${one === FIRST ? ' checked' : ''} /><picture><source media="(max-width: 440px)" srcset="/site/media/face-${one.id}-narrow.webp" width="180" height="208" /><img src="/site/media/face-${one.id}.webp" alt="" width="360" height="208" /></picture><span class="said">${escape(one.character.name!)}</span></label>`).join('')}</fieldset>
          <div class="panel" role="group" aria-label="${w.change}" inert>
            ${slider('height', w.height, 1.4, 1.92, 0.01, person.height, `${number(person.height, 2)} m`)}
            ${slider('weight', w.weight, Math.ceil(light), Math.floor(heavy), 1, Math.round(weigh(person)), `${number(weigh(person), 0)} kg`)}
            ${slider('age', w.age, 18, 90, 1, person.age, `${person.age} ${w.years}`)}
            <button id="walk" type="button" aria-pressed="false" data-on="${w.stand}" data-off="${w.walk}">${w.walk}</button>
            <a href="${linkOf(character, lang).replaceAll('&', '&amp;')}">${w.create}</a>
          </div>
        </div>
        <p class="said" role="status" data-making="${w.making}" data-ready="${w.ready}"></p>
        <p class="failed" role="alert" hidden><span>${w.failed}</span> <button type="button">${w.again}</button></p>
      </section>
      ${films.slice(0, 1).join('')}<div class="pair">${films.slice(1).join('')}</div>
      ${RANGES.filter(({ id }) => there(`${id}.webp`)).map((one) => range(one, lang)).join('')}
      <section class="use" id="use">${heading(w.use)}
        <div class="steps">${ON_NPM ? box(paint(BY_NAME, 'sh'), w.copy, ' data-kind="sh"') : `<p class="soon">${w.soon}</p>`}${box(paint(programFrom(FIRST), 'ts'), w.copy, ' id="made"')}
          <p class="ways"><a href="${address('/docs', lang)}">${w.start}</a><a href="/docs/builder"${lang === 'pt' ? ' hreflang="en"' : ''}>${w.builder}</a><a href="/examples">${w.examples}</a></p></div>
      </section>
      <section class="license">${heading(w.free, w.license)}
        <div><p>${w.terms}</p>${box(CREDIT, w.copy, ' data-kind="sh"')}<details><summary>${w.details}</summary>${DETAILS[lang].map((text) => `<p>${text}</p>`).join('')}</details></div>
      </section>
    </main>`,
  })
}
