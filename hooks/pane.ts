import type { EngineInterface } from 'claude-code'

import type { Entry } from '../types'
import { dropEntries } from './reading'
import { startFollowing } from './scrolling'
import { readLayout } from './settings'
import { readEntries, readIsOff, readOpened, writeOpened } from './state'
import { openedOf, PANE, visibleOf } from './view'

const TITLE = 'Live output'

let isOpen = false

/** A reload leaves an open pane open. */
export async function findOpenPane($: EngineInterface) {
  isOpen = (await $.ui.panes()).some(one => one.id === PANE)
}

export async function syncPane($: EngineInterface) {
  const all = await readEntries($)
  const openedId = await readOpened($)
  const isKept = openedOf(all, openedId) !== undefined
  if (openedId !== '' && !isKept) await writeOpened($, '')
  const isPanel = (await readLayout($)) === 'panel'
  const isWanted =
    !(await readIsOff($)) && (isKept || (isPanel && visibleOf(all).length > 0))
  if (isWanted === isOpen) return
  isOpen = isWanted
  if (isWanted) {
    startFollowing()
    // The app ignores 'widget' so far (anthropics/claude-code#110908).
    const pane = await $.ui.open({ id: PANE, title: TITLE, placement: 'widget' })
    if (!pane.isPlaced) $.ui.log(`live output is not placed: ${pane.reason}`)
  } else {
    await $.ui.close({ id: PANE })
  }
}

/** Shows one command, and only that one, in the side panel. */
export async function showOnly($: EngineInterface, entry: Entry) {
  await writeOpened($, entry.id)
  startFollowing()
  isOpen = true
  // Opening it again brings the tab to the front and renames it.
  await $.ui.open({ id: PANE, title: entry.title })
}

export async function dismiss($: EngineInterface, id: string) {
  await dropEntries($, one => one.id === id)
  await syncPane($)
}

function dropRows($: EngineInterface) {
  return dropEntries($, one => one.isLive && one.isRowGone !== true)
}

export async function clearAll($: EngineInterface) {
  await dropRows($)
  await syncPane($)
}

export async function closedByPerson($: EngineInterface) {
  isOpen = false
  await writeOpened($, '')
  // In the panel layout the pane is where the rows are.
  if ((await readLayout($)) === 'panel') await dropRows($)
}
