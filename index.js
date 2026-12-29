/**
 * Host half of the Projects bundle.
 *
 * A project is one coordinator session plus the local subagent threads it
 * starts. This entry wires the four pieces that turn those primitives into a
 * product:
 *
 * - the `projects` Remote service the panel calls;
 * - the model tools project members use to report state and share memory;
 * - two system-prompt sections: the coordinator's working rules and the brief
 *   every thread starts from;
 * - a guard that keeps a coordinator from sleeping or blocking on a job;
 * - two listeners: turn the shared task board on for a coordinator that
 *   becomes live, and keep the closing message of a finished thread.
 *
 * Everything is registered inside `ctx.effect`, so disabling the row removes
 * all of it together.
 */
import { createCore } from './lib/core.js'
import { createTools } from './lib/tools.js'
import { installRemote } from './lib/remote.js'
import { installNoWaitGuard } from './lib/guard.js'

/** Services this half needs; the plugin stays inactive without them. */
export const inject = ['tools', 'systemPrompt', 'agents', 'subagents']

/** Row config defaults; the patch may override any of them. */
export const DEFAULT_CONFIG = Object.freeze({
  /** Retained memory entries per project. */
  memoryMaxEntries: 200,
  /** Retained memory bytes per project. */
  memoryMaxBytes: 65536,
  /** Memory entries injected into a prompt. */
  memoryInjectEntries: 20,
  /** Memory bytes injected into a prompt. */
  memoryInjectBytes: 4000,
  /** Keep the closing message of a finished thread as a finding. */
  autoMemory: true,
  /** Absolute path of the state file; empty uses `$DSH_HOME/projects/state.json`. */
  stateFile: '',
})

/** Prompt-section position: after the team policy, before the tool sections. */
const SECTION_ORDER = 700

/**
 * Resolve the row config defensively; a patched row may skip validation.
 * @param {unknown} raw
 * @returns {typeof DEFAULT_CONFIG}
 */
export function resolveConfig(raw) {
  const source = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? /** @type {Record<string, unknown>} */ (raw) : {}
  const number = (key) => {
    const value = source[key]
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.trunc(value) : DEFAULT_CONFIG[key]
  }
  return {
    memoryMaxEntries: number('memoryMaxEntries'),
    memoryMaxBytes: number('memoryMaxBytes'),
    memoryInjectEntries: number('memoryInjectEntries'),
    memoryInjectBytes: number('memoryInjectBytes'),
    autoMemory: typeof source.autoMemory === 'boolean' ? source.autoMemory : DEFAULT_CONFIG.autoMemory,
    stateFile: typeof source.stateFile === 'string' ? source.stateFile : DEFAULT_CONFIG.stateFile,
  }
}

/** The Agent one prompt assembly belongs to, when it has one. */
function agentOf(context) {
  const candidate = context?.agent ?? context?.scope
  return candidate !== null && typeof candidate === 'object' && typeof candidate.id === 'string' && candidate.session !== undefined
    ? candidate
    : undefined
}

/**
 * Activate the plugin.
 * @param {any} ctx Cordis context with the injected services.
 * @param {unknown} [config] raw row config.
 * @returns {void}
 */
export function apply(ctx, config) {
  const core = createCore(ctx, resolveConfig(config))

  ctx.effect(() => installRemote(ctx, core), 'dsh-claude-projects: remote service')

  ctx.effect(() => installNoWaitGuard(ctx, core), 'dsh-claude-projects: coordinator no-wait guard')

  for (const tool of createTools(core)) {
    ctx.effect(() => ctx.tools.register(tool.definition, tool.options), `dsh-projects: ${tool.definition.name} tool`)
  }

  ctx.effect(() => ctx.systemPrompt.section({
    name: 'projects.coordinator',
    order: SECTION_ORDER,
    text: (context) => {
      const agent = agentOf(context)
      if (agent === undefined) return ''
      try { return core.coordinatorPrompt(agent) } catch { return '' }
    },
  }), 'dsh-claude-projects: coordinator policy')

  ctx.effect(() => ctx.systemPrompt.section({
    name: 'projects.brief',
    order: SECTION_ORDER + 10,
    text: (context) => {
      const agent = agentOf(context)
      if (agent === undefined) return ''
      try { return core.threadPrompt(agent) } catch { return '' }
    },
  }), 'dsh-claude-projects: thread brief')

  ctx.effect(() => ctx.on('agent/created', ({ agent }) => core.ensureTeamMode(agent)), 'dsh-claude-projects: task board')

  ctx.effect(() => ctx.on('subagent/end', (info) => {
    void core.autoMemory(info).catch(() => undefined)
  }), 'dsh-claude-projects: closing memory')
}
