import { describe, expect, test } from 'claude-code/testing'

import { matchesOf } from '../hooks/matching'
import { done, moved, worldOf } from './world'

const call = (id: string, ...before: string[]) => ({ id, before: new Set(before) })
const pairsOf = (...given: Parameters<typeof matchesOf>) => Object.fromEntries(matchesOf(...given))

describe('which file belongs to which command', () => {
  test('one command and one new file match', () => {
    expect(pairsOf([call('a', 'old')], ['old', 'new'])).toEqual({ a: 'new' })
  })

  test('two that started together stay open until one is known', () => {
    expect(pairsOf([call('a'), call('b')], ['one'])).toEqual({})
    expect(pairsOf([call('a'), call('b')], ['one', 'two'])).toEqual({})
    expect(pairsOf([call('b')], ['two'])).toEqual({ b: 'two' })
  })

  test('a file from before the second one started belongs to the first', () => {
    expect(pairsOf([call('a'), call('b', 'one')], ['one', 'two'])).toEqual({ a: 'one', b: 'two' })
    expect(pairsOf([call('b', 'one'), call('a')], ['two', 'one'])).toEqual({ a: 'one', b: 'two' })
  })

  test('two files for one command are no match', () => {
    expect(pairsOf([call('a')], ['one', 'two'])).toEqual({})
  })
})

describe('claiming the files of running commands', () => {
  test('a subagent command is not shown and keeps its own file', async ($, on) => {
    const world = worldOf($, on)
    const agent = await world.run('agent', { agentId: 'a1' })
    await world.run('main')
    world.print('b1.output', 'from the subagent\n')
    await world.clock.advance(3000)
    // One file and two commands: it could be that of either.
    expect(await world.rowsOf()).toEqual({})

    world.print('b2.output', 'from the main conversation\n')
    world.files.delete('b1.output')
    await agent.end(done('from the subagent\n'))
    await world.clock.advance(3000)
    const rows = await world.rowsOf()
    expect(Object.keys(rows)).toEqual(['main'])
    expect(rows['main']).toContain('from the main conversation')
  })

  test('a subagent command is not shown when its file is clear either', async ($, on) => {
    const world = worldOf($, on)
    const agent = await world.run('agent', { agentId: 'a1' })
    world.print('b1.output', 'from the subagent\n')
    await world.clock.advance(3000)
    expect(await world.rowsOf()).toEqual({})
    await agent.end(moved('b1'))
    world.print('b1.output', 'more\n')
    await world.clock.advance(3000)
    expect(await world.rowsOf()).toEqual({})
  })

  test('commands that start together never show the output of each other', async ($, on) => {
    const world = worldOf($, on)
    const a = await world.run('a')
    const b = await world.run('b')
    world.print('bb.output', 'from b\n')
    world.print('ba.output', 'from a\n')
    await world.clock.advance(3000)
    expect(await world.rowsOf()).toEqual({})

    await a.end(moved('ba'))
    await b.end(moved('bb'))
    await world.clock.advance(2000)
    world.print('ba.output', 'more from a\n\n[exited with code 3]\n')
    await world.clock.advance(500)
    const rows = await world.rowsOf()
    expect(rows['a']).toMatch(/more from a.*exit 3/)
    expect(rows['b']).toContain('from b')
    expect(rows['b']).not.toContain('exit 3')
  })

  test('a file that is there before its command starts still belongs to it', async ($, on) => {
    const world = worldOf($, on)
    world.print('bunused.output', '')
    world.print('b1.output', '')
    await world.run('a')
    world.print('b1.output', 'from a\n')
    await world.clock.advance(2000)
    expect((await world.rowsOf())['a']).toContain('from a')

    // The first one has printed by now, so its file is not that of the second.
    world.print('b2.output', '')
    await world.run('b')
    world.print('b2.output', 'from b\n')
    await world.clock.advance(2000)
    expect((await world.rowsOf())['b']).toContain('from b')
  })

  test('files from before the mod was loaded belong to nobody', async ($, on) => {
    const world = worldOf($, on)
    on('ui.panes', () => ({ value: [] }))
    on('command.register', (_, e) => ({ value: { command: e.name } }))
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    world.print('bold.output', '')
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    await world.run('a')
    world.print('bold.output', 'from an older command\n')
    await world.clock.advance(2000)
    expect(await world.rowsOf()).toEqual({})
    world.print('b1.output', 'from a\n')
    await world.clock.advance(2000)
    expect((await world.rowsOf())['a']).toContain('from a')
  })

  test('the file of a background command is not left to another one', async ($, on) => {
    const world = worldOf($, on)
    await world.run('main')
    const server = await world.run('server')
    world.print('bserver.output', 'from the server\n')
    await server.end(moved('bserver'))
    await world.clock.advance(500)
    world.print('b2.output', 'from main\n')
    await world.clock.advance(2000)
    const rows = await world.rowsOf()
    expect(rows['main']).toContain('from main')
    expect(rows['server']).toContain('from the server')
  })

  test('the file the engine names replaces a wrong one', async ($, on) => {
    const world = worldOf($, on)
    const job = await world.run('a')
    world.print('bstray.output', 'from nobody\n')
    await world.clock.advance(2000)
    world.print('breal.output', 'from a\n')
    await job.end(moved('breal'))
    await world.clock.advance(2000)
    const rows = await world.rowsOf()
    expect(rows['a']).toContain('from a')
    expect(rows['a']).not.toContain('from nobody')
  })
})
