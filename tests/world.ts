import type { On } from 'claude-code'
import { mock } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

export const PANE = {
  plugin: 'live-output',
  component: 'Pane',
  requestId: 'live-output',
  surface: 'desktop',
  props: {
    title: 'Live output',
    isFocused: false,
    bodyColumns: 40,
    placement: 'widget',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

const VIEW = { offset: 0, bodyRows: 20 }
export const ROW = {
  plugin: 'live-output',
  component: 'AbovePrompt',
  requestId: 'band',
  surface: 'desktop',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: true,
    maxRows: 20,
    bodyColumns: 80,
    scroll: VIEW,
    view: {},
  },
} as const
type Ran = { result: unknown } | { result: unknown; isError: true; text: string }

export const encoder = new TextEncoder()
const decoder = new TextDecoder()
const nameOf = (path: string) => path.split(/[\\/]/).at(-1) ?? ''

/** Stands for the engine: a clock, the output files and commands that run. */
export const worldOf = ($: Engine, on: On, stored: Record<string, unknown> = {}) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  mock.env(on, { TEMP: '/tmp' })
  on('store.get', (_, e) => ({ value: stored[e.key] }))
  on('store.set', (_, e) => {
    stored[e.key] = e.value

    return { value: undefined }
  })
  // How often the output of all commands is saved.
  const saves = { count: 0 }
  on('state.set', (_, e, next) => {
    if (e.key === 'entries') saves.count += 1

    return next(e)
  })
  // Bytes, as sizes and offsets count those.
  const files = new Map<string, Uint8Array>()
  const reads: number[] = []
  const panes = { opened: 0, closed: 0, placement: '' }
  const ends = new Map<string, (ran: Ran) => void>()

  on('session.id', () => ({ value: 's1' }))
  on('fs.exists', () => ({ value: true }))
  on('fs.stat', (_, e) => ({
    value: {
      kind: files.has(nameOf(e.path)) ? 'file' : 'dir',
      size: files.get(nameOf(e.path))?.length ?? 0,
      mtimeMs: 1,
      isLink: false,
      version: 1,
      realPath: e.path,
    },
  }))
  on('fs.list', (_, e) => ({
    value:
      nameOf(e.path ?? '') === 'tasks'
        ? [...files.keys()].map(name => ({
            name,
            kind: 'file' as const,
            size: 0,
            mtimeMs: 1,
            isLink: false,
          }))
        : [{ name: 'project', kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false }],
  }))
  // A test can hold back what is read, to let something else come between.
  const gate = { opens: Promise.resolve() }
  on('fs.read', async (_, e) => {
    const { offset = 0, length = Infinity } = e as { offset?: number; length?: number }
    reads.push(length)

    const bytes = files.get(nameOf(e.path))
    if (bytes === undefined) throw new Error('no such file')
    await gate.opens

    return { value: decoder.decode(bytes.slice(offset, offset + length)) }
  })
  on('ui.open', (_, e) => {
    panes.opened += 1
    panes.placement = e.placement ?? ''

    return { value: { isPlaced: true } }
  })
  on('ui.close', () => {
    panes.closed += 1

    return { value: undefined }
  })
  on('tool.run', (_, e) =>
    new Promise<Ran>(resolve => ends.set(e.tool_use_id, resolve)),
  )
  on('prompt.submit', (_, e) => ({ text: e.text }))

  /** Starts a command, one that ran long enough to get a row unless told so. */
  const run = async (
    id: string,
    given: { command?: string; description?: string; agentId?: string; isNew?: boolean } = {},
  ) => {
    const { command = 'cmake --build .', isNew = false, ...rest } = given
    const ran = $.tool.run({
      tool: 'PowerShell',
      tool_use_id: id,
      command,
      description: `Job ${id}`,
      ...rest,
    })
    await clock.settle()
    if (!isNew) await clock.advance(10_000)

    return {
      end: async (result: Ran) => {
        ends.get(id)?.(result)
        await ran
        await clock.settle()
      },
    }
  }
  const print = (file: string, added: string | Uint8Array) => {
    const bytes = typeof added === 'string' ? encoder.encode(added) : added
    files.set(file, new Uint8Array([...(files.get(file) ?? []), ...bytes]))
  }
  const announce = (taskId: string, status: string, summary: string) =>
    $.prompt.submit({
      text: `<task-notification>\n<task-id>${taskId}</task-id>\n<status>${status}</status>\n<summary>${summary}</summary>\n</task-notification>`,
      wait: false,
      origin: { kind: 'task-notification' },
    })
  const textOf = async () => {
    const ui = await $.ui.mount(PANE)
    const texts = await ui.findAll({ type: 'Text' })
    const buttons = await ui.findAll({ type: 'Button' })
    await ui.unmount()

    return [...texts, ...buttons].map(one => one.text)
  }
  const dotOf = async () => {
    const ui = await $.ui.mount(PANE)
    const dot = await ui.find({ type: 'Text', text: '●' })
    await ui.unmount()

    return dot?.props['color']
  }

  const live = (args: string) =>
    $.command.run({
      command: 'live',
      args,
      origin: { kind: 'composer' },
      presentation: { isFullscreen: true, columns: 120 },
    } as Parameters<typeof $.command.run>[0])

  /** What the rows above the prompt show, by command. */
  const rowsOf = async () => {
    const ui = await $.ui.mount(ROW)
    const boxes = await ui.findAll({ type: 'Box' })
    await ui.unmount()

    return Object.fromEntries(
      boxes.flatMap(one => {
        const id = /^row:(.+)$/.exec(one.key ?? '')?.[1]

        return id === undefined ? [] : [[id, one.text] as const]
      }),
    )
  }

  return { saves, stored, gate, rowsOf, announce, clock, dotOf, files, live, panes, print, reads, run, textOf }
}

export const done = (stdout = '') => ({ result: { stdout, stderr: '', interrupted: false } })
export const moved = (taskId: string) => ({
  result: {
    stdout: '',
    stderr: '',
    interrupted: false,
    backgroundTaskId: taskId,
    // Spelled as on Windows, unlike the paths the mod puts together.
    backgroundOutputPath: `\\tmp\\claude\\project\\s1\\tasks\\${taskId}.output`,
  },
})
