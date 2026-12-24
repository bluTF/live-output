import type { ClientModule } from 'claude-code'

const HOVER_MS = 300

/**
 * An invisible layer over the name of a command in its row. The app's own hover
 * has no delay a mod can set, so this one waits and then asks for the card with
 * the whole name. It passes clicks on, as it lies over the button.
 *
 * The row draws the name itself: on a busy computer it can take seconds until a
 * module runs, and one that never does is only given up after ten.
 */
const Name: ClientModule<null, true> = (_, surface) => {
  const { Box } = surface.elements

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
      } else if (event.type === 'up') {
        if (event.button === 'left') surface.post({ isPressed: true })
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

  return <Box flexGrow={1} />
}

export default Name
