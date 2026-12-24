import type { EngineInterface } from 'claude-code'

import { matchesOf } from './matching'
import type { Waiting } from './matching'
import { dropEntries, forgetTrack } from './reading'
import { changeEntry, entriesNow, updateEntries } from './state'

type Call = Waiting & { isShown: boolean }

// Calls that started and whose output file is not known yet.
let waiting: Call[] = []
// The names of the files that belong to a call already.
const taken = new Set<string>()
let folder: { sessionId: string; path: string } | undefined

const nameOf = (path: string): string => path.split(/[\\/]/).at(-1) ?? path

export const awaitFile = (call: Call): void => {
  waiting.push(call)
}

export const stopAwaiting = (id: string): void => {
  waiting = waiting.filter(one => one.id !== id)
}

export const isAwaitingAny = (): boolean => waiting.length > 0

// The engine only names the folder for background commands, so it is looked
// up: <temp>/claude/<project>/<session>/tasks
async function folderOf($: EngineInterface): Promise<string | undefined> {
  const sessionId = await $.session.id()
  if (folder?.sessionId === sessionId) return folder.path

  const temp = (await $.env.get('TEMP')) ?? (await $.env.get('TMPDIR')) ?? '/tmp'
  const real = await $.fs.stat(temp, { resolve: true })
  const root = `${real.realPath ?? temp}/claude`
  for (const project of await $.fs.list(root)) {
    if (project.kind !== 'dir') continue
    const path = `${root}/${project.name}/${sessionId}/tasks`
    if (await $.fs.exists(path)) {
      folder = { sessionId, path }

      return path
    }
  }

  return undefined
}

async function filesOf($: EngineInterface): Promise<string[]> {
  const path = await folderOf($).catch(() => undefined)
  if (path === undefined) return []
  const files = await $.fs.list(path).catch(() => [])

  return files
    .filter(one => one.kind === 'file' && /^b\w+\.output$/.test(one.name))
    .map(one => one.name)
}

/**
 * The files with output that belong to no known call. The engine creates the
 * file seconds before the command starts, so one that exists says nothing, but
 * it stays empty until then.
 */
export async function printedFiles($: EngineInterface): Promise<string[]> {
  const names = (await filesOf($)).filter(one => !taken.has(one))
  const path = await folderOf($).catch(() => undefined)
  const sizes = await Promise.all(
    names.map(name => $.fs.stat(`${path}/${name}`).then(one => one.size, () => 0)),
  )

  return names.filter((_, index) => (sizes[index] ?? 0) > 0)
}

/** None of the files from before the mod was loaded is for a call to come. */
export async function skipOldFiles($: EngineInterface) {
  for (const name of await filesOf($)) taken.add(name)
}

export async function claim($: EngineInterface) {
  if (waiting.length === 0) return
  const names = await printedFiles($)
  for (const [id, name] of matchesOf(waiting, names)) {
    const call = waiting.find(one => one.id === id)
    if (call === undefined) continue
    waiting = waiting.filter(one => one !== call)
    taken.add(name)
    if (call.isShown) await changeEntry($, id, { path: `${await folderOf($)}/${name}` })
  }
}

/** Takes the file the engine names, also over one that was claimed before. */
export async function setTask($: EngineInterface, id: string, taskId: string, given?: string) {
  const path = given ?? `${await folderOf($)}/${taskId}.output`
  taken.add(nameOf(path))
  const entry = (await entriesNow($)).find(one => one.id === id)
  if (entry === undefined) return
  if (entry.path !== undefined && nameOf(entry.path) === nameOf(path)) {
    return changeEntry($, id, { taskId })
  }

  if (entry.path !== undefined) taken.delete(nameOf(entry.path))
  forgetTrack(id)
  await updateEntries($, list =>
    list.map(one => {
      if (one.id !== id) return one
      const { firstOutputAt: _first, lastOutputAt: _last, ...rest } = one

      return { ...rest, path, taskId, isLive: false, lines: [], counters: [] }
    }),
  )
}

// A reload forgets which commands still wait for their file. They have no row
// yet, and would only be looked at forever.
export async function dropUnmatchable($: EngineInterface) {
  await dropEntries($, one =>
    one.status === 'running' &&
    one.path === undefined &&
    !waiting.some(call => call.id === one.id),
  )
}
