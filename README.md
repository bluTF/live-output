# Live Output

See what Claude's commands print while they are still running, in the desktop app and in the terminal.

![Running commands with their output in the desktop app and in the terminal, with sample data](assets/hero.png)

## Features

![Rows of a finished, failed, killed, running and silent command, with sample data](assets/rows.png)

Rows above the prompt

- The latest line, status and time of every running Bash or PowerShell command, newest first
- Green for done, red for failed with its exit code, orange for stopped, yellow for no output in 45 seconds
- Progress bars for lines that start with a counter like [3/40] or [45%]
- Background commands show up after 1 second, commands Claude waits for after 10, so short checks stay out of the way
- Finished rows leave after 5 seconds, failed ones after 30, or dismiss them yourself
- Five rows at most, the rest folds into a counter that also tells you about failures
- Dev servers and watchers can stay silent without turning yellow
- A note when a command hides its real exit code

Side panel

- Click a row to open its output, which stays until you close it, even after the command is done
- Follows new lines, pauses when you scroll up and goes on once you are back at the end
- Wrap long lines or scroll sideways, your choice is remembered
- A progress bar for each job of a parallel build
- Keeps the last 200 lines

## Install

In a terminal session of Claude Code:

```
/plugin install live-output --marketplace bluTF/live-output
```

In a local session of the desktop app:

1. Click + next to the prompt box, then Plugins, then Manage plugins.
2. Click Add, then Add marketplace, then Add from a repository.
3. Enter bluTF/live-output and click Sync.
4. Click Add to this computer, then Continue.

Both use the same settings, so installing it once per computer is enough.

## Usage

```
/live          turn it off or on for this session
/live row      rows above the prompt (default)
/live panel    everything in the side panel
```

The layout you pick is remembered for new sessions.

## Good to know

- Tested on Windows, in the desktop app and the terminal. On macOS and Linux, commands Claude waits for may not show up.
- Commands of subagents are not shown.
- In the terminal, the side panel needs a window at least 110 columns wide to sit beside the chat.
- It adds a short note to Claude's instructions so that long commands stream their output. You can turn that off in the plugin's settings.
- It reads the output files Claude Code keeps while a command runs, so an update of Claude Code can break it.

## License

MIT
