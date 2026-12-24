import type { Entry } from '../types'

export const MAX_ROWS = 5
const QUIET_AFTER_MS = 45_000

const COLORS: Record<Entry['status'], string> = {
  running: 'inactive',
  ok: 'success',
  failed: 'error',
  // The theme's own warning color is not reliably orange.
  stopped: '#f0883e',
  unknown: 'inactive',
}

// Muted, and away from the orange of a killed command.
const QUIET_COLOR = '#b5a642'

/** What the drawings can ask for. */
export type Actions = {
  open: (entry: Entry) => Promise<unknown>
  dismiss: (id: string) => Promise<unknown>
  clearAll: () => Promise<unknown>
}

/** The commands that have a row, newest first. */
export const visibleOf = (entries: readonly Entry[]): Entry[] =>
  entries
    .filter(one => one.isLive && one.isRowGone !== true)
    .sort((a, b) => b.startedAt - a.startedAt)

/** The command the person opened, which stays until they close it. */
export const openedOf = (entries: readonly Entry[], id: string): Entry | undefined =>
  entries.find(one => one.id === id)

export const runningOf = (entries: readonly Entry[]): number =>
  entries.filter(one => one.status === 'running').length

const durationOf = (ms: number): string => {
  const seconds = Math.floor(ms / 1000)

  return seconds < 60
    ? `${seconds}s`
    : `${Math.floor(seconds / 60)}m ${seconds % 60}s`
}

export const elapsedOf = (entry: Entry, now: number): string =>
  durationOf((entry.endedAt ?? Math.max(now, entry.startedAt)) - entry.startedAt)

/** The hint for a command that may hang, empty when there is no reason for one. */
export const quietOf = (entry: Entry, now: number): string => {
  if (entry.status !== 'running' || entry.isWatcher === true) return ''
  const silence = now - (entry.lastOutputAt ?? now)

  return silence < QUIET_AFTER_MS ? '' : `no output for ${durationOf(silence)}`
}

export const colorOf = (entry: Entry, now: number): string =>
  quietOf(entry, now) === '' ? COLORS[entry.status] : QUIET_COLOR

// 'register.tsx' holds the same id for its matchers.
export const PANE = 'live-output'
