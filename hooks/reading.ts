import type { EngineInterface } from 'claude-code'

import type { Counter, Entry } from '../types'
import { countLine } from './counters'
import { endOf } from './ends'
import type { End } from './ends'
import { carryOf, linesOf, MAX_LINES, stepsOf } from './lines'
import { entriesNow, updateEntries } from './state'
import { isWatching } from './watching'

const TAIL_BYTES = 64 * 1024

type Track = {
  offset: number
  rest: string
  /** How much of 'rest' the counters have seen already. */
  counted: number
  /** The size at which a character was cut in half, until more follows. */
  cutAt?: number
}

type Reading = { patch: Partial<Entry> & { lines: string[] }; end?: End }

// How far the file of each command is read.
const tracks = new Map<string, Track>()

const newTrack = (): Track => ({ offset: 0, rest: '', counted: 0 })

/** The next reading starts at the beginning of the file. */
export const forgetTrack = (id: string): void => {
  tracks.delete(id)
}

export async function dropEntries($: EngineInterface, isGone: (one: Entry) => boolean) {
  for (const one of await entriesNow($)) if (isGone(one)) forgetTrack(one.id)
  await updateEntries($, list => list.filter(one => !isGone(one)))
}

/** Reads what was added, but leaves half a character for the next time. */
async function readAdded(
  $: EngineInterface,
  path: string,
  track: Track,
): Promise<{ added: string; hasSkipped: boolean } | undefined> {
  const { size } = await $.fs.stat(path)
  if (size <= track.offset || size === track.cutAt) return undefined
  const offset = Math.max(track.offset, size - TAIL_BYTES)
  const hasSkipped = offset > track.offset
  let end = size
  let added = await $.fs.read(path, { offset, length: size - offset })
  if (added.endsWith('\uFFFD')) {
    for (let less = 1; less <= 3 && size - less >= offset; less += 1) {
      const length = size - less - offset
      const shorter = length === 0 ? '' : await $.fs.read(path, { offset, length })
      if (shorter.endsWith('\uFFFD')) continue
      added = shorter
      end = size - less
      track.cutAt = size
      break
    }
  }
  track.offset = end
  if (added === '') return undefined

  return { added: hasSkipped ? added.replace(/^\uFFFD{1,3}/, '') : added, hasSkipped }
}

export async function readMore(
  $: EngineInterface,
  entry: Entry,
  at: number,
): Promise<Reading | undefined> {
  if (entry.path === undefined) return undefined
  const held = tracks.get(entry.id)
  const track = held ?? newTrack()
  // After a reload the file is read again, so what was kept is replaced.
  const kept = held === undefined || track.offset === 0 ? [] : entry.lines
  tracks.set(entry.id, track)

  const more = await readAdded($, entry.path, track)
  if (more === undefined) return undefined

  // The last piece may be half a line: it is shown now and finished later.
  const before = more.hasSkipped ? '' : track.rest
  const text = before + more.added
  const shown = linesOf(before).length === 0 ? kept : kept.slice(0, -1)

  const carry = carryOf(text)
  let counters: readonly Counter[] = kept.length === 0 ? [] : entry.counters
  for (const step of stepsOf(text.slice(more.hasSkipped ? 0 : track.counted, carry.countTo))) {
    counters = countLine(counters, step)
  }
  track.rest = carry.rest
  track.counted = carry.counted

  const fresh = linesOf(text)
  const all = [...shown, ...fresh].slice(-MAX_LINES)
  const { lines, end } = entry.taskId === undefined ? { lines: all } : endOf(all)

  return {
    patch: {
      lines,
      counters: [...counters],
      firstOutputAt: entry.firstOutputAt ?? at,
      // Reading the file again after a reload is not new output.
      lastOutputAt: held === undefined ? (entry.lastOutputAt ?? at) : at,
      isWatcher: entry.isWatcher === true || isWatching(entry.command, fresh),
    },
    end,
  }
}

/** The lines of a result. A long output is only whole in a file of its own. */
export async function linesOfResult(
  $: EngineInterface,
  result: { stdout?: string; persistedOutputPath?: string },
): Promise<string[]> {
  const path = result.persistedOutputPath
  const kept =
    path === undefined
      ? undefined
      : await readAdded($, path, newTrack()).catch(() => undefined)

  return linesOf(kept?.added ?? result.stdout ?? '')
}
