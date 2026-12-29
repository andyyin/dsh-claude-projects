/**
 * Project core: everything the tools, hooks and Remote face share.
 *
 * The core only reaches DSH through services on `ctx`, so the bundle needs no
 * package imports and works as a linked local directory.
 */
import { randomUUID } from 'node:crypto'
import { ProjectStore, resolveStateFile } from './store.js'
import { computeStage, compareThreads, REPORT_STATES } from './stage.js'
import { coordinatorPolicy, threadBrief, MEMORY_KINDS } from './text.js'

/** Longest stored project title. */
const MAX_TITLE = 120
/** Longest stored project instruction text. */
const MAX_INSTRUCTIONS = 8000
/** Longest stored memory entry text. */
const MAX_MEMORY_TEXT = 2000
/** Longest stored thread report summary. */
const MAX_SUMMARY = 2000
/** Longest stored "needs a person" question. */
const MAX_HUMAN_ACTION = 1000
/** Fallback parallel-thread capacity when the Host setting cannot be read. */
const DEFAULT_MAX_ACTIVE = 8

/** A JSON-safe string: never undefined, so Remote results stay encodable. */
function text(value, max) {
  const raw = typeof value === 'string' ? value : value === undefined || value === null ? '' : String(value)
  const trimmed = raw.replace(/\s+/gu, ' ').trim()
  return max === undefined || trimmed.length <= max ? trimmed : trimmed.slice(0, max)
}

/** Keep a multi-line instruction block intact while bounding its size. */
function block(value, max) {
  const raw = typeof value === 'string' ? value : ''
  const trimmed = raw.replace(/\r\n?/gu, '\n').trim()
  return trimmed.length <= max ? trimmed : trimmed.slice(0, max)
}

function warn(ctx, message) {
  try { ctx.logger?.warn?.(`dsh-claude-projects: ${message}`) } catch { /* logging is best effort */ }
}

/**
 * Build the project core.
 * @param {any} ctx Cordis context with `agents` and `subagents`.
 * @param {object} config resolved row config.
 */
export function createCore(ctx, config) {
  const store = new ProjectStore(resolveStateFile(config.stateFile))
  const ready = Promise.resolve().then(() => store.load())

  /**
   * One service by name. Reading an unprovided property straight off a Cordis
   * context throws, so optional services go through `ctx.get`, which answers
   * `undefined` instead.
   */
  function service(name) {
    if (typeof ctx.get === 'function') return ctx.get(name)
    try { return ctx[name] } catch { return undefined }
  }

  /** Root session id of an agent's subagent tree. */
  function rootSessionIdOf(agent) {
    if (agent === undefined || agent === null) return ''
    try {
      const root = service('subagents').rootOf(agent)
      if (root && typeof root.id === 'string' && root.id !== '') return root.id
    } catch { /* an ordinary session outside a managed tree falls through */ }
    let id = typeof agent.id === 'string' ? agent.id : ''
    const parent = agent.session?.header?.parentSession
    if (typeof parent === 'string' && parent !== '') id = parent
    return id
  }

  /** The project an agent belongs to, or undefined. */
  function projectOfAgent(agent) {
    if (agent === undefined || agent === null) return undefined
    const root = rootSessionIdOf(agent)
    if (root === '') return undefined
    const project = store.data.projects[root]
    return project === undefined ? undefined : project
  }

  /** Whether an agent is a thread (a descendant) rather than the coordinator. */
  function isThread(agent) {
    const project = projectOfAgent(agent)
    return project !== undefined && agent.id !== project.id
  }

  function memoryOf(projectId) {
    const entries = store.data.memory[projectId]
    return Array.isArray(entries) ? entries : []
  }

  function reportsOf(projectId) {
    const reports = store.data.reports[projectId]
    return reports !== null && typeof reports === 'object' && !Array.isArray(reports) ? reports : {}
  }

  function resolutionsOf(projectId) {
    const resolutions = store.data.resolutions[projectId]
    return resolutions !== null && typeof resolutions === 'object' && !Array.isArray(resolutions) ? resolutions : {}
  }

  function titlesOf(projectId) {
    const titles = store.data.titles[projectId]
    return titles !== null && typeof titles === 'object' && !Array.isArray(titles) ? titles : {}
  }

  /** Coordinator working rules for one agent, or '' when it is not a coordinator. */
  function coordinatorPrompt(agent) {
    const project = projectOfAgent(agent)
    if (project === undefined || agent.id !== project.id) return ''
    return coordinatorPolicy(project, memoryOf(project.id), config)
  }

  /** Thread starting brief for one agent, or '' when it is not a thread. */
  function threadPrompt(agent) {
    const project = projectOfAgent(agent)
    if (project === undefined || agent.id === project.id) return ''
    return threadBrief(project, memoryOf(project.id), config)
  }

  /** Enforce the memory caps, oldest first, keeping higher-priority kinds longer. */
  function trimMemory(entries) {
    const priority = (kind) => {
      const index = MEMORY_KINDS.indexOf(kind)
      return index === -1 ? MEMORY_KINDS.length : index
    }
    const time = (entry) => (Number.isFinite(Date.parse(entry.at)) ? Date.parse(entry.at) : 0)
    const ordered = [...entries].sort((left, right) => priority(left.kind) - priority(right.kind) || time(right) - time(left))
    const kept = []
    let bytes = 0
    for (const entry of ordered) {
      if (kept.length >= config.memoryMaxEntries) break
      const size = entry.text.length + 32
      if (kept.length > 0 && bytes + size > config.memoryMaxBytes) continue
      kept.push(entry)
      bytes += size
    }
    return kept.sort((left, right) => time(left) - time(right))
  }

  /**
   * Append one memory entry.
   * @param {string} projectId
   * @param {{ kind?: string, text?: string, source?: string }} input
   */
  async function memoryAdd(projectId, input) {
    await ready
    const project = store.data.projects[projectId]
    if (project === undefined) throw new Error(`unknown project ${projectId}`)
    const body = text(input?.text, MAX_MEMORY_TEXT)
    if (body === '') throw new Error('text is required')
    const kind = MEMORY_KINDS.includes(input?.kind) ? input.kind : 'finding'
    const entry = {
      id: randomUUID(),
      kind,
      text: body,
      source: text(input?.source, 80),
      at: new Date().toISOString(),
    }
    await store.mutate((data) => {
      const entries = Array.isArray(data.memory[projectId]) ? data.memory[projectId] : []
      // An identical entry from the same source is a repeat, not new knowledge.
      const repeat = entries.some((existing) => existing.text === entry.text && existing.kind === entry.kind)
      const next = repeat ? entries : trimMemory([...entries, entry])
      data.memory[projectId] = next
      return repeat ? entries.find((existing) => existing.text === entry.text && existing.kind === entry.kind) : entry
    })
    return entry
  }

  /** Remove one memory entry. */
  async function memoryRemove(projectId, entryId) {
    await ready
    return store.mutate((data) => {
      const entries = Array.isArray(data.memory[projectId]) ? data.memory[projectId] : []
      const next = entries.filter((entry) => entry.id !== entryId)
      const removed = next.length !== entries.length
      if (removed) data.memory[projectId] = next
      return removed
    })
  }

  /** Search project memory; an empty query returns the newest entries. */
  async function memorySearch(projectId, query, limit) {
    await ready
    const needle = text(query).toLowerCase()
    const max = Number.isFinite(limit) ? Math.max(1, Math.min(100, Math.trunc(limit))) : 20
    const entries = memoryOf(projectId)
    const matches = needle === ''
      ? entries
      : entries.filter((entry) => `${entry.kind} ${entry.text} ${entry.source ?? ''}`.toLowerCase().includes(needle))
    return [...matches].sort((left, right) => Date.parse(right.at) - Date.parse(left.at)).slice(0, max)
  }

  /**
   * Store one structured thread report.
   * @param {any} agent the reporting thread's Agent.
   * @param {{ state?: string, summary?: string, human_action?: string, task_id?: string }} input
   */
  async function recordReport(agent, input) {
    await ready
    const project = projectOfAgent(agent)
    if (project === undefined) throw new Error('this session does not belong to a project')
    if (agent.id === project.id) throw new Error('project_report is for threads; the coordinator reports to the user directly')
    const state = REPORT_STATES.includes(input?.state) ? input.state : ''
    if (state === '') throw new Error(`state must be one of ${REPORT_STATES.join(', ')}`)
    const summary = text(input?.summary, MAX_SUMMARY)
    if (summary === '') throw new Error('summary is required')
    const humanAction = text(input?.human_action, MAX_HUMAN_ACTION)
    const taskId = text(input?.task_id, 120)
    const names = safeNames(agent)
    const report = {
      state,
      summary,
      humanAction,
      taskId,
      name: names.name,
      label: names.label,
      at: new Date().toISOString(),
    }
    await store.mutate((data) => {
      const reports = data.reports[project.id] !== null && typeof data.reports[project.id] === 'object' && !Array.isArray(data.reports[project.id])
        ? data.reports[project.id]
        : {}
      reports[agent.id] = report
      data.reports[project.id] = reports
      // Fresh work in progress supersedes an earlier close; a trailing 'ready'
      // from the turn that was just accepted does not.
      const all = data.resolutions[project.id]
      const existing = all !== null && typeof all === 'object' && !Array.isArray(all) ? all[agent.id] : undefined
      if (existing !== undefined && (typeof existing.at !== 'string' || existing.at <= report.at)) {
        const progressAgain = state === 'progress' || state === 'waiting'
        // A turn that starts after an idle close is new work even if it skips 'progress'.
        const newTurnAfterIdleClose = existing.wasRunning !== true && service('agents').get(agent.id)?.status === 'running'
        if (progressAgain || newTurnAfterIdleClose) delete all[agent.id]
      }
    })
    return report
  }

  /** Model-facing name of one agent, when the tree still knows it. */
  function safeNames(agent) {
    try {
      const names = service('subagents').namesOf(agent)
      return { name: text(names?.self, 120), label: '' }
    } catch {
      return { name: '', label: '' }
    }
  }

  /**
   * Whether one session is doing work right now: its own Agent is running, or
   * one of its background jobs is. A turn that ended while a job or a child
   * keeps running is not "waiting".
   */
  function selfRunning(id) {
    const agent = service('agents').get(id)
    if (agent !== undefined && agent.status === 'running') return true
    const jobs = service('jobs')
    if (jobs === undefined) return false
    try {
      return jobs.list(id).some((job) => job.status === 'running' || job.status === 'stopping')
    } catch {
      return false
    }
  }

  /** Session creation time in epoch milliseconds, or 0 when it cannot be read. */
  function startedAtOf(id) {
    const persistence = service('sessionPersistence')
    if (persistence === undefined) return 0
    try {
      const stored = persistence.stat(id)
      const createdAt = stored && stored.header ? stored.header.createdAt : 0
      return typeof createdAt === 'number' && Number.isFinite(createdAt) ? createdAt : 0
    } catch {
      return 0
    }
  }

  /** Running state of one session: its own Agent or jobs, or any running descendant. */
  function runningSet(entries) {
    const running = new Set()
    for (const entry of entries) {
      if (entry.kind !== 'child') continue
      if (selfRunning(entry.id)) running.add(entry.id)
    }
    const parents = new Map(entries.filter((entry) => entry.kind === 'child').map((entry) => [entry.id, entry.parentId]))
    const subtreeRunning = new Set(running)
    for (const entry of entries) {
      if (entry.kind !== 'child') continue
      let cursor = entry.id
      for (let depth = 0; depth < 32; depth += 1) {
        if (running.has(cursor)) { subtreeRunning.add(entry.id); break }
        const parent = parents.get(cursor)
        if (parent === undefined) break
        cursor = parent
      }
    }
    return { self: running, subtree: subtreeRunning }
  }

  /** Rows the panel lists: unreadable catalog entries are shown as errors, not threads. */
  function visibleRows(rows) {
    return rows.filter((row) => row.reason !== 'corrupt' && row.reason !== 'unsupported' && row.reason !== 'unavailable')
  }

  /**
   * Read every thread of one project, newest stage first.
   * @param {string} projectId
   */
  async function threads(projectId) {
    await ready
    let entries = []
    let error = ''
    try {
      entries = await service('subagents').listDescendants(projectId)
    } catch (failure) {
      error = String(failure)
      warn(ctx, `listing threads of ${projectId} failed: ${error}`)
    }
    const reports = reportsOf(projectId)
    const resolutions = resolutionsOf(projectId)
    const titles = titlesOf(projectId)
    const running = runningSet(entries)
    const rows = []
    for (const entry of entries) {
      if (entry.kind !== 'child') {
        rows.push({
          id: entry.id,
          parentId: '',
          depth: 0,
          name: '',
          label: '',
          mode: 'unknown',
          running: false,
          selfRunning: false,
          continuable: false,
          stage: 'idle',
          reason: entry.reason,
          state: '',
          summary: '',
          humanAction: '',
          taskId: '',
          reportedAt: '',
          startedAt: 0,
          resolved: false,
          resolutionNote: '',
        })
        continue
      }
      const report = reports[entry.id]
      const mode = entry.mode === 'continuable' || entry.mode === 'one-shot' || entry.mode === 'external' ? entry.mode : 'unknown'
      const resolution = resolutions[entry.id]
      const titleEntry = titles[entry.id]
      const stage = computeStage({ report, running: running.subtree.has(entry.id), resolution })
      const isResolved = stage.reason === 'resolved'
      rows.push({
        id: entry.id,
        parentId: entry.parentId,
        depth: entry.depth,
        name: text(entry.name, 120),
        label: titleEntry && typeof titleEntry.title === 'string' && titleEntry.title !== '' ? text(titleEntry.title, 200) : text(entry.label, 200),
        mode,
        running: running.subtree.has(entry.id),
        selfRunning: running.self.has(entry.id),
        continuable: mode === 'continuable',
        stage: stage.stage,
        reason: stage.reason,
        state: report?.state ?? '',
        summary: report?.summary ?? '',
        humanAction: report?.humanAction ?? '',
        taskId: report?.taskId ?? '',
        reportedAt: report?.at ?? '',
        startedAt: startedAtOf(entry.id),
        resolved: isResolved,
        resolutionNote: isResolved && resolution ? text(resolution.note, 300) : '',
      })
    }
    rows.sort(compareThreads)
    return { threads: rows, error }
  }

  /** Shared Agent Team tasks of one project; a cold coordinator cannot be read. */
  function tasks(projectId) {
    const teams = service('agentTeams')
    const agent = service('agents').get(projectId)
    if (teams === undefined || agent === undefined) return { available: false, items: [] }
    try {
      const items = teams.listTasks(agent).map((task) => ({
        id: task.id,
        subject: text(task.subject, 200),
        description: text(task.description, 500),
        status: text(task.status, 40),
        owner: text(task.ownerName ?? task.ownerId ?? '', 120),
        ready: task.ready === true,
      }))
      return { available: true, items }
    } catch (failure) {
      warn(ctx, `listing tasks of ${projectId} failed: ${String(failure)}`)
      return { available: false, items: [] }
    }
  }

  /** Parallel-thread capacity of the Host and how much of it this project uses. */
  function capacity(projectId, threadRows) {
    let max = DEFAULT_MAX_ACTIVE
    const editor = service('configEditor')
    if (editor !== undefined) {
      try {
        for (const row of editor.configuration()) {
          const entry = /** @type {any} */ (row.entry)
          const id = typeof entry?.id === 'string' ? entry.id : ''
          const name = typeof entry?.name === 'string' ? entry.name : ''
          if (id !== 'subagent' && !name.endsWith('dsh-subagent')) continue
          const value = row.override?.maxActiveSubagents ?? row.inherited?.maxActiveSubagents
          if (typeof value === 'number' && Number.isFinite(value) && value > 0) max = Math.trunc(value)
        }
      } catch (failure) {
        warn(ctx, `reading the subagent capacity failed: ${String(failure)}`)
      }
    }
    const active = threadRows.filter((thread) => thread.selfRunning).length
    return { max, active, full: active >= max }
  }

  /** Project list rows for the panel; every count equals the list it links to. */
  async function list() {
    await ready
    const items = []
    for (const project of Object.values(store.data.projects)) {
      const { threads: rows } = await threads(project.id)
      const shown = visibleRows(rows)
      items.push({
        id: project.id,
        title: project.title,
        workspacePath: project.workspacePath ?? '',
        instructions: project.instructions ?? '',
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
        archivedAt: project.archivedAt ?? '',
        threadCount: shown.length,
        attentionCount: shown.filter((thread) => thread.stage === 'attention').length,
        workingCount: shown.filter((thread) => thread.stage === 'working').length,
        idleCount: shown.filter((thread) => thread.stage === 'idle').length,
        doneCount: shown.filter((thread) => thread.stage === 'ended').length,
      })
    }
    items.sort((left, right) => (left.archivedAt === '' ? 0 : 1) - (right.archivedAt === '' ? 0 : 1) || Date.parse(right.updatedAt) - Date.parse(left.updatedAt))
    return items
  }

  /** Everything the panel shows for one project. */
  async function detail(projectId) {
    await ready
    const project = store.data.projects[projectId]
    if (project === undefined) throw new Error(`unknown project ${projectId}`)
    const { threads: rows, error } = await threads(projectId)
    const shown = visibleRows(rows)
    const memory = [...memoryOf(projectId)].sort((left, right) => Date.parse(right.at) - Date.parse(left.at))
    return {
      project: {
        id: project.id,
        title: project.title,
        workspacePath: project.workspacePath ?? '',
        instructions: project.instructions ?? '',
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
        archivedAt: project.archivedAt ?? '',
      },
      threads: shown,
      threadError: error,
      memory: memory.map((entry) => ({ id: entry.id, kind: entry.kind, text: entry.text, source: entry.source ?? '', at: entry.at })),
      tasks: tasks(projectId),
      suggestions: await suggestions(projectId),
      capacity: capacity(projectId, shown),
    }
  }

  /** Create the coordinator session of a new project. */
  async function create(input) {
    await ready
    const title = text(input?.title, MAX_TITLE)
    if (title === '') throw new Error('title is required')
    const workspacePath = text(input?.workspacePath, 4096)
    const instructions = block(input?.instructions, MAX_INSTRUCTIONS)
    const controller = service('sessionController')
    if (controller === undefined) throw new Error('This Host cannot create Sessions')
    const request = {}
    if (workspacePath !== '') {
      const registry = service('workspaceRegistry')
      if (registry !== undefined) {
        const existing = await registry.resolveByPath(workspacePath).catch(() => undefined)
        const workspace = existing ?? await registry.create(workspacePath, title)
        request.workspaceId = workspace.id
      } else {
        request.cwd = workspacePath
      }
    }
    const created = await controller.create(request)
    const now = new Date().toISOString()
    const project = {
      id: created.sessionId,
      title,
      workspacePath,
      instructions,
      createdAt: now,
      updatedAt: now,
      archivedAt: '',
    }
    await store.mutate((data) => {
      data.projects[project.id] = project
      data.reports[project.id] = {}
      data.memory[project.id] = []
    })
    // Turn the shared task board on as soon as the coordinator has a live Agent.
    const agent = service('agents').get(project.id)
    const teams = service('agentTeams')
    if (agent !== undefined && teams !== undefined && teams.isEnabled(agent) === false) {
      try { await teams.setEnabled(agent, true) } catch (failure) { warn(ctx, `enabling the task board failed: ${String(failure)}`) }
    }
    return project
  }

  /** Rename, re-instruct or archive one project. */
  async function update(input) {
    await ready
    const projectId = text(input?.projectId, 200)
    return store.mutate((data) => {
      const project = data.projects[projectId]
      if (project === undefined) throw new Error(`unknown project ${projectId}`)
      if (input?.title !== undefined) {
        const title = text(input.title, MAX_TITLE)
        if (title === '') throw new Error('title is required')
        project.title = title
      }
      if (input?.instructions !== undefined) project.instructions = block(input.instructions, MAX_INSTRUCTIONS)
      if (input?.archived === true) project.archivedAt = project.archivedAt === '' ? new Date().toISOString() : project.archivedAt
      if (input?.archived === false) project.archivedAt = ''
      project.updatedAt = new Date().toISOString()
      return {
        id: project.id,
        title: project.title,
        workspacePath: project.workspacePath ?? '',
        instructions: project.instructions ?? '',
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
        archivedAt: project.archivedAt ?? '',
      }
    })
  }

  /** Turn Agent Teams on for a coordinator that just became live. */
  async function ensureTeamMode(agent) {
    const project = projectOfAgent(agent)
    if (project === undefined || agent.id !== project.id) return
    const teams = service('agentTeams')
    if (teams === undefined || teams.isEnabled(agent) === true) return
    try { await teams.setEnabled(agent, true) } catch (failure) { warn(ctx, `enabling the task board failed: ${String(failure)}`) }
  }

  /** Store the closing message of a finished thread as a finding. */
  async function autoMemory(info) {
    if (config.autoMemory !== true) return
    const blocks = Array.isArray(info?.lastAssistantMessage) ? info.lastAssistantMessage : []
    const body = text(blocks.filter((entry) => entry && entry.type === 'text').map((entry) => entry.text).join(' '), 320)
    if (body === '') return
    const agent = service('agents').get(info.id)
    const project = agent !== undefined ? projectOfAgent(agent) : store.data.projects[info.parentSessionId]
    if (project === undefined || project.id === info.id) return
    if (agent === undefined && info.parentSessionId !== project.id) return
    try {
      await memoryAdd(project.id, { kind: 'finding', text: body, source: `thread ${info.id.slice(0, 8)}` })
    } catch (failure) {
      warn(ctx, `recording the closing message of ${info.id} failed: ${String(failure)}`)
    }
  }

  /** Replace the open suggestion list of one project. */
  async function suggestThreads(projectId, items) {
    await ready
    if (store.data.projects[projectId] === undefined) throw new Error(`unknown project ${projectId}`)
    const list = Array.isArray(items) ? items : []
    const cleaned = list.slice(0, 8).map((item) => ({
      id: randomUUID(),
      title: text(item?.title, 120),
      why: text(item?.why, 300),
      estimate: text(item?.estimate, 120),
    })).filter((item) => item.title !== '')
    await store.mutate((data) => {
      data.suggestions[projectId] = { items: cleaned, at: new Date().toISOString() }
    })
    return cleaned
  }

  /** The open suggestion list of one project. */
  async function suggestions(projectId) {
    await ready
    const stored = store.data.suggestions[projectId]
    const items = stored !== null && typeof stored === 'object' && Array.isArray(stored.items) ? stored.items : []
    return items.map((item) => ({ id: text(item.id, 80), title: text(item.title, 120), why: text(item.why, 300), estimate: text(item.estimate, 120) }))
  }

  /** Drop one suggestion, or all of them when no id is given. */
  async function dismissSuggestion(projectId, id) {
    await ready
    return store.mutate((data) => {
      const stored = data.suggestions[projectId]
      const items = stored !== null && typeof stored === 'object' && Array.isArray(stored.items) ? stored.items : []
      const next = id === undefined || id === '' ? [] : items.filter((item) => item.id !== id)
      data.suggestions[projectId] = { items: next, at: new Date().toISOString() }
      return next.length
    })
  }

  /**
   * Start one thread from a suggestion, on behalf of the user.
   * The coordinator must be live; the child reports back to it.
   */
  async function startThread(projectId, input) {
    await ready
    const project = store.data.projects[projectId]
    if (project === undefined) throw new Error(`unknown project ${projectId}`)
    const label = text(input?.title, 120)
    const brief = block(input?.prompt, MAX_INSTRUCTIONS)
    if (label === '' || brief === '') throw new Error('title and prompt are required')
    const subagents = service('subagents')
    if (subagents === undefined) throw new Error('this Host cannot start subagents')
    let parent = service('agents').get(projectId)
    if (parent === undefined) {
      const controller = service('sessionController')
      if (controller === undefined) throw new Error('open the coordinator conversation first')
      const resolved = await controller.resolveAgent(projectId)
      if ('error' in resolved) throw new Error('open the coordinator conversation first')
      parent = resolved.agent
    }
    const name = text(input?.name, 60)
    const activation = await subagents.startActivation({
      provider: 'spawn',
      label,
      ...(name === '' ? {} : { name }),
      prompt: [{ type: 'text', text: brief }],
      parent,
      signal: new AbortController().signal,
      delivery: 'parent',
    })
    return { childSessionId: activation.childId, name: activation.name }
  }

  /** Remove a thread's close/resolution record, if it has one. */
  async function clearResolution(projectId, childSessionId) {
    await ready
    return store.mutate((data) => {
      const all = data.resolutions[projectId]
      if (all === null || typeof all !== 'object' || Array.isArray(all) || all[childSessionId] === undefined) return false
      delete all[childSessionId]
      return true
    })
  }

  /**
   * Mark one thread resolved/accepted, or reopen it.
   * Never wakes the thread or makes model calls; optionally stops a running turn.
   */
  async function resolveThread(projectId, childSessionId, input = {}) {
    await ready
    if (store.data.projects[projectId] === undefined) throw new Error('unknown project ' + projectId)
    const thread = await threadOf(projectId, childSessionId)
    if (thread === undefined) throw new Error('that session is not a thread of this project')
    const resolved = input?.resolved !== false
    if (resolved && thread.running === true && input?.interrupt !== false) {
      try { service('subagents').interrupt(childSessionId, { kind: 'user' }) } catch (failure) { warn(ctx, 'interrupting ' + childSessionId + ' failed: ' + String(failure)) }
    }
    const now = new Date().toISOString()
    if (!resolved) {
      await clearResolution(projectId, childSessionId)
    } else {
      const entry = { at: now, by: text(input?.by, 40) || 'user', note: text(input?.note, 300), wasRunning: thread.running === true }
      await store.mutate((data) => {
        const all = data.resolutions[projectId] !== null && typeof data.resolutions[projectId] === 'object' && !Array.isArray(data.resolutions[projectId])
          ? data.resolutions[projectId]
          : {}
        all[childSessionId] = entry
        data.resolutions[projectId] = all
      })
    }
    const updated = await threadOf(projectId, childSessionId)
    return { childSessionId, resolved, stage: updated ? updated.stage : (resolved ? 'ended' : thread.stage), reason: updated ? updated.reason : (resolved ? 'resolved' : thread.reason) }
  }

  /** Rename one thread in the panel and tool views; the underlying session is untouched. */
  async function renameThread(projectId, childSessionId, input = {}) {
    await ready
    if (store.data.projects[projectId] === undefined) throw new Error('unknown project ' + projectId)
    const thread = await threadOf(projectId, childSessionId)
    if (thread === undefined) throw new Error('that session is not a thread of this project')
    const title = text(input?.title, 200)
    if (title === '') throw new Error('title is required')
    const now = new Date().toISOString()
    await store.mutate((data) => {
      const all = data.titles[projectId] !== null && typeof data.titles[projectId] === 'object' && !Array.isArray(data.titles[projectId])
        ? data.titles[projectId]
        : {}
      all[childSessionId] = { title, at: now, by: text(input?.by, 40) || 'user' }
      data.titles[projectId] = all
    })
    const updated = await threadOf(projectId, childSessionId)
    return { childSessionId, title, label: updated ? updated.label : title, stage: updated ? updated.stage : thread.stage, reason: updated ? updated.reason : thread.reason }
  }

  /** One thread row of a project, or undefined when the session is not in its tree. */
  async function threadOf(projectId, childSessionId) {
    const { threads: rows } = await threads(projectId)
    return visibleRows(rows).find((row) => row.id === childSessionId)
  }

  return {
    store,
    ready,
    rootSessionIdOf,
    projectOfAgent,
    isThread,
    isCoordinator: (agent) => {
      const project = projectOfAgent(agent)
      return project !== undefined && agent.id === project.id
    },
    coordinatorPrompt,
    threadPrompt,
    memoryAdd,
    memoryRemove,
    memorySearch,
    recordReport,
    resolveThread,
    clearResolution,
    renameThread,
    displayName: (agent) => {
      const names = safeNames(agent)
      if (names.name !== '') return names.name
      return typeof agent?.id === 'string' ? agent.id : ''
    },
    threads,
    threadOf,
    suggestThreads,
    suggestions,
    dismissSuggestion,
    startThread,
    tasks,
    capacity,
    list,
    detail,
    create,
    update,
    ensureTeamMode,
    autoMemory,
  }
}
