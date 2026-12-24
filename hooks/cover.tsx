import type { ClientModule } from 'claude-code'

/**
 * An invisible layer over a hovered name. The app only opens a hover card when
 * the pointer enters a new element, so this one is added to trigger it. It also
 * reports when the pointer leaves, and clicks.
 */
const Cover: ClientModule<null, true> = (_, surface) => {
  const { Box } = surface.elements

  if (surface.state === undefined) {
    surface.onPointer(event => {
      if (event.type === 'leave') surface.post({ isHovered: false })
      if (event.type === 'up' && event.button === 'left') surface.post({ isPressed: true })
    })
    surface.setState(true)
  }

  return <Box flexGrow={1} />
}

export default Cover
