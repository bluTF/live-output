import type { Entry } from '../types'

export type End = Pick<Entry, 'status' | 'note'>

export type Finished = End & { taskId: string }

const MASKED = /(?:(?:^|[&|])\s*exit\s+0|\|\|\s*(?:true|:))$/
// They end well whatever ran before them.
const MESSAGE = /^(?:echo|printf|write-host|write-output)\b/i

/** True when the command hides its own exit code. */
export const isMasked = (command: string): boolean => {
  const last = command
    .split(/[;\n]/)
    .map(one => one.replace(/^[\s({]+/, '').replace(/[\s)}]+$/, ''))
    .findLast(one => one !== '' && !MESSAGE.test(one))

  return last !== undefined && MASKED.test(last)
}

const tagOf = (block: string, tag: string): string | undefined =>
  new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(block)?.[1]?.trim()

/** Reads the ends of background tasks out of the engine's notifications. */
export const finishedIn = (text: string): Finished[] =>
  text
    .split('<task-notification>')
    .slice(1)
    .flatMap((block): Finished[] => {
      const taskId = tagOf(block, 'task-id')
      const status = tagOf(block, 'status')
      if (taskId === undefined || status === undefined) return []

      // Only at the end: the description before it may name one as well.
      const code = /exit code (-?\d+)\)?$/.exec(tagOf(block, 'summary') ?? '')?.[1]
      if (code !== undefined && code !== '0') {
        return [{ taskId, status: 'failed' as const, note: `exit ${code}` }]
      }
      if (status === 'completed') return [{ taskId, status: 'ok' as const }]

      const isStopped = status === 'killed' || status === 'stopped'

      return [{ taskId, status: isStopped ? 'stopped' : 'failed', note: status }]
    })

/**
 * Removes the engine's closing line, '[killed]' or '[exited with code 1]', and
 * tells how the command ended. A command could print such a line itself, so it
 * only counts after an empty line, or once 'isSettled' says the output is over.
 */
export const endOf = (lines: readonly string[], isSettled = false): { lines: string[]; end?: End } => {
  const match = /^\[(?:(killed)|exited with code (-?\d+))\]$/.exec(lines.at(-1) ?? '')
  // The engine writes a line break first, which leaves an empty line only if
  // the output ended with one too.
  const hasGap = lines.at(-2) === ''
  if (match === null || (!hasGap && !isSettled)) return { lines: [...lines] }

  const code = match[2]
  const end: End =
    code === undefined
      ? { status: 'stopped', note: 'killed' }
      : code === '0'
        ? { status: 'ok' }
        : { status: 'failed', note: `exit ${code}` }

  return { lines: lines.slice(0, hasGap ? -2 : -1), end }
}

/**
 * The last lines of a command that ended. Its result may hold only the start of
 * a long output, and then the lines read while it ran are the newer ones.
 */
export const lastLinesOf = (live: readonly string[], result: readonly string[]): string[] => {
  const newest = live.map(one => one.trim()).filter(one => one !== '').slice(-2)
  // The very last line may have been read half.
  const isWhole =
    newest.length === 0 || result.some(one => newest.some(line => one.trim().startsWith(line)))

  return [...(isWhole && result.length > 0 ? result : live)]
}
