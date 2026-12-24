import { describe, expect, test } from 'claude-code/testing'

import { linesOf } from '../hooks/lines'
import { done, encoder, moved, ROW, worldOf } from './world'

describe('lines of output', () => {
  test('character set codes leave nothing behind', () => {
    expect(linesOf('\u001b(B\u001b[mok\u001b[1m!\u001b(B\u001b[0m\n')).toEqual(['ok!'])
    expect(linesOf('\u001b7saved\u001b8 \u001b=on\u001b>\n')).toEqual(['saved on'])
  })
})

describe('reading the files', () => {
  test('a redrawn line is replaced in place, its counter still moves', async ($, on) => {
    const world = worldOf($, on)
    await world.live('panel')
    await world.run('a')
    world.print('b1.output', '\u001b[32mgreen\u001b[0m\r\n[ 10%] get\r[ 20%] get\r')
    await world.clock.advance(1000)
    world.print('b1.output', '[ 30%] get\r')
    await world.clock.advance(1000)
    world.print('b1.output', '[ 40%] get\r')
    await world.clock.advance(1000)
    let text = await world.textOf()
    for (const line of ['green', '[ 40%] get', '40%']) expect(text).toContain(line)
    expect(text.join('\n')).not.toMatch(/[123]0%/)

    world.print('b1.output', '\r\nnext\n')
    await world.clock.advance(1000)
    text = await world.textOf()
    for (const line of ['green', '[ 40%] get', 'next']) expect(text).toContain(line)
  })

  test('heavy output reads at most 64 KB a poll', async ($, on) => {
    const world = worldOf($, on)
    await world.live('panel')
    await world.run('a')
    world.print('b1.output', 'some build output\n'.repeat(20_000))
    await world.clock.advance(2000)
    expect(Math.max(...world.reads)).toBeLessThanOrEqual(64 * 1024)
    expect(world.reads).toHaveLength(1)
  })

  test('a long output does not jump back when it ends', async ($, on) => {
    const world = worldOf($, on)
    const lines = Array.from({ length: 100 }, (_, i) => `line ${i + 1}`)
    const cut = lines.slice(0, 10).join('\n')
    const job = await world.run('a')
    world.print('b1.output', `${lines.join('\n')}\n`)
    await world.clock.advance(2000)
    await job.end(done(cut))
    expect((await world.rowsOf())['a']).toContain('line 100')

    // Where the engine kept all of it, the lines from the very end count.
    const kept = await world.run('b')
    world.print('b2.output', `${lines.join('\n')}\n`)
    await world.clock.advance(2000)
    world.files.delete('b2.output')
    world.print('kept.txt', `${lines.join('\n')}\nthe end\n`)
    await kept.end({ result: { stdout: cut, stderr: '', interrupted: false, persistedOutputPath: '\\tmp\\kept.txt' } })
    expect((await world.rowsOf())['b']).toContain('the end')
  })

  test('a dismissed command is not read any more', async ($, on) => {
    const world = worldOf($, on)
    const job = await world.run('a')
    await job.end(moved('b1'))
    world.print('b1.output', 'x\n')
    await world.clock.advance(2000)
    const row = await $.ui.mount(ROW)
    await row.press({ key: 'dismiss:a' })
    await row.unmount()
    const before = world.reads.length
    world.print('b1.output', 'y\n')
    await world.clock.advance(3000)
    expect(world.reads.length).toBe(before)
    expect(await world.rowsOf()).toEqual({})
  })

  test('nothing is read while it is off, and turned on it catches up', async ($, on) => {
    const world = worldOf($, on)
    const server = await world.run('server')
    await server.end(moved('b1'))
    world.print('b1.output', 'one\n')
    await world.clock.advance(2000)
    const job = await world.run('job')
    await world.live('')
    const before = world.reads.length
    world.print('b1.output', 'two\n')
    world.print('b2.output', 'x\n')
    await world.clock.advance(3000)
    await job.end(done('x\n'))
    expect(world.reads.length).toBe(before)

    await world.live('')
    await world.clock.advance(1000)
    const rows = await world.rowsOf()
    expect(Object.keys(rows)).toEqual(['server'])
    expect(rows['server']).toContain('two')
  })

  test('a character that arrives in two halves stays whole', async ($, on) => {
    const world = worldOf($, on)
    await world.run('a')
    const [first = 0, ...others] = encoder.encode('🚀')
    world.print('b1.output', 'Größe ')
    world.print('b1.output', new Uint8Array([first, others[0] ?? 0]))
    await world.clock.advance(2000)
    expect((await world.rowsOf())['a']).not.toContain('\uFFFD')
    world.print('b1.output', new Uint8Array(others.slice(1)))
    world.print('b1.output', ' los\n')
    await world.clock.advance(1000)
    expect((await world.rowsOf())['a']).toContain('Größe 🚀 los')
  })

  test('one poll saves once, however many commands print', async ($, on) => {
    const world = worldOf($, on)
    const ids = Array.from({ length: 20 }, (_, i) => `j${i}`)
    for (const id of ids) {
      const job = await world.run(id, { isNew: true })
      await job.end(moved(`b${id}`))
      world.print(`b${id}.output`, 'one\n')
    }
    await world.clock.advance(2000)
    const before = world.saves.count
    for (const id of ids) world.print(`b${id}.output`, `news of ${id}\n`)
    await world.clock.advance(500)
    expect(world.saves.count - before).toBe(1)
    expect((await world.rowsOf())['j0']).toContain('news of j0')
  })
})
