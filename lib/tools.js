/**
 * Model-facing tools for project members.
 *
 * Every tool is registered globally and gated by `when`, so one project tree
 * (its coordinator and every descendant thread) sees them and no other session
 * does. Tool parameters and outputs are plain JSON Schema in the subset the
 * tool registry enforces, and results are rendered as compact JSON.
 */
import { REPORT_STATES } from './stage.js'
import { threadsText } from './text.js'

/** One text content block. */
function block(text) {
  return [{ type: 'text', text }]
}

/** Entry schema shared by the memory tools. */
const memoryEntrySchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'string' },
    kind: { type: 'string' },
    text: { type: 'string' },
    source: { type: 'string' },
    at: { type: 'string' },
  },
  required: ['id', 'kind', 'text', 'source', 'at'],
}

/** Thread schema shared by the thread listing. */
const threadSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    label: { type: 'string' },
    mode: { type: 'string' },
    stage: { type: 'string' },
    reason: { type: 'string' },
    state: { type: 'string' },
    summary: { type: 'string' },
    human_action: { type: 'string' },
    reported_at: { type: 'string' },
    running: { type: 'boolean' },
    resolved: { type: 'boolean' },
  },
  required: ['id', 'name', 'label', 'mode', 'stage', 'reason', 'state', 'summary', 'human_action', 'reported_at', 'running', 'resolved'],
}

/**
 * Build the tool definitions for one core.
 * @param {ReturnType<import('./core.js').createCore>} core
 * @returns {Array<{ definition: object, options: object }>}
 */
export function createTools(core) {
  const projectOf = (exec) => {
    const agent = exec?.agent
    const project = core.projectOfAgent(agent)
    if (project === undefined) throw new Error('this session does not belong to a project')
    return { agent, project }
  }

  const report = {
    definition: {
      name: 'project_report',
      description: 'Report this thread\'s state to the project coordinator and panel. Call it at every state change and before your final reply. '
        + 'state: progress (still working), waiting (blocked on another thread or a background job), ready (finished, needs review), '
        + 'blocked (cannot continue), failed (gave up), dropped (abandoned on purpose). '
        + 'summary: one or two sentences the coordinator can relay. '
        + 'human_action: one concrete question, only when you cannot continue without the user.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          state: { type: 'string', enum: REPORT_STATES, description: 'Closed state vocabulary.' },
          summary: { type: 'string', description: 'One or two sentences describing where the work stands.' },
          human_action: { type: 'string', description: 'One concrete question for the user, only when the thread cannot continue without an answer.' },
          task_id: { type: 'string', description: 'Shared task board id this thread owns, when it has one.' },
        },
        required: ['state', 'summary'],
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ok: { type: 'boolean' },
            state: { type: 'string' },
            recorded_at: { type: 'string' },
          },
          required: ['ok', 'state', 'recorded_at'],
        },
        render: (_args, value) => block(JSON.stringify(value)),
      },
      presentCall: () => ({ card: 'generic', title: 'Project report', kind: 'other' }),
      async execute(args, exec) {
        const { agent } = projectOf(exec)
        const report = await core.recordReport(agent, args)
        return { ok: true, state: report.state, recorded_at: report.at }
      },
    },
    options: {},
  }

  const memoryRecord = {
    definition: {
      name: 'project_memory_record',
      description: 'Record one durable item in the project memory so later threads start informed. '
        + 'kind: decision (a choice that binds later work), convention (a rule the project follows), finding (a fact you discovered). '
        + 'text: one or two self-contained sentences; later threads see only this text.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          kind: { type: 'string', enum: ['decision', 'convention', 'finding'], description: 'What kind of knowledge this is.' },
          text: { type: 'string', description: 'The knowledge itself, self-contained.' },
        },
        required: ['kind', 'text'],
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ok: { type: 'boolean' },
            id: { type: 'string' },
            kind: { type: 'string' },
            total: { type: 'number' },
          },
          required: ['ok', 'id', 'kind', 'total'],
        },
        render: (_args, value) => block(JSON.stringify(value)),
      },
      presentCall: () => ({ card: 'generic', title: 'Project memory', kind: 'other' }),
      async execute(args, exec) {
        const { agent, project } = projectOf(exec)
        const source = agent.id === project.id ? 'coordinator' : core.displayName(agent)
        const entry = await core.memoryAdd(project.id, { kind: args?.kind, text: args?.text, source })
        const total = (await core.memorySearch(project.id, '', 100)).length
        return { ok: true, id: entry.id, kind: entry.kind, total }
      },
    },
    options: {},
  }

  const memorySearch = {
    definition: {
      name: 'project_memory_search',
      description: 'Search the project memory for what earlier threads established. An empty query returns the newest entries.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          query: { type: 'string', description: 'Substring to look for; omit for the newest entries.' },
          limit: { type: 'number', description: 'Maximum entries to return (1-100, default 20).' },
        },
        required: [],
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ok: { type: 'boolean' },
            count: { type: 'number' },
            entries: { type: 'array', items: memoryEntrySchema },
          },
          required: ['ok', 'count', 'entries'],
        },
        render: (_args, value) => block(JSON.stringify(value)),
      },
      presentCall: () => ({ card: 'generic', title: 'Project memory', kind: 'other' }),
      async execute(args, exec) {
        const { project } = projectOf(exec)
        const entries = await core.memorySearch(project.id, args?.query, args?.limit)
        return {
          ok: true,
          count: entries.length,
          entries: entries.map((entry) => ({ id: entry.id, kind: entry.kind, text: entry.text, source: entry.source ?? '', at: entry.at })),
        }
      },
    },
    options: {},
  }

  const threadList = {
    definition: {
      name: 'project_threads',
      description: 'List every thread of this project with its stage (attention, working, idle, ended), its latest report, whether it is resolved and whether it is still running. '
        + 'Call it before you summarize progress, close a thread or decide where a follow-up belongs.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {},
        required: [],
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ok: { type: 'boolean' },
            count: { type: 'number' },
            threads: { type: 'array', items: threadSchema },
          },
          required: ['ok', 'count', 'threads'],
        },
        render: (_args, value) => block(threadsText(value.threads ?? [])),
      },
      presentCall: () => ({ card: 'generic', title: 'Project threads', kind: 'other' }),
      async execute(_args, exec) {
        const { project } = projectOf(exec)
        const { threads } = await core.threads(project.id)
        const rows = threads
          .filter((thread) => thread.reason !== 'corrupt' && thread.reason !== 'unsupported' && thread.reason !== 'unavailable')
          .map((thread) => ({
            id: thread.id,
            name: thread.name,
            label: thread.label,
            mode: thread.mode,
            stage: thread.stage,
            reason: thread.reason,
            state: thread.state,
            summary: thread.summary,
            human_action: thread.humanAction,
            reported_at: thread.reportedAt,
            running: thread.running,
            resolved: thread.resolved === true,
          }))
        return { ok: true, count: rows.length, threads: rows }
      },
    },
    options: {},
  }

  const suggest = {
    definition: {
      name: 'project_suggest_threads',
      description: 'Propose threads instead of starting them, when the user asked to approve first or when the split is not obvious. '
        + 'Each item is a short title, one sentence on why it is worth a thread, and optionally a short size estimate. '
        + 'Titles must be concrete, plain-language descriptions of the work — never PR numbers, issue numbers, commit hashes or bare ticket codes. '
        + 'The user starts them one by one or all at once from the project panel. Calling this replaces the previous suggestion list.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          threads: {
            type: 'array',
            description: 'Two to five proposed threads.',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                title: { type: 'string', description: 'Short thread title, as the panel shows it.' },
                why: { type: 'string', description: 'One sentence on what it would do and why now.' },
                estimate: { type: 'string', description: 'Optional size hint, such as "about 2 files" or "about 30 minutes".' },
              },
              required: ['title', 'why'],
            },
          },
        },
        required: ['threads'],
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: { ok: { type: 'boolean' }, count: { type: 'number' } },
          required: ['ok', 'count'],
        },
        render: (_args, value) => block(JSON.stringify(value)),
      },
      presentCall: () => ({ card: 'generic', title: 'Suggested threads', kind: 'other' }),
      async execute(args, exec) {
        const { project } = projectOf(exec)
        const items = await core.suggestThreads(project.id, args?.threads)
        return { ok: true, count: items.length }
      },
    },
    options: {},
  }

  const findThreadRow = async (projectId, rawKey) => {
    const key = typeof rawKey === 'string' ? rawKey.trim() : ''
    if (key === '') throw new Error('thread_id is required')
    const { threads } = await core.threads(projectId)
    const valid = threads.filter((row) => row.reason !== 'corrupt' && row.reason !== 'unsupported' && row.reason !== 'unavailable')
    let matches = valid.filter((row) => row.id === key)
    if (matches.length === 0) matches = valid.filter((row) => (row.name !== '' && row.name === key) || (row.label !== '' && row.label === key))
    if (matches.length === 0) throw new Error('no thread "' + key + '" in this project; call project_threads for ids')
    if (matches.length > 1) throw new Error('thread name "' + key + '" matches multiple threads; pass its id from project_threads')
    return matches[0]
  }

  const closeThread = {
    definition: {
      name: 'project_close_thread',
      description: 'Close (accept/resolve) or reopen one thread of this project. Coordinator only. '
        + 'Use action "resolve" when the user confirms work is accepted, merged or shipped, or asks to close a thread: '
        + 'it moves the thread from Ready for review / attention to Resolved without waking the thread or making model calls. '
        + 'Use action "reopen" to return a resolved thread to its reported stage. Transcripts are never deleted.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          thread_id: { type: 'string', description: 'Thread session id from project_threads, or its exact unique name/label.' },
          action: { type: 'string', enum: ['resolve', 'reopen'], description: 'resolve closes/accepts the thread (default); reopen returns a resolved thread to its reported stage.' },
          note: { type: 'string', description: 'Optional short reason, such as "PR merged" or "accepted by user".' },
        },
        required: ['thread_id'],
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ok: { type: 'boolean' },
            id: { type: 'string' },
            label: { type: 'string' },
            action: { type: 'string' },
            stage: { type: 'string' },
            reason: { type: 'string' },
          },
          required: ['ok', 'id', 'label', 'action', 'stage', 'reason'],
        },
        render: (_args, value) => block(JSON.stringify(value)),
      },
      presentCall: () => ({ card: 'generic', title: 'Close thread', kind: 'other' }),
      async execute(args, exec) {
        const { agent, project } = projectOf(exec)
        if (agent.id !== project.id) throw new Error('project_close_thread is for the coordinator; threads report state with project_report')
        if (args?.action !== undefined && args.action !== 'resolve' && args.action !== 'reopen') throw new Error('action must be resolve or reopen')
        const target = await findThreadRow(project.id, args?.thread_id)
        const action = args.action === 'reopen' ? 'reopen' : 'resolve'
        const result = await core.resolveThread(project.id, target.id, {
          resolved: action === 'resolve',
          note: args?.note,
          by: 'coordinator',
        })
        return {
          ok: true,
          id: result.childSessionId,
          label: target.label || target.name,
          action,
          stage: result.stage,
          reason: result.reason,
        }
      },
    },
    options: {},
  }

  const renameThread = {
    definition: {
      name: 'project_rename_thread',
      description: 'Rename one thread of this project. Coordinator only. '
        + 'Use a concrete, plain-language title that says what the thread does — never include PR numbers, issue numbers, commit hashes or bare ticket codes. '
        + 'Use this to fix unclear existing thread titles yourself instead of asking the user to rename in the panel. The change only updates the displayed title; the transcript is untouched.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          thread_id: { type: 'string', description: 'Thread session id from project_threads, or its exact unique name/label.' },
          title: { type: 'string', description: 'New concrete plain-language title, without PR/issue numbers or commit hashes.' },
        },
        required: ['thread_id', 'title'],
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ok: { type: 'boolean' },
            id: { type: 'string' },
            title: { type: 'string' },
            label: { type: 'string' },
            stage: { type: 'string' },
            reason: { type: 'string' },
          },
          required: ['ok', 'id', 'title', 'label', 'stage', 'reason'],
        },
        render: (_args, value) => block(JSON.stringify(value)),
      },
      presentCall: () => ({ card: 'generic', title: 'Rename thread', kind: 'other' }),
      async execute(args, exec) {
        const { agent, project } = projectOf(exec)
        if (agent.id !== project.id) throw new Error('project_rename_thread is for the coordinator; threads report state with project_report')
        const target = await findThreadRow(project.id, args?.thread_id)
        const result = await core.renameThread(project.id, target.id, { title: args?.title, by: 'coordinator' })
        return {
          ok: true,
          id: result.childSessionId,
          title: result.title,
          label: result.label,
          stage: result.stage,
          reason: result.reason,
        }
      },
    },
    options: {},
  }

  const tools = [report, memoryRecord, memorySearch, threadList, suggest, closeThread, renameThread]
  for (const tool of tools) {
    tool.options = { when: ({ agent }) => core.projectOfAgent(agent) !== undefined }
  }
  return tools
}
