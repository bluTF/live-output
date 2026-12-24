import type { EngineInterface } from 'claude-code'

import { start } from './lifecycle'
import { syncPane } from './pane'
import { LAYOUTS, writeLayout } from './settings'
import { readIsOff, updateIsOff, writeOpened } from './state'

export async function registerLive($: EngineInterface) {
  await $.command.register({
    name: 'live',
    description: 'Turn live output off or on, or pick where it shows',
    argumentHint: '[row|panel]',
    immediate: true,
  })
}

/**
 * Without a layout it turns off or on for this session, with one it turns on and
 * shows that, in later sessions too.
 */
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
