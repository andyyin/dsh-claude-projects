/**
 * The coordinator's no-wait guard.
 *
 * A coordinator that blocks cannot take the user's next request, so the hard
 * rule behind the prompt text is enforced here: a coordinator may not sleep,
 * may not ask for a long foreground shell timeout, and may not block on a job.
 * Thread results arrive as messages; ending the turn is how a coordinator
 * waits. Threads are not restricted.
 *
 * The guard is registered globally and checks the calling agent, because
 * agent scopes are flat: a guard on one agent's context would not reach its
 * descendants, and a per-agent registration would miss a coordinator that was
 * already live when the plugin loaded.
 */

/** Longest foreground shell timeout a coordinator may ask for, in milliseconds. */
export const MAX_FOREGROUND_TIMEOUT_MS = 30_000

const SLEEP_COMMAND = /^sleep\s+\d+(?:\.\d+)?(?:\s*(?:[;&|].*)?)?$/u

/**
 * Build the denial reason for one tool call, or undefined to allow it.
 * @param {{ name?: string, arguments?: unknown, agent?: unknown }} execution
 * @param {{ isCoordinator: (agent: unknown) => boolean }} core
 * @returns {string | undefined}
 */
export function noWaitDenial(execution, core) {
  const agent = execution?.agent
  if (agent === undefined || agent === null || !core.isCoordinator(agent)) return undefined
  const name = typeof execution.name === 'string' ? execution.name : ''
  const args = execution.arguments !== null && typeof execution.arguments === 'object' && !Array.isArray(execution.arguments)
    ? /** @type {Record<string, unknown>} */ (execution.arguments)
    : {}
  if (name === 'bash' || name === 'pwsh') {
    const command = typeof args.command === 'string' ? args.command.trim() : ''
    if (SLEEP_COMMAND.test(command)) {
      return 'A project coordinator never sleeps: end your turn; thread results and job completions arrive as messages.'
    }
    if (args.run_in_background !== true && typeof args.timeoutMs === 'number' && args.timeoutMs > MAX_FOREGROUND_TIMEOUT_MS) {
      return `A project coordinator never blocks on a command longer than ${MAX_FOREGROUND_TIMEOUT_MS / 1000}s: run it in the background or hand it to a thread.`
    }
    return undefined
  }
  if (name === 'job_output' && args.wait === true) {
    return 'A project coordinator never waits on a job: read its output without waiting, or end your turn; the job wakes you when it finishes.'
  }
  return undefined
}

/**
 * Register the guard for the plugin lifetime.
 * @param {any} ctx Cordis context with `tools`.
 * @param {{ isCoordinator: (agent: unknown) => boolean }} core
 * @returns {() => void} disposer
 */
export function installNoWaitGuard(ctx, core) {
  return ctx.tools.guard((execution) => noWaitDenial(execution, core))
}
