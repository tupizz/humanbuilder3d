export type Language = 'en' | 'pt' | 'pt-BR'

const english: Record<string, string> = {
  years: 'years', 'skin.melanin': 'Skin tone', 'skin.blood': 'Blush', 'skin.tan': 'Tan', fat: 'Body fat', fatPattern: 'Fat distribution',
  darkbrown: 'Dark brown', lightbrown: 'Light brown', crewcut: 'Crew cut', sidepart: 'Side part', slickback: 'Slicked back',
  curlytop: 'Curly top', coilfade: 'Coily fade', curlycrop: 'Short curls', frenchbob: 'French bob', bigafro: 'Big afro',
  longbangs: 'Long with bangs', hightail: 'High ponytail', boxbraids: 'Box braids', over: 'Outerwear', tshirt: 'T-shirt',
}
const portuguese: Record<string, string> = {
  body: 'Corpo', face: 'Rosto', hair: 'Cabelo', clothes: 'Roupa', mood: 'Humor', move: 'Ação',
  'Randomize all': 'Sortear tudo', Randomize: 'Sortear', Undo: 'Desfazer', Redo: 'Refazer', File: 'Arquivo',
  Name: 'Nome', 'Save file': 'Salvar arquivo', 'Open file': 'Abrir arquivo',
  'Save on device': 'Guardar aqui', 'Open from device': 'Abrir daqui', 'Copy link': 'Copiar link', 'Copy code': 'Copiar código',
  'Link copied': 'Link copiado', 'Code copied': 'Código copiado', Saved: 'Salvo', Close: 'Fechar', '3D preview': 'Prévia 3D',
  'No saved character': 'Nenhuma ficha salva', 'Storage unavailable': 'Armazenamento indisponível',
  'Drop a character file': 'Solte uma ficha', 'Loading': 'Carregando', 'Try again': 'Tentar de novo',
  age: 'Idade', sex: 'Sexo', height: 'Altura', weight: 'Peso', fat: 'Gordura', muscle: 'Músculo', fatPattern: 'Distribuição',
  Female: 'Mulher', Male: 'Homem', Proportions: 'Proporções', legs: 'Pernas', arms: 'Braços', shoulders: 'Ombros',
  hips: 'Quadris', neck: 'Pescoço', hands: 'Mãos', feet: 'Pés', head: 'Cabeça', years: 'anos',
  'skin.melanin': 'Tom de pele', 'skin.blood': 'Rubor', 'skin.tan': 'Bronzeado', 'New face': 'Outro rosto',
  Unfinished: 'Em desenvolvimento', 'Hair type': 'Tipo', Cut: 'Corte', Color: 'Cor', Beard: 'Barba', 'Hair loss': 'Queda', 'By age': 'Pela idade', 'No loss': 'Nenhuma', Default: 'Padrão',
  straight: 'Liso', wavy: 'Ondulado', curly: 'Cacheado', coily: 'Crespo', none: 'Nenhuma', bald: 'Careca',
  black: 'Preto', darkbrown: 'Castanho escuro', brown: 'Castanho', lightbrown: 'Castanho claro', blond: 'Loiro',
  red: 'Ruivo', gray: 'Grisalho', stubble: 'Por fazer', short: 'Curta', full: 'Cheia', mustache: 'Bigode', goatee: 'Cavanhaque',
  temples: 'Entradas', crown: 'Coroa', ring: 'Só nas laterais', buzz: 'Máquina', crewcut: 'Militar', crop: 'Curto texturizado',
  brushed: 'Curto natural', sidepart: 'Risca lateral', slickback: 'Penteado para trás', quiff: 'Topete', curlytop: 'Cachos com degradê',
  coilfade: 'Crespo com degradê', curlycrop: 'Cachos curtos', coils: 'Crespo curto', curtains: 'Franja ao meio', flow: 'Solto para trás',
  bob: 'Chanel', frenchbob: 'Chanel com franja', lob: 'Chanel longo', rounded: 'Cachos redondos', afro: 'Black power',
  bigafro: 'Black power grande', long: 'Longo', layers: 'Em camadas', longbangs: 'Longo com franja', ponytail: 'Rabo de cavalo',
  hightail: 'Rabo alto', bun: 'Coque', cornrows: 'Nagô', locs: 'Dreads',
  top: 'Parte de cima', bottom: 'Parte de baixo', over: 'Sobreposição', socks: 'Meias', Shoes: 'Calçados',
  tshirt: 'Camiseta', turtleneck: 'Gola alta', trousers: 'Calça', shorts: 'Bermuda', ankle: 'Cano curto', knee: 'Até o joelho',
  shoes: 'Sapatos', sneakers: 'Tênis', boots: 'Botas',
  Rest: 'Repouso', calm: 'Calma', smile: 'Sorriso', grin: 'Sorrisão', laugh: 'Riso', attention: 'Atenção',
  doubt: 'Dúvida', worry: 'Receio', tired: 'Cansaço', Strength: 'Força', Stand: 'Em pé', walk: 'Andar',
  run: 'Correr', crouch: 'Agachar', wave: 'Acenar', talk: 'Conversar',
  speed: 'Velocidade', depth: 'Profundidade', width: 'Amplitude',
}
export const words = (language: Language) => (key: string): string => {
  key = key.replace(/^proportions\./, '')
  return (language !== 'en' && portuguese[key]) || english[key] || key.charAt(0).toUpperCase() + key.slice(1).replace(/[A-Z]/g, (l) => ' ' + l.toLowerCase())
}
