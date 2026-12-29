/**
 * Thread stage table.
 *
 * A thread's stage is computed from facts on every read; it is never stored.
 * The first matching rule wins, so the order below is the whole definition of
 * "what needs you" versus "what is still working".
 *
 * Facts:
 * - `report`: the thread's latest structured report, or undefined.
 * - `running`: the thread's own Agent or one of its descendants is running.
 */

/** Closed set of report states a thread may publish. */
export const REPORT_STATES = ['progress', 'waiting', 'ready', 'blocked', 'failed', 'dropped']

/** Stage names, most urgent first. */
export const STAGES = ['attention', 'working', 'idle', 'ended']

/** Attention reasons, in rule order. */
export const ATTENTION_REASONS = ['answer', 'review', 'blocked', 'failed']

/**
 * Compute one thread's stage.
 *
 * `resolution` is an explicit accept/close recorded by the user or coordinator;
 * unlike a thread's own report it is not overwritten by a trailing 'ready'.
 * It is cleared by an explicit reopen, a follow-up message from the panel, or
 * the thread reporting `progress` / `waiting` again.
 *
 * @param {{ report?: { state?: string, humanAction?: string } | undefined, running?: boolean, resolution?: { at?: string, wasRunning?: boolean } | undefined }} facts
 * @returns {{ stage: 'attention' | 'working' | 'idle' | 'ended', reason: string }}
 */
export function computeStage(facts) {
  const input = facts && typeof facts === 'object' ? facts : {}
  const report = input.report
  const state = report && typeof report.state === 'string' ? report.state : ''
  const humanAction = report && typeof report.humanAction === 'string' ? report.humanAction.trim() : ''
  const resolution = input.resolution
  if (resolution !== null && typeof resolution === 'object' && typeof resolution.at === 'string' && resolution.at !== '') {
    // A thread closed while idle that is running again has started new work;
    // one closed mid-run stays closed until the old run is stopped and reports progress.
    if (resolution.wasRunning !== true && input.running === true) return { stage: 'working', reason: 'running' }
    return { stage: 'ended', reason: 'resolved' }
  }
  if (state === 'dropped') return { stage: 'ended', reason: 'dropped' }
  // A concrete question outranks every other report state: nobody can move on.
  if (humanAction !== '') return { stage: 'attention', reason: 'answer' }
  if (state === 'ready') return { stage: 'attention', reason: 'review' }
  if (state === 'blocked') return { stage: 'attention', reason: 'blocked' }
  if (state === 'failed') return { stage: 'attention', reason: 'failed' }
  // Background work that has not finished still counts as working, whatever the
  // thread last said about itself.
  if (facts && facts.running === true) return { stage: 'working', reason: 'running' }
  return { stage: 'idle', reason: state === 'waiting' ? 'waiting' : state === 'progress' ? 'reported' : 'quiet' }
}

/**
 * Whether one stage belongs to the "needs you" first screen.
 * @param {string} stage
 * @returns {boolean}
 */
export function needsAttention(stage) {
  return stage === 'attention'
}

/**
 * Order threads for the panel: attention first, then working, then the rest.
 * @param {{ stage: string, label?: string, id?: string }} left
 * @param {{ stage: string, label?: string, id?: string }} right
 * @returns {number}
 */
export function compareThreads(left, right) {
  const rank = (stage) => {
    const index = STAGES.indexOf(stage)
    return index === -1 ? STAGES.length : index
  }
  const byStage = rank(left.stage) - rank(right.stage)
  if (byStage !== 0) return byStage
  const label = (thread) => (thread.label || thread.name || thread.id || '').toLowerCase()
  return label(left).localeCompare(label(right))
}
