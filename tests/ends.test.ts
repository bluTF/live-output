import { describe, expect, test } from 'claude-code/testing'

import { endOf, isMasked, lastLinesOf } from '../hooks/ends'
import { done, moved, ROW, worldOf } from './world'

describe('reading how a command ended', () => {
  test('commands that hide their exit code', () => {
    const yes = ['make; exit 0', 'make || true', 'make || true;', 'make || true; echo done', '(make || true)', 'make || :', 'make\nexit 0\n', 'make && exit 0']
    const no = ['make', 'make; exit 1', 'rm x || true; make', 'make && echo done', 'echo "exit 0"', 'exit 01']
    for (const command of yes) expect([command, isMasked(command)]).toEqual([command, true])
    for (const command of no) expect([command, isMasked(command)]).toEqual([command, false])
  })

  test('the end is sure after an empty line, or once nothing follows', () => {
    expect(endOf(['x', '', '[killed]'])).toEqual({ lines: ['x'], end: { status: 'stopped', note: 'killed' } })
    expect(endOf(['x', '[killed]'])).toEqual({ lines: ['x', '[killed]'] })
    expect(endOf(['x', '[killed]'], true)).toEqual({ lines: ['x'], end: { status: 'stopped', note: 'killed' } })
    expect(endOf(['x', '[exited with code 0]'], true)).toEqual({ lines: ['x'], end: { status: 'ok' } })
    expect(endOf(['x', 'y'], true)).toEqual({ lines: ['x', 'y'] })
  })

  test('a result that lacks the newest lines does not replace them', () => {
    expect(lastLinesOf(['1', '2'], ['1', '2', '3'])).toEqual(['1', '2', '3'])
    expect(lastLinesOf(['1', 'hal'], ['1', 'half', '3'])).toEqual(['1', 'half', '3'])
    expect(lastLinesOf(['98', '99'], ['1', '2'])).toEqual(['98', '99'])
    expect(lastLinesOf([], ['1'])).toEqual(['1'])
    expect(lastLinesOf(['1'], [])).toEqual(['1'])
  })
})

describe('ending commands', () => {
  test('a failure is red for 30 seconds, a hidden exit code stays grey', async ($, on) => {
    const world = worldOf($, on)
    await world.live('panel')
    const failing = await world.run('a')
    world.print('b1.output', 'x\n')
    await world.clock.advance(2000)
    await failing.end({ result: 'Exit code 2\nboom', isError: true, text: 'Exit code 2\nboom' })
    expect(await world.dotOf()).toBe('error')
    expect(await world.textOf()).toContain('exit 2')

    await world.clock.advance(29_000)
    expect(world.panes.closed).toBe(0)
    await world.clock.advance(2000)
    expect(world.panes.closed).toBe(1)
    const masked = await world.run('b', { command: 'cmake --build .; exit 0' })
    world.print('b2.output', 'x\n')
    await world.clock.advance(2000)
    await masked.end(done('x\n'))
    expect(await world.dotOf()).toBe('inactive')
    expect(await world.textOf()).toContain('exit code hidden')
  })
  test('a killed or interrupted command is orange and leaves after 5 seconds', async ($, on) => {
    const world = worldOf($, on)
    await world.live('panel')
    const killed = await world.run('a')
    await killed.end(moved('ba'))
    world.print('ba.output', 'x\n')
    await world.clock.advance(2000)
    world.print('ba.output', '\n[killed]\n')
    await world.clock.advance(500)
    expect(await world.dotOf()).toBe('#f0883e')
    expect(await world.textOf()).toContain('killed')
    await world.clock.advance(6000)
    expect(world.panes.closed).toBe(1)

    const job = await world.run('b')
    world.print('b2.output', 'x\n')
    await world.clock.advance(2000)
    await job.end({ result: { stdout: 'x\n', stderr: '', interrupted: true } })
    expect(await world.dotOf()).toBe('#f0883e')
    expect(await world.textOf()).toContain('interrupted')
    await world.clock.advance(6000)
    expect(world.panes.closed).toBe(2)
  })

  test('Esc is orange and a command that ran out of time is red', async ($, on) => {
    const world = worldOf($, on)
    const endings = {
      esc: 'Exit code 137\nx\n<error>Command was aborted before completion</error>',
      kill: 'Exit code 137\nx',
      late: 'Exit code 137\nCommand timed out after 2m',
    }
    const notes: Record<string, string | undefined> = {}
    for (const [id, text] of Object.entries(endings)) {
      const job = await world.run(id)
      world.print(`b${id}.output`, 'x\n')
      await world.clock.advance(2000)
      await job.end({ result: text, isError: true, text })
      notes[id] = (await world.rowsOf())[id]
    }
    expect(notes['esc']).toMatch(/interrupted/)
    expect(notes['esc']).not.toMatch(/137|aborted/)
    expect(notes['kill']).toMatch(/killed/)
    expect(notes['late']).toMatch(/exit 137/)
  })

  test('a background exit code comes from the notification', async ($, on) => {
    const world = worldOf($, on)
    await world.live('panel')
    const job = await world.run('a')
    await job.end(moved('b1'))
    world.print('b1.output', 'x\n')
    await world.clock.advance(2000)
    await world.announce('b1', 'failed', 'Background command "x" failed with exit code 3')
    expect(await world.dotOf()).toBe('error')
    expect(await world.textOf()).toContain('exit 3')
  })

  test('without a notice, the end of the file tells how it ended', async ($, on) => {
    const world = worldOf($, on)
    await world.live('panel')
    for (const [id, last] of [['a', '[killed]'], ['b', '[exited with code 3]'], ['c', '[exited with code 0]']] as const) {
      const job = await world.run(id, { isNew: true })
      await job.end(moved(`b${id}`))
      world.print(`b${id}.output`, 'work\n')
      await world.clock.advance(2000)
      world.print(`b${id}.output`, `\n${last}\n`)
      await world.clock.advance(1000)
    }
    const text = await world.textOf()
    expect(text).toContain('0 running')
    expect(text).toContain('exit 3')
    expect(text.join('\n')).not.toMatch(/\[(killed|exited)/)
    await world.clock.advance(31_000)
    expect(world.panes.closed).toBe(1)
  })

  test('a command moved to the background keeps its row', async ($, on) => {
    const world = worldOf($, on)
    await world.live('panel')
    const job = await world.run('a')
    world.print('b1.output', 'before\n')
    await world.clock.advance(2000)
    await job.end(moved('b1'))
    world.print('b1.output', 'after\n')
    await world.clock.advance(1000)
    const text = await world.textOf()
    expect(text).toContain('before')
    expect(text).toContain('after')
    expect(text).toContain('1 running')
    expect(world.panes.opened).toBe(1)
  })

  test('a killed command ends also when its last line was not finished', async ($, on) => {
    const world = worldOf($, on)
    for (const [id, last] of [['a', 'Continue? '], ['b', '[ 50%] get\r']] as const) {
      const job = await world.run(id)
      await job.end(moved(`b${id}`))
      world.print(`b${id}.output`, 'work\n')
      await world.clock.advance(2000)
      world.print(`b${id}.output`, `${last}\n[killed]\n`)
      await world.clock.advance(1000)
      const row = (await world.rowsOf())[id]
      expect(row).toMatch(/killed/)
      expect(row).not.toContain('[killed]')
      await world.clock.advance(6000)
      expect(await world.rowsOf()).toEqual({})
    }
  })

  test('an exit code in the description is not the one of the command', async ($, on) => {
    const world = worldOf($, on)
    const job = await world.run('a')
    await job.end(moved('b1'))
    world.print('b1.output', 'x\n')
    await world.clock.advance(2000)
    await world.announce('b1', 'completed', 'Background command "Check the exit code 1 path" completed (exit code 0)')
    const row = await $.ui.mount(ROW)
    expect((await row.find({ type: 'Text', text: '●' }))?.props['color']).toBe('success')
    await row.unmount()
  })

  // A guard only: the moment in which the old code went wrong is too short to
  // hit from here.
  test('a notice that comes while the file is read loses and repeats nothing', async ($, on) => {
    const world = worldOf($, on)
    await world.live('panel')
    const job = await world.run('a')
    await job.end(moved('b1'))
    world.print('b1.output', 'one\n')
    await world.clock.advance(2000)
    world.print('b1.output', 'two\nthree\n')
    let open = () => {}
    world.gate.opens = new Promise(resolve => (open = resolve))
    const polled = world.clock.advance(500)
    const noticed = world.announce('b1', 'completed', 'Background command "x" completed (exit code 0)')
    for (let i = 0; i < 500; i += 1) await Promise.resolve()
    open()
    await Promise.all([polled, noticed])
    const text = await world.textOf()
    expect(text.filter(one => ['one', 'two', 'three'].includes(one))).toEqual(['one', 'two', 'three'])
    expect(text).toContain('0 running')
  })
})
