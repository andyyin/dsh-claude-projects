/**
 * Durable project state in one JSON file.
 *
 * The file is the plugin's only persistent store: projects, per-thread reports,
 * project memory and thread suggestions. Writes are serialized and atomic (write a sibling
 * temporary file, then rename), so a crash never leaves a half-written file.
 * Reads come from the in-memory copy, which is loaded once.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'
import { randomUUID } from 'node:crypto'

/** Current on-disk shape version. */
export const STATE_VERSION = 1

/**
 * Resolve the state file path.
 * @param {string} [explicit] absolute path from the row config; wins when set.
 * @returns {string}
 */
export function resolveStateFile(explicit) {
  if (typeof explicit === 'string' && explicit.trim() !== '') return explicit.trim()
  const home = process.env.DSH_HOME && process.env.DSH_HOME.trim() !== '' ? process.env.DSH_HOME.trim() : join(homedir(), '.dsh')
  return join(home, 'projects', 'state.json')
}

/** One empty state document. */
function emptyState() {
  return { version: STATE_VERSION, projects: {}, reports: {}, memory: {}, suggestions: {}, resolutions: {}, titles: {} }
}

/** Keep only plain records so a corrupt file cannot smuggle prototypes in. */
function plainRecords(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return {}
  const out = {}
  for (const [key, entry] of Object.entries(value)) {
    if (entry !== null && typeof entry === 'object' && !Array.isArray(entry)) out[key] = entry
  }
  return out
}

/**
 * Normalize an untrusted parsed document into the current shape.
 * @param {unknown} parsed
 * @returns {{ version: number, projects: Record<string, object>, reports: Record<string, object>, memory: Record<string, unknown[]> }}
 */
export function normalizeState(parsed) {
  const state = emptyState()
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return state
  const source = /** @type {Record<string, unknown>} */ (parsed)
  state.projects = plainRecords(source.projects)
  state.reports = plainRecords(source.reports)
  state.suggestions = plainRecords(source.suggestions)
  const resolutions = source.resolutions
  if (resolutions !== null && typeof resolutions === 'object' && !Array.isArray(resolutions)) {
    for (const [projectId, entries] of Object.entries(resolutions)) {
      if (entries !== null && typeof entries === 'object' && !Array.isArray(entries)) state.resolutions[projectId] = plainRecords(entries)
    }
  }
  const titles = source.titles
  if (titles !== null && typeof titles === 'object' && !Array.isArray(titles)) {
    for (const [projectId, entries] of Object.entries(titles)) {
      if (entries !== null && typeof entries === 'object' && !Array.isArray(entries)) state.titles[projectId] = plainRecords(entries)
    }
  }
  // Memory values are entry lists, so the record filter above would drop them.
  const memory = source.memory
  if (memory !== null && typeof memory === 'object' && !Array.isArray(memory)) {
    for (const [projectId, entries] of Object.entries(memory)) {
      state.memory[projectId] = Array.isArray(entries) ? entries.filter((entry) => entry !== null && typeof entry === 'object' && !Array.isArray(entry)) : []
    }
  }
  return state
}

/** Durable project state with serialized atomic writes. */
export class ProjectStore {
  /** @param {string} file absolute path of the JSON state file. */
  constructor(file) {
    this.file = file
    /** @type {ReturnType<typeof emptyState>} */
    this.data = emptyState()
    this.loaded = false
    this.chain = Promise.resolve()
  }

  /** Read the file once; a missing or unreadable file starts empty. */
  load() {
    if (this.loaded) return
    try {
      this.data = normalizeState(JSON.parse(readFileSync(this.file, 'utf8')))
    } catch (error) {
      if (error && /** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT') {
        // A corrupt file must not take the plugin down; keep the broken copy aside.
        try { renameSync(this.file, `${this.file}.corrupt-${Date.now()}`) } catch { /* best effort */ }
      }
      this.data = emptyState()
    }
    this.loaded = true
  }

  /**
   * Run one mutation against the state and persist the result.
   * Mutations run one at a time, in call order.
   * @template T
   * @param {(data: ReturnType<typeof emptyState>) => T} mutate
   * @returns {Promise<T>}
   */
  mutate(mutate) {
    const run = this.chain.then(() => {
      this.load()
      const result = mutate(this.data)
      this.persist()
      return result
    })
    this.chain = run.then(() => undefined, () => undefined)
    return run
  }

  /** Write the current state atomically. */
  persist() {
    const directory = dirname(this.file)
    mkdirSync(directory, { recursive: true })
    const temporary = `${this.file}.${process.pid}.${randomUUID()}.tmp`
    writeFileSync(temporary, `${JSON.stringify(this.data, null, 2)}\n`, 'utf8')
    renameSync(temporary, this.file)
  }
}
