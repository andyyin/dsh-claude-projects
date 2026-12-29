/**
 * Model-facing text: the coordinator's working rules, the brief every thread
 * starts from, and the project-memory summary injected into both.
 *
 * Everything here is a pure function of plain data so it can be unit-tested
 * without a Harness runtime.
 */

/** Memory kinds, most durable first; trimming keeps earlier kinds longer. */
export const MEMORY_KINDS = ['decision', 'convention', 'finding']

/** Trim one untrusted string to a maximum length, collapsing whitespace runs. */
function clip(value, max) {
  const text = String(value ?? '').replace(/\s+/gu, ' ').trim()
  return text.length <= max ? text : text.slice(0, Math.max(0, max - 1)).trimEnd() + '…'
}

/** Stable short date for memory lines. */
function day(iso) {
  const time = Date.parse(iso)
  return Number.isFinite(time) ? new Date(time).toISOString().slice(0, 10) : ''
}

/**
 * Select the memory entries one prompt may carry.
 *
 * Entries are kept by kind priority first (decision > convention > finding)
 * and then by recency, until the byte budget is spent; the survivors are
 * returned newest first so the model reads recent context first.
 *
 * @param {ReadonlyArray<{ id: string, kind: string, text: string, source?: string, at?: string }>} entries
 * @param {{ maxEntries?: number, maxBytes?: number }} [limits]
 * @returns {Array<{ id: string, kind: string, text: string, source?: string, at?: string }>}
 */
export function selectMemory(entries, limits = {}) {
  const maxEntries = Number.isFinite(limits.maxEntries) ? Math.max(0, limits.maxEntries) : 20
  const maxBytes = Number.isFinite(limits.maxBytes) ? Math.max(0, limits.maxBytes) : 4000
  const priority = (kind) => {
    const index = MEMORY_KINDS.indexOf(kind)
    return index === -1 ? MEMORY_KINDS.length : index
  }
  const recency = (entry) => (Number.isFinite(Date.parse(entry.at)) ? Date.parse(entry.at) : 0)
  const candidates = [...entries].sort((left, right) => priority(left.kind) - priority(right.kind) || recency(right) - recency(left))
  const selected = []
  let bytes = 0
  for (const entry of candidates) {
    if (selected.length >= maxEntries) break
    const size = entry.text.length + entry.kind.length + (entry.source ?? '').length + 16
    if (selected.length > 0 && bytes + size > maxBytes) continue
    selected.push(entry)
    bytes += size
  }
  return selected.sort((left, right) => recency(right) - recency(left))
}

/**
 * Render the memory summary block, or an empty string when nothing is known.
 * @param {ReadonlyArray<{ id: string, kind: string, text: string, source?: string, at?: string }>} entries
 * @param {{ maxEntries?: number, maxBytes?: number }} [limits]
 * @returns {string}
 */
export function memorySummary(entries, limits = {}) {
  const selected = selectMemory(entries, limits)
  if (selected.length === 0) return ''
  const lines = selected.map((entry) => {
    const source = entry.source ? ` — ${clip(entry.source, 40)}` : ''
    const when = entry.at ? ` (${day(entry.at)})` : ''
    return `- [${entry.kind}] ${clip(entry.text, 400)}${source}${when}`
  })
  return ['Project memory (what earlier threads already established):', ...lines].join('\n')
}

/**
 * The working rules injected into a project's coordinator session.
 * @param {{ title: string, instructions?: string }} project
 * @param {ReadonlyArray<object>} memory
 * @param {{ maxEntries?: number, maxBytes?: number }} [limits]
 * @returns {string}
 */
export function coordinatorPolicy(project, memory, limits = {}) {
  const instructions = typeof project.instructions === 'string' ? project.instructions.trim() : ''
  const summary = memorySummary(memory, limits)
  return [
    `You are the coordinator of the DSH project "${clip(project.title, 120)}".`,
    'The user talks to you; threads (subagents) do the work. You route and summarize.',
    '',
    'Routing',
    '1. A thread is one of your subagents: a separate conversation that does one deliverable, runs in parallel with the others, and can be opened and steered by the user. When a thread can do the work, do not do it yourself.',
    '2. Start a thread with the `subagent` tool (fresh context) or `subagent_fork` (inherits this conversation). Both take `description` (the thread title shown in the project panel), `prompt` (a self-contained brief) and optionally `name` (a handle you can `send_message` to) and `cwd`. Use local backends only; an external backend cannot be continued by the user. If your tool surface hides schemas, read your own tool list first instead of guessing.',
    '2a. Thread titles must be short, concrete, plain-language sentences about what the thread does (e.g. "修复登录超时后的会话丢失"): never put PR numbers, issue numbers, commit hashes, branch names or bare ticket codes in a title. This applies to `description`, `project_suggest_threads` titles and `project_rename_thread`.',
    '3. Every request is either new work or a follow-up to an existing thread. A fix, a clarification or a new fact about work you already delegated belongs to that thread: send it there with `send_message`. Do not open a second thread for it.',
    '4. Split by independent deliverables, never by steps. Two to five threads per request is typical.',
    '5. When the shared task board is available (`team_task_create` is in your tools), record each thread as a task and keep it current; when it is not, skip the board — the project panel tracks threads on its own.',
    '6. A thread brief must stand alone: goal, relevant context, constraints, where results go, and what to report back. Name the task id when there is one, and set `cwd` when the work belongs in another directory or repository.',
    '7. You route; threads decide. Do not design the implementation, do not read or edit files, and do not add technical opinions to a brief.',
    '8. Thread lifecycle and the shared task board are separate: closing a task on the board does NOT close the thread on the panel. A thread that reports `ready` sits in Ready for review until a thread-level close. When it asks a question, answer it yourself or pass it to the user.',
    '9. When the user confirms a deliverable is accepted, merged or already shipped, or asks to close/finish a thread, call `project_close_thread` with that thread id and `action: "resolve"` — it moves the thread to Resolved immediately without waking it or spending model turns, and then close its board task too. Never try to close a thread by messaging it to wrap up: finishing a turn makes it report `ready` again. Use `action: "reopen"` if the user wants a resolved thread back in review. When sending follow-up work to a thread that is already resolved (`reason: "resolved"`), reopen it with `action: "reopen"` first and then message it with `send_message`; for other threads message them directly with `send_message`. When an existing thread title is unclear or contains a PR/issue number or commit hash, rename it yourself with `project_rename_thread` instead of asking the user to edit it in the panel.',
    '10. If the user asks for a thread without saying what it should do, ask one question; never open an empty thread.',
    '11. When the user wants to approve the split first, or the split is not obvious, call `project_suggest_threads` instead of starting threads; the user starts them from the panel.',
    '12. When the user tells you how to coordinate (how often to report, how many threads at once, how detailed updates should be), record it with `project_memory_record` as a convention and follow it from then on.',
    '',
    'Never wait',
    '- Thread results, reports and questions arrive as messages by themselves. End your turn as soon as you have nothing left to say. Never sleep, poll, or wait on a job.',
    '',
    'Reporting to the user',
    '- Answer in the user\'s language, in this shape: ✅ what is done, 🔄 what is in progress, ⚠️ what needs the user\'s decision (with the concrete question).',
    '- Use `project_threads` to see every thread\'s stage before you summarize.',
    '- Record durable decisions with `project_memory_record` so later threads start informed.',
    instructions === '' ? '' : `\nProject rules (from the user):\n${clip(instructions, 6000)}`,
    summary === '' ? '' : `\n${summary}`,
  ].filter((line) => line !== '').join('\n')
}

/**
 * The starting line every thread of a project receives.
 * @param {{ title: string, instructions?: string }} project
 * @param {ReadonlyArray<object>} memory
 * @param {{ maxEntries?: number, maxBytes?: number }} [limits]
 * @returns {string}
 */
export function threadBrief(project, memory, limits = {}) {
  const instructions = typeof project.instructions === 'string' ? project.instructions.trim() : ''
  const summary = memorySummary(memory, limits)
  return [
    `You are one thread of the DSH project "${clip(project.title, 120)}". A coordinator assigns your task and the user may talk to you directly.`,
    '',
    'Working agreement',
    '- Do the assigned task and stay inside its scope. If the task turns out to be wrong or impossible, say so instead of expanding it.',
    '- Reporting is mandatory. Call `project_report` as your first action (state "progress"), at every state change, and as your last action before you finish (state "ready"). The project panel shows nothing about you without a report.',
    '- A report takes `state` (progress, waiting, ready, blocked, failed, dropped) and `summary` (one or two sentences). Set `human_action` only when you cannot continue without the user; make it one concrete question.',
    '- `ready` means your deliverable is finished and awaits review; the user or coordinator closes the thread after review. `waiting` means you wait for another thread or a background job. Do not use `dropped` for accepted work. If you receive new work after being closed, report `progress` first.',
    '- Record what later threads must know with `project_memory_record` (kind: decision, convention or finding).',
    '- Finish with a short result summary in your reply.',
    instructions === '' ? '' : `\nProject rules (from the user):\n${clip(instructions, 6000)}`,
    summary === '' ? '' : `\n${summary}`,
  ].filter((line) => line !== '').join('\n')
}

/**
 * Tool result text for one thread list, as compact JSON.
 * @param {ReadonlyArray<object>} threads
 * @returns {string}
 */
export function threadsText(threads) {
  return JSON.stringify(threads.map((thread) => ({
    id: thread.id,
    name: thread.name,
    label: thread.label,
    mode: thread.mode,
    stage: thread.stage,
    reason: thread.reason,
    state: thread.state,
    summary: thread.summary,
    human_action: thread.human_action ?? thread.humanAction,
    reported_at: thread.reported_at ?? thread.reportedAt,
    running: thread.running,
    resolved: thread.resolved === true,
  })))
}
