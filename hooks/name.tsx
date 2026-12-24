import type { ClientModule } from 'claude-code'

const HOVER_MS = 300

/**
 * The name of a command in its row. The app's own hover has no delay a mod can
 * set, so this one waits and then asks for the card with the whole name.
 */
const Name: ClientModule<{ id: string; title: string }, true> = ({ id, title }, surface) => {
  const { Box, Button, Text } = surface.elements

  if (surface.state === undefined) {
    let isInside = false
    let stop: (() => void) | undefined
    const cancel = () => {
      stop?.()
      stop = undefined
    }
    surface.onPointer(event => {
      if (event.type === 'leave') {
        isInside = false
        // Once the card is wanted, 'cover.tsx' tells when the pointer leaves.
        cancel()
      } else if (!isInside) {
        isInside = true
        stop = surface.every(HOVER_MS, () => {
          cancel()
          surface.post({ isHovered: true })
        })
      }
    })
    surface.setState(true)
  }

  return (
    <Box minWidth={0} overflow="hidden">
      <Button key={`open:${id}`} label={`Open ${title}`} plain onPress={() => surface.post({ isPressed: true })}>
        <Box>
          <Text wrap="truncate-end" maxLines={1}>
            {title}
          </Text>
        </Box>
      </Button>
    </Box>
  )
}

export default Name
