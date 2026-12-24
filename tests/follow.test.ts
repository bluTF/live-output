// The kit cannot answer the scrolls of the mod itself, so these use a fake '$'.
import type { EngineInterface } from 'claude-code'
import { describe, expect, test } from 'claude-code/testing'

import { followEnd, noteScroll, startFollowing } from '../hooks/scrolling'

const at = (offset: number) => ({ offset, bodyRows: 20, contentRows: 100 })

const fakeOf = () => {
  const fake = { asked: [] as unknown[], logs: [] as string[], deny: undefined as string | undefined }
  const $ = {
    ui: {
      scroll: async (to: unknown) => {
        fake.asked.push(to)

        return fake.deny === undefined ? {} : { deny: fake.deny }
      },
      log: (text: string) => void fake.logs.push(text),
    },
  } as unknown as EngineInterface

  return { fake, $ }
}

describe('following new lines', () => {
  test('the pane is held at its end until the person scrolls up, and again once back', async () => {
    const { fake, $ } = fakeOf()
    startFollowing()
    fake.deny = 'not drawn yet'
    await followEnd($)
    await followEnd($)
    expect(fake.asked).toEqual([
      { in: 'live-output', to: 'end' },
      { in: 'live-output', to: 'end' },
    ])

    // The engine keeps it there, so asking once is enough.
    fake.deny = undefined
    await followEnd($)
    await followEnd($)
    expect(fake.asked.length).toBe(3)

    noteScroll(at(40))
    await followEnd($)
    expect(fake.asked.length).toBe(3)

    noteScroll(at(80))
    await followEnd($)
    await followEnd($)
    expect(fake.asked.length).toBe(4)
    expect(fake.logs).toEqual([])
  })

  test('a pane that cannot be scrolled is reported once', async () => {
    const { fake, $ } = fakeOf()
    startFollowing()
    noteScroll(at(80))
    fake.deny = 'no-surface'
    for (let i = 0; i < 10; i += 1) await followEnd($)
    expect(fake.logs).toEqual(['live output cannot follow new lines: no-surface'])
  })
})
