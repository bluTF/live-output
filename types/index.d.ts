export type Counter = {
  label: string
  value: number
  max: number
  /** How often the value went up while the total stayed the same. */
  rises: number
  /** Every total seen under this label, to notice two counters interleaving. */
  totals: number[]
  isMixed: boolean
}

export type Entry = {
  /** The tool_use_id of the call that started the command. */
  id: string
  title: string
  command: string
  /** The file the engine writes the output to, once it is known. */
  path?: string
  /** Set once the command runs in the background. */
  taskId?: string
  startedAt: number
  firstOutputAt?: number
  lastOutputAt?: number
  /** True for servers and watchers, where silence is the normal state. */
  isWatcher?: boolean
  endedAt?: number
  /**
   * 'stopped' was killed or interrupted, 'unknown' is an end whose real exit
   * code nobody can see.
   */
  status: 'running' | 'ok' | 'failed' | 'stopped' | 'unknown'
  note?: string
  /** True once output arrived while the command kept running. */
  isLive: boolean
  /** True once the row lingered long enough. The opened output stays. */
  isRowGone?: boolean
  /** Absent until the person presses the row: the newest one is open. */
  isExpanded?: boolean
  lines: string[]
  counters: Counter[]
}

/** Rows above the prompt, or every command in the side panel. */
export type Layout = 'row' | 'panel'

declare module 'claude-code' {
  interface PluginState {
    'live-output': {
      entries: Shaped<Entry[]>
      now: number
      isOff: boolean
      layout: Layout
      /** The id of the only command the side panel shows, or ''. */
      opened: string
      /** True while the rows past the first five show too. */
      isUnfolded: boolean
      /** The id of the command whose name the pointer rests on, or ''. */
      hovered: string
      /** True while long lines in the side panel go on in the next line. */
      isWrapped: boolean
    }
  }
}
