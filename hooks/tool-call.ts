import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'

import type { Entry } from '../types'
import { awaitFile, printedFiles, setTask, stopAwaiting } from './files'
import { finishCall, inTurn, start } from './lifecycle'
import { linesOf, plainOf, textOf } from './lines'
import { linesOfResult } from './reading'
import { updateEntries } from './state'
import { markOf } from './watching'

type Result = {
  stdout?: string
  interrupted?: boolean
  persistedOutputPath?: string
  backgroundTaskId?: string
  backgroundOutputPath?: string
}

type Call = { id: string; isShown: boolean }

/** Gives a command that starts its row, and waits for its output file. */
export async function beginCall($: EngineInterface, e: ToolCallInput): Promise<Call> {
  const id = e.tool_use_id
  const command = 'command' in e ? textOf(e.command) : ''
  const { title, isWatcher } = markOf('description' in e ? textOf(e.description) : '')
  // A subagent's command is followed as well, only never shown: its file must
  // not be taken for the output of a command of the main conversation.
  const isShown = e.agentId === undefined

  const before = new Set(await printedFiles($))
  awaitFile({ id, isShown, before })
  if (isShown) {
    const entry: Entry = {
      id,
      title: plainOf(title || command.split('\n')[0]?.slice(0, 80) || String(e.tool)),
      command,
      startedAt: await $.clock.now(),
      status: 'running',
      isWatcher,
      isLive: false,
      lines: [],
      counters: [],
    }
    await updateEntries($, list => [...list, entry])
  }
  start($)

  return { id, isShown }
}

/** For a call that threw in place of answering. */
export async function interruptCall($: EngineInterface, { id }: Call) {
  stopAwaiting(id)
  await finishCall($, id, { status: 'stopped', note: 'interrupted' })
}

/**
 * Esc comes back as a plain failure with exit code 137, which stands for a
 * process that was killed. A command that ran out of time did fail.
 */
const stopOf = (text: string, code: string | undefined, isAborted: boolean): string | undefined => {
  if (isAborted || text.includes('Command was aborted before completion')) return 'interrupted'

  return code === '137' && !/timed out/i.test(text) ? 'killed' : undefined
}

export async function endCall(
  $: EngineInterface,
  { id, isShown }: Call,
  ran: ToolCallResult,
  isAborted = false,
) {
  stopAwaiting(id)

  // A refused or failed call has a text in place of this.
  const result = (typeof ran.result === 'object' ? ran.result : null) as Result | null
  const taskId = result?.backgroundTaskId
  if (taskId !== undefined) {
    // Also for a subagent, so that nobody else takes its file.
    await inTurn(() => setTask($, id, taskId, result?.backgroundOutputPath))
  } else if (!isShown) {
    return
  } else if (ran.deny !== undefined) {
    await finishCall($, id, { status: 'failed', note: 'refused' })
  } else if (ran.isError === true) {
    const text = ran.text ?? textOf(ran.result)
    const code = /exit code (-?\d+)/i.exec(text)?.[1]
    const stop = stopOf(text, code, isAborted)
    // Its text is a notice of the engine then, not output.
    if (stop !== undefined) return finishCall($, id, { status: 'stopped', note: stop })
    const note = code === undefined ? '' : `exit ${code}`
    await finishCall($, id, { status: 'failed', note }, linesOf(text))
  } else if (result?.interrupted === true) {
    await finishCall($, id, { status: 'stopped', note: 'interrupted' })
  } else {
    await finishCall($, id, { status: 'ok' }, await linesOfResult($, result ?? {}))
  }
}
