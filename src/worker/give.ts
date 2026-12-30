/** What a worker gives away for good, so that it goes over to the page without a copy. */

/**
 * The memory of all arrays in `what`, each once, for the `transfer` of a message. Whoever gives it cannot read it any more.
 * An array that is only a part of its memory is left out, and so is copied: the rest may belong to somebody else.
 */
export function memoryOf(...what: unknown[]): ArrayBuffer[] {
  const all = new Set<ArrayBuffer>(), look = (value: unknown): void => {
    if (ArrayBuffer.isView(value)) {
      if (value.buffer instanceof ArrayBuffer && value.byteLength === value.buffer.byteLength) all.add(value.buffer)
    } else if (value && typeof value === 'object') Object.values(value).forEach(look)
  }
  look(what)
  return [...all]
}
