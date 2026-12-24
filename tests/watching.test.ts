import { describe, expect, test } from 'claude-code/testing'

import { isWatching } from '../hooks/watching'
import { moved, ROW, worldOf } from './world'

describe('watchers and silence', () => {
  test('a server or watcher keeps its row and is never called quiet', async ($, on) => {
    const world = worldOf($, on)
    const server = await world.run('server')
    await server.end(moved('b1'))
    world.print('b1.output', 'listening on 3000\n')
    await world.clock.advance(1000)
    const watcher = await world.run('watcher', { command: 'tsc --watch' })
    await watcher.end(moved('b2'))
    world.print('b2.output', 'Found 0 errors.\n')
    await world.clock.advance(120_000)

    const row = await $.ui.mount(ROW)
    expect(await row.find({ type: 'Text', text: 'listening on 3000' })).toBeDefined()
    expect(await row.find({ type: 'Text', text: 'Found 0 errors.' })).toBeDefined()
    expect(await row.find({ type: 'Text', text: /no output/ })).toBeUndefined()
    for (const dot of await row.findAll({ type: 'Text', text: '●' })) {
      expect(dot.props['color']).toBe('inactive')
    }
    await row.unmount()
  })

  test('a command Claude marked is a watcher, and the mark is not shown', async ($, on) => {
    const world = worldOf($, on)
    const server = await world.run('a', { command: './my-server.exe', description: 'Watch: My server' })
    await server.end(moved('b1'))
    world.print('b1.output', 'up\n')
    await world.clock.advance(120_000)
    const row = await $.ui.mount(ROW)
    expect(await row.find({ type: 'Text', text: 'My server', in: 'name:a' })).toBeDefined()
    expect(await row.find({ type: 'Text', text: 'up' })).toBeDefined()
    expect((await row.find({ type: 'Text', text: '●' }))?.props['color']).toBe('inactive')
    await row.unmount()
  })

  test('what counts as a watcher without a mark', () => {
    const yes = ['npm run dev', 'pnpm dev:web', 'npx vite', 'tail -f a.log', 'Get-Content a.log -Wait', 'cd web; npm start', 'docker compose up']
    const no = ['npm run build', 'vite build', 'npx vitest run', 'jest --watchAll=false', 'Start-Process a.exe -Wait', 'cmake --build .', 'grep -w dev a.txt']
    for (const command of yes) expect([command, isWatching(command, [])]).toEqual([command, true])
    for (const command of no) expect([command, isWatching(command, [])]).toEqual([command, false])
    expect(isWatching('x', ['  Local:   http://localhost:5173/'])).toBe(true)
    expect(isWatching('x', ['connect ECONNREFUSED 127.0.0.1:5432'])).toBe(false)
  })

  test('a command without output for 45 seconds says so until it prints again', async ($, on) => {
    const world = worldOf($, on)
    await world.run('a')
    world.print('b1.output', 'linking\n')
    await world.clock.advance(44_000)
    const row = await $.ui.mount(ROW)
    const dot = async () => (await row.find({ type: 'Text', text: '●' }))?.props['color']
    expect(await row.find({ type: 'Text', text: 'linking' })).toBeDefined()
    expect(await dot()).toBe('inactive')

    await world.clock.advance(4000)
    expect(await row.find({ type: 'Text', text: /^no output for 4\ds$/ })).toBeDefined()
    expect(await dot()).toBe('#b5a642')

    world.print('b1.output', 'linked\n')
    await world.clock.advance(1000)
    expect(await row.find({ type: 'Text', text: 'linked' })).toBeDefined()
    expect(await dot()).toBe('inactive')
    await row.unmount()
  })
})
