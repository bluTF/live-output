// Ending and polling share a file: the poll ends commands, and every end has to
// start the poll, which clears the row away again.
import type { EngineInterface, Timer } from 'claude-code'

import type { Entry } from '../types'
import { endOf, finishedIn, isMasked, lastLinesOf } from './ends'
import type { End } from './ends'
import { claim, isAwaitingAny } from './files'
import { syncPane } from './pane'
import { dropEntries, readMore } from './reading'
import { followEnd } from './scrolling'
import {
  changeEntries,
  changeEntry,
  entriesNow,
  readEntries,
  readIsOff,
  readIsUnfolded,
  readOpened,
  updateEntries,
  updateIsUnfolded,
  updateNow,
} from './state'
import { MAX_ROWS, openedOf, visibleOf } from './view'

const POLL_MS = 500
const LIVE_AFTER_MS = 1000
// Claude waits for these, and most are short checks nobody has to see.
const BLOCKING_LIVE_AFTER_MS = 10_000
const LINGER_OK_MS = 5000
const LINGER_FAILED_MS = 30_000

// Reading and ending take turns, or one would undo what the other wrote.
let turn: Promise<unknown> = Promise.resolve()
let timer: Timer | undefined
let isPolling = false

export const inTurn = <T,>(work: () => Promise<T>): Promise<T> => {
  const done = turn.then(work)
  turn = done.catch(() => undefined)

  return done
}

export function start($: EngineInterface): void {
  timer ??= $.clock.every(POLL_MS, () => void poll($))
}

const stop = (): void => {
  timer?.cancel()
  timer = undefined
}

async function finish($: EngineInterface, id: string, end: End & { lines?: string[] }) {
  // Nobody sees it end, and nothing would clear it away.
  if (await readIsOff($)) return dropEntries($, one => one.id === id)

  const endedAt = await $.clock.now()
  await updateEntries($, list =>
    list.map(one =>
      one.id === id && one.status === 'running'
        ? {
            ...one,
            endedAt,
            ...(end.status === 'ok' && isMasked(one.command)
              ? { status: 'unknown' as const, note: 'exit code hidden' }
              : { status: end.status, note: end.note ?? '' }),
            lines: end.lines ?? one.lines,
          }
        : one,
    ),
  )
  start($)
}

/** Reads what is left of an ending command and answers with its lines. */
async function readLast($: EngineInterface, entry: Entry): Promise<string[]> {
  const last = await readMore($, entry, await $.clock.now()).catch(() => undefined)
  if (last !== undefined) await changeEntry($, entry.id, last.patch)

  return last?.patch.lines ?? entry.lines
}

/** Ends a foreground command, whose result holds its output once more. */
export function finishCall($: EngineInterface, id: string, end: End, result: string[] = []) {
  return inTurn(async () => {
    const entry = (await entriesNow($)).find(one => one.id === id)
    if (entry?.status !== 'running') return
    const lines = lastLinesOf(await readLast($, entry), result)
    await finish($, id, { ...end, lines })
  })
}

/** Ends the background commands that a notification of the engine names. */
export async function finishTasks($: EngineInterface, text: string) {
  if (!text.includes('<task-notification>')) return
  await inTurn(async () => {
    for (const { taskId, ...end } of finishedIn(text)) {
      const entry = (await entriesNow($)).find(one => one.taskId === taskId)
      if (entry?.status !== 'running') continue
      const { lines } = endOf(await readLast($, entry), true)
      await finish($, entry.id, { ...end, lines })
    }
  })
}

type Step = { id: string; patch?: Partial<Entry>; end?: End & { lines?: string[] } }

/** What the new output of a running command changes, and whether it ends it. */
async function follow($: EngineInterface, entry: Entry, at: number): Promise<Step> {
  const more = await readMore($, entry, at).catch(() => undefined)
  const patch = more?.patch
  const firstOutputAt = patch?.firstOutputAt ?? entry.firstOutputAt
  const isLongEnough =
    entry.taskId !== undefined || at - entry.startedAt >= BLOCKING_LIVE_AFTER_MS
  const isLive =
    entry.isLive ||
    (isLongEnough && firstOutputAt !== undefined && at - firstOutputAt >= LIVE_AFTER_MS)
  const step: Step = { id: entry.id }
  if (patch !== undefined || isLive !== entry.isLive) step.patch = { ...patch, isLive }
  if (more?.end !== undefined) return { ...step, end: more.end }
  if (more !== undefined || entry.taskId === undefined) return step

  // Nothing followed, so a last line that looks like the end is the end.
  const { lines, end } = endOf(entry.lines, true)

  return end === undefined ? step : { ...step, end: { ...end, lines } }
}

async function followAll($: EngineInterface, at: number) {
  const steps: Step[] = []
  for (const entry of await readEntries($)) {
    if (entry.status === 'running') steps.push(await follow($, entry, at))
  }

  const patches = new Map<string, Partial<Entry>>()
  for (const { id, patch } of steps) if (patch !== undefined) patches.set(id, patch)
  if (patches.size > 0) await changeEntries($, patches)
  for (const { id, end } of steps) if (end !== undefined) await finish($, id, end)
}

/** Takes away the rows of commands that ended long enough ago. */
async function clearLingered($: EngineInterface, at: number, openedId: string) {
  const hasLingered = (one: Entry) =>
    one.endedAt !== undefined && at - one.endedAt >= (one.status === 'failed' ? LINGER_FAILED_MS : LINGER_OK_MS)
  const isGone = (one: Entry) =>
    one.endedAt !== undefined &&
    (!one.isLive || (hasLingered(one) && one.id !== openedId))
  const list = await readEntries($)
  if (list.some(one => hasLingered(one) && one.isRowGone !== true)) {
    await updateEntries($, all =>
      all.map(one => (hasLingered(one) ? { ...one, isRowGone: true } : one)),
    )
  }
  if (list.some(isGone)) await dropEntries($, isGone)
}

async function poll($: EngineInterface): Promise<void> {
  if (isPolling) return
  isPolling = true
  try {
    // Turning it on again starts the timer and reads on from there.
    if (await readIsOff($)) return stop()
    const at = await $.clock.now()
    await inTurn(async () => {
      await claim($)
      await followAll($, at)
    })

    const openedId = await readOpened($)
    await clearLingered($, at, openedId)

    const left = await readEntries($)
    if (visibleOf(left).length > 0) await updateNow($, () => at)
    await syncPane($)
    // The next time there are too many, they start folded again.
    if (visibleOf(left).length <= MAX_ROWS && (await readIsUnfolded($))) {
      await updateIsUnfolded($, () => false)
    }

    // With several commands in the pane, its end is not the newest line.
    if (openedOf(left, openedId) !== undefined) await followEnd($)

    // An ended command that is only open for reading needs no more polling.
    if (left.every(one => one.isRowGone === true) && !isAwaitingAny()) stop()
  } finally {
    isPolling = false
  }
}
