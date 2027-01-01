export type Language = 'en' | 'pt' | 'pt-BR'

const english: Record<string, string> = {
  years: 'years', 'skin.melanin': 'Skin tone', 'skin.blood': 'Blush', 'skin.tan': 'Tan', fat: 'Body fat', fatPattern: 'Fat distribution',
  darkbrown: 'Dark brown', lightbrown: 'Light brown', crewcut: 'Crew cut', sidepart: 'Side part', slickback: 'Slicked back',
  curlytop: 'Curly top', coilfade: 'Coily fade', curlycrop: 'Short curls', frenchbob: 'French bob', bigafro: 'Big afro',
  'face.width': 'Width', 'face.cheeks': 'Cheekbones', 'face.jaw': 'Jaw', 'face.chin': 'Chin', 'face.forehead': 'Forehead', 'face.eyes': 'Opening', 'face.eyeSpacing': 'Spacing', 'face.brows': 'Brow height', 'face.browArch': 'Brow arch',
  'face.noseProfile': 'Size', 'face.noseBridge': 'Bridge', 'face.noseTip': 'Tip', 'face.noseWidth': 'Nostrils', 'face.mouth': 'Mouth width', 'face.lips': 'Lips', 'sides.brows': 'Brows', 'sides.lids': 'Eyelids', 'sides.smile': 'Smile',
  'hair.part': 'Side', 'hair.partAngle': 'Direction', 'hair.waveSize': 'Size', 'hair.waveRate': 'Frequency', 'hair.volumeTop': 'Top', 'hair.volumeSides': 'Sides', 'hair.volumeBack': 'Back',
  'hair.fall': 'Weight', 'hair.layering': 'Layers', 'hair.taper': 'Tapering', 'hair.tips': 'Uneven ends', 'hair.clumps': 'Hold',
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
  Shape: 'Formato', Eyes: 'Olhos', Nose: 'Nariz', Mouth: 'Boca', Asymmetry: 'Assimetria', Parting: 'Risca', Waves: 'Ondas', Volume: 'Volume', Locks: 'Mechas', Left: 'Esq.', Right: 'Dir.',
  'face.width': 'Largura', 'face.cheeks': 'Maçãs', 'face.jaw': 'Mandíbula', 'face.chin': 'Queixo', 'face.forehead': 'Testa', 'face.eyes': 'Abertura', 'face.eyeSpacing': 'Distância', 'face.brows': 'Altura das sobrancelhas', 'face.browArch': 'Arco das sobrancelhas',
  'face.noseProfile': 'Tamanho', 'face.noseBridge': 'Ponte', 'face.noseTip': 'Ponta', 'face.noseWidth': 'Narinas', 'face.mouth': 'Largura da boca', 'face.lips': 'Lábios', 'sides.brows': 'Sobrancelhas', 'sides.lids': 'Pálpebras', 'sides.smile': 'Sorriso',
  'hair.part': 'Lado', 'hair.partAngle': 'Direção', 'hair.waveSize': 'Tamanho', 'hair.waveRate': 'Frequência', 'hair.volumeTop': 'Topo', 'hair.volumeSides': 'Laterais', 'hair.volumeBack': 'Trás',
  'hair.fall': 'Peso', 'hair.layering': 'Camadas', 'hair.taper': 'Afilamento', 'hair.tips': 'Pontas irregulares', 'hair.clumps': 'Coesão',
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
