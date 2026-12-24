import type { Counter, Entry } from '../types'

const COUNT = /^(?:([\w.-]{1,32}): )?\[\s*(\d+)\/(\d+)\]/
const PERCENT = /^(?:([\w.-]{1,32}): )?\[\s*(\d{1,3})%\]/

/** Adds the counter a line opens with, if any, to the ones seen so far. */
export const countLine = (
  counters: readonly Counter[],
  line: string,
): readonly Counter[] => {
  const count = COUNT.exec(line)
  const percent = count === null ? PERCENT.exec(line) : null
  const match = count ?? percent
  if (match === null) return counters

  const label = match[1] ?? ''
  const value = Number(match[2])
  const max = count === null ? 100 : Number(match[3])
  if (max < 2 || value > max) return counters

  const before = counters.find(one => one.label === label)
  if (before === undefined) {
    const first = { label, value, max, rises: 0, totals: [max], isMixed: false }

    return [...counters, first]
  }

  const isSameTotal = before.max === max
  const isKnownTotal = before.totals.includes(max)
  const after: Counter = {
    label,
    value,
    max,
    rises: isSameTotal && value > before.value ? before.rises + 1 : isSameTotal && value < before.value ? 0 : before.rises,
    totals: isKnownTotal ? before.totals : [...before.totals, max].slice(-20),
    // Going back to an earlier total means two counters share the output.
    isMixed: before.isMixed || (!isSameTotal && isKnownTotal),
  }

  return counters.map(one => (one.label === label ? after : one))
}

export const barsOf = (entry: Entry): Counter[] =>
  entry.counters.filter(one => one.rises > 0 && !one.isMixed)

/** All counters of a command as one, for the row that has room for one bar. */
export const totalOf = (
  entry: Entry,
): { value: number; max: number } | undefined => {
  const bars = barsOf(entry)
  if (bars.length === 0) return undefined

  return {
    value: bars.reduce((sum, one) => sum + one.value, 0),
    max: bars.reduce((sum, one) => sum + one.max, 0),
  }
}

/** The newest line, without the counter that the bar shows already. */
export const newestOf = (entry: Entry): string => {
  const line = entry.lines.findLast(one => one.trim() !== '') ?? ''
  const bars = barsOf(entry)
  if (bars.length === 0) return line.trim()
  const match = COUNT.exec(line) ?? PERCENT.exec(line)
  if (match === null) return line.trim()
  const label = bars.length > 1 && match[1] !== undefined ? `${match[1]}: ` : ''

  return label + line.slice(match[0].length).trim()
}
