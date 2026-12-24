// The rows above the prompt, and what 'name.tsx' and 'cover.tsx' post about them.
import type { Elements, EngineInterface, RenderInput } from 'claude-code'

import type { Entry } from '../types'
import { newestOf, totalOf } from './counters'
import { readLayout } from './settings'
import {
  readEntries,
  readHovered,
  readIsOff,
  readIsUnfolded,
  readNow,
  updateHovered,
  updateIsUnfolded,
  updateNow,
} from './state'
import { colorOf, elapsedOf, MAX_ROWS, quietOf, runningOf, visibleOf } from './view'
import type { Actions } from './view'

type Prompt = RenderInput<'AbovePrompt'>
type Kit = Elements[Prompt['surface']]

type RowView = {
  /** Lays the two modules over a name, absent where the app cannot. */
  Client: Elements['desktop']['Client'] | undefined
  at: number
  isTerminal: boolean
  hoveredId: string
  bodyColumns: number
  hasBars: boolean
  hasLines: boolean
  actions: Actions
}

// True once the app could not run the two modules, to go on without them.
let hasNameFailed = false

export async function noteNameFault($: EngineInterface, element: string, reason: string) {
  if (/^(?:name|cover):/.test(element) && !hasNameFailed) {
    hasNameFailed = true
    $.ui.log(`live output shows plain names: ${reason}`)
    await updateNow($, at => at + 1)
  }
}

export async function hearName(
  $: EngineInterface,
  element: string,
  posted: unknown,
  open: Actions['open'],
) {
  const id = /^(?:name|cover):(.+)$/.exec(element)?.[1]
  const data = posted as { isHovered?: boolean; isPressed?: boolean }
  if (id !== undefined && data.isHovered !== undefined) {
    await updateHovered($, before => (data.isHovered ? id : before === id ? '' : before))
  }
  if (id !== undefined && data.isPressed === true) {
    const entry = (await readEntries($)).find(one => one.id === id)
    if (entry !== undefined) await open(entry)
  }
}

// The desktop app floats this above the row as a card of its own, so it may be
// wider than the column and take more lines.
const cardOf = ({ Box, Text }: Kit, entry: Entry, { bodyColumns, isTerminal }: RowView) => (
  <Box
    position="absolute"
    // In the terminal it would cover the button and take its clicks.
    top={isTerminal ? -1 : 0}
    left={0}
    width={Math.min(entry.title.length + 4, bodyColumns - 6)}
    backgroundColor="userMessageBackground"
    display="none"
    hover={{ display: 'flex' }}
  >
    <Text wrap="wrap">{entry.title}</Text>
  </Box>
)

const nameOf = (kit: Kit, entry: Entry, view: RowView) => {
  const { Client, hoveredId, hasLines, actions, isTerminal, bodyColumns } = view
  const { Box, Button, Text } = kit
  // There it hides the row above, so it only shows for a name that is cut.
  const isCut = !isTerminal || !hasLines || entry.title.length >= Math.floor(bodyColumns * 0.32)
  // Around a Box the terminal adds a cell for the focus, and takes it away
  // again on a press, so the names would not line up.
  const name = (
    <Text wrap="truncate-end" maxLines={1}>
      {entry.title}
    </Text>
  )

  return (
    <Box key={`label:${entry.id}`} width={hasLines ? '32%' : undefined} minWidth={0} flexGrow={hasLines ? 0 : 1} flexShrink={hasLines ? 0 : 1}>
      <Box flexGrow={1} minWidth={0} overflow="hidden">
        <Button key={`open:${entry.id}`} label={`Open ${entry.title}`} plain onPress={() => actions.open(entry)}>
          {isTerminal ? name : <Box>{name}</Box>}
        </Button>
      </Box>
      {Client === undefined && isCut && cardOf(kit, entry, view)}
      {Client !== undefined && (
        <Box key={`rest:${entry.id}`} position="absolute" top={0} left={0} right={0} bottom={0} flexDirection="column">
          <Client key={`name:${entry.id}`} module="./name.tsx" props={null} flexGrow={1} />
        </Box>
      )}
      {Client !== undefined && hoveredId === entry.id && (
        <Box key={`over:${entry.id}`} position="absolute" top={0} left={0} right={0} bottom={0} flexDirection="column">
          <Client key={`cover:${entry.id}`} module="./cover.tsx" props={null} flexGrow={1} />
          {cardOf(kit, entry, view)}
        </Box>
      )}
    </Box>
  )
}

const noteOf = ({ Text }: Kit, entry: Entry, at: number) => (
  <Text color={colorOf(entry, at)} size="footnote">
    {entry.note}
  </Text>
)

const BAR_CELLS = 9

/** The terminal draws whole cells only, so its thin bar is a line of text. */
const trackOf = ({ Box, Text }: Kit, share: number, isTerminal: boolean) => {
  if (!isTerminal) {
    return (
      <Box width={BAR_CELLS} height={0.3} backgroundColor="promptBorder">
        <Box width={`${Math.round(share * 100)}%`} height={0.3} backgroundColor="suggestion" />
      </Box>
    )
  }
  const filled = Math.round(share * BAR_CELLS)

  return (
    <Box width={BAR_CELLS}>
      <Text color="suggestion">{'━'.repeat(filled)}</Text>
      <Text color="promptBorder">{'━'.repeat(BAR_CELLS - filled)}</Text>
    </Box>
  )
}

/** The column of the bar. A note takes its place. */
const barOf = (kit: Kit, entry: Entry, { at, isTerminal }: RowView) => {
  const { Box, Text } = kit
  const total = totalOf(entry)
  const hasNote = entry.note !== undefined && entry.note !== ''

  return (
    <Box width={20} flexShrink={0} alignItems="center" justifyContent="flex-end" gap="sm">
      {hasNote ? (
        noteOf(kit, entry, at)
      ) : (
        total !== undefined && [
          trackOf(kit, total.value / total.max, isTerminal),
          <Box width={9} justifyContent="flex-end">
            <Text dimColor tabular size="footnote">
              {`${total.value}/${total.max}`}
            </Text>
          </Box>,
        ]
      )}
    </Box>
  )
}

const rowOf = (kit: Kit, entry: Entry, view: RowView) => {
  const { Box, Button, Text } = kit
  const { at, hasBars, hasLines, actions } = view
  const hasNote = entry.note !== undefined && entry.note !== ''

  return (
    <Box key={`row:${entry.id}`} alignItems="center" gap="sm">
      <Box flexShrink={0}>
        <Text color={colorOf(entry, at)} size="footnote">
          ●
        </Text>
      </Box>
      {nameOf(kit, entry, view)}
      {hasLines && (
        <Box flexGrow={1} flexShrink={1} minWidth={0} overflow="hidden">
          <Text dimColor mono size="footnote" wrap="truncate-end" maxLines={1}>
            {quietOf(entry, at) || newestOf(entry) || ' '}
          </Text>
        </Box>
      )}
      {hasBars && barOf(kit, entry, view)}
      {!hasBars && hasNote && noteOf(kit, entry, at)}
      <Box width={7} flexShrink={0} justifyContent="flex-end">
        <Text dimColor tabular size="footnote">
          {elapsedOf(entry, at)}
        </Text>
      </Box>
      <Box flexShrink={0}>
        <Button key={`dismiss:${entry.id}`} label={`Dismiss ${entry.title}`} plain onPress={() => actions.dismiss(entry.id)}>
          <Box>
            <Text dimColor>×</Text>
          </Box>
        </Button>
      </Box>
    </Box>
  )
}

/** Above the rows, once there is more than one. */
const headerOf = (
  { Box, Button, Text }: Kit,
  list: readonly Entry[],
  isAll: boolean,
  toggle: () => Promise<unknown>,
  clearAll: Actions['clearAll'],
) => {
  const rest = Math.max(0, list.length - MAX_ROWS)
  // A failure must not go unseen because its row is folded.
  const failed = isAll ? 0 : list.slice(MAX_ROWS).filter(one => one.status === 'failed').length
  const more = isAll ? 'Show less' : `${rest} more`

  return (
    <Box justifyContent="space-between" alignItems="center">
      <Text dimColor size="footnote">
        {`${runningOf(list)} running`}
      </Text>
      <Box alignItems="center" gap="md">
        {rest > 0 && (
          <Button key="more" label={more} plain onPress={toggle}>
            <Box>
              <Text dimColor size="footnote">
                {more}
              </Text>
              {failed > 0 && (
                <Text color="error" size="footnote">
                  {`, ${failed} failed`}
                </Text>
              )}
            </Box>
          </Button>
        )}
        <Button key="clear" label="Clear all" plain onPress={clearAll}>
          <Box>
            <Text dimColor size="footnote">
              Clear all
            </Text>
          </Box>
        </Button>
      </Box>
    </Box>
  )
}

/** Nothing when there are no rows to show. */
export async function drawRows($: EngineInterface, e: Prompt, actions: Actions) {
  const list = visibleOf(await readEntries($))
  const isHidden =
    e.props.hasSurvey ||
    list.length === 0 ||
    (await readIsOff($)) ||
    (await readLayout($)) === 'panel'
  if (isHidden) return undefined

  const kit: Kit = $.ui.resolve(e)
  const { Box } = kit
  const Client = e.surface === 'desktop' && !hasNameFailed ? $.ui.resolve(e).Client : undefined
  const at = await readNow($)
  const hoveredId = await readHovered($)
  const isAll = await readIsUnfolded($)
  const shown = isAll ? list : list.slice(0, MAX_ROWS)
  const { bodyColumns } = e.props
  const view: RowView = {
    Client,
    isTerminal: e.surface === 'terminal',
    at,
    hoveredId,
    bodyColumns,
    // The columns are the same in every row, so that they line up.
    hasBars: bodyColumns >= 60 && shown.some(one => totalOf(one) !== undefined),
    hasLines: bodyColumns >= 45,
    actions,
  }
  const toggle = () => updateIsUnfolded($, value => !value)

  return (
    <Box flexDirection="column" gap="xs">
      {list.length > 1 && headerOf(kit, list, isAll, toggle, actions.clearAll)}
      {shown.map(entry => rowOf(kit, entry, view))}
    </Box>
  )
}
