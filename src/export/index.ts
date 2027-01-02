import { fold } from '../body/folds.ts'
import { forward, skinMatrices } from '../body/pose.ts'
import { grounded, POSES } from '../body/poses.ts'
import { relax, relaxed } from '../body/relax.ts'
import { bone } from '../body/skeleton.ts'
import { MARK } from '../body/skin.ts'
import { CharacterError, clothesOf, personOf, readCharacter, type Character } from '../character/character.ts'
import type { MoveName } from '../character/lists.ts'
import { clothCoordinates } from '../clothes/fabric.ts'
import { facing, fitter } from '../clothes/moves.ts'
import { creased, outfit } from '../clothes/outfit.ts'
import { buildHair } from '../hair/build.ts'
import { thinned } from '../levels/thin.ts'
import { loadClothLevels, closeShirt, garmentLevels, reducedCloth } from '../clothes/levels.ts'
import { styleOf } from '../clothes/style.ts'
import { LAID, painted, rootOn, shapeWhole, underHair } from '../person/whole.ts'
import { allowed, assets, copyright, curve } from './data.ts'
import { dressedSkin, finishFit, rollingHem, tuckDistantSkin } from './dress.ts'
import { face } from './face.ts'
import { document, exportJoints } from './glb.ts'
import { boneMaps } from './maps.ts'
import { requested } from './licences.ts'
import { motions } from './motion.ts'
import { posedNeck } from './neck.ts'
import { relief, seamCoordinates, seamMap } from './relief.ts'
import { complexion, hairMap, iris, linear, ribbonLayers, skinPaint, weave } from './paint.ts'
import { atlas } from './atlas.ts'
import { addLayer, clothDensity, leather, onCloth, thinLines } from './fabric.ts'
import { glbPatterns, glbPieces } from './pieces.ts'

export { boneMaps, type BoneMap } from './maps.ts'

const sizes = ['close', 'medium', 'far'] as const
export interface ExportOptions {
  size?: typeof sizes[number]
  /** Include 52 editable ARKit targets. Otherwise the character's mood is baked into the mesh. */
  expressions?: boolean
  /** Extra clips besides the sheet's own move. Defaults to all eligible moves. */
  moves?: readonly MoveName[]
  /** A pose from the body studio for the first frame. */
  pose?: 'stand' | 'armsUp'
}

// A field can be newer than the sheet reader too. Keep its structured problems
// and identify the garment even when the reader rejects the sheet first.
function sheetForExport(source: Character | string) {
  try { return readCharacter(source) }
  catch (error) {
    if (!(error instanceof CharacterError) || !error.problems.some(p => p.path.startsWith('clothes.'))) throw error
    const { clothes } = typeof source === 'string' ? JSON.parse(source.replace(/^\ufeff/, '')) : source
    throw new CharacterError(error.problems.map(problem => {
      const place = /^clothes\.([^.]+)\./.exec(problem.path)?.[1]
      const piece = place && clothes?.[place]?.piece
      if (!place || !glbPieces.get(place)?.includes(piece)) return problem
      return { ...problem, message: `For "${piece}", ${problem.message}` }
    }))
  }
}

/** Make a portable, self-contained character from a versioned sheet. */
export async function exportGLB(source: Character | string, options: ExportOptions = {}) {
  const character = sheetForExport(source), { selections, skipped } = requested(await allowed(), character.move, options.moves)
  const level = sizes.indexOf(options.size ?? 'close'), poseName = options.pose ?? 'stand'
  if (level < 0) throw new RangeError('Size must be close, medium or far.')
  if (poseName !== 'stand' && poseName !== 'armsUp') throw new RangeError('Pose must be stand or armsUp.')
  const unsupported: string[] = []
  for (const [place, garment] of Object.entries(character.clothes)) {
    const fields = Object.keys(garment).filter(field => field !== 'piece' && field !== 'color' && field !== 'pattern')
    if (garment.pattern !== undefined && !glbPatterns.has(garment.pattern)) fields.push('pattern "' + garment.pattern + '"')
    if (!glbPieces.get(place)?.includes(garment.piece) || fields.length)
      unsupported.push(`"${garment.piece}"` + (fields.length ? ` (${fields.join(', ')})` : ''))
  }
  if (unsupported.length) throw new RangeError(`The exporter cannot draw ${unsupported.join(', ')}.`)
  const person = personOf(character), colors = clothesOf(character)
  const { body: data, plan, design, base, levels, folds, credits } = await assets(), onto = levels[level - 1]
  const shape = shapeWhole(data, base, plan, person), { body, measures, scale } = shape
  if (colors.pieces) await loadClothLevels()
  const worn = outfit(design(styleOf(colors.pieces)), body, measures), hair = buildHair(person, shape.head, underHair(plan, shape, worn))
  const roots = rootOn({ ...worn.shirt, positions: worn.shirt.positions.subarray(0, worn.shirt.outer * 3) }, hair.parts.head, LAID)
  const whole = painted(data, plan, person, shape, hair.strands.head)
  const rest = exportJoints(whole), clips = await motions(person, measures, selections, curve)
  const pose = grounded(measures, POSES[poseName])
  const doc = document(rest, pose, character.name ?? 'Character', copyright)
  const { top, bottom } = character.clothes, short = worn.ankle[0] < 0
  const plain = (!top.pattern && !worn.long) || (!bottom.pattern && !short)
  const [skin, eyes, locks, cloth] = await Promise.all([complexion(whole, level), iris(person, level), hairMap(level), plain && weave()])
  const strands = doc.texture('Strands', locks), editable = options.expressions ?? false
  const materials = {
    skin: doc.material('Skin', 0.58, undefined, doc.texture('Complexion', skin), { specular: 0.65 }),
    eye: doc.material('Eyes', 0.35, undefined, doc.texture('Iris', eyes), { specular: 0.15 }),
    hair: ribbonLayers(doc, hair, level, strands, whole.head.origin[1], editable),
  }
  const fabric = cloth ? doc.texture('Weave', cloth) : undefined
  const hem = !worn.long || !short ? doc.texture('Hem', await seamMap(), true) : undefined
  const roll = worn.long || short ? doc.texture('Rolled hem', await seamMap(true), true) : undefined
  const world = forward(rest, pose), matrices = skinMatrices(rest, world)
  const offset = fold(folds, world, scale, new Float32Array(body.positions.length))
  relax(relaxed(body.positions, body.indices, rest, scale), body.positions, body.skinIndex, body.skinWeight, matrices, offset)
  const { positions, normals } = dressedSkin(body, worn, offset)
  const groups: number[][] = [[], [], []]
  data.worn.mark.forEach((mark, t) => {
    if (mark === MARK.hidden || plan.hidden[t] || worn.hidden[t]) return
    const a = body.indices[3 * t], b = body.indices[3 * t + 1], c = body.indices[3 * t + 2]
    if (a === b || b === c || a === c) return
    const group = mark === MARK.shoe ? 1 : mark === MARK.sole ? 2 : 0
    groups[group].push(a, b, c)
  })
  const [bare, shoes, sole] = groups.map(g => onto ? thinned(g, onto.body) : Uint32Array.from(g))
  if (level === 2 && colors.pieces) tuckDistantSkin(body, worn, bare, positions, rest[bone('foot_l')][1])
  const surface = { positions, normals, skinIndex: body.skinIndex, skinWeight: body.skinWeight }
  doc.mesh('skin', [{ ...surface, indices: bare, ...skinPaint(whole.paint.body, positions), material: materials.skin }])
  if (shoes.length) doc.mesh('shoes', [
    await leather(doc, { ...surface, indices: shoes }, body.positions, character.clothes.shoes, level),
    { ...surface, indices: sole, material: doc.material('Soles', 0.8, linear(0xc9c6bf)) },
  ])
  const fitted = fitter(worn, body, measures)(pose, offset)
  const walk = clips.find(clip => clip.name === 'walk')
  finishFit(worn, fitted, pose, world, matrices, walk)
  const maps = garmentLevels(worn, levels.slice(0, level))
  for (const key of ['shirt', 'trousers'] as const) {
    const g = worn[key], shirt = key === 'shirt', name = shirt ? 'top' : 'bottom'
    const full = shirt ? g.indices : worn.worn
    const indices = level ? reducedCloth(g, full, maps[key], shirt && worn.long)[level - 1] : shirt ? closeShirt(worn) : full
    const positions = shirt ? fitted.subarray(0, g.positions.length) : fitted.subarray(worn.shirt.positions.length)
    const piece = character.clothes[name], turned = shirt ? worn.long : short
    const normals = new Float32Array(positions.length), posed = facing(g)(positions, matrices, normals)
    const coords = piece.pattern || turned ? clothCoordinates(g, worn) : undefined
    coords?.armholes?.(posed, world)
    if (piece.pattern) coords?.course.fit(posed, indices)
    if (level < 2) relief(worn, shirt, creased(world.position), normals, coords?.grain)
    const surface = { ...g, positions, indices, normals, ...seamCoordinates(positions, normals, indices, g.fromEdge) }
    if (!shirt && !short && colors.pieces && walk) Object.assign(surface, rollingHem(worn))
    const finish = { doubleSided: true, normalMap: turned ? roll : hem }
    if (coords) {
      const sample = onCloth(piece, g.positions, posed, coords, !shirt, turned)
      const { mesh, image } = await atlas(surface, g.positions, sample, clothDensity[level], thinLines(piece, level))
      doc.mesh(name, [{ ...mesh, material: doc.material(name, 0.92, undefined, doc.texture(name, image), { ...finish, specular: 0.5 }) }])
    } else {
      const uv = new Float32Array(positions.length / 3 * 2)
      for (let i = 0; i < positions.length; i += 3) uv.set([(positions[i] + 0.45 * positions[i + 2]) * 39, positions[i + 1] * 39], i / 3 * 2)
      doc.mesh(name, [{ ...surface, uv, material: doc.material(name, 0.91, linear(colors[key]), fabric, finish) }])
    }
  }
  for (const layer of worn.layers) {
    const piece = character.clothes[layer.slot]
    if (!piece) throw new Error('Missing garment for ' + layer.slot)
    await addLayer(doc, layer, piece, body.positions, offset, level)
  }
  // Carry the locks by the same shirt vertices as on the page, before the skeleton bends them.
  roots.share.forEach((share, v) => {
    if (!share) return
    for (let k = 0; k < 3; k++) {
      const from = roots.on[v] * 3 + k
      hair.parts.head.positions[v * 3 + k] += share * (fitted[from] - worn.shirt.positions[from])
    }
  })
  doc.mesh('hair-head', materials.hair('head'))
  const posed = posedNeck(plan, whole.worn, offset, groups[0], normals, matrices)
  const head = plan.indices.filter((_, i) => !worn.hidden[plan.of[Math.floor(i / 3)]])
  await face(doc, whole, base, person, plan, onto ? thinned(head, onto.head) : head, posed, hair, level, materials, editable, character.mood)
  doc.clip({ name: poseName, poses: [pose, pose], metres: 0, sources: [] })
  for (const clip of clips) doc.clip(clip)
  const walkSpeed = walk?.speed
  return { glb: doc.finish(), credits, maps: boneMaps(), skipped, walkSpeed }
}
