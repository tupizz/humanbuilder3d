/**
 * The page speaks English, or Portuguese by its button or `?lang=pt`, and remembers the choice.
 * The views write Portuguese and `say` turns it into English, so a new label needs one row here.
 */
const ENGLISH: Record<string, string> = {
  // the head of the page
  'humanbuilder3d: pessoas 3D para three.js': 'humanbuilder3d: 3D people for three.js',
  'humanbuilder3d faz pessoas 3D em código. Você ajusta altura, peso, idade, rosto e cabelo, no navegador.': 'humanbuilder3d makes 3D people in code. You change their height, weight, age, face and hair, in the browser.',
  // tabs
  Pessoa: 'Person', Corpo: 'Body', Rosto: 'Face', Movimento: 'Movement', Vida: 'Life',
  // buttons
  Acenar: 'Wave', Conversar: 'Talk',
  Andar: 'Walk', Correr: 'Run', Agachar: 'Crouch', Subir: 'Upstairs', Descer: 'Downstairs', Parar: 'Stop', 'Em pé': 'Stand', 'Braços no alto': 'Arms up',
  'Outra pessoa': 'Another person', 'Outras três': 'Another three', Paradas: 'Still', Vivas: 'Alive', Depois: 'After', Copiar: 'Copy', Copiado: 'Copied',
  // sliders
  Altura: 'Height', Peso: 'Weight', Gordura: 'Body fat', Músculo: 'Muscle', Sexo: 'Sex', Idade: 'Age', Velocidade: 'Speed', Pele: 'Skin', Mandíbula: 'Jaw', Nariz: 'Nose', Olhos: 'Eyes',
  mulher: 'woman', homem: 'man', meio: 'between', anos: 'years',
  // how a face feels
  Repouso: 'At rest', Tranquilo: 'At ease', 'Sorriso leve': 'Smile', 'Sorriso aberto': 'Grin', Riso: 'Laugh', Atenção: 'Attention', Dúvida: 'Doubt', Preocupação: 'Worry', Cansaço: 'Tired', Força: 'Strength',
  // hair
  'Tipo de cabelo': 'Hair type', Cor: 'Color', Corte: 'Cut', Careca: 'Bald',
  Liso: 'Straight', Ondulado: 'Wavy', Cacheado: 'Curly', Crespo: 'Coily',
  Preto: 'Black', 'Castanho escuro': 'Dark brown', Castanho: 'Brown', 'Castanho claro': 'Light brown', Loiro: 'Blond', Ruivo: 'Red', Grisalho: 'Gray', Branco: 'White',
  Raspado: 'Shaved', Curto: 'Short', Médio: 'Medium', Longo: 'Long', Preso: 'Tied', Tranças: 'Braids', Dreads: 'Locs',
  Máquina: 'Buzz cut', Militar: 'Crew cut', 'Crop texturizado': 'Textured crop', 'Curto natural': 'Natural short', 'Risca lateral': 'Side part', 'Penteado para trás': 'Slicked back', Topete: 'Quiff', 'Cachos com degradê': 'Curly top fade',
  'Crespo com degradê': 'Coily fade', Pixie: 'Pixie', Bixie: 'Bixie', 'Cachos curtos': 'Short curls', 'Crespo curto': 'Short coils', 'Franja ao meio': 'Curtains', 'Solto para trás': 'Flow', Chanel: 'Bob',
  'Chanel com franja': 'French bob', 'Long bob': 'Long bob', Shag: 'Shag', 'Cachos redondos': 'Rounded curls', 'Black power': 'Afro', 'Black power grande': 'Big afro', 'Longo solto': 'Long and loose', 'Em camadas': 'Long layers', 'Longo com franja': 'Long with bangs',
  'Wolf cut': 'Wolf cut', 'Rabo de cavalo': 'Ponytail', 'Rabo alto': 'High ponytail', Coque: 'Bun', Puff: 'Puff', 'Box braids': 'Box braids', Nagô: 'Cornrows', 'Dreads longos': 'Long locs', Twists: 'Twists',
  // when something did not load
  'A página não carregou inteira.': 'A part of the page did not load.', 'O rosto não carregou': 'The face did not load', 'A pessoa não carregou': 'The person did not load',
  'As pessoas não carregaram': 'The people did not load', 'O movimento não carregou': 'The movement did not load',
  // ?measure=1
  pessoa: 'person', dobras: 'folds', movimento: 'movement', pior: 'worst', vida: 'life', conta: 'work', quadro: 'frame', a: 'to', pessoas: 'people', triângulos: 'triangles',
  // ?prova=1
  de: 'of', Ver: 'Play', 'É a': 'Number', 'Qual parece gente de verdade?': 'Which looks like real people?', incomodou: 'looked wrong', par: 'pair', antes: 'before', depois: 'after',
}

export type Language = 'en' | 'pt'
const known = (value: string | null | undefined): value is Language => value === 'en' || value === 'pt'
/** a browser may refuse to remember; the page still works */
const memory = (write?: Language): string | null => {
  try {
    if (write) localStorage.setItem('lang', write)
    return localStorage.getItem('lang')
  } catch {
    return null
  }
}

const asked = new URLSearchParams(location.search).get('lang'), remembered = memory()
let language: Language = known(asked) ? asked : known(remembered) ? remembered : 'en'

/** Portuguese in, the language of the page out. */
export function say(text: string): string {
  if (language === 'pt') return text
  if (import.meta.env.DEV && !(text in ENGLISH) && !/^\d*$/.test(text)) console.warn(`no English for "${text}" in src/viewer/shell/language.ts`)
  return ENGLISH[text] ?? text
}

/** How numbers are written. */
export const locale = () => (language === 'pt' ? 'pt-BR' : 'en-US')

let called: string | undefined
/** The tab of the browser and the picture bear the name of who is there. A name comes from anybody, so it is only ever a text. */
function entitle(): void {
  document.title = called ? `${called} - humanbuilder3d` : say('humanbuilder3d: pessoas 3D para three.js')
  const picture = document.querySelector('canvas')
  picture?.setAttribute('role', 'img')
  picture?.setAttribute('aria-label', called ?? say('Pessoa'))
}
export function introduce(name: string | undefined): void {
  if (name === called) return
  called = name
  entitle()
}

function speak(next: Language): void {
  language = next
  memory(next)
  document.documentElement.lang = next === 'pt' ? 'pt-BR' : 'en'
  entitle()
  document.querySelector<HTMLMetaElement>('meta[name=description]')!.content = say('humanbuilder3d faz pessoas 3D em código. Você ajusta altura, peso, idade, rosto e cabelo, no navegador.')
}

/** The button names the other language, in that language. `redraw` writes the page again. */
export function languageButton(button: HTMLElement, redraw: () => void): void {
  const name = () => {
    button.lang = language === 'pt' ? 'en' : 'pt-BR'
    button.textContent = language === 'pt' ? 'English' : 'Português'
  }
  button.addEventListener('click', () => {
    speak(language === 'pt' ? 'en' : 'pt')
    const query = new URLSearchParams(location.search)
    query.set('lang', language)
    history.replaceState(null, '', `?${query}`)
    name()
    redraw()
  })
  speak(language)
  name()
}
