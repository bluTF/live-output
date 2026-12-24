import type { On } from 'claude-code'
import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

const sectionsOf = async ($: Engine, on: On) => {
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'hi', scope: 'shared' }] }))
  const { sections } = await $.prompt.compose({
    model: 'claude-opus-5-6',
    promptModel: 'claude-opus-5-6',
    surfaces: ['desktop'],
    tools: [],
    outputStyle: null,
    traits: [],
  })

  return sections.map(one => one.id)
}

describe('instruction to Claude', () => {
  test('the streaming instruction is the last section', async ($, on) => {
    expect(await sectionsOf($, on)).toEqual(['intro', 'live-output:streaming'])
  })

  test('turned off in the settings it is left out', { options: { streamInstruction: false } }, async ($, on) => {
    expect(await sectionsOf($, on)).toEqual(['intro'])
  })
})
