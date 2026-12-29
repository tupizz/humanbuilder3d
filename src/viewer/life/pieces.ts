/** Something big on its way to another thread in many small messages: copied all at once it would stop the picture. */

/** objects of a list in one message */
const MOST = 500

/** `at`: the names that lead there; `more`: goes on with a list; the last one has neither */
export type Piece = { at: string[]; value: unknown } | { at: string[]; more: unknown[] } | { all: true }

function* parts(of: object, at: string[]): Generator<Piece> {
  for (const [name, value] of Object.entries(of)) {
    const here = [...at, name]
    if (Array.isArray(value) && value.length > MOST) for (let i = 0; i < value.length; i += MOST) yield { at: here, more: value.slice(i, i + MOST) }
    else if (value && Object.getPrototypeOf(value) === Object.prototype) {
      yield { at: here, value: {} }
      yield* parts(value, here)
    } else yield { at: here, value }
  }
}

export function* pieces(of: object): Generator<Piece> {
  yield* parts(of, [])
  yield { all: true }
}

/** Takes the pieces in the order they were sent, and answers with the whole after the last one. */
export function gathering<T>(): (piece: Piece) => T | undefined {
  const whole: Record<string, any> = {}
  return (piece) => {
    if ('all' in piece) return whole as T
    const last = piece.at.at(-1)!, into = piece.at.slice(0, -1).reduce((o, name) => o[name], whole)
    if ('value' in piece) into[last] = piece.value
    else (into[last] ??= []).push(...piece.more)
  }
}
