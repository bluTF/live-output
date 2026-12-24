export type Waiting = {
  id: string
  /** The files that had output before the command started. */
  before: ReadonlySet<string>
}

/**
 * Which command writes which file, where only one answer is possible. The rest
 * is left out: no output is better than that of another command.
 */
export const matchesOf = (
  calls: readonly Waiting[],
  names: readonly string[],
): Map<string, string> => {
  const matches = new Map<string, string>()
  for (;;) {
    const open = calls.filter(one => !matches.has(one.id))
    const used = new Set(matches.values())
    const sure = new Map<string, string[]>()
    for (const name of names) {
      if (used.has(name)) continue
      const owners = open.filter(one => !one.before.has(name))
      const owner = owners.length === 1 ? owners[0] : undefined
      if (owner !== undefined) sure.set(owner.id, [...(sure.get(owner.id) ?? []), name])
    }
    const found = [...sure].find(([, own]) => own.length === 1)
    if (found === undefined) return matches
    matches.set(found[0], found[1][0] ?? '')
  }
}
