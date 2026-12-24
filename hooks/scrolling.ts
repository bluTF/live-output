// Whether the side panel follows new lines, or stays where the person reads.
import type { EngineInterface } from 'claude-code'

import { PANE } from './view'

const SCROLL_TRIES = 6

// False once the person scrolled up, to leave them there.
let isFollowing = true
// The engine holds the pane at its end until the person moves it.
let isPinned = false
let failedScrolls = 0

export const startFollowing = (): void => {
  isFollowing = true
  isPinned = false
}

export const noteScroll = (scroll: { offset: number; contentRows: number; bodyRows: number }): void => {
  isFollowing = scroll.offset >= scroll.contentRows - scroll.bodyRows - 1
  isPinned = false
}

/** Keeps the newest line of the opened command in sight. */
export async function followEnd($: EngineInterface) {
  if (!isFollowing || isPinned) return
  isPinned = true
  const moved = await $.ui
    .scroll({ in: PANE, to: 'end' })
    .catch((error: unknown) => ({ deny: String(error) }))
  if (moved.deny === undefined) {
    failedScrolls = 0
    return
  }
  // A pane that has just opened is not drawn yet, so a few misses are fine.
  isPinned = false
  failedScrolls += 1
  if (failedScrolls === SCROLL_TRIES) {
    $.ui.log(`live output cannot follow new lines: ${moved.deny}`)
  }
}
