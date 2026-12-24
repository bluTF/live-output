// Everything that lasts beyond a session. What the person picks while commands
// run is kept in '$.store' and not in 'userConfig': a change there reloads the
// plugin in the middle of a command, and in the desktop app '$.config.set' does
// not know the fields of a plugin. The atoms are here for the reason in 'state.ts'.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, PluginOptions } from 'claude-code'

import type { Layout } from '../types'

export const LAYOUTS: readonly Layout[] = ['row', 'panel']

const layout = atom({ plugin: 'live-output', key: 'layout' } as const, 'row')
const isWrapped = atom({ plugin: 'live-output', key: 'isWrapped' } as const, false)

/** The only field of 'userConfig', which is on unless it was turned off. */
export const hasStreamInstruction = (options: PluginOptions): boolean =>
  options['streamInstruction'] !== false

function keptOf($: EngineInterface, key: string): Promise<unknown> {
  return $.store.get(key).catch(() => undefined)
}

/** Unsaved a pick still holds for this session. */
async function keep($: EngineInterface, key: string, value: Layout | boolean) {
  await $.store.set(key, value).catch(() => undefined)
}

/** Takes over what was picked before, in this session or an earlier one. */
export async function loadSettings($: EngineInterface) {
  const keptLayout = await keptOf($, 'layout')
  const keptIsWrapped = await keptOf($, 'isWrapped')
  await update($, layout, value => LAYOUTS.find(one => one === keptLayout) ?? value)
  await update($, isWrapped, value => (typeof keptIsWrapped === 'boolean' ? keptIsWrapped : value))
}

export function readLayout($: EngineInterface) {
  return read($, layout)
}

export async function writeLayout($: EngineInterface, value: Layout) {
  await update($, layout, () => value)
  await keep($, 'layout', value)
}

export function readIsWrapped($: EngineInterface) {
  return read($, isWrapped)
}

export async function toggleIsWrapped($: EngineInterface) {
  const value = !(await read($, isWrapped))
  await update($, isWrapped, () => value)
  await keep($, 'isWrapped', value)
}
