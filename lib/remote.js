/**
 * Host Remote face of the Projects panel.
 *
 * DSH discovers Remote methods from a versioned prototype descriptor that the
 * `@Remote` decorator writes. This bundle is plain JavaScript without a build
 * step, so it writes the same descriptor by hand; the Gateway then derives each
 * endpoint's wire signature from the method's parameter names. Parameter names
 * must therefore be unique plain identifiers, `signal` must come last, and no
 * parameter may be named `agent`, `session` or `workspaceFileScope` (those
 * names are resolved as live objects instead of JSON).
 */
import { randomUUID } from 'node:crypto'

/** Property key the Gateway reads Remote markers from. */
export const REMOTE_METHOD_DESCRIPTOR = '@deepseek-ai/dsh-typert-protocol/remote-methods'

/** Cordis service key and wire namespace. */
export const SERVICE_KEY = 'projects'

/** Methods exposed as `projects/<method>` endpoints. */
const REMOTE_METHODS = ['list', 'detail', 'create', 'update', 'memoryAdd', 'memoryRemove', 'interrupt', 'message', 'startThread', 'dismissSuggestion', 'resolveThread', 'renameThread']

/** The live core, set once per plugin activation. */
let runtime = null
/** The plugin context, set once per plugin activation. */
let host = null

/** Throw when a call arrives before `install` or after teardown. */
function requireRuntime() {
  if (runtime === null || host === null) throw new Error('dsh-claude-projects is not active')
  return runtime
}

/** One thread of a project, refusing sessions outside the project's tree. */
async function requireThread(projectId, childSessionId) {
  const core = requireRuntime()
  if (typeof projectId !== 'string' || projectId === '' || typeof childSessionId !== 'string' || childSessionId === '') {
    throw new Error('projectId and childSessionId are required')
  }
  if (core.store.data.projects[projectId] === undefined) throw new Error(`unknown project ${projectId}`)
  const thread = await core.threadOf(projectId, childSessionId)
  if (thread === undefined) throw new Error('that session is not a thread of this project')
  return thread
}

/**
 * Remote service. Methods delegate to the module-level runtime instead of
 * `this`, so they behave the same however the Gateway binds the receiver.
 */
export class ProjectsService {
  /** Project list rows with thread counts. */
  async list(signal) {
    signal?.throwIfAborted?.()
    return { items: await requireRuntime().list() }
  }

  /** One project with its threads, shared tasks, memory and capacity. */
  async detail(projectId, signal) {
    signal?.throwIfAborted?.()
    return requireRuntime().detail(projectId)
  }

  /** Create a project and its coordinator session. */
  async create(input, signal) {
    signal?.throwIfAborted?.()
    return { project: await requireRuntime().create(input) }
  }

  /** Rename, re-instruct or archive a project. */
  async update(input, signal) {
    signal?.throwIfAborted?.()
    return { project: await requireRuntime().update(input) }
  }

  /** Add one memory entry from the panel. */
  async memoryAdd(input, signal) {
    signal?.throwIfAborted?.()
    const entry = await requireRuntime().memoryAdd(input?.projectId, { kind: input?.kind, text: input?.text, source: 'panel' })
    return { entry: { id: entry.id, kind: entry.kind, text: entry.text, source: entry.source ?? '', at: entry.at } }
  }

  /** Remove one memory entry from the panel. */
  async memoryRemove(input, signal) {
    signal?.throwIfAborted?.()
    return { removed: await requireRuntime().memoryRemove(input?.projectId, input?.entryId) }
  }

  /** Start one thread from a suggestion, on the user's click. */
  async startThread(input, signal) {
    signal?.throwIfAborted?.()
    const core = requireRuntime()
    if (typeof input?.projectId !== 'string' || input.projectId === '') throw new Error('projectId is required')
    return core.startThread(input.projectId, { title: input.title, prompt: input.prompt, name: input.name })
  }

  /** Drop one suggestion, or the whole list when no id is given. */
  async dismissSuggestion(input, signal) {
    signal?.throwIfAborted?.()
    const core = requireRuntime()
    return { remaining: await core.dismissSuggestion(input?.projectId, input?.id) }
  }

  /** Accept/close one thread into Resolved, or reopen a resolved one. */
  async resolveThread(input, signal) {
    signal?.throwIfAborted?.()
    requireRuntime()
    await requireThread(input?.projectId, input?.childSessionId)
    return requireRuntime().resolveThread(input.projectId, input.childSessionId, {
      resolved: input?.resolved !== false,
      note: input?.note,
      interrupt: input?.interrupt,
      by: 'panel',
    })
  }

  /** Rename one thread in this project's panel and tool views. */
  async renameThread(input, signal) {
    signal?.throwIfAborted?.()
    requireRuntime()
    await requireThread(input?.projectId, input?.childSessionId)
    return requireRuntime().renameThread(input.projectId, input.childSessionId, { title: input?.title, by: 'panel' })
  }

  /** Stop one thread's current run; its session and pending input stay. */
  async interrupt(input, signal) {
    signal?.throwIfAborted?.()
    requireRuntime()
    await requireThread(input?.projectId, input?.childSessionId)
    host.subagents.interrupt(input.childSessionId, { kind: 'user' })
    return { stopped: true }
  }

  /** Send one user message to a continuable thread from the panel. */
  async message(input, signal) {
    signal?.throwIfAborted?.()
    requireRuntime()
    const thread = await requireThread(input?.projectId, input?.childSessionId)
    if (thread.continuable !== true) throw new Error('this thread cannot be continued; open its transcript to read it')
    const body = typeof input?.text === 'string' ? input.text.trim() : ''
    if (body === '') throw new Error('text is required')
    const receipt = await host.subagents.prompt({
      requestId: randomUUID(),
      childSessionId: input.childSessionId,
      delivery: 'queue',
      content: [{ type: 'text', text: body }],
    }, signal ?? new AbortController().signal)
    await requireRuntime().clearResolution(input.projectId, input.childSessionId)
    return { messageId: receipt.messageId }
  }
}

Object.defineProperty(ProjectsService.prototype, REMOTE_METHOD_DESCRIPTOR, {
  configurable: true,
  value: Object.freeze({
    version: 1,
    methods: Object.freeze(REMOTE_METHODS.map((method) => Object.freeze({ method, invocation: Object.freeze({ kind: 'direct' }) }))),
  }),
})

/**
 * Register the Remote service and its `projects` namespace.
 * @param {any} ctx Cordis context.
 * @param {ReturnType<import('./core.js').createCore>} core
 * @returns {() => void} disposer
 */
export function installRemote(ctx, core) {
  runtime = core
  host = ctx
  const service = new ProjectsService()
  Object.defineProperty(service, 'typertRemote', {
    configurable: true,
    enumerable: true,
    value: Object.freeze({ service, serviceKey: SERVICE_KEY, namespace: SERVICE_KEY }),
  })
  const dispose = ctx.provide(SERVICE_KEY, service)
  return () => {
    runtime = null
    host = null
    if (typeof dispose === 'function') dispose()
  }
}
