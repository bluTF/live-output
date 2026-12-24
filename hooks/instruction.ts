import type { PromptComposeSection } from 'claude-code'

const STREAMING = `# Live command output
The person watches the output of running commands live. For commands likely to run longer than 10 seconds:
- Stream filtered output line by line. Do not capture it in a variable first, and do not end the pipeline with something that waits for the last lines.
- In parallel jobs, start each line with the job name and a colon, such as "release: [3/40] Linking".
- Start the description of a command that runs until it is stopped, such as a dev server, a file watcher or a log follower, with "Watch: ", for example "Watch: Vite dev server". Its silence is then not shown as a possible hang. Do not mark commands that end by themselves.
- Keep the real exit code. Exit non-zero if any part failed, and never mask a failure with "exit 0" or "|| true".`

export const STREAMING_SECTION: PromptComposeSection = {
  id: 'live-output:streaming',
  text: STREAMING,
  scope: 'session',
}
