export const MAX_LINES = 200
const MAX_LINE_LENGTH = 500

const ESCAPES = /\u001b(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007\u001b]*(?:\u0007|\u001b\\)?|[ -/]+[0-~]|[0-Z\\^-~])/g
const CONTROLS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g

export const textOf = (value: unknown): string =>
  typeof value === 'string' ? value : ''

/** The app refuses a whole drawing over one control character. */
export const plainOf = (text: string): string =>
  text.replace(ESCAPES, '').replaceAll('\t', '  ').replace(CONTROLS, '')

/** What a line shows after its redraws, as in a terminal: the last one. */
const redrawnOf = (line: string): string =>
  line.split('\r').map(plainOf).findLast(one => one !== '') ?? ''

export const linesOf = (text: string): string[] => {
  const lines = text.split('\n').map(redrawnOf)
  if (lines.at(-1) === '') lines.pop()

  return lines.slice(-MAX_LINES).map(line => line.slice(0, MAX_LINE_LENGTH))
}

/** Every state a line went through, for counters that redraw in place. */
export const stepsOf = (text: string): string[] =>
  text.split(/[\r\n]+/).map(plainOf).filter(one => one !== '')

/** What to hold on to from a piece of output whose last line may go on. */
export const carryOf = (text: string): { countTo: number; rest: string; counted: number } => {
  const whole = text.lastIndexOf('\n') + 1
  // A counter that redraws in place moves without the line ever ending.
  const countTo = Math.max(whole, text.lastIndexOf('\r') + 1)

  // Earlier redraws are dropped, or a line that never ends would only grow.
  const rest = text.slice(whole)
  const last = rest.replace(/\r+$/, '').lastIndexOf('\r') + 1

  return { countTo, rest: rest.slice(last), counted: countTo - whole - last }
}
