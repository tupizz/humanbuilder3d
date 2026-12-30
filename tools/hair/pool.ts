/** Hands a list out to workers that run the same file, and gathers what they post. */
import { Worker } from 'node:worker_threads'

export async function shared<T>(file: string, items: unknown[], workers: number): Promise<T[]> {
  const all: T[] = []
  await Promise.all(Array.from({ length: workers }, (_, w) => new Promise<void>((done, failed) => {
    const worker = new Worker(new URL(file), { argv: process.argv.slice(2), workerData: items.filter((_, i) => i % workers === w) })
    worker.on('message', (one: T) => all.push(one)).on('error', failed).on('exit', () => done())
  })))
  return all
}
