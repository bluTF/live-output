import type { EngineInterface } from 'claude-code'

import type { Layout } from '../types'
import { start } from './lifecycle'
import { syncPane } from './pane'
import { readIsOff, updateIsOff, writeLayout, writeOpened } from './state'

const LAYOUTS: readonly Layout[] = ['row', 'panel']

export async function registerLive($: EngineInterface) {
  await $.command.register({
    name: 'live',
    description: 'Turn live output off or on, or pick where it shows',
    argumentHint: '[row|panel]',
    immediate: true,
  })
}

/** Without a layout it turns off or on, with one it turns on and shows that. */
export async function runLive($: EngineInterface, args: string) {
  const asked = args.trim().toLowerCase()
  const picked = LAYOUTS.find(one => one === asked)
  if (asked !== '' && picked === undefined) {
    return { text: `Unknown layout. Use one of: ${LAYOUTS.join(', ')}.` }
  }
  if (picked === undefined) {
    await updateIsOff($, value => !value)
  } else {
    await writeOpened($, '')
    await writeLayout($, picked)
    await updateIsOff($, () => false)
  }
  await syncPane($)
  start($)

  if (picked !== undefined) return { text: `Live output shows as: ${picked}.` }

  return {
    text: (await readIsOff($))
      ? 'Live output is off for this session.'
      : 'Live output is on.',
  }
}
