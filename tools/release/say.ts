/** What a step tells the person who reads the run, and what it hands to the next jobs. Outside GitHub it only prints. */
import { appendFileSync } from 'node:fs'

const { GITHUB_OUTPUT, GITHUB_STEP_SUMMARY, GITHUB_ACTIONS } = process.env

export const tell = (markdown: string): void => {
  console.log(markdown)
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `${markdown}\n\n`)
}
export const hand = (values: Record<string, string>): void => {
  for (const [name, value] of Object.entries(values)) {
    if (/[\r\n]/.test(value)) throw new Error(`${name} has more than one line`)
    if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `${name}=${value}\n`)
  }
}
/** Runs a script, and ends it in red with one plain message when something is wrong. */
export const main = async (script: () => Promise<void>): Promise<void> => {
  try {
    await script()
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error)
    tell(`**Stopped.** ${why}`)
    if (GITHUB_ACTIONS) console.log(`::error::${why.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')}`)
    process.exitCode = 1
  }
}
