// The engine follows an atom only in the file that defines it, so every read and
// write goes through here. It follows '$' into another file only for function
// declarations, which is why helpers that take '$' are written as those.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Entry, Layout } from '../types'

const entries = atom({ plugin: 'live-output', key: 'entries' } as const, [], {
  shape: 'entries-1',
})
const now = atom({ plugin: 'live-output', key: 'now' } as const, 0)
const isOff = atom({ plugin: 'live-output', key: 'isOff' } as const, false)
const layout = atom({ plugin: 'live-output', key: 'layout' } as const, 'row')
const opened = atom({ plugin: 'live-output', key: 'opened' } as const, '')
const isUnfolded = atom({ plugin: 'live-output', key: 'isUnfolded' } as const, false)
const hovered = atom({ plugin: 'live-output', key: 'hovered' } as const, '')
const isWrapped = atom({ plugin: 'live-output', key: 'isWrapped' } as const, false)

export function readEntries($: EngineInterface) {
  return read($, entries)
}

/**
 * The entries as they are now. In a hook that waits for a command, 'read' still
 * answers with those from before the wait, while 'update' does not.
 */
export async function entriesNow($: EngineInterface): Promise<readonly Entry[]> {
  let list: readonly Entry[] = []
  await update($, entries, all => {
    list = all

    return all
  })

  return list
}

export function updateEntries($: EngineInterface, next: (list: readonly Entry[]) => Entry[]) {
  return update($, entries, next)
}

/** Every write saves the output of all commands, so many changes share one. */
export function changeEntries($: EngineInterface, patches: ReadonlyMap<string, Partial<Entry>>) {
  return update($, entries, list =>
    list.map(one => (patches.has(one.id) ? { ...one, ...patches.get(one.id) } : one)),
  )
}

export function changeEntry($: EngineInterface, id: string, patch: Partial<Entry>) {
  return changeEntries($, new Map([[id, patch]]))
}

export function readNow($: EngineInterface) {
  return read($, now)
}

export function updateNow($: EngineInterface, next: (at: number) => number) {
  return update($, now, next)
}

export function readIsOff($: EngineInterface) {
  return read($, isOff)
}

export function updateIsOff($: EngineInterface, next: (value: boolean) => boolean) {
  return update($, isOff, next)
}

export function readLayout($: EngineInterface) {
  return read($, layout)
}

export function writeLayout($: EngineInterface, value: Layout) {
  return update($, layout, () => value)
}

export function readOpened($: EngineInterface) {
  return read($, opened)
}

export function writeOpened($: EngineInterface, id: string) {
  return update($, opened, () => id)
}

export function readIsUnfolded($: EngineInterface) {
  return read($, isUnfolded)
}

export function updateIsUnfolded($: EngineInterface, next: (value: boolean) => boolean) {
  return update($, isUnfolded, next)
}

export function readHovered($: EngineInterface) {
  return read($, hovered)
}

export function updateHovered($: EngineInterface, next: (id: string) => string) {
  return update($, hovered, next)
}

export function readIsWrapped($: EngineInterface) {
  return read($, isWrapped)
}

/** Takes over what was picked in an earlier session. */
export async function loadIsWrapped($: EngineInterface) {
  const kept = await $.store.get('isWrapped').catch(() => undefined)
  await update($, isWrapped, value => (typeof kept === 'boolean' ? kept : value))
}

export async function toggleIsWrapped($: EngineInterface) {
  const value = !(await read($, isWrapped))
  await update($, isWrapped, () => value)
  // Unsaved it still holds for this session.
  await $.store.set('isWrapped', value).catch(() => undefined)
}
