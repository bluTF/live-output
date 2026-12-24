const WATCH_COMMAND =
  /(?:^|[\s;&|])(?:--watch(?:all)?(?!=false)|tail\s+-[a-z]*f|(?:get-content|gc|cat)\b[^|\n]*\s-wait|nodemon|(?:dotnet|cargo)\s+watch|(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:dev|start|serve|watch)|vite(?!\s+build)|http\.server|flask\s+run|compose\s+up|logs\b[^|\n]*\s-f)(?=[\s=:;&|]|$)/i
const WATCH_LINE =
  /\b(?:listening (?:on|at)|watching for|waiting for (?:file )?changes|serving http|press ctrl\+c to (?:quit|stop))\b|\b(?:local|ready|running|started|server)\b.*https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\])/i

const WATCH_MARK = /^watch:\s*(?=\S)/i

/** Splits off the mark Claude is asked to put on servers and watchers. */
export const markOf = (description: string): { title: string; isWatcher: boolean } => ({
  title: description.replace(WATCH_MARK, ''),
  isWatcher: WATCH_MARK.test(description),
})

/**
 * True for servers and watchers, where silence is the normal state. A guess,
 * for the ones that carry no mark.
 */
export const isWatching = (command: string, lines: readonly string[]): boolean =>
  WATCH_COMMAND.test(command) || lines.some(line => WATCH_LINE.test(line))
