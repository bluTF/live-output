import { describe, expect, test } from 'claude-code/testing'

describe('instruction to Claude', () => {
  test('the streaming instruction is the last section', async ($, on) => {
    on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'hi', scope: 'shared' }] }))
    const { sections } = await $.prompt.compose({
      model: 'claude-opus-5-6',
      promptModel: 'claude-opus-5-6',
      surfaces: ['desktop'],
      tools: [],
      outputStyle: null,
      traits: [],
    })
    expect(sections.map(one => one.id)).toEqual(['intro', 'live-output:streaming'])
  })
})
