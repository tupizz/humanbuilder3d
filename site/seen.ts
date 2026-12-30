/** The library as the examples get it, for the pictures of `site/media.ts` alone: the page keeps hold of its people, so that the picture is taken when somebody is in the right place. */
import { People } from '../src/three/index.ts'

export * from '../src/three/index.ts'
const create = People.create
People.create = async (...asked) => ((window as unknown as { PEOPLE: People }).PEOPLE = await create.apply(People, asked))
