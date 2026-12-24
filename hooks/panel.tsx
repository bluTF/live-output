import type { Elements, EngineInterface, RenderInput } from 'claude-code'

import type { Entry } from '../types'
import { barsOf } from './counters'
import { MAX_LINES } from './lines'
import { readIsWrapped, toggleIsWrapped } from './settings'
import { changeEntry, readEntries, readNow, readOpened } from './state'
import { colorOf, elapsedOf, openedOf, quietOf, runningOf, visibleOf } from './view'
import type { Actions } from './view'

const WIDGET_LINES = 8

type Kit = Elements[RenderInput<'Pane'>['surface']]

type Wrapping = { isWrapped: boolean; toggle: () => Promise<unknown> }

type CommandView = {
  at: number
  isExpanded: boolean
  wrapping: Wrapping
  /** Alone it has no header above it, and takes in the button from there. */
  isAlone: boolean
  isTerminal: boolean
  /** How many lines of output fit. */
  room: number
  toggle: () => Promise<unknown>
  dismiss: Actions['dismiss']
}

const wrapButtonOf = ({ Box, Button, Text }: Kit, { isWrapped, toggle }: Wrapping) => {
  const label = isWrapped ? 'Unwrap' : 'Wrap'

  return (
    <Button key="wrap" label={label} plain onPress={toggle}>
      <Box>
        <Text dimColor size="footnote">
          {label}
        </Text>
      </Box>
    </Button>
  )
}

const headerOf = (kit: Kit, running: number, wrapping: Wrapping, clearAll: Actions['clearAll']) => {
  const { Box, Button, Text } = kit

  return (
    <Box justifyContent="space-between" alignItems="center">
      <Text dimColor size="footnote">
        {running} running
      </Text>
      <Box alignItems="center" gap="md">
        {wrapButtonOf(kit, wrapping)}
        <Button key="clear" label="Clear all" plain dimColor onPress={clearAll} />
      </Box>
    </Box>
  )
}

const titleRowOf = (kit: Kit, entry: Entry, { at, wrapping, isAlone, isTerminal, toggle, dismiss }: CommandView) => {
  const { Box, Button, Text } = kit
  // As in the rows, a Box would move the name once it is pressed.
  const name = (
    <Text wrap="truncate-end" maxLines={1}>
      {entry.title}
    </Text>
  )
  return (
    <Box justifyContent="space-between" alignItems="center" gap="sm">
      <Box flexShrink={0}>
        <Text color={colorOf(entry, at)} size="footnote">
          ●
        </Text>
      </Box>
      <Box flexGrow={1} flexShrink={1} minWidth={0} overflow="hidden">
        <Button
          key={`toggle:${entry.id}`}
          label={entry.title}
          plain
          onPress={toggle}
        >
          {isTerminal ? name : <Box>{name}</Box>}
        </Button>
      </Box>
      <Box alignItems="center" gap="sm" flexShrink={0}>
        {isAlone && wrapButtonOf(kit, wrapping)}
        {(entry.note || quietOf(entry, at)) !== '' && (
          <Text dimColor size="footnote">
            {entry.note || quietOf(entry, at)}
          </Text>
        )}
        <Text dimColor tabular size="footnote" wrap="truncate-end" maxLines={1}>
          {elapsedOf(entry, at)}
        </Text>
        <Button
          key={`dismiss:${entry.id}`}
          label="×"
          plain
          dimColor
          onPress={() => dismiss(entry.id)}
        />
      </Box>
    </Box>
  )
}

const outputOf = ({ Box, Text }: Kit, entry: Entry, { room, wrapping }: CommandView) => (
  <Box mono flexDirection="column" overflowX={wrapping.isWrapped ? 'visible' : 'scroll'}>
    {entry.lines.slice(-room).map(line => (
      <Text dimColor size="footnote">
        {line || ' '}
      </Text>
    ))}
  </Box>
)

const commandOf = (kit: Kit, entry: Entry, view: CommandView) => {
  const { Box, Progress } = kit

  return (
    <Box key={`row:${entry.id}`} flexDirection="column" gap="xs">
      {titleRowOf(kit, entry, view)}
      {barsOf(entry).map(bar => (
        <Progress
          label={bar.label || 'Progress'}
          value={bar.value}
          max={bar.max}
          valueText={bar.max === 100 ? `${bar.value}%` : `${bar.value} of ${bar.max}`}
        />
      ))}
      {view.isExpanded && outputOf(kit, entry, view)}
    </Box>
  )
}

/** The side panel: the opened command alone, or else every command with a row. */
export async function drawPanel($: EngineInterface, e: RenderInput<'Pane'>, actions: Actions) {
  const kit: Kit = $.ui.resolve(e)
  const { Box } = kit
  const all = await readEntries($)
  const only = openedOf(all, await readOpened($))
  const list = only === undefined ? visibleOf(all) : [only]
  const at = await readNow($)
  const wrapping = { isWrapped: await readIsWrapped($), toggle: () => toggleIsWrapped($) }
  const room = e.props.placement === 'widget' ? WIDGET_LINES : MAX_LINES
  const viewOf = (entry: Entry, isExpanded: boolean): CommandView => ({
    at,
    isExpanded,
    wrapping,
    isAlone: only !== undefined,
    isTerminal: e.surface === 'terminal',
    room,
    toggle: () => changeEntry($, entry.id, { isExpanded: !isExpanded }),
    dismiss: actions.dismiss,
  })

  return (
    <Box flexDirection="column" gap="sm">
      {only === undefined && headerOf(kit, runningOf(list), wrapping, actions.clearAll)}
      {list.map((entry, index) =>
        commandOf(kit, entry, viewOf(entry, only !== undefined || (entry.isExpanded ?? index === 0))),
      )}
    </Box>
  )
}
