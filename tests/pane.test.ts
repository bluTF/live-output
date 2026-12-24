import type { On } from 'claude-code'
import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { done, PANE, ROW, worldOf } from './world'

const startSession = async ($: Engine, on: On) => {
  on('ui.panes', () => ({ value: [] }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
}

describe('side panel', () => {
  test('a streaming command opens the section and leaves 5 seconds after a clean exit', async ($, on) => {
    const world = worldOf($, on)
    await world.live('panel')
    const job = await world.run('a')
    world.print('b1.output', 'line one\n')
    await world.clock.advance(500)
    expect(world.panes.opened).toBe(0)
    await world.clock.advance(1500)
    expect(world.panes).toEqual({ opened: 1, closed: 0, placement: 'widget' })
    expect(await world.textOf()).toContain('line one')
    expect(await world.dotOf()).toBe('inactive')

    await job.end(done('line one\nline two\n'))
    expect(await world.dotOf()).toBe('success')
    expect(await world.textOf()).toContain('line two')
    await world.clock.advance(4000)
    expect(world.panes.closed).toBe(0)
    await world.clock.advance(2000)
    expect(world.panes.closed).toBe(1)
  })

  test('output that comes with the exit is never shown', async ($, on) => {
    const world = worldOf($, on)
    await world.live('panel')
    const job = await world.run('a')
    world.print('b1.output', '')
    await world.clock.advance(5000)
    await job.end(done('all at once\n'))
    await world.clock.advance(5000)
    expect(world.panes.opened).toBe(0)
  })

  test('one row or all rows can be dismissed, new ones still appear', async ($, on) => {
    const world = worldOf($, on)
    await world.live('panel')
    await world.run('a')
    world.print('b1.output', 'x\n')
    await world.clock.advance(1000)
    await world.run('b')
    world.print('b2.output', 'y\n')
    await world.clock.advance(2000)

    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'dismiss:a' })
    expect(await ui.find({ key: 'row:a' })).toBeUndefined()
    expect(await ui.find({ key: 'row:b' })).toBeDefined()
    await ui.press({ key: 'clear' })
    await ui.unmount()
    expect(world.panes.closed).toBe(1)

    await world.run('c')
    world.print('b3.output', 'z\n')
    await world.clock.advance(2000)
    expect(world.panes.opened).toBe(2)
    expect(await world.textOf()).toContain('Job c')
  })

  test('counters draw one bar per job, mixed ones draw none', async ($, on) => {
    const world = worldOf($, on)
    await world.live('panel')
    await world.run('a')
    world.print('b1.output', 'profile: [1/40] a\nrelease: [1/36] a\nprofile: [2/40] b\nrelease: [3/36] c\n')
    await world.clock.advance(2000)
    const text = (await world.textOf()).join('\n')
    expect(text).toMatch(/2 of 40/)
    expect(text).toMatch(/3 of 36/)

    await world.run('b')
    world.print('b2.output', '[1/40] a\n[2/40] a\n[1/36] a\n[3/40] b\n')
    await world.clock.advance(2000)
    expect((await world.textOf()).join('\n')).not.toMatch(/3 of 40/)
  })
  test('an opened command stays until the person closes it', async ($, on) => {
    const world = worldOf($, on)
    const job = await world.run('a')
    world.print('b1.output', 'x\n')
    await world.clock.advance(2000)
    const row = await $.ui.mount(ROW)
    await row.press({ key: 'open:a' })
    await job.end(done('x\nlast words\n'))
    await world.clock.advance(60_000)
    expect(await row.find({ key: 'row:a' })).toBeUndefined()
    expect(world.panes.closed).toBe(0)
    const pane = await $.ui.mount(PANE)
    expect(await pane.find({ text: 'last words' })).toBeDefined()

    // Clearing the rows of others leaves it open too.
    await world.run('b')
    world.print('b2.output', 'y\n')
    await world.clock.advance(1000)
    await world.run('c')
    world.print('b3.output', 'z\n')
    await world.clock.advance(2000)
    await row.press({ key: 'clear' })
    expect(world.panes.closed).toBe(0)
    expect(await pane.find({ text: 'last words' })).toBeDefined()

    // The kit cannot raise the person's close of the tab, so this is the ×.
    await pane.press({ key: 'dismiss:a' })
    expect(world.panes.closed).toBe(1)
    await world.clock.advance(1000)
    expect(await pane.find({ text: 'last words' })).toBeUndefined()
    await pane.unmount()
    await row.unmount()
  })

  test('the panel layout hides the rows, an unknown one is refused', async ($, on) => {
    const world = worldOf($, on)
    await world.live('panel')
    await world.run('a')
    world.print('b1.output', 'x\n')
    await world.clock.advance(2000)
    expect(world.panes.opened).toBe(1)
    await world.live('row')
    expect(world.panes.closed).toBe(1)
    expect((await world.live('card')).text).toMatch(/Unknown layout/)
  })

  test('the timer starts when the tool runs', async ($, on) => {
    const world = worldOf($, on)
    await world.live('panel')
    await world.clock.advance(30_000)
    await world.run('a', { isNew: true })
    world.print('b1.output', 'x\n')
    await world.clock.advance(12_000)
    expect((await world.textOf()).join('\n')).toMatch(/\b1[12]s\b/)
  })

  test('long lines scroll sideways, or wrap once that is picked', async ($, on) => {
    const world = worldOf($, on)
    await world.run('a')
    const long = 'a long line '.repeat(30).trim()
    world.print('b1.output', `${long}\nlast\n`)
    await world.clock.advance(2000)
    const row = await $.ui.mount(ROW)
    await row.press({ key: 'open:a' })
    await row.unmount()

    const pane = await $.ui.mount(PANE)
    const flow = async () =>
      (await pane.findAll({ type: 'Box' })).find(one => one.props['mono'] === true)?.props['overflowX']
    expect(await flow()).toBe('scroll')
    expect((await pane.find({ key: 'wrap' }))?.text).toBe('Wrap')
    await pane.press({ key: 'wrap' })
    expect(await flow()).toBe('visible')
    expect((await pane.find({ key: 'wrap' }))?.text).toBe('Unwrap')
    expect(await pane.find({ type: 'Text', text: long })).toBeDefined()
    expect(world.stored['isWrapped']).toBe(true)
    await pane.press({ key: 'wrap' })
    expect(await flow()).toBe('scroll')
    await pane.unmount()
  })

  test('the picked wrapping holds in the next session', async ($, on) => {
    const world = worldOf($, on, { isWrapped: true })
    await startSession($, on)
    await world.live('panel')
    await world.run('a')
    world.print('b1.output', 'x\n')
    await world.clock.advance(2000)
    const pane = await $.ui.mount(PANE)
    expect((await pane.find({ key: 'wrap' }))?.text).toBe('Unwrap')
    await pane.unmount()
  })

  test('a picked layout is saved, turning it off is not', async ($, on) => {
    const world = worldOf($, on)
    await world.live('panel')
    expect(world.stored).toEqual({ layout: 'panel' })
    await world.live('')
    expect(world.stored).toEqual({ layout: 'panel' })
    await world.live('row')
    expect(world.stored).toEqual({ layout: 'row' })
  })

  test('the picked layout holds in the next session', async ($, on) => {
    const world = worldOf($, on, { layout: 'panel' })
    await startSession($, on)
    await world.run('a')
    world.print('b1.output', 'x\n')
    await world.clock.advance(2000)
    expect(world.panes.opened).toBe(1)
    expect(await world.rowsOf()).toEqual({})
  })

  test('a saved layout that does not exist leaves the rows', async ($, on) => {
    const world = worldOf($, on, { layout: 'card' })
    await startSession($, on)
    await world.run('a')
    world.print('b1.output', 'x\n')
    await world.clock.advance(2000)
    expect(world.panes.opened).toBe(0)
    expect(Object.keys(await world.rowsOf())).toEqual(['a'])
  })

  test('what was picked is loaded again after /clear, /resume and /branch', async ($, on) => {
    const world = worldOf($, on)
    on('classic.SessionStart', () => ({}))
    await startSession($, on)
    for (const source of ['clear', 'resume', 'fork'] as const) {
      // The engine empties '$.state' there, so the store is what is left.
      world.stored['layout'] = source === 'resume' ? 'row' : 'panel'
      world.stored['isWrapped'] = source !== 'resume'
      await $.classic.SessionStart({ source })
      const pane = await $.ui.mount(PANE)
      expect((await pane.find({ key: 'wrap' }))?.text).toBe(source === 'resume' ? 'Wrap' : 'Unwrap')
      await pane.unmount()
    }
    await world.run('a')
    world.print('b1.output', 'x\n')
    await world.clock.advance(2000)
    expect(world.panes.opened).toBe(1)
  })
})
