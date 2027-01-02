/**
 * A character is a small file that anybody may hand to anybody. What could go wrong, and is tried here: a saved character turns into somebody else, by file, by link or in a later
 * version of the library; a mistake in a file is changed or dropped without a word, or told one at a time; a file from a stranger brings a page down or gets something into it; an old
 * link stops opening; and the names in the types, the schema, the reader and the link stop being the same ones.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { coloursOf } from '../clothes/colors.ts'
import { hairSpec } from '../hair/spec.ts'
import { MOODS } from '../head/moods.ts'
import { changePerson, createPerson } from '../human/fields.ts'
import { createPerson as fill, type Person, type PersonPatch } from '../person/person.ts'
import { fromQuery, toQuery } from '../person/url.ts'
import { traitRange, TRAITS, type Traits } from '../person/traits.ts'
import { CharacterError, characterSchema, clothesOf, createCharacter, fromLink, personOf, readCharacter, toLink, writeCharacter, type Character } from './character.ts'
import { MOVES, PIECES } from './lists.ts'

const seeds = Array.from({ length: 200 }, (_, i) => (i < 100 ? i : Math.imul(i, 2654435761) >>> 0))
/** What a hand may have set, on top of the seed. */
const BY_HAND: PersonPatch[] = [
  {},
  { sex: 0.5, age: 61, height: 1.81, fat: 0.3333333333333333, muscle: 18.123456789012, proportions: { legs: 1.5, shoulders: -1.5 }, posture: { back: 1.1 }, skin: { melanin: 0.93, tan: 0 }, origins: { africa: 1, europe: 0.1 } },
  { sex: 1, age: 72, hair: { type: 'coily', loss: 'crown', beard: 'moustache', colour: 'grey' }, face: { jaw: -1.2, eyes: 0.4 } },
  { sex: 0, age: 84, hair: { length: 'long' } },
  { sex: 1, hair: { length: 'bald', beard: 'full' } },
  { sex: 0, age: 25, hair: { style: 'wolf', colour: 'red' } },
]
const saved = seeds.flatMap((seed) => BY_HAND.map((patch) => fill(seed, patch)))
/** Since version 2 everybody new has traits of their own, and a hand may have set some. */
const made = seeds.flatMap((seed) => [createPerson({ seed }), createPerson({ seed, age: 41, face: { chin: -2.5, lips: 0 }, sides: { smile: 1 }, hair: { part: -1, tips: 0.123456789 } })])
const everybody = [...saved, ...made]
const sample = (): Character => createCharacter({ name: 'Ana', person: { seed: 7, sex: 'female', age: 34, height: 1.68, weight: 64 }, mood: { name: 'smile', strength: 0.6 }, move: { name: 'walk', speed: 1.3 } })
const problems = (source: unknown) => {
  try {
    readCharacter(source as string)
  } catch (why) {
    if (why instanceof CharacterError) return why.problems
    throw why
  }
  return []
}
/** The sample with one thing in it changed, as a stranger may write it. */
const withThis = (path: string, value: unknown): unknown => {
  const whole = JSON.parse(writeCharacter(sample())) as Record<string, unknown>, keys = path.split('.'), last = keys.pop()!
  let at = whole
  for (const key of keys) at = at[key] as Record<string, unknown>
  if (value === undefined) delete at[last]
  else at[last] = value
  return whole
}

it('treats undefined socks like an omitted pair when dressing a character', () => {
  const character = sample()
  const outfit = clothesOf(character)
  character.clothes.socks = undefined
  expect(clothesOf(character)).toStrictEqual(outfit)
})

it('a field of version 2 in a character of version 1 asks for that version, and for nothing newer', () => {
  const old = () => JSON.parse(readFileSync(new URL('samples/character-1.json', import.meta.url), 'utf8')) as { person: Record<string, Record<string, unknown>> }
  for (const [group, name] of [['face', 'chin'], ['hair', 'tips'], ['hair', 'part']]) {
    const file = old()
    file.person[group] = { ...file.person[group], [name]: 0.5 }
    const { problems } = (() => { try { readCharacter(file) } catch (why) { return why as CharacterError } throw new Error('read') })()
    expect(problems.map(({ path }) => path)).toEqual([`person.${group}.${name}`])
    expect(problems[0].message).toMatch(/version 2.*"version": 1/)
    expect(problems[0].message).not.toMatch(/newer/)
  }
  const sides = old()
  sides.person.sides = { brows: 0, lids: 0, smile: 0 }
  expect(() => readCharacter(sides)).toThrow(/^person\.sides .*version 2.*"version": 1/)
  const typo = old()
  typo.person.hair.tipz = 1
  expect(() => readCharacter(typo)).toThrow(/person\.hair\.tipz is not known here/)
})

it('a person who is changed keeps a posture that was set by hand', () => {
  const who = personOf(readCharacter(readFileSync(new URL('samples/character-1.json', import.meta.url), 'utf8')))
  expect(who.posture).toEqual({ back: 0.6, pelvis: -0.2, head: 1.1 })
  for (const what of [{ face: { jaw: 1 } }, { sides: { smile: 0.4 } }, { hair: { tips: 0.5 } }, { hair: { style: 'bob' as const } }, { age: 70 }, { weight: 70 }, { sex: 1 }]) expect(changePerson(who, what).posture, JSON.stringify(what)).toEqual(who.posture)
})

describe('the same person again', () => {
  it('who was saved looks as they did, and nothing with a name is left to the seed', () => {
    for (const person of everybody) {
      const character = createCharacter({ person }), again = personOf(character), spec = hairSpec(person)
      expect(hairSpec(again)).toEqual(spec)
      // as a file holds numbers, which knows no 0 below 0
      expect(again.traits).toEqual(person.traits)
      expect(JSON.stringify({ ...again, hair: 0, eyes: 0, face: 0, traits: 0 })).toBe(JSON.stringify({ ...person, hair: 0, eyes: 0, face: 0, traits: 0 }))
      expect(again.face).toEqual(person.face)
      const { type, style, color, beard } = character.person.hair
      expect([type, style, color, beard]).toEqual([spec.curl, spec.style ?? 'bald', spec.shade === 'grey' ? 'gray' : spec.shade, spec.beard === 'moustache' ? 'mustache' : spec.beard])
      const drawn = coloursOf(person.seed)
      expect([clothesOf(character).shirt, clothesOf(character).trousers].map((c) => Number.parseInt(c.slice(1), 16))).toEqual([drawn.shirt, drawn.trousers])
    }
  })

  it('goes through a file and through a link with every number as it was', () => {
    for (const [i, person] of everybody.entries()) {
      const mood = i % 3 ? { name: Object.keys(MOODS)[i % 8] as keyof typeof MOODS, strength: (i % 11) / 10 } : undefined, move = ([undefined, { name: 'walk' }, { name: 'run', speed: 3.1 }, { name: 'crouch', depth: 0.25 }] as const)[i % 4]
      const character = createCharacter({ person, name: i % 2 ? `Zoë_${i} *é%&=\u{1f469}‍\u{1f680}` : undefined, mood, move, clothes: i % 5 ? undefined : { top: { color: '#0A0b0c' } } })
      expect(readCharacter(writeCharacter(character))).toEqual(character)
      expect(fromLink(`?view=face&${toLink(character)}&lang=pt`)).toEqual(character)
      // the text of a link is not changed by what writes addresses
      expect(new URLSearchParams(toLink(character)).toString()).toBe(toLink(character))
      expect(JSON.stringify(personOf(fromLink(toLink(character))))).toBe(JSON.stringify(personOf(character)))
      expect(createCharacter({ person: personOf(character) }).person).toEqual(character.person)
    }
  })

  it('who was saved with version 2 is still read, and still the same', () => {
    const file = readFileSync(new URL('./samples/character-2.json', import.meta.url), 'utf8'), link = readFileSync(new URL('./samples/character-2.txt', import.meta.url), 'utf8').trim(), character = readCharacter(file)
    expect(fromLink(link)).toEqual(character)
    expect(writeCharacter(character)).toBe(file)
    expect(toLink(character)).toBe(link)
    // written down by hand from the day it was made
    expect(personOf(character).traits).toEqual({
      face: { width: -0.29, jaw: -0.55, cheeks: -0.55, forehead: -0.89, noseWidth: 1.6, noseProfile: -0.82, eyes: -0.46, mouth: 1.3, brows: -1.35, browArch: 0.57, eyeSpacing: -0.97, noseBridge: 0.49, noseTip: -0.18, lips: 0.37, chin: -0.22 },
      hair: { part: 0.1, partAngle: -0.6, waveSize: 0.68, waveRate: 0.13, volumeTop: 0.7, volumeSides: 0.18, volumeBack: 0.46, fall: 0.24, layering: 0.23, taper: 0.19, tips: 0.56, clumps: -0.05 },
      sides: { brows: -0.44, lids: -0.1, smile: 0.75 },
    })
  })

  it('who was saved before each lock had a draw of its own never gets one, whatever is changed about them', () => {
    const links = [readFileSync(new URL('samples/character-2.txt', import.meta.url), 'utf8').trim(), ...Object.entries(JSON.parse(readFileSync(new URL('samples/drawn-2.json', import.meta.url), 'utf8')) as Record<string, { link: string }>).filter(([name]) => !name.includes('draw of its own')).map(([, { link }]) => link)]
    expect(links.length).toBe(4)
    for (const link of links) {
      const before = fromLink(link), person = personOf(before), steady = (one: Person) => [Object.hasOwn(one.traits!.hair, 'draw'), hairSpec(one).steady]
      expect(toLink(before)).toBe(link)
      for (const again of [person, personOf(readCharacter(writeCharacter(before))), personOf(fromLink(toLink(before))), fromQuery(toQuery(person)), personOf(createCharacter({ person })), personOf(createCharacter({ person: before.person }))]) expect(again).toEqual(person)
      for (const changed of [changePerson(person, { age: 70 }), changePerson(person, { hair: { tips: 0.9 } }), changePerson(person, { hair: { style: 'bob', type: 'straight' } }), changePerson(person, { face: { jaw: 1 } })]) expect(steady(changed)).toEqual([false, false])
    }
  })

  it('whoever is made now has one, and so has somebody of version 1 with the first of the numbers', () => {
    const now = createCharacter({ person: { seed: 7, hair: { style: 'bob', type: 'straight' } } }), old = personOf(fromLink('?s=7&hr.style=bob'))
    for (const again of [now, readCharacter(writeCharacter(now)), fromLink(toLink(now)), createCharacter({ person: fromQuery(toQuery(personOf(now))) })]) {
      expect(again.person.hair.draw).toBe(2)
      expect(hairSpec(personOf(again)).steady).toBe(true)
    }
    expect(changePerson(old, { age: 60 }).traits).toBeUndefined()
    expect(changePerson(old, { hair: { tips: 0.4 } }).traits!.hair.draw).toBe(2)
    expect(() => readCharacter({ ...now, person: { ...now.person, hair: { ...now.person.hair, draw: 3 } } })).toThrow(/person\.hair\.draw .*2/)
  })

  it('who was saved with version 1 is still read, and still the same', () => {
    const file = readFileSync(new URL('./samples/character-1.json', import.meta.url), 'utf8'), link = readFileSync(new URL('./samples/character-1.txt', import.meta.url), 'utf8').trim()
    const character = readCharacter(file)
    // written down by hand from the day it was made, not worked out here
    expect(character.name).toBe('Marta Luz')
    expect(personOf(character)).toEqual({
      seed: 2026, sex: 0, age: 46, height: 1.63, fat: 0.35, muscle: 16.1, fatPattern: 0.31,
      proportions: { legs: -0.42, arms: 0.13, shoulders: 0.2, hips: 0.9, neck: -0.31, hands: 0.05, feet: -0.77, head: 0.4 }, posture: { back: 0.6, pelvis: -0.2, head: 1.1 },
      skin: { melanin: 0.57, blood: 0.44, tan: 0.2, freckles: 0.02 }, origins: { europe: 0.4, africa: 0.45, americas: 0.12, eastAsia: 0, westAsia: 0.03 },
      face: { jaw: 0.5 }, hair: { type: 'curly', style: 'rounded', colour: 'darkbrown', beard: 'none', loss: 'none' }, eyes: {},
    })
    expect(clothesOf(character)).toEqual({ shirt: '#c26b3f', trousers: '#2f3b52', shoes: '#35322f' })
    expect([character.mood, character.move]).toEqual([{ name: 'grin', strength: 0.35 }, { name: 'walk', speed: 1.1 }])
    expect(fromLink(link)).toEqual(character)
    expect(toLink(character)).toBe(link)
    expect(JSON.parse(writeCharacter(character))).toEqual(JSON.parse(file))
  })

  it('nobody saved with version 1 gets anything new, whatever is changed about them but a number of the new ones', () => {
    for (const person of saved.slice(0, 120)) {
      const character = createCharacter({ person }), again = personOf(fromLink(toLink(character)))
      expect(character.version).toBe(1)
      expect(again.traits).toBeUndefined()
      expect(changePerson(again, { age: 33, hair: { color: 'red' } }).traits).toBeUndefined()
      // the first number asked for brings the others at rest, and the parting where it is
      const { traits } = changePerson(again, { face: { chin: 1 } }), { part, draw: _, ...rest } = traits!.hair
      expect(part).toBe(hairSpec(again).place)
      expect(Object.values(rest).every((v) => v === 0) && Object.values(traits!.sides).every((v) => v === 0)).toBe(true)
      expect(Object.entries(traits!.face).filter(([, v]) => v !== 0)).toEqual([['chin', 1]])
    }
  })

  it('a change of one number, of the age or of the cut leaves every other number alone', () => {
    for (const person of made.slice(0, 60)) {
      for (const change of [{ age: 70 }, { height: 1.7 }, { hair: { style: 'bob' } }, { hair: { type: 'coily', style: 'afro' } }] as const) expect(changePerson(person, change).traits).toEqual(person.traits)
      for (const group of ['face', 'hair', 'sides'] as const) for (const name of TRAITS[group]) {
        const value = traitRange(group, name)[1], { traits } = changePerson(person, { [group]: { [name]: value } })
        expect(traits).toEqual({ ...person.traits, [group]: { ...person.traits![group], [name]: value } } as Traits)
      }
    }
  })

  it('the numbers come from the seed, and the shorter address of a person keeps them', () => {
    for (const person of everybody) { const again = fromQuery(toQuery(person)); expect(again.traits).toEqual(person.traits) }
    expect(fromQuery('s=7').traits).toBeUndefined()
    const [a, b] = [createPerson({ seed: 7 }), createPerson({ seed: 8 })]
    expect(a.traits).toEqual(createPerson({ seed: 7 }).traits)
    expect(a.traits).not.toEqual(b.traits)
  })

  it('whoever came with an old link still comes', () => {
    for (const person of saved) {
      const { person: again, mood, move } = fromLink(`?${toQuery(person)}&view=person&mood=laugh&force=0.5&do=run`)
      expect(again).toEqual(createCharacter({ person }).person)
      expect([mood, move]).toEqual([{ name: 'laugh', strength: 0.5 }, { name: 'run' }])
    }
    const bob = fromLink('?s=7&hr.style=bob')
    expect([bob.person.seed, bob.person.hair.style, bob.mood, bob.move]).toEqual([7, 'bob', undefined, undefined])
    expect(fromLink('s=7&mood=joy&force=x&do=fly')).toEqual(fromLink('s=7'))
  })
})

describe('a character with mistakes', () => {
  it('hears all of them at once, each with its place, what came, what is taken and the nearest name', () => {
    const wrong = JSON.parse(writeCharacter(sample())) as Record<string, any>
    wrong.clothes.top.piece = 'tshrit'
    wrong.person.hair.style = 'pony tail'
    wrong.person.height = 168
    wrong.mood.name = 'happy'
    wrong.moood = {}
    delete wrong.person.seed
    const told = problems(wrong), of = (path: string) => told.find((p) => p.path === path)!
    expect(told.map((p) => p.path).sort()).toEqual(['clothes.top.piece', 'mood.name', 'moood', 'person.hair.style', 'person.height', 'person.seed'])
    expect(of('clothes.top.piece')).toMatchObject({ got: 'tshrit', nearest: 'tshirt', accepts: Object.keys(PIECES.top) })
    expect(of('person.hair.style').nearest).toBe('ponytail')
    expect(of('moood').nearest).toBe('mood')
    expect(of('mood.name').accepts).toEqual(Object.keys(MOODS))
    // she is a woman, so the range is that of women
    expect(of('person.height').message).toMatch(/168.*1\.4 to 1\.92/)
    let said = ''
    try { readCharacter(wrong) } catch (why) { said = (why as Error).message }
    for (const { path } of told) expect(said).toContain(path)
  })

  it.each([
    ['person.age', 17], ['person.age', 91], ['person.age', '34'], ['person.age', null], ['person.seed', 1.5], ['person.seed', -1], ['person.seed', 2 ** 32], ['person.sex', 1.1], ['person.fat', 0.5], ['person.muscle', 23], ['person.fatPattern', -0.1],
    ['person.proportions.legs', 2.6], ['person.proportions.shoulders', 1.6], ['person.posture.back', 3], ['person.skin.melanin', 1.01], ['person.origins.africa', -1], ['person.origins.africa', 1e300], ['person.face', { nose: 1 }], ['person.face', { jaw: 3 }],
    ['person.face.chin', 2.6], ['person.face.chin', undefined], ['person.face.chin', '1'], ['person.hair.part', -1.1], ['person.hair.tips', -0.1], ['person.hair.curls', 1], ['person.sides', undefined], ['person.sides.ears', 0], ['person.sides.smile', 1.01],
    ['person.hair.color', 'grey'], ['person.hair.beard', 'moustache'], ['person.hair.loss', 'all'], ['person.hair', 'bob'], ['person.weight', 64], ['person.eyes', {}], ['person.origins', { europe: 0, africa: 0, americas: 0, eastAsia: 0, westAsia: 0 }],
    ['clothes.over', { piece: 'jacket', color: '#000000' }], ['clothes.socks', { piece: 'socks', color: '#000000' }], ['clothes.bottom', undefined], ['clothes.shoes', undefined], ['clothes.hat', {}], ['clothes', undefined], ['clothes', []],
    ['clothes.top.color', 'navy'], ['clothes.top.color', '#fff'], ['clothes.top.color', 'url(https://example.com/a.png)'], ['clothes.top.color', undefined], ['clothes.top.image', 'https://example.com/a.png'],
    ['mood.strength', 1.2], ['mood.strength', undefined], ['mood', 'smile'], ['move.name', 'fly'], ['move.speed', 9], ['move.depth', 1], ['move.to', [1, 0, 0]], ['name', ''], ['name', 'a'.repeat(41)], ['name', 'a\nb'], ['name', 'a\u202eb'], ['name', '\ud800'], ['name', 7],
    ['format', 'gltf'], ['format', undefined], ['version', '1'], ['version', 0], ['version', undefined], ['version', 1.5], ['person', undefined], ['image', 'a.png'],
  ])('%s cannot be %j', (path, value) => {
    const told = problems(withThis(path, value))
    expect(told.length).toBeGreaterThan(0)
    for (const p of told) expect(p.path === path || p.path.startsWith(`${path}.`), p.path).toBe(true)
    for (const p of told) expect(p.message).toContain(p.path)
  })

  it('a newer version says so, and nothing about what this one cannot know', () => {
    const told = problems({ ...(withThis('version', 3) as object), wings: {}, person: {} })
    expect(told.map((p) => p.path)).toEqual(['version'])
    expect(told[0].message).toMatch(/3.*up to 2/)
    expect(() => fromLink(toLink(sample()).replace('=2_', '=3_'))).toThrow(/up to 2/)
  })

  it.each([['1'], ['2'], [0], [-1], [1.5], [null], [undefined], [{}], ['two']])('a version of %j is the one thing told, whichever version the rest is of', (version) => {
    for (const person of [made[0], saved[0]]) {
      const file = JSON.parse(writeCharacter(createCharacter({ person }))) as Character, told = problems({ ...file, version })
      expect(told.map((p) => p.path)).toEqual(['version'])
      expect(told[0].message).toMatch(/\b1 or 2\b/)
      // what is no character of ours at all is told as well
      expect(problems({ ...file, version, format: 'gltf' }).map((p) => p.path)).toEqual(['format', 'version'])
    }
  })
  it.each([1, 2])('a file of version %i is told everything else that is wrong', (version) => {
    const file = JSON.parse(writeCharacter(createCharacter({ person: version === 1 ? saved[0] : made[0] }))) as Character
    expect(file.version).toBe(version)
    expect(problems({ ...file, person: { ...file.person, age: 17, height: 'tall' } }).map((p) => p.path)).toEqual(['person.age', 'person.height'])
  })
  it('a name or a key that is like none of ours may come from a newer version, and the answer says so', () => {
    for (const [path, value] of [['clothes.top.piece', 'kimono'], ['clothes.top.print', 'stripes'], ['wings', {}], ['move.name', 'fly']] as const) expect(problems(withThis(path, value))[0].message, path).toMatch(/A newer humanbuilder3d may know more/)
    expect(problems(withThis('clothes.top.piece', 'tshrit'))[0].message).not.toMatch(/newer/)
  })

  it('what is no JSON, or no object, says where it breaks', () => {
    expect(problems('{ "format": "humanbuilder3d", }')[0].message).toMatch(/not JSON/)
    for (const it of ['', 'null', '[]', '"a"', '7', null, undefined, [], 7]) expect(problems(it).length).toBe(1)
  })

  it('a link with a mistake says it as a file would', () => {
    const link = toLink(sample())
    const of = (text: string) => { try { fromLink(text) } catch (why) { return (why as CharacterError).problems.map((p) => p.path) } return [] }
    expect(of(link.replace('tshirt', 'tshrit'))).toEqual(['clothes.top.piece'])
    expect(of(link.replace('_7_', '_x_'))).toEqual(['person.seed'])
    expect(of(`${link}${'_1'.repeat(20)}`)).toEqual(['character'])
    expect(of(`character=1_${'a'.repeat(5000)}`)).toEqual(['character'])
    expect(of('character=')).toEqual(['character'])
    expect(of('lang=pt')).toEqual(['character'])
    expect(of(link.replace('_Ana_', '_*zz_'))).toEqual(['name'])
    expect(of(link.replace('_Ana_', '_*ff_'))).toEqual(['name'])
  })

  it('what is made in code is held to the same', () => {
    expect(() => createCharacter({ person: { seed: 7 }, clothes: { top: { color: 'navy' } } })).toThrow(CharacterError)
    expect(() => createCharacter({ person: { seed: 7 }, clothes: { hat: {} } as never })).toThrow(/hat/)
    expect(() => createCharacter({ person: { seed: 7 }, mode: 1 } as never)).toThrow(/mode/)
    expect(() => createCharacter({ person: { seed: 7, height: 3 } })).toThrow(/height/)
    expect(() => writeCharacter({ ...sample(), name: 'a\nb' })).toThrow(/name/)
    expect(createCharacter({ person: { seed: 7 } })).toEqual(createCharacter({ person: createPerson({ seed: 7 }) }))
  })
})

describe('a character from a stranger', () => {
  it('cannot be endless, nor make the answer endless', () => {
    expect(problems(' '.repeat(20_000) + writeCharacter(sample())).map((p) => p.message).join()).toMatch(/long/)
    expect(problems('['.repeat(15_000)).length).toBe(1)
    const many = { ...(withThis('name', 'x'.repeat(9000)) as object), ...Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`k${i}`, 'y'.repeat(100)])) }
    try { readCharacter(many as never) } catch (why) { expect((why as Error).message.length).toBeLessThan(12_000) }
  })

  it('cannot reach what objects share', () => {
    const text = writeCharacter(sample())
    for (const key of ['__proto__', 'constructor', 'toString']) {
      expect(problems(text.replace('"name"', `"${key}": { "polluted": 1 }, "name"`)).map((p) => p.path), key).toEqual([key])
      expect(problems(withThis('clothes.top.piece', key)).map((p) => p.path)).toEqual(['clothes.top.piece'])
      expect(problems(withThis('move', { name: key })).map((p) => p.path)).toEqual(['move.name'])
      expect(problems(withThis('mood.name', key)).map((p) => p.path)).toEqual(['mood.name'])
    }
    expect(({} as { polluted?: number }).polluted).toBeUndefined()
    // what only its prototype has is not in it
    expect(problems(Object.create(sample())).map((p) => p.path)).toContain('person')
  })

  it('is read into a new object, which shares nothing with what came', () => {
    const given = sample(), read = readCharacter(given)
    expect(read).toEqual(given)
    given.person.hair.style = 'bob'
    given.clothes.top.color = '#000000'
    expect(read).toEqual(sample())
  })

  it('a link may be pasted with the spaces and the line break around it', () => {
    expect(fromLink(`  https://example.com/demo?${toLink(sample())}\n`)).toEqual(sample())
    expect(fromLink(`${toLink(sample())}\n`)).toEqual(sample())
  })

  it('may name its schema for an editor, which nobody opens', () => {
    expect(readCharacter({ $schema: './node_modules/humanbuilder3d/schema/character-1.json', ...sample() } as never)).toEqual(sample())
    expect(problems({ $schema: 7, ...sample() }).map((p) => p.path)).toEqual(['$schema'])
  })
})

/** As much of JSON Schema as ours uses, read by itself, so that the schema is held to the reader and not to its own table. */
function fits(schema: any, value: any): boolean {
  if (schema.anyOf) return schema.anyOf.some((one: any) => fits(one, value))
  if ('const' in schema) return value === schema.const
  if (schema.enum) return schema.enum.includes(value)
  if (schema.type === 'integer') { if (!Number.isInteger(value)) return false } else if (schema.type === 'object') { if (!value || typeof value !== 'object' || Array.isArray(value)) return false } else if (typeof value !== schema.type) return false
  if (schema.type === 'object') return (schema.required ?? []).every((k: string) => Object.hasOwn(value, k)) && Object.keys(value).every((k) => (Object.hasOwn(schema.properties, k) ? fits(schema.properties[k], value[k]) : schema.additionalProperties !== false))
  if (schema.type === 'string') return [...value].length >= (schema.minLength ?? 0) && [...value].length <= (schema.maxLength ?? Infinity) && (!schema.pattern || new RegExp(schema.pattern, 'u').test(value))
  return value >= (schema.minimum ?? -Infinity) && value <= (schema.maximum ?? Infinity)
}

describe('the schema', () => {
  const schema = characterSchema()
  it('takes whoever the library writes', () => {
    const first = characterSchema(1)
    for (const person of everybody) { const file = JSON.parse(writeCharacter(createCharacter({ person }))) as Character; expect(file.version).toBe(person.traits ? 2 : 1); expect(fits(file.version === 1 ? first : schema, file)).toBe(true); expect(fits(file.version === 1 ? schema : first, file)).toBe(false) }
    expect(fits(schema, sample())).toBe(true)
  })

  it('turns away what the library does', () => {
    for (const [path, value] of [['person.age', 17], ['person.hair.style', 'mohawk'], ['person.weight', 64], ['clothes.top.color', 'navy'], ['clothes.over', { piece: 'jacket', color: '#000000' }], ['clothes.bottom', undefined], ['mood.strength', 2], ['move.name', 'fly'], ['move.depth', 1], ['name', ''], ['name', 'a\nb'], ['image', 'a.png'], ['version', 3]] as const)
      expect(fits(schema, withThis(path, value)), path).toBe(false)
  })

  it('is one with the lists of garments and of moves', () => {
    const text = JSON.stringify(schema)
    for (const pieces of Object.values(PIECES)) for (const name of Object.keys(pieces)) expect(text).toContain(`"${name}"`)
    for (const [name, { options }] of Object.entries(MOVES)) {
      expect(readCharacter(withThis('move', { name }) as never).move).toEqual({ name })
      for (const [option, { range }] of Object.entries(options)) for (const value of range) {
        const move = { name, [option]: value }
        expect(fits(schema, withThis('move', move))).toBe(true)
        expect(fromLink(toLink(readCharacter(withThis('move', move) as never))).move).toEqual(move)
      }
    }
  })
})

it('works in Node, and never opens three.js', () => {
  const here = JSON.stringify(new URL('./character.ts', import.meta.url).href)
  const script = `import { registerHooks } from 'node:module'
registerHooks({ resolve(name, context, next) { if (/^three(\\/|$)/.test(name)) throw new Error('three.js was opened by ' + context.parentURL); return next(name, context) } })
const { createCharacter, fromLink, personOf, readCharacter, toLink, writeCharacter } = await import(${here})
const one = createCharacter({ person: { seed: 7 } })
console.log(JSON.stringify([personOf(readCharacter(writeCharacter(one))), personOf(fromLink(toLink(one)))]))`
  const [file, link] = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' })) as Person[], here2 = personOf(createCharacter({ person: { seed: 7 } }))
  expect(file).toEqual(here2)
  expect(link).toEqual(here2)
})
