export async function bytes(url: URL): Promise<Uint8Array> {
  const answer = await fetch(url)
  if (!answer.ok) throw new Error(`${url.pathname.split('/').pop()}: ${answer.status}`)
  return new Uint8Array(await answer.arrayBuffer())
}
