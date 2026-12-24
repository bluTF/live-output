import type { EngineInterface, Register } from 'claude-code'

import type { Entry } from '../types'
import { registerLive, runLive } from './command'
import { dropUnmatchable, skipOldFiles } from './files'
import { STREAMING_SECTION } from './instruction'
import { finishTasks, start } from './lifecycle'
import { textOf } from './lines'
import { clearAll, closedByPerson, dismiss, findOpenPane, showOnly } from './pane'
import { drawPanel } from './panel'
import { drawRows, hearName, noteNameFault } from './rows'
import { noteScroll } from './scrolling'
import { hasStreamInstruction, loadSettings } from './settings'
import { readEntries } from './state'
import { beginCall, endCall, interruptCall } from './tool-call'
import type { Actions } from './view'

// Matchers only follow a constant of this file. 'view.ts' holds the same id.
const PANE = 'live-output'

const openOnly = async ($: EngineInterface, entry: Entry) => {
  await showOnly($, entry)
  // Clears what was open before, if its row is gone already.
  start($)
}

const actionsOf = ($: EngineInterface): Actions => ({
  open: entry => openOnly($, entry),
  dismiss: id => dismiss($, id),
  clearAll: () => clearAll($),
})

export const register: Register = (on, options) => {
  on('session.start', async ($, e, next) => {
    await registerLive($)
    await findOpenPane($)
    await loadSettings($)
    await skipOldFiles($)
    await dropUnmatchable($)
    if ((await readEntries($)).length > 0) start($)

    return next(e)
  })

  // These empty '$.state' without a new 'session.start'. '/branch' is the fork.
  on('classic.SessionStart', { source: ['clear', 'resume', 'fork'] }, async ($, e, next) => {
    await loadSettings($)

    return next(e)
  })

  on('command.run', { command: 'live' }, ($, e) => runLive($, e.args))

  if (hasStreamInstruction(options)) {
    on('prompt.compose', async ($, e, next) => {
      const { sections } = await next(e)

      return { sections: [...sections, STREAMING_SECTION] }
    })
  }

  on('tool.run', { tool: ['Bash', 'PowerShell'] }, async ($, e, next) => {
    const call = await beginCall($, e)
    const ran = await next(e).catch(async (error: unknown) => {
      await interruptCall($, call)
      throw error
    })
    await endCall($, call, ran, next.signal.aborted)

    return ran
  })

  // The queue record is written the moment a background task ends. The prompt
  // comes later, once Claude reads it, and is the fallback.
  on('session.append', { door: 'queue' }, async ($, e, next) => {
    for (const block of e.message.content) {
      if (block.type === 'text') await finishTasks($, textOf(block.text))
    }

    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    if (e.origin.kind === 'task-notification') await finishTasks($, e.text)

    return next(e)
  })

  on('ui.close', { id: PANE }, async ($, e, next) => {
    const closed = await next(e)
    if (e.origin.kind === 'person') {
      await closedByPerson($)
      start($)
    }

    return closed
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, ($, e) => drawPanel($, e, actionsOf($)))

  on('ui.scroll', { requestId: PANE }, ($, e, next) => {
    if (e.origin.kind === 'person') noteScroll(e)

    return next(e)
  })

  on('ui.message', async ($, e, next) => {
    await hearName($, e.element, e.data, entry => openOnly($, entry))

    return next(e)
  })

  on('ui.fault', async ($, e, next) => {
    await noteNameFault($, e.element, e.reason)

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) =>
    (await drawRows($, e, actionsOf($))) ?? next(e),
  )
}
