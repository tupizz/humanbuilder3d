/** Who the pictures of the rest show. The seeds are the first twelve that `createRng(30122026, 'calm rest')` gives, so nobody chose a face. */
export interface Who { name: string; query: string }

/** Six exactly as their seed makes them, and six for whom only what has to vary is set. */
export const TWELVE: Who[] = [
  { name: 'drawn, woman 33', query: 's=412976' },
  { name: 'drawn, woman 21', query: 's=109755' },
  { name: 'drawn, man 61', query: 's=573530' },
  { name: 'drawn, woman 64', query: 's=56631' },
  { name: 'drawn, woman 21', query: 's=784957' },
  { name: 'drawn, woman 35', query: 's=215442' },
  { name: 'man 25, lean, short beard', query: 's=863433&sx=1&a=25&f=0.11&k.melanin=0.85&hr.beard=short&hr.style=crop' },
  { name: 'man 45, heavy, full beard', query: 's=892134&sx=1&a=45&f=0.36&hr.beard=full' },
  { name: 'woman 45, lean', query: 's=369356&sx=0&a=45&f=0.2&k.melanin=0.35' },
  { name: 'man 66, lean, moustache', query: 's=389143&sx=1&a=66&f=0.13&k.melanin=0.6&hr.beard=moustache' },
  { name: 'woman 80, heavy', query: 's=933054&sx=0&a=80&f=0.44' },
  { name: 'man 80, heavy, no beard', query: 's=927399&sx=1&a=80&f=0.38&hr.beard=none' },
]

/** The three of each sex whose mouth hung most before the rest became calm, of 60 seeds at 25, 45, 66 and 80 years. */
export const WORST: Who[] = [[0, 28], [0, 43], [0, 4], [1, 43], [1, 17], [1, 23]].map(([sex, seed]) => ({ name: `${sex ? 'man' : 'woman'} 80, seed ${seed}`, query: `s=${seed}&sx=${sex}&a=80&hr.beard=none` }))

/** The heavy man of 80 and the man whose mouth hung most, as bare form: what is still stern there is not drawn on the skin. */
export const CLAY: Who[] = [TWELVE[11], WORST[3]].map(({ name, query }) => ({ name: `${name}, bare form`, query: `${query}&clay=1` }))
