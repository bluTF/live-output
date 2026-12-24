import { describe, expect, test } from 'claude-code/testing'

import { done, moved, PANE, ROW, worldOf } from './world'

/** Seven background commands, 'a' the oldest, so that two are folded. */
const runSeven = async (world: ReturnType<typeof worldOf>) => {
  for (const id of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) {
    const job = await world.run(id)
    await job.end(moved(`b${id}`))
    world.print(`b${id}.output`, `from ${id}\n`)
    await world.clock.advance(500)
  }
  await world.clock.advance(2000)
}

describe('rows above the prompt', () => {
  test('a command Claude waits for gets its row after 10 seconds, others sooner', async ($, on) => {
    const world = worldOf($, on)
    const short = await world.run('short', { isNew: true })
    world.print('bshort.output', 'x\n')
    await world.clock.advance(9000)
    expect(await world.rowsOf()).toEqual({})
    await short.end(done('x\n'))
    await world.clock.advance(3000)
    expect(await world.rowsOf()).toEqual({})

    const long = await world.run('long', { isNew: true })
    world.print('blong.output', 'x\n')
    await world.clock.advance(9000)
    expect(await world.rowsOf()).toEqual({})
    await world.clock.advance(1500)
    expect(Object.keys(await world.rowsOf())).toEqual(['long'])
    await long.end(done('x\n'))
    await world.clock.advance(6000)

    // In the background, also when it was moved there on the way.
    const server = await world.run('server', { isNew: true })
    world.print('bserver.output', 'x\n')
    await world.clock.advance(1000)
    await server.end(moved('bserver'))
    await world.clock.advance(1500)
    expect(Object.keys(await world.rowsOf())).toEqual(['server'])
  })

  test('rows are the default, and a click opens only that command', async ($, on) => {
    const world = worldOf($, on)
    await world.run('a')
    world.print('b1.output', '[1/40] one\n[2/40] two\n')
    await world.clock.advance(1000)
    await world.run('b')
    world.print('b2.output', 'from b\n')
    await world.clock.advance(2000)
    expect(world.panes.opened).toBe(0)

    const row = await $.ui.mount(ROW)
    expect(await row.find({ type: 'Text', text: /^two$/ })).toBeDefined()
    expect(await row.find({ type: 'Text', text: /^2\/40$/ })).toBeDefined()

    await row.press({ key: 'open:a' })
    expect(world.panes.opened).toBe(1)
    const pane = await $.ui.mount(PANE)
    expect(await pane.find({ key: 'row:a' })).toBeDefined()
    expect(await pane.find({ key: 'row:b' })).toBeUndefined()
    expect(await pane.find({ key: 'clear' })).toBeUndefined()

    await row.press({ key: 'open:b' })
    expect(await pane.find({ key: 'row:a' })).toBeUndefined()
    expect(await pane.find({ text: 'from b' })).toBeDefined()

    // The other command goes on, but the panel had only this one to show.
    await row.press({ key: 'dismiss:b' })
    expect(world.panes.closed).toBe(1)
    expect(await row.find({ key: 'row:a' })).toBeDefined()
    await pane.unmount()
    await row.unmount()
  })

  test('resting on a name for 300 ms shows all of it, on more lines if needed', async ($, on) => {
    const world = worldOf($, on)
    await world.run('a', { description: 'A name that is far too long for its column' })
    world.print('b1.output', 'x\n')
    await world.clock.advance(2000)
    const row = await $.ui.mount(ROW)
    const card = async () =>
      (await row.findAll({ type: 'Box' })).find(one => one.props['display'] === 'none')
    const rest = async () => {
      await row.pointer({ type: 'enter', x: 1, y: 0, in: 'name:a' })
      await row.pointer({ type: 'move', x: 2, y: 0, in: 'name:a' })
      await row.advance(300)
    }

    // Passing over it is not enough.
    await row.pointer({ type: 'enter', x: 1, y: 0, in: 'name:a' })
    await row.advance(250)
    expect(await card()).toBeUndefined()
    await row.pointer({ type: 'leave', x: 1, y: 0, in: 'name:a' })
    await row.advance(300)
    expect(await card()).toBeUndefined()

    // The cover comes between the pointer and the name, which is no leave.
    await rest()
    await row.pointer({ type: 'leave', x: 1, y: 0, in: 'name:a' })
    expect((await card())?.props).toMatchObject({ position: 'absolute', width: 46 })
    expect((await card())?.text).toBe('A name that is far too long for its column')
    await row.pointer({ type: 'leave', x: 1, y: 0, in: 'cover:a' })
    expect(await card()).toBeUndefined()

    // It works again, and the cover passes a click on.
    await rest()
    expect(await card()).toBeDefined()
    await row.pointer({ type: 'up', x: 1, y: 0, button: 'left', in: 'cover:a' })
    expect(world.panes.opened).toBe(1)
    await row.unmount()
  })

  test('the name does not wait for its hover layer, which passes a click on', async ($, on) => {
    const world = worldOf($, on)
    await world.run('a')
    world.print('b1.output', 'x\n')
    await world.clock.advance(2000)
    const row = await $.ui.mount(ROW)
    // Without 'in' this finds only what the row draws, not what a module does.
    expect(await row.find({ type: 'Text', text: /^Job a$/ })).toBeDefined()
    expect(await row.find({ type: 'Text', in: 'name:a' })).toBeUndefined()

    await row.pointer({ type: 'up', x: 1, y: 0, button: 'left', in: 'name:a' })
    expect(world.panes.opened).toBe(1)
    await row.unmount()
  })

  test('without the pointer modules the names are plain buttons', async ($, on) => {
    const world = worldOf($, on)
    await world.run('a')
    world.print('b1.output', 'x\n')
    await world.clock.advance(2000)
    const row = await $.ui.mount({ ...ROW, surface: 'vscode' })
    expect(await row.find({ type: 'Client' as 'Box' })).toBeUndefined()
    await row.press({ key: 'open:a' })
    expect(world.panes.opened).toBe(1)
    await row.unmount()
  })

  test('in the terminal a click reaches the name, and only a cut one has a card', async ($, on) => {
    const world = worldOf($, on)
    await world.run('a')
    world.print('b1.output', '[1/4] x\n[2/4] x\n')
    await world.clock.advance(2000)
    await world.run('b', { description: 'A name that is much longer than the column it is in' })
    world.print('b2.output', '[1/4] y\n[2/4] y\n')
    await world.clock.advance(2000)
    const row = await $.ui.mount({ ...ROW, surface: 'terminal' } as unknown as typeof ROW)
    const cards = (await row.findAll({ type: 'Box' })).filter(one => one.props['position'] === 'absolute')
    expect(cards.map(one => [one.text, one.props['top']])).toEqual([
      ['A name that is much longer than the column it is in', -1],
    ])
    const bars = (await row.findAll({ type: 'Text' })).filter(one => one.props['color'] === 'suggestion')
    expect(bars.map(one => one.text)).toEqual(['━━━━━', '━━━━━'])
    await row.press({ key: 'open:a' })
    await row.unmount()
    expect(world.panes.opened).toBe(1)
  })

  test('five rows at most, a press unfolds the older ones', async ($, on) => {
    const world = worldOf($, on)
    await runSeven(world)
    const row = await $.ui.mount(ROW)
    for (const id of ['c', 'd', 'e', 'f', 'g']) expect(await row.find({ key: `row:${id}` })).toBeDefined()
    for (const id of ['a', 'b']) expect(await row.find({ key: `row:${id}` })).toBeUndefined()
    expect((await row.find({ key: 'more' }))?.text).toBe('2 more')

    await row.press({ key: 'more' })
    for (const id of ['a', 'b', 'g']) expect(await row.find({ key: `row:${id}` })).toBeDefined()
    expect((await row.find({ key: 'more' }))?.text).toBe('Show less')
    await row.press({ key: 'open:a' })
    const pane = await $.ui.mount(PANE)
    expect(await pane.find({ text: 'from a' })).toBeDefined()
    expect(await pane.find({ key: 'row:g' })).toBeUndefined()
    await pane.unmount()
    await row.press({ key: 'more' })
    expect(await row.find({ key: 'row:a' })).toBeUndefined()

    await row.press({ key: 'dismiss:g' })
    await row.press({ key: 'dismiss:f' })
    expect(await row.find({ key: 'more' })).toBeUndefined()
    await row.unmount()
  })

  test('a failure among the folded rows shows on the button', async ($, on) => {
    const world = worldOf($, on)
    await runSeven(world)
    const row = await $.ui.mount(ROW)
    // One failure has a row of its own, the other is folded.
    await world.announce('bg', 'failed', 'Background command "x" failed with exit code 1')
    expect(await row.find({ type: 'Text', text: /failed$/ })).toBeUndefined()
    await world.announce('ba', 'failed', 'Background command "x" failed with exit code 2')
    await world.clock.advance(500)
    const hint = await row.find({ type: 'Text', text: /failed$/ })
    expect(hint?.text).toBe(', 1 failed')
    expect(hint?.props['color']).toBe('error')

    await row.press({ key: 'more' })
    expect(await row.find({ type: 'Text', text: /failed$/ })).toBeUndefined()
    expect(await row.find({ key: 'row:a' })).toBeDefined()
    await row.unmount()
  })
})
