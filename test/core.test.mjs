/**
 * Host-half tests against a fake Cordis context: no DSH runtime is needed.
 * Run with `node --test test/`.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { apply, resolveConfig, DEFAULT_CONFIG } from '../index.js'
import { computeStage } from '../lib/stage.js'
import { selectMemory, memorySummary, coordinatorPolicy, threadBrief } from '../lib/text.js'
import { ProjectStore, normalizeState } from '../lib/store.js'
import { REMOTE_METHOD_DESCRIPTOR } from '../lib/remote.js'
import { noWaitDenial } from '../lib/guard.js'

const temp = () => mkdtempSync(join(tmpdir(), 'dsh-projects-'))

/** One fake Agent. */
function agent(id, parent) {
  return {
    id,
    status: 'idle',
    session: { header: { id, ...(parent === undefined ? {} : { parentSession: parent, origin: 'subagent', delegationDepth: 1 }) } },
  }
}

/** A fake context that records what the plugin registers. */
function harness(options = {}) {
  const agents = new Map()
  const parents = new Map()
  const listeners = []
  const tools = []
  const sections = []
  const services = new Map()
  const provided = new Map()
  const descendants = new Map()
  const teamEnabled = new Set()
  const guards = []
  const interrupted = []
  const prompted = []
  const activations = []
  let created = 0

  services.set('agents', {
    get: (id) => agents.get(id),
    list: () => [...agents.values()],
  })
  services.set('jobs', {
    list: (caller) => (options.jobs?.get(caller) ?? []),
  })
  services.set('sessionPersistence', {
    stat: (id) => ({ header: { id, createdAt: options.createdAt?.get(id) ?? 1_700_000_000_000 } }),
  })
  services.set('subagents', {
    rootOf: (caller) => {
      let cursor = caller
      for (let depth = 0; depth < 32; depth += 1) {
        const parent = parents.get(cursor.id)
        if (parent === undefined) return agents.get(cursor.id) ?? cursor
        cursor = agents.get(parent) ?? { id: parent }
      }
      return cursor
    },
    namesOf: (caller) => ({ self: options.names?.get(caller.id) ?? caller.id }),
    listDescendants: async (rootId) => {
      if (options.listFails === true) throw new Error('catalog unavailable')
      return descendants.get(rootId) ?? []
    },
    interrupt: (targetId, authority) => { interrupted.push({ targetId, authority }) },
    startActivation: async (spec) => { activations.push(spec); return { childId: 'child-new', name: spec.name ?? spec.label } },
    prompt: async (request) => { prompted.push(request); return { messageId: 'm1' } },
  })
  if (options.sessionController !== false) {
    services.set('sessionController', {
      create: async (request) => {
        created += 1
        const id = `session-${created}`
        agents.set(id, agent(id))
        if (request.workspaceId !== undefined) options.createdWith?.push(request)
        return { sessionId: id }
      },
    })
  }
  if (options.agentTeams !== false) {
    services.set('agentTeams', {
      isEnabled: (caller) => teamEnabled.has(caller.id),
      setEnabled: async (caller, enabled) => { if (enabled) teamEnabled.add(caller.id) },
      listTasks: () => [{ id: 't1', subject: 'Ship the page', description: '', status: 'in_progress', ownerName: 'page', ready: true, blockedBy: [] }],
    })
  }
  if (options.workspaceRegistry !== undefined) services.set('workspaceRegistry', options.workspaceRegistry)

  const ctx = {
    get: (name) => services.get(name),
    // Real Cordis throws when an unprovided property is read straight off ctx.
    get agentTeams() { const value = services.get('agentTeams'); if (value === undefined) throw new Error('cannot get property "agentTeams" without provide'); return value },
    get sessionController() { const value = services.get('sessionController'); if (value === undefined) throw new Error('cannot get property "sessionController" without provide'); return value },
    get agents() { return services.get('agents') },
    get subagents() { return services.get('subagents') },
    on: (event, listener) => { listeners.push({ event, listener }); return () => {} },
    effect: (callback) => { const dispose = callback(); return () => { if (typeof dispose === 'function') dispose() } },
    provide: (name, value) => { provided.set(name, value); services.set(name, value); return () => { services.delete(name) } },
    tools: {
      register: (definition, registration) => { tools.push({ definition, registration }); return () => {} },
      guard: (guard) => { guards.push(guard); return () => {} },
    },
    systemPrompt: { section: (section) => { sections.push(section); return () => {} } },
    logger: { warn: () => {} },
  }

  return {
    ctx,
    agents,
    parents,
    listeners,
    tools,
    sections,
    services,
    provided,
    descendants,
    teamEnabled,
    guards,
    interrupted,
    prompted,
    activations,
    addAgent: (id, parent) => {
      const value = agent(id, parent)
      agents.set(id, value)
      if (parent !== undefined) parents.set(id, parent)
      return value
    },
    tool: (name) => tools.find((entry) => entry.definition.name === name),
    section: (name) => sections.find((entry) => entry.name === name),
  }
}

test('stage table: the first matching rule wins', () => {
  assert.deepEqual(computeStage({ report: { state: 'dropped' }, running: true }), { stage: 'ended', reason: 'dropped' })
  assert.deepEqual(computeStage({ report: { state: 'failed', humanAction: 'Which one?' } }), { stage: 'attention', reason: 'answer' })
  assert.deepEqual(computeStage({ report: { state: 'failed' } }), { stage: 'attention', reason: 'failed' })
  assert.deepEqual(computeStage({ report: { state: 'ready', humanAction: 'Which one?' } }), { stage: 'attention', reason: 'answer' })
  assert.deepEqual(computeStage({ report: { state: 'ready' } }), { stage: 'attention', reason: 'review' })
  assert.deepEqual(computeStage({ report: { state: 'blocked' } }), { stage: 'attention', reason: 'blocked' })
  assert.deepEqual(computeStage({ report: { state: 'waiting' }, running: true }), { stage: 'working', reason: 'running' })
  assert.deepEqual(computeStage({ report: { state: 'progress' }, running: false }), { stage: 'idle', reason: 'reported' })
  assert.deepEqual(computeStage({}), { stage: 'idle', reason: 'quiet' })
})

test('memory selection keeps decisions first and respects the budget', () => {
  const entries = [
    { id: '1', kind: 'finding', text: 'a'.repeat(50), at: '2026-12-01T00:00:00.000Z' },
    { id: '2', kind: 'decision', text: 'use the local backend', at: '2026-11-01T00:00:00.000Z' },
    { id: '3', kind: 'convention', text: 'b'.repeat(50), at: '2026-12-02T00:00:00.000Z' },
  ]
  const selected = selectMemory(entries, { maxEntries: 2, maxBytes: 1000 })
  assert.deepEqual(selected.map((entry) => entry.id), ['3', '2'], 'newest first among the survivors')
  const tight = selectMemory(entries, { maxEntries: 5, maxBytes: 60 })
  assert.deepEqual(tight.map((entry) => entry.id), ['2'], 'only the decision fits')
  assert.equal(memorySummary([], {}), '')
  assert.match(memorySummary(entries, {}), /\[decision\] use the local backend/)
})

test('prompts carry the rules and the memory', () => {
  const project = { title: 'Launch', instructions: 'Write in Chinese.' }
  const memory = [{ id: '1', kind: 'decision', text: 'ship on Friday', source: 'coordinator', at: '2026-12-04T00:00:00.000Z' }]
  const coordinator = coordinatorPolicy(project, memory, {})
  assert.match(coordinator, /coordinator of the DSH project "Launch"/)
  assert.match(coordinator, /Never wait/)
  assert.match(coordinator, /✅ what is done/)
  assert.match(coordinator, /when the shared task board is available/i)
  assert.match(coordinator, /set `cwd` when/)
  assert.match(coordinator, /A thread is one of your subagents/)
  assert.match(coordinator, /`subagent_fork`/)
  assert.match(coordinator, /`description`/)
  assert.match(coordinator, /never open an empty thread/)
  assert.match(coordinator, /Write in Chinese\./)
  assert.match(coordinator, /\[decision\] ship on Friday/)
  const brief = threadBrief(project, memory, {})
  assert.match(brief, /Reporting is mandatory/)
  assert.match(brief, /project_report/)
  assert.match(brief, /human_action/)
  assert.match(brief, /\[decision\] ship on Friday/)
})

test('store: atomic writes, reload, and a corrupt file is set aside', async () => {
  const file = join(temp(), 'state.json')
  const store = new ProjectStore(file)
  await store.mutate((data) => { data.projects.p1 = { id: 'p1', title: 'One' } })
  const reloaded = new ProjectStore(file)
  reloaded.load()
  assert.equal(reloaded.data.projects.p1.title, 'One')
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).version, 1)

  writeFileSync(file, '{ not json', 'utf8')
  const broken = new ProjectStore(file)
  broken.load()
  assert.deepEqual(broken.data.projects, {})
  const cleaned = normalizeState({ projects: [], memory: { p1: [{ id: 'x' }, 3] }, reports: 'nope' })
  assert.deepEqual(cleaned.projects, {})
  assert.deepEqual(cleaned.reports, {})
  assert.deepEqual(cleaned.memory.p1, [{ id: 'x' }])
})

test('resolveConfig clamps unknown values to the defaults', () => {
  assert.deepEqual(resolveConfig(undefined), { ...DEFAULT_CONFIG })
  assert.equal(resolveConfig({ memoryMaxEntries: -5 }).memoryMaxEntries, DEFAULT_CONFIG.memoryMaxEntries)
  assert.equal(resolveConfig({ memoryMaxEntries: 12.9 }).memoryMaxEntries, 12)
  assert.equal(resolveConfig({ autoMemory: false }).autoMemory, false)
  assert.equal(resolveConfig({ stateFile: 7 }).stateFile, '')
})

test('create stores the project and turns the task board on', async () => {
  const created = []
  const fake = harness({ createdWith: created, workspaceRegistry: { resolveByPath: async () => undefined, create: async (path, title) => ({ id: 'ws-1', path, title }) } })
  apply(fake.ctx, { stateFile: join(temp(), 'state.json') })
  const service = fake.provided.get('projects')
  const { project } = await service.create({ title: '  Launch  ', workspacePath: '/tmp/launch', instructions: 'Be brief.' }, new AbortController().signal)
  assert.equal(project.title, 'Launch')
  assert.equal(project.workspacePath, '/tmp/launch')
  assert.deepEqual(created, [{ workspaceId: 'ws-1' }])
  assert.equal(fake.teamEnabled.has(project.id), true, 'team mode is on for the new coordinator')

  const { items } = await service.list()
  assert.equal(items.length, 1)
  assert.equal(items[0].threadCount, 0)
  assert.equal(items[0].attentionCount, 0)
  await assert.rejects(() => service.create({ title: '   ' }, new AbortController().signal), /title is required/)
})

test('tools are gated to project members and reports drive the stage', async () => {
  const fake = harness()
  apply(fake.ctx, { stateFile: join(temp(), 'state.json') })
  const service = fake.provided.get('projects')
  const { project } = await service.create({ title: 'Launch' }, new AbortController().signal)
  const thread = fake.addAgent('child-1', project.id)
  const outsider = fake.addAgent('outsider')
  fake.descendants.set(project.id, [{ kind: 'child', id: 'child-1', parentId: project.id, depth: 1, mode: 'continuable', label: 'release page', name: 'page', activity: 'inactive', hasChildren: false }])

  const report = fake.tool('project_report')
  assert.equal(report.registration.when({ agent: thread, modelSelection: {}, signal: new AbortController().signal }), true)
  assert.equal(report.registration.when({ agent: outsider, modelSelection: {}, signal: new AbortController().signal }), false)
  assert.equal(report.registration.when({ agent: fake.agents.get(project.id), modelSelection: {}, signal: new AbortController().signal }), true)

  const exec = { agent: thread, signal: new AbortController().signal, callId: 'c1', name: 'project_report' }
  const recorded = await report.definition.execute({ state: 'progress', summary: 'Drafting the page' }, exec)
  assert.equal(recorded.ok, true)
  let detail = await service.detail(project.id, new AbortController().signal)
  assert.equal(detail.threads[0].stage, 'idle', 'an inactive thread with a progress report is idle')

  thread.status = 'running'
  detail = await service.detail(project.id, new AbortController().signal)
  assert.equal(detail.threads[0].stage, 'working', 'a running thread is working whatever it last reported')

  await report.definition.execute({ state: 'ready', summary: 'Page is done', human_action: 'Which headline?' }, exec)
  detail = await service.detail(project.id, new AbortController().signal)
  assert.equal(detail.threads[0].stage, 'attention')
  assert.equal(detail.threads[0].reason, 'answer')
  assert.equal(detail.threads[0].humanAction, 'Which headline?')
  assert.equal(detail.capacity.active, 1)
  assert.equal(detail.threads[0].startedAt, 1_700_000_000_000)
  assert.equal(detail.threads[0].selfRunning, true)
  assert.equal(detail.tasks.items[0].subject, 'Ship the page')

  const coordinatorExec = { agent: fake.agents.get(project.id), signal: new AbortController().signal }
  await assert.rejects(() => report.definition.execute({ state: 'ready', summary: 'x' }, coordinatorExec), /coordinator reports to the user/)
  await assert.rejects(() => report.definition.execute({ state: 'nope', summary: 'x' }, exec), /state must be one of/)
})

test('memory tools record, search and cap entries', async () => {
  const fake = harness()
  apply(fake.ctx, { stateFile: join(temp(), 'state.json'), memoryMaxEntries: 2 })
  const service = fake.provided.get('projects')
  const { project } = await service.create({ title: 'Launch' }, new AbortController().signal)
  const thread = fake.addAgent('child-1', project.id)
  const exec = { agent: thread, signal: new AbortController().signal }

  const record = fake.tool('project_memory_record').definition
  await record.execute({ kind: 'decision', text: 'Use the local spawn backend' }, exec)
  await record.execute({ kind: 'finding', text: 'The FAQ needs three languages' }, exec)
  await record.execute({ kind: 'convention', text: 'Reply in Chinese' }, exec)
  const search = fake.tool('project_memory_search').definition
  const found = await search.execute({ query: 'backend' }, exec)
  assert.equal(found.count, 1)
  assert.equal(found.entries[0].kind, 'decision')
  const all = await search.execute({}, exec)
  assert.equal(all.count, 2, 'the cap dropped the oldest finding')
  assert.deepEqual(all.entries.map((entry) => entry.kind).sort(), ['convention', 'decision'])
  assert.deepEqual(all.entries.map((entry) => entry.source), ['child-1', 'child-1'])
})

test('a Host without optional services still lists and reports', async () => {
  const fake = harness({ sessionController: false, agentTeams: false })
  apply(fake.ctx, { stateFile: join(temp(), 'state.json') })
  const service = fake.provided.get('projects')
  assert.deepEqual(await service.list(), { items: [] }, 'missing optional services must not throw')
  await assert.rejects(() => service.create({ title: 'Launch' }, new AbortController().signal), /cannot create Sessions/)

  // A project stored earlier still answers detail, with the task board unavailable.
  const file = join(temp(), 'state.json')
  const seeded = harness()
  apply(seeded.ctx, { stateFile: file })
  const made = await seeded.provided.get('projects').create({ title: 'Launch' }, new AbortController().signal)
  const bare = harness({ sessionController: false, agentTeams: false })
  apply(bare.ctx, { stateFile: file })
  const detail = await bare.provided.get('projects').detail(made.project.id, new AbortController().signal)
  assert.equal(detail.project.title, 'Launch')
  assert.deepEqual(detail.tasks, { available: false, items: [] })
  assert.deepEqual(detail.capacity, { max: 8, active: 0, full: false })
})

test('prompt sections apply to the right agents only', async () => {
  const fake = harness()
  apply(fake.ctx, { stateFile: join(temp(), 'state.json') })
  const service = fake.provided.get('projects')
  const { project } = await service.create({ title: 'Launch', instructions: 'Be brief.' }, new AbortController().signal)
  const root = fake.agents.get(project.id)
  const thread = fake.addAgent('child-1', project.id)
  const outsider = fake.addAgent('outsider')
  const coordinator = fake.section('projects.coordinator')
  const brief = fake.section('projects.brief')
  assert.match(coordinator.text({ agent: root }), /coordinator of the DSH project/)
  assert.equal(coordinator.text({ agent: thread }), '')
  assert.equal(coordinator.text({ agent: outsider }), '')
  assert.equal(coordinator.text({}), '')
  assert.match(brief.text({ agent: thread }), /one thread of the DSH project/)
  assert.match(brief.text({ agent: thread }), /Be brief\./)
  assert.equal(brief.text({ agent: root }), '')
})

test('agent/created enables the task board; subagent/end keeps the closing message', async () => {
  const fake = harness()
  apply(fake.ctx, { stateFile: join(temp(), 'state.json') })
  const service = fake.provided.get('projects')
  const { project } = await service.create({ title: 'Launch' }, new AbortController().signal)
  fake.teamEnabled.clear()
  const created = fake.listeners.find((entry) => entry.event === 'agent/created')
  await created.listener({ agent: fake.agents.get(project.id), source: 'resume' })
  assert.equal(fake.teamEnabled.has(project.id), true)

  const thread = fake.addAgent('child-1', project.id)
  const end = fake.listeners.find((entry) => entry.event === 'subagent/end')
  await end.listener({ id: 'child-1', parentSessionId: project.id, provider: 'spawn', local: true, stopReason: 'completed', lastAssistantMessage: [{ type: 'text', text: 'The page is published at /launch.' }] })
  await new Promise((resolve) => setImmediate(resolve))
  const detail = await service.detail(project.id, new AbortController().signal)
  assert.equal(detail.memory.length, 1)
  assert.equal(detail.memory[0].kind, 'finding')
  assert.match(detail.memory[0].text, /published at \/launch/)
  assert.equal(thread.id, 'child-1')
})

test('remote service: binding, markers, wire signatures and JSON-safe results', async () => {
  const fake = harness()
  apply(fake.ctx, { stateFile: join(temp(), 'state.json') })
  const service = fake.provided.get('projects')
  const binding = service.typertRemote
  assert.equal(binding.service, service)
  assert.equal(binding.serviceKey, 'projects')
  assert.equal(binding.namespace, 'projects')

  const descriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(service), REMOTE_METHOD_DESCRIPTOR)
  assert.equal(descriptor.value.version, 1)
  const methods = descriptor.value.methods.map((marker) => marker.method)
  assert.deepEqual(methods, ['list', 'detail', 'create', 'update', 'memoryAdd', 'memoryRemove', 'interrupt', 'message', 'startThread', 'dismissSuggestion', 'resolveThread', 'renameThread'])
  for (const marker of descriptor.value.methods) assert.deepEqual(marker.invocation, { kind: 'direct' })

  const reserved = new Set(['agent', 'session', 'workspaceFileScope'])
  for (const marker of descriptor.value.methods) {
    const source = Function.prototype.toString.call(ProjectsServiceMethod(service, marker.method))
    const names = source.slice(source.indexOf('(') + 1, source.indexOf(')')).split(',').map((part) => part.trim()).filter(Boolean)
    assert.equal(new Set(names).size, names.length, `${marker.method} parameter names must be unique`)
    for (const name of names) {
      assert.match(name, /^[$A-Z_a-z][$\w]*$/u, `${marker.method} parameter ${name} must be a plain identifier`)
      assert.equal(reserved.has(name), false, `${marker.method} must not name a parameter ${name}`)
    }
    if (names.includes('signal')) assert.equal(names.at(-1), 'signal', `${marker.method} must end with signal`)
  }

  const { project } = await service.create({ title: 'Launch' }, new AbortController().signal)
  fake.addAgent('child-1', project.id)
  fake.descendants.set(project.id, [{ kind: 'child', id: 'child-1', parentId: project.id, depth: 1, mode: 'continuable', label: 'page', name: 'page', activity: 'inactive', hasChildren: false }])
  for (const [method, args] of [['list', {}], ['detail', { projectId: project.id }], ['memoryAdd', { projectId: project.id, kind: 'decision', text: 'ship Friday' }], ['memoryRemove', { projectId: project.id, entryId: 'missing' }], ['update', { projectId: project.id, archived: true }], ['interrupt', { projectId: project.id, childSessionId: 'child-1' }], ['message', { projectId: project.id, childSessionId: 'child-1', text: 'Please retry.' }], ['resolveThread', { projectId: project.id, childSessionId: 'child-1', resolved: true, note: 'ok' }], ['renameThread', { projectId: project.id, childSessionId: 'child-1', title: 'Clearer title' }]]) {
    const value = await service[method](...(method === 'detail' ? [args.projectId] : [args]), new AbortController().signal)
    assert.equal(JSON.stringify(value), JSON.stringify(JSON.parse(JSON.stringify(value))), `${method} result must be JSON-safe`)
  }
  const detail = await service.detail(project.id, new AbortController().signal)
  assert.equal(detail.project.archivedAt !== '', true)
  assert.equal(detail.memory.length, 1)
  await assert.rejects(() => service.detail('missing', new AbortController().signal), /unknown project/)
})

test('stop and retry act on a thread of the project only', async () => {
  const fake = harness()
  apply(fake.ctx, { stateFile: join(temp(), 'state.json') })
  const service = fake.provided.get('projects')
  const { project } = await service.create({ title: 'Launch' }, new AbortController().signal)
  fake.addAgent('child-1', project.id)
  fake.descendants.set(project.id, [{ kind: 'child', id: 'child-1', parentId: project.id, depth: 1, mode: 'continuable', label: 'page', name: 'page', activity: 'inactive', hasChildren: false }])
  const signal = new AbortController().signal

  assert.deepEqual(await service.interrupt({ projectId: project.id, childSessionId: 'child-1' }, signal), { stopped: true })
  assert.deepEqual(fake.interrupted, [{ targetId: 'child-1', authority: { kind: 'user' } }])

  assert.deepEqual(await service.message({ projectId: project.id, childSessionId: 'child-1', text: ' Please retry. ' }, signal), { messageId: 'm1' })
  assert.equal(fake.prompted.length, 1)
  assert.equal(fake.prompted[0].childSessionId, 'child-1')
  assert.equal(fake.prompted[0].delivery, 'queue')
  assert.deepEqual(fake.prompted[0].content, [{ type: 'text', text: 'Please retry.' }])
  assert.match(fake.prompted[0].requestId, /^[0-9a-f-]{36}$/u)

  await assert.rejects(() => service.message({ projectId: project.id, childSessionId: 'outsider', text: 'x' }, signal), /not a thread of this project/)
  await assert.rejects(() => service.interrupt({ projectId: 'nope', childSessionId: 'child-1' }, signal), /unknown project/)
  await assert.rejects(() => service.message({ projectId: project.id, childSessionId: 'child-1', text: '  ' }, signal), /text is required/)

  fake.descendants.set(project.id, [{ kind: 'child', id: 'child-1', parentId: project.id, depth: 1, mode: 'one-shot', label: 'page', activity: 'inactive', hasChildren: false }])
  await assert.rejects(() => service.message({ projectId: project.id, childSessionId: 'child-1', text: 'x' }, signal), /cannot be continued/)
})

test('a background job keeps an idle thread in the working stage', async () => {
  const jobs = new Map()
  const fake = harness({ jobs })
  apply(fake.ctx, { stateFile: join(temp(), 'state.json') })
  const service = fake.provided.get('projects')
  const { project } = await service.create({ title: 'Launch' }, new AbortController().signal)
  fake.addAgent('child-1', project.id)
  fake.descendants.set(project.id, [{ kind: 'child', id: 'child-1', parentId: project.id, depth: 1, mode: 'continuable', label: 'page', activity: 'inactive', hasChildren: false }])
  const thread = fake.tool('project_report')
  await thread.definition.execute({ state: 'waiting', summary: 'Waiting for the build' }, { agent: fake.agents.get('child-1'), signal: new AbortController().signal })

  let detail = await service.detail(project.id, new AbortController().signal)
  assert.equal(detail.threads[0].stage, 'idle')
  assert.equal(detail.capacity.active, 0)

  jobs.set('child-1', [{ id: 'bash-1', status: 'running' }])
  detail = await service.detail(project.id, new AbortController().signal)
  assert.equal(detail.threads[0].stage, 'working', 'a running job means the thread is still working')
  assert.equal(detail.threads[0].selfRunning, true)
  assert.equal(detail.capacity.active, 1)

  jobs.set('child-1', [{ id: 'bash-1', status: 'completed' }])
  detail = await service.detail(project.id, new AbortController().signal)
  assert.equal(detail.threads[0].stage, 'idle')
})

test('list counts equal the lists the panel shows', async () => {
  const fake = harness()
  apply(fake.ctx, { stateFile: join(temp(), 'state.json') })
  const service = fake.provided.get('projects')
  const { project } = await service.create({ title: 'Launch' }, new AbortController().signal)
  const top = fake.addAgent('child-1', project.id)
  fake.addAgent('child-2', project.id)
  fake.addAgent('grandchild', 'child-1')
  fake.descendants.set(project.id, [
    { kind: 'child', id: 'child-1', parentId: project.id, depth: 1, mode: 'continuable', label: 'page', activity: 'inactive', hasChildren: true },
    { kind: 'child', id: 'grandchild', parentId: 'child-1', depth: 2, mode: 'continuable', label: 'copy', activity: 'inactive', hasChildren: false },
    { kind: 'child', id: 'child-2', parentId: project.id, depth: 1, mode: 'continuable', label: 'faq', activity: 'inactive', hasChildren: false },
    { kind: 'diagnostic', id: 'broken', reason: 'corrupt' },
  ])
  const exec = { agent: top, signal: new AbortController().signal }
  await fake.tool('project_report').definition.execute({ state: 'ready', summary: 'Done' }, exec)
  const [row] = (await service.list()).items
  const detail = await service.detail(project.id, new AbortController().signal)
  assert.equal(row.threadCount, detail.threads.length, 'thread count equals the thread table')
  assert.equal(row.attentionCount, detail.threads.filter((thread) => thread.stage === 'attention').length)
  assert.equal(row.workingCount, detail.threads.filter((thread) => thread.stage === 'working').length)
  assert.equal(row.threadCount, 3, 'nested threads are listed, diagnostics are not')
  assert.equal(detail.threads.some((thread) => thread.reason === 'corrupt'), false)
})

test('the no-wait guard stops a coordinator from sleeping or blocking', async () => {
  const fake = harness()
  apply(fake.ctx, { stateFile: join(temp(), 'state.json') })
  const service = fake.provided.get('projects')
  const { project } = await service.create({ title: 'Launch' }, new AbortController().signal)
  const coordinator = fake.agents.get(project.id)
  const thread = fake.addAgent('child-1', project.id)
  assert.equal(fake.guards.length, 1)
  const guard = fake.guards[0]
  const call = (name, args, agent) => guard({ name, arguments: args, agent })

  assert.match(call('bash', { command: 'sleep 30' }, coordinator), /never sleeps/)
  assert.match(call('bash', { command: 'sleep 5; echo hi' }, coordinator), /never sleeps/)
  assert.match(call('pwsh', { command: 'sleep 5' }, coordinator), /never sleeps/)
  assert.match(call('bash', { command: 'npm run build', timeoutMs: 120_000 }, coordinator), /never blocks/)
  assert.match(call('job_output', { job_id: 'bash-1', wait: true }, coordinator), /never waits on a job/)

  assert.equal(call('bash', { command: 'git status' }, coordinator), undefined, 'ordinary commands pass')
  assert.equal(call('bash', { command: 'npm run build', timeoutMs: 120_000, run_in_background: true }, coordinator), undefined)
  assert.equal(call('job_output', { job_id: 'bash-1' }, coordinator), undefined)
  assert.equal(call('bash', { command: 'sleep 30' }, thread), undefined, 'threads may sleep')
  assert.equal(call('bash', { command: 'sleep 30' }, undefined), undefined)
  assert.equal(noWaitDenial({ name: 'bash', arguments: null, agent: coordinator }, { isCoordinator: () => true }), undefined)
})

test('suggestions are recorded, listed, started and dismissed', async () => {
  const fake = harness()
  apply(fake.ctx, { stateFile: join(temp(), 'state.json') })
  const service = fake.provided.get('projects')
  const { project } = await service.create({ title: 'Launch' }, new AbortController().signal)
  const exec = { agent: fake.agents.get(project.id), signal: new AbortController().signal }

  const suggest = fake.tool('project_suggest_threads').definition
  const recorded = await suggest.execute({ threads: [
    { title: 'Establish a baseline', why: 'No edit can be checked without one.' },
    { title: 'Fill the fixture gap', why: 'Triage degrades without it.' },
    { title: '   ', why: 'dropped' },
  ] }, exec)
  assert.deepEqual(recorded, { ok: true, count: 2 })

  let detail = await service.detail(project.id, new AbortController().signal)
  assert.equal(detail.suggestions.length, 2)
  assert.equal(detail.suggestions[0].title, 'Establish a baseline')

  // Start really starts a local thread under the coordinator.
  const started = await service.startThread({ projectId: project.id, title: detail.suggestions[0].title, prompt: 'Do the baseline.' }, new AbortController().signal)
  assert.deepEqual(started, { childSessionId: 'child-new', name: 'Establish a baseline' })
  assert.equal(fake.activations.length, 1)
  assert.equal(fake.activations[0].provider, 'spawn')
  assert.equal(fake.activations[0].delivery, 'parent')
  assert.equal(fake.activations[0].parent.id, project.id)
  assert.deepEqual(fake.activations[0].prompt, [{ type: 'text', text: 'Do the baseline.' }])

  // Dismissing one leaves the other; dismissing all empties the list.
  assert.deepEqual(await service.dismissSuggestion({ projectId: project.id, id: detail.suggestions[0].id }, new AbortController().signal), { remaining: 1 })
  assert.deepEqual(await service.dismissSuggestion({ projectId: project.id }, new AbortController().signal), { remaining: 0 })
  detail = await service.detail(project.id, new AbortController().signal)
  assert.deepEqual(detail.suggestions, [])
  await assert.rejects(() => service.startThread({ projectId: project.id, title: '', prompt: 'x' }, new AbortController().signal), /title and prompt are required/)
})

test('the policy tells the coordinator to propose threads, keep preferences and close threads properly', () => {
  const text = coordinatorPolicy({ title: 'Launch', instructions: '' }, [], {})
  assert.match(text, /project_suggest_threads/)
  assert.match(text, /project_memory_record` as a convention/)
  assert.match(text, /closing a task on the board does NOT close the thread/)
  assert.match(text, /project_close_thread/)
  assert.match(text, /project_rename_thread/)
  assert.match(text, /never put PR numbers, issue numbers, commit hashes/)
  assert.match(threadBrief({ title: 'Launch', instructions: '' }, [], {}), /closes the thread after review/)
})

test('stage table: explicit resolution closes ready, question, failed and dropped, and wakes when a previously idle thread runs again', () => {
  const idleClose = { at: '2026-12-28T08:00:00.000Z', by: 'coordinator', wasRunning: false }
  const midRunClose = { at: '2026-12-28T08:00:00.000Z', by: 'coordinator', wasRunning: true }
  assert.deepEqual(computeStage({ report: { state: 'ready' }, resolution: idleClose }), { stage: 'ended', reason: 'resolved' })
  assert.deepEqual(computeStage({ report: { state: 'ready', humanAction: 'Ship?' }, resolution: idleClose }), { stage: 'ended', reason: 'resolved' })
  assert.deepEqual(computeStage({ report: { state: 'failed' }, resolution: midRunClose, running: true }), { stage: 'ended', reason: 'resolved' })
  assert.deepEqual(computeStage({ report: { state: 'dropped' }, resolution: idleClose }), { stage: 'ended', reason: 'resolved' })
  assert.deepEqual(computeStage({ report: { state: 'dropped' } }), { stage: 'ended', reason: 'dropped' })
  assert.deepEqual(computeStage({ report: { state: 'ready' }, resolution: idleClose, running: true }), { stage: 'working', reason: 'running' })
})

test('project_close_thread and resolveThread close ready threads without waking them and support reopen', async () => {
  const fake = harness({ names: new Map([['child-42', 'pr-42-verify']]) })
  const stateFile = join(temp(), 'state.json')
  apply(fake.ctx, { stateFile })
  const service = fake.provided.get('projects')
  const { project } = await service.create({ title: 'demo' }, new AbortController().signal)
  const child = fake.addAgent('child-42', project.id)
  fake.descendants.set(project.id, [{ kind: 'child', id: 'child-42', parentId: project.id, depth: 1, mode: 'continuable', label: '', name: 'pr-42-verify', activity: 'inactive', hasChildren: false }])
  const signal = new AbortController().signal
  const reportExec = { agent: child, signal }
  const coordExec = { agent: fake.agents.get(project.id), signal }

  await fake.tool('project_report').definition.execute({ state: 'ready', summary: 'PR 42 已完成，等验收' }, reportExec)
  let detail = await service.detail(project.id, signal)
  assert.equal(detail.threads[0].stage, 'attention')
  assert.equal(detail.threads[0].reason, 'review')
  assert.equal(detail.threads[0].resolved, false)
  assert.equal((await service.list()).items[0].attentionCount, 1)

  // Threads cannot close themselves through the coordinator tool.
  await assert.rejects(() => fake.tool('project_close_thread').definition.execute({ thread_id: 'child-42' }, reportExec), /for the coordinator/)

  // Coordinator accepts by unique thread name: moves to ended/resolved, zero model prompts, zero interrupts while idle.
  const closed = await fake.tool('project_close_thread').definition.execute({ thread_id: 'pr-42-verify', note: 'PR !42 验收通过已上线' }, coordExec)
  assert.deepEqual(closed, { ok: true, id: 'child-42', label: 'pr-42-verify', action: 'resolve', stage: 'ended', reason: 'resolved' })
  assert.equal(fake.prompted.length, 0, 'closing never wakes the thread with a prompt')
  assert.equal(fake.interrupted.length, 0, 'an idle thread is not interrupted')
  detail = await service.detail(project.id, signal)
  assert.equal(detail.threads[0].stage, 'ended')
  assert.equal(detail.threads[0].reason, 'resolved')
  assert.equal(detail.threads[0].resolved, true)
  assert.equal(detail.threads[0].resolutionNote, 'PR !42 验收通过已上线')
  const listRow = (await service.list()).items[0]
  assert.equal(listRow.attentionCount, 0)
  assert.equal(listRow.doneCount, 1)

  // A late trailing 'ready' from the just-accepted turn does not bounce it back to review.
  await fake.tool('project_report').definition.execute({ state: 'ready', summary: 'PR 42 收尾完成' }, reportExec)
  detail = await service.detail(project.id, signal)
  assert.equal(detail.threads[0].stage, 'ended', 'late ready report does not reopen a resolved thread')
  assert.equal(detail.threads[0].reason, 'resolved')

  // Resolution survives a store reload from disk.
  const reloaded = new ProjectStore(stateFile)
  reloaded.load()
  assert.equal(reloaded.data.resolutions[project.id]['child-42'].by, 'coordinator')

  // Reopen restores the report-based review state.
  const reopened = await fake.tool('project_close_thread').definition.execute({ thread_id: 'child-42', action: 'reopen' }, coordExec)
  assert.equal(reopened.stage, 'attention')
  assert.equal(reopened.reason, 'review')
  detail = await service.detail(project.id, signal)
  assert.equal(detail.threads[0].resolved, false)

  // Resolve again from panel RPC, then a follow-up message from the panel reopens automatically.
  await service.resolveThread({ projectId: project.id, childSessionId: 'child-42', resolved: true }, signal)
  detail = await service.detail(project.id, signal)
  assert.equal(detail.threads[0].stage, 'ended')
  await service.message({ projectId: project.id, childSessionId: 'child-42', text: '再补一个回归用例' }, signal)
  detail = await service.detail(project.id, signal)
  assert.equal(detail.threads[0].stage, 'attention', 'panel follow-up message lifts resolution immediately')
  assert.equal(fake.prompted.length, 1)

  // New round of work: progress/waiting clears resolution, then new ready goes to review.
  await service.resolveThread({ projectId: project.id, childSessionId: 'child-42', resolved: true }, signal)
  await fake.tool('project_report').definition.execute({ state: 'progress', summary: '开始补用例' }, reportExec)
  await fake.tool('project_report').definition.execute({ state: 'ready', summary: '用例已补完' }, reportExec)
  detail = await service.detail(project.id, signal)
  assert.equal(detail.threads[0].stage, 'attention', 'a fresh deliverable after reopening asks for review again')
  assert.equal(detail.threads[0].reason, 'review')

  // Running thread: resolving interrupts its run and still never sends a message.
  child.status = 'running'
  await fake.tool('project_close_thread').definition.execute({ thread_id: 'child-42', action: 'resolve' }, coordExec)
  assert.deepEqual(fake.interrupted.at(-1), { targetId: 'child-42', authority: { kind: 'user' } })
  assert.equal(fake.prompted.length, 1, 'still zero follow-up prompts to the thread')
  detail = await service.detail(project.id, signal)
  assert.equal(detail.threads[0].stage, 'ended')
  assert.equal(detail.threads[0].reason, 'resolved')
  child.status = 'idle'

  // Idle-close then a native turn (no panel message RPC): running shows working immediately, and any report from the running turn lifts resolution.
  await fake.tool('project_close_thread').definition.execute({ thread_id: 'child-42', action: 'resolve' }, coordExec)
  child.status = 'running'
  detail = await service.detail(project.id, signal)
  assert.equal(detail.threads[0].stage, 'working', 'a thread closed while idle shows working as soon as a new turn starts')
  await fake.tool('project_report').definition.execute({ state: 'ready', summary: '补充任务完成' }, reportExec)
  child.status = 'idle'
  detail = await service.detail(project.id, signal)
  assert.equal(detail.threads[0].stage, 'attention', 'new turn report lifts resolution even without an earlier progress report')
  assert.equal(detail.threads[0].reason, 'review')

  // Mid-run close keeps resolution against trailing ready reports while old run stops.
  child.status = 'running'
  await fake.tool('project_close_thread').definition.execute({ thread_id: 'child-42', action: 'resolve' }, coordExec)
  await fake.tool('project_report').definition.execute({ state: 'ready', summary: '被停止前的最后一条 ready' }, reportExec)
  child.status = 'idle'
  detail = await service.detail(project.id, signal)
  assert.equal(detail.threads[0].stage, 'ended')
  assert.equal(detail.threads[0].reason, 'resolved')

  // Explicit resolve on a dropped thread yields reason 'resolved', and reopen restores its dropped report.
  await fake.tool('project_close_thread').definition.execute({ thread_id: 'child-42', action: 'reopen' }, coordExec)
  await fake.tool('project_report').definition.execute({ state: 'dropped', summary: '不做了' }, reportExec)
  detail = await service.detail(project.id, signal)
  assert.equal(detail.threads[0].reason, 'dropped')
  const closeDropped = await fake.tool('project_close_thread').definition.execute({ thread_id: 'child-42', action: 'resolve' }, coordExec)
  assert.equal(closeDropped.reason, 'resolved')
  detail = await service.detail(project.id, signal)
  assert.equal(detail.threads[0].resolved, true)
  const reopenDropped = await fake.tool('project_close_thread').definition.execute({ thread_id: 'child-42', action: 'reopen' }, coordExec)
  assert.equal(reopenDropped.reason, 'dropped')

  // Unknown or ambiguous names are rejected cleanly.
  await assert.rejects(() => fake.tool('project_close_thread').definition.execute({ thread_id: 'missing-thread' }, coordExec), /no thread/)
  fake.addAgent('child-dup', project.id)
  fake.descendants.set(project.id, [
    ...fake.descendants.get(project.id),
    { kind: 'child', id: 'child-dup', parentId: project.id, depth: 1, mode: 'continuable', name: 'pr-42-verify', activity: 'inactive' },
  ])
  await assert.rejects(() => fake.tool('project_close_thread').definition.execute({ thread_id: 'pr-42-verify' }, coordExec), /multiple threads/)
})

test('thread titles follow the naming convention and can be renamed by coordinator tool or panel RPC', async () => {
  const fake = harness({ names: new Map([['child-42', 'pr-42-verify']]) })
  const stateFile = join(temp(), 'state.json')
  apply(fake.ctx, { stateFile })
  const service = fake.provided.get('projects')
  const { project } = await service.create({ title: 'demo' }, new AbortController().signal)
  const child = fake.addAgent('child-42', project.id)
  fake.descendants.set(project.id, [{ kind: 'child', id: 'child-42', parentId: project.id, depth: 1, mode: 'continuable', label: '本地验证 PR #42（acme/web）', name: 'pr-42-verify', activity: 'inactive', hasChildren: false }])
  const signal = new AbortController().signal
  const coordExec = { agent: fake.agents.get(project.id), signal }
  const threadExec = { agent: child, signal }

  // Suggested-thread tool description carries the naming rule too.
  assert.match(fake.tool('project_suggest_threads').definition.description, /never PR numbers, issue numbers, commit hashes/)

  // Threads cannot rename themselves through the coordinator tool.
  await assert.rejects(() => fake.tool('project_rename_thread').definition.execute({ thread_id: 'child-42', title: 'x' }, threadExec), /for the coordinator/)

  // Coordinator renames by unique name/handle.
  const renamed = await fake.tool('project_rename_thread').definition.execute({ thread_id: 'pr-42-verify', title: 'resume 不回放历史的本地验证' }, coordExec)
  // Old/native label is replaced by the override; lookup by old label still works via name.
  assert.equal(renamed.ok, true)
  assert.equal(renamed.id, 'child-42')
  assert.equal(renamed.title, 'resume 不回放历史的本地验证')
  assert.equal(renamed.label, 'resume 不回放历史的本地验证')

  let detail = await service.detail(project.id, signal)
  assert.equal(detail.threads[0].label, 'resume 不回放历史的本地验证')
  assert.equal(detail.threads[0].name, 'pr-42-verify', 'handle stays intact for matching')
  // Old label no longer matches (override replaced it), new label does, id does.
  await assert.rejects(() => fake.tool('project_rename_thread').definition.execute({ thread_id: '本地验证 PR #42（acme/web）', title: 'x' }, coordExec), /no thread/)
  await assert.rejects(() => fake.tool('project_rename_thread').definition.execute({ thread_id: 'child-42', title: '   ' }, coordExec), /title is required/)

  // Persisted across reload.
  const reloaded = new ProjectStore(stateFile)
  reloaded.load()
  assert.equal(reloaded.data.titles[project.id]['child-42'].title, 'resume 不回放历史的本地验证')
  assert.equal(reloaded.data.titles[project.id]['child-42'].by, 'coordinator')

  // Panel RPC rename by session id updates the label too.
  const viaPanel = await service.renameThread({ projectId: project.id, childSessionId: 'child-42', title: '排查权限与删除方式' }, signal)
  assert.equal(viaPanel.title, '排查权限与删除方式')
  detail = await service.detail(project.id, signal)
  assert.equal(detail.threads[0].label, '排查权限与删除方式')
  await assert.rejects(() => service.renameThread({ projectId: project.id, childSessionId: 'outsider', title: 'x' }, signal), /not a thread of this project/)
})

/** The prototype method the Gateway would read the wire signature from. */
function ProjectsServiceMethod(service, method) {
  let prototype = Object.getPrototypeOf(service)
  while (prototype !== null) {
    const descriptor = Object.getOwnPropertyDescriptor(prototype, method)
    if (descriptor !== undefined) return descriptor.value
    prototype = Object.getPrototypeOf(prototype)
  }
  throw new Error(`no prototype method ${method}`)
}
