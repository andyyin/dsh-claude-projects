/**
 * Client-half smoke tests: the bundle's browser factory is loaded with a tiny
 * React stub and rendered against a fake client context, so a crash in the
 * component tree or a wrong RPC shape fails here instead of in the page.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** A minimal React with hooks, enough to render this panel once per test. */
function createReact() {
  let current = null
  const stores = new Map()
  let root = null
  let renderRoot = () => {}

  const React = {
    createElement(type, props, ...children) {
      const flat = children.flat(Infinity)
      const base = props === null || props === undefined ? {} : props
      // React hands children to function components through props.children.
      const finalProps = flat.length === 0 ? base : { ...base, children: flat.length === 1 ? flat[0] : flat }
      return { type, props: finalProps, children: flat }
    },
    useState(initial) {
      const store = current
      const index = store.index++
      if (store.hooks.length <= index) store.hooks[index] = typeof initial === 'function' ? initial() : initial
      const set = (value) => {
        store.hooks[index] = typeof value === 'function' ? value(store.hooks[index]) : value
        scheduleRender()
      }
      return [store.hooks[index], set]
    },
    useRef(initial) {
      const store = current
      const index = store.index++
      if (store.hooks.length <= index) store.hooks[index] = { current: initial }
      return store.hooks[index]
    },
    useMemo(factory, deps) {
      const store = current
      const index = store.index++
      const previous = store.hooks[index]
      const changed = previous === undefined || deps === undefined || deps.some((dep, key) => !Object.is(dep, previous.deps[key]))
      if (changed) store.hooks[index] = { value: factory(), deps }
      return store.hooks[index].value
    },
    useCallback(factory, deps) { return React.useMemo(() => factory, deps) },
    useEffect(effect, deps) {
      const store = current
      const index = store.index++
      const previous = store.hooks[index]
      const changed = previous === undefined || deps === undefined || deps.some((dep, key) => !Object.is(dep, previous.deps[key]))
      if (!changed) return
      if (previous && typeof previous.cleanup === 'function') previous.cleanup()
      const cleanup = effect()
      store.hooks[index] = { deps, cleanup }
    },
  }

  let seen = []
  let pending = false

  // React never re-enters a render from a state update; queue it instead.
  function scheduleRender() {
    if (pending) return
    pending = true
    queueMicrotask(() => { pending = false; renderRoot() })
  }


  let depth = 0
  let activeIds = null

  function render(node, key) {
    if (node === null || node === undefined || typeof node === 'boolean') return ''
    if (typeof node === 'string' || typeof node === 'number') return String(node)
    depth += 1
    if (depth > 300) throw new Error(`render depth exceeded at ${key} (type ${String(node && node.type && node.type.name ? node.type.name : node && node.type)})`)
    try {
      return renderInner(node, key)
    } finally {
      depth -= 1
    }
  }

  function renderInner(node, key) {
    if (Array.isArray(node)) return node.map((child, index) => render(child, key + '/' + index)).join('')
    seen.push(node)
    if (typeof node.type === 'function') {
      const id = key + ':' + (node.type.name || 'anonymous')
      if (activeIds !== null) activeIds.add(id)
      const store = stores.get(id) ?? { hooks: [], index: 0 }
      stores.set(id, store)
      store.index = 0
      const previous = current
      current = store
      let output
      try { output = node.type(node.props) } finally { current = previous }
      return render(output, id)
    }
    return render(node.children, key + '>' + String(node.type))
  }

  return {
    React,
    mount(component, props) {
      root = React.createElement(component, props)
      renderRoot = () => {
        seen = []
        const ids = new Set()
        activeIds = ids
        try { last = render(root, 'root') } finally { activeIds = null }
        // Match React unmount semantics: run cleanups for components no longer rendered.
        for (const [id, store] of stores) {
          if (ids.has(id)) continue
          for (const hook of store.hooks) { if (hook && typeof hook.cleanup === 'function') hook.cleanup() }
          stores.delete(id)
        }
      }
      renderRoot()
      return () => last
    },
    find(predicate) {
      return seen.find(predicate)
    },
  }
}

let last = ''
let confirmAnswer = true

// The panel polls with setTimeout and the stub never unmounts, so every timer
// is tracked and cleared after each test instead of keeping the process alive.
const realSetTimeout = globalThis.setTimeout
const realSetInterval = globalThis.setInterval
const timers = new Set()
globalThis.setTimeout = (callback, delay, ...rest) => {
  const id = realSetTimeout(() => { timers.delete(id); callback() }, delay, ...rest)
  timers.add(id)
  return id
}
globalThis.setInterval = (callback, delay, ...rest) => {
  const id = realSetInterval(callback, delay, ...rest)
  timers.add(id)
  return id
}
const confirms = []
test.afterEach(() => {
  for (const id of timers) { clearTimeout(id); clearInterval(id) }
  timers.clear()
  confirms.length = 0
})

/** Load the browser factory with the stub globals in place. */
function loadClient(React) {
  let loaded
  globalThis.window = {
    __ModuleLoader__: { load: (definition) => { loaded = definition } },
    confirm: (message) => { confirms.push(message); return confirms.length > 0 && confirmAnswer },
  }
  globalThis.document = {
    hidden: false,
    head: { appendChild() {} },
    getElementById: () => null,
    createElement: () => ({ style: {}, parentNode: null }),
    addEventListener() {},
    removeEventListener() {},
  }
  const memory = new Map()
  globalThis.sessionStorage = {
    getItem: (key) => (memory.has(key) ? memory.get(key) : null),
    setItem: (key, value) => { memory.set(key, String(value)) },
  }
  const source = readFileSync(fileURLToPath(new URL('../client.js', import.meta.url)), 'utf8')
  // eslint-disable-next-line no-new-func
  new Function(source)()
  assert.equal(loaded.id, 'dsh-claude-projects')
  const module = loaded.factory((id) => {
    if (id === 'react') return React
    throw new Error(`unexpected require(${id})`)
  })
  return { module, session: memory }
}

/** A fake client context with recorded slots and canned Host answers. */
function clientContext(answers, options = {}) {
  const calls = []
  const rightState = { expanded: false, active: undefined, tabs: [] }
  const sidebarRight = {
    openTab: (kind, options) => { calls.push({ openedTab: kind, options }) },
    openResource: (address, options) => { calls.push({ openedResource: address, options }) },
    isExpanded: () => rightState.expanded,
    active: () => rightState.active,
    hide: (tabId) => { calls.push({ hiddenTab: tabId }); rightState.expanded = false; rightState.active = undefined },
    toggleExpanded: () => { calls.push({ toggledExpanded: true }); rightState.expanded = !rightState.expanded },
    focus: (tabId) => { calls.push({ focusedTab: tabId }) },
    mounted: { getSnapshot: () => 'session-1', subscribe: () => () => {} },
    openTabs: { getSnapshot: () => rightState.tabs, subscribe: () => () => {} },
  }
  const registrations = []
  const tabTypes = []
  const dictionaries = new Map()
  const ctx = {
    get: (name) => ({
      slots: {
        inject: (slot, callback) => { registrations.push({ slot, dispose: callback() }) },
        register: (options, component) => { registrations.push({ options, component }); return () => {} },
      },
      locale: {
        register: (ns, dicts) => { dictionaries.set(ns, dicts); return () => {} },
        bind: (ns) => (key) => (dictionaries.get(ns)?.en?.[key] ?? key),
        getLocale: () => ({ active: 'en' }),
      },
      connection: {
        rpc: {
          call: async (channel, endpoint, payload, signal) => {
            calls.push({ channel, endpoint, payload, signal })
            const answer = answers[endpoint]
            if (answer === undefined) return { ok: false, error: { code: 'gateway/invocation-unavailable', message: 'no endpoint', details: {} } }
            return { ok: true, value: typeof answer === 'function' ? answer(payload.args) : answer }
          },
        },
      },
      uiWorkspace: {
        openSession: (target) => { calls.push({ opened: target }) },
        pickDirectory: async () => '/picked/dir',
      },
      layout: { selectPanel: (panelId) => { calls.push({ selected: panelId }) } },
      sidebarRight,
      sidebarRightTabs: { register: (definition) => { tabTypes.push(definition); return () => {} } },
      sessions: options.sessions,
    })[name],
    effect: (callback) => { const dispose = callback(); return () => { if (typeof dispose === 'function') dispose() } },
  }
  return { ctx, calls, registrations, dictionaries, tabTypes, rightState }
}

const project = { id: 'session-1', title: 'Launch', workspacePath: '/tmp/launch', instructions: 'Be brief.', createdAt: '2026-12-04T00:00:00.000Z', updatedAt: '2026-12-04T00:00:00.000Z', archivedAt: '' }
const thread = { id: 'child-1', parentId: 'session-1', depth: 1, name: 'page', label: 'release page', mode: 'continuable', running: true, selfRunning: true, continuable: true, stage: 'attention', reason: 'answer', state: 'ready', summary: 'Page is done', humanAction: 'Which headline?', taskId: 'task-7', reportedAt: '2026-12-04T01:00:00.000Z', startedAt: Date.now() - 125_000 }

const settle = async () => { for (let index = 0; index < 5; index += 1) await new Promise((resolve) => setTimeout(resolve, 0)) }

test('client registers the sidebar entry and the main panel', () => {
  const { React } = createReact()
  const { module } = loadClient(React)
  assert.deepEqual(module.inject, ['slots', 'locale', 'connection', 'uiWorkspace', 'layout', 'sidebarRight', 'sidebarRightTabs'])
  const { ctx, registrations, dictionaries, tabTypes } = clientContext({})
  module.apply(ctx)
  const main = registrations.find((entry) => entry.options && entry.options.name === 'main')
  const icon = registrations.find((entry) => entry.options && entry.options.name === 'sidebar.panellist')
  assert.equal(main.options.key, 'projects')
  assert.equal(icon.options.id, 'projects', 'the icon id must equal the main key so a click opens the panel')
  assert.equal(icon.options.label(), 'Projects')
  assert.equal(typeof main.component, 'function')
  const mark = registrations.find((entry) => entry.options && entry.options.name === 'sidebar.session.row.leading')
  assert.equal(mark.options.id, 'projects-mark')
  const chip = registrations.find((entry) => entry.options && entry.options.name === 'conversation.session.header.utilities')
  assert.equal(chip.options.id, 'projects-chip')
  const board = registrations.find((entry) => entry.options && entry.options.name === 'sidebar.right.pane.tab' && entry.component)
  const threadConversation = registrations.find((entry) => entry.options && entry.options.name === 'dsh-projects.thread.conversation')
  const boardTitle = registrations.find((entry) => entry.options && entry.options.name === 'sidebar.right.pane.tab.title')
  assert.equal(board.options.key, 'dsh-projects/board')
  assert.equal(board.options.children['dsh-projects.thread.conversation'].kind, 'single')
  assert.equal(board.options.children['dsh-projects.thread.conversation'].scope, 'session')
  assert.equal(typeof threadConversation.component, 'function')
  const dock = registrations.find((entry) => entry.options && entry.options.name === 'conversation.input.dock')
  assert.equal(dock.options.id, 'projects-dock')
  assert.equal(dock.options.order, 30)
  assert.equal(boardTitle.options.key, 'dsh-projects/board')
  assert.deepEqual(tabTypes.map((definition) => ({ id: definition.id, kind: definition.kind })), [{ id: 'dsh-projects/board', kind: 'projectsBoard' }])
  assert.equal(typeof mark.component, 'function')
  assert.equal(dictionaries.get('dshProjects').zh.panel, '项目')
  const injected = main.options.inject()
  assert.equal(injected.ctx, ctx)
  assert.equal(typeof injected.fallbackT, 'function')
})

test('project list renders and creates a project through projects/create', async () => {
  const { React, mount, find } = createReact()
  const { module } = loadClient(React)
  const answers = {
    'projects/list': { items: [{ ...project, threadCount: 2, attentionCount: 1, workingCount: 1 }] },
    'projects/create': { project },
  }
  const { ctx, calls, registrations } = clientContext(answers)
  module.apply(ctx)
  const main = registrations.find((entry) => entry.options && entry.options.name === 'main')
  const text = mount(main.component, { ctx, fallbackT: main.options.inject().fallbackT })
  await settle()
  assert.match(text(), /Launch/)
  assert.match(text(), /2 threads/)
  assert.match(text(), /1 need you/)
  assert.deepEqual(calls[0].channel, '/api')
  assert.equal(calls[0].endpoint, 'projects/list')
  assert.deepEqual(calls[0].payload, { args: {} })

  find((node) => node.type === 'button' && Array.isArray(node.props.children) && node.props.children.includes('New project')).props.onClick()
  await settle()
  find((node) => node.type === 'input' && node.props.placeholder === 'e.g. Release helper').props.onChange({ target: { value: 'New one' } })
  await settle()
  find((node) => node.type === 'button' && node.props.children === 'Create project').props.onClick()
  await settle()
  const created = calls.find((call) => call.endpoint === 'projects/create')
  assert.deepEqual(created.payload, { args: { input: { title: 'New one', workspacePath: '', instructions: '' } } })
  assert.equal(calls.some((call) => call.endpoint === 'projects/detail'), true, 'the panel opens the new project')
})

test('project detail shows needs-you threads, tasks and memory', async () => {
  const { React, mount, find } = createReact()
  const { module, session } = loadClient(React)
  session.set('dsh-projects/route', JSON.stringify({ projectId: 'session-1' }))
  const answers = {
    'projects/detail': {
      project,
      threads: [thread, { ...thread, id: 'child-2', label: 'faq', stage: 'working', reason: 'running', humanAction: '', summary: 'Drafting', running: true }],
      threadError: '',
      memory: [{ id: 'm1', kind: 'decision', text: 'ship Friday', source: 'coordinator', at: '2026-12-04T00:00:00.000Z' }],
      tasks: { available: true, items: [{ id: 't1', subject: 'Ship the page', description: '', status: 'in_progress', owner: 'page', ready: true }] },
      capacity: { max: 8, active: 2, full: false },
    },
    'projects/memoryAdd': { entry: { id: 'm2', kind: 'finding', text: 'x', source: 'panel', at: '2026-12-04T00:00:00.000Z' } },
    'projects/update': { project },
    'projects/message': { messageId: 'm1' },
    'projects/interrupt': { stopped: true },
  }
  const { ctx, calls, registrations, dictionaries } = clientContext(answers)
  module.apply(ctx)
  const main = registrations.find((entry) => entry.options && entry.options.name === 'main')
  const text = mount(main.component, { ctx, t: (key) => key, fallbackT: main.options.inject().fallbackT })
  await settle()
  assert.match(text(), /release page/)
  assert.match(text(), /status\.answer/, 'flat row shows plain status text instead of a pill')
  assert.match(text(), /Ship the page/)
  assert.match(text(), /ship Friday/)
  assert.equal(calls[0].endpoint, 'projects/detail')
  assert.deepEqual(calls[0].payload, { args: { projectId: 'session-1' } })

  const openThread = find((node) => node.type === 'button' && node.props.className === 'dshp-thread-open')
  openThread.props.onClick()
  assert.equal(calls.at(-1).openedResource, 'dsh-resource://subagentchat/session/child-1?parent=session-1&mode=continuable')
  assert.deepEqual(calls.at(-1).options, { kind: 'subagentchat', destination: 'sidebar' })
  assert.equal(calls.some((call) => call.opened !== undefined), false, 'the coordinator stays in the main area')

  const coordinator = find((node) => node.type === 'button' && node.props.children === 'action.openCoordinator')
  coordinator.props.onClick()
  assert.equal(calls.at(-1).opened, 'session-1')

  assert.match(dictionaries.get('dshProjects').en['retry.text'], /project_report/)

  // Stop icon asks for inline confirmation before interrupting.
  find((node) => node.type === 'button' && node.props['aria-label'] === 'action.stop').props.onClick()
  await settle()
  assert.equal(calls.some((call) => call.endpoint === 'projects/interrupt'), false)
  find((node) => node.type === 'button' && node.props['aria-label'] === 'action.confirmStop').props.onClick()
  await settle()
  assert.equal(calls.filter((call) => call.endpoint === 'projects/interrupt').length, 1)

  find((node) => node.type === 'input' && node.props.className === 'dshp-input' && node.props.onKeyDown !== undefined).props.onChange({ target: { value: 'A new finding' } })
  await settle()
  find((node) => node.type === 'button' && node.props.children === 'action.add').props.onClick()
  await settle()
  const added = calls.find((call) => call.endpoint === 'projects/memoryAdd')
  assert.deepEqual(added.payload.args.input, { projectId: 'session-1', kind: 'decision', text: 'A new finding' })
})

test('the sidebar mark shows on a coordinator row only', async () => {
  const { React, mount } = createReact()
  const { module } = loadClient(React)
  const { ctx, registrations } = clientContext({ 'projects/list': { items: [{ ...project, threadCount: 0, attentionCount: 0, workingCount: 0 }] } })
  module.apply(ctx)
  const mark = registrations.find((entry) => entry.options && entry.options.name === 'sidebar.session.row.leading')
  const text = mount(mark.component, { sessionId: 'session-1', t: (key) => key })
  await settle()
  assert.equal(text(), 'P')
  const other = mount(mark.component, { sessionId: 'session-9', t: (key) => key })
  await settle()
  assert.equal(other(), '')
})

test('the header chip shows an orange attention dot and opens a closed Overview panel', async () => {
  const { React, mount, find } = createReact()
  const { module } = loadClient(React)
  const { ctx, calls, registrations, rightState } = clientContext({ 'projects/list': { items: [{ ...project, threadCount: 2, attentionCount: 1, workingCount: 0 }] } })
  module.apply(ctx)
  const chip = registrations.find((entry) => entry.options && entry.options.name === 'conversation.session.header.utilities')
  const text = mount(chip.component, { sessionId: 'session-1', ctx, fallbackT: chip.options.inject().fallbackT })
  await settle()
  assert.match(text(), /Launch/)
  assert.match(text(), /2 threads/)
  assert.equal(find((node) => typeof node.props?.className === 'string' && node.props.className === 'dshp-chip-dot') !== undefined, true, 'orange dot shows while closed')
  const chipButton = () => find((node) => node.type === 'button' && typeof node.props.className === 'string' && node.props.className.startsWith('dshp-chip'))
  assert.equal(chipButton().props['aria-pressed'], false)
  chipButton().props.onClick()
  assert.deepEqual(calls.at(-1), { openedTab: 'projectsBoard', options: undefined })

  // Now expanded with Overview active: clicking again closes (hides) the panel instead of opening another.
  rightState.expanded = true
  rightState.active = { id: 'tab-board-1', kind: 'projectsBoard', contentId: 'dsh-page://projectsBoard' }
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.equal(chipButton().props['aria-pressed'], true)
  calls.length = 0
  chipButton().props.onClick()
  assert.deepEqual(calls.filter((call) => call.hiddenTab !== undefined), [{ hiddenTab: 'tab-board-1' }])
  assert.equal(calls.some((call) => call.openedTab !== undefined), false)
  await settle()
  assert.equal(chipButton().props['aria-pressed'], false, 'aria-pressed resets right after closing')

  const other = mount(chip.component, { sessionId: 'session-9', ctx, fallbackT: chip.options.inject().fallbackT })
  await settle()
  assert.equal(other(), '', 'an ordinary session shows no chip')
})

test('the header chip focuses an already-open board tab and expands a collapsed column', async () => {
  const { React, mount, find } = createReact()
  const { module } = loadClient(React)
  const { ctx, calls, registrations, rightState } = clientContext({ 'projects/list': { items: [{ ...project, threadCount: 1, attentionCount: 0, workingCount: 0 }] } })
  rightState.expanded = false
  rightState.tabs = [{ sessionId: 'session-1', tabId: 'tab-board-9', kind: 'projectsBoard', contentId: 'dsh-page://projectsBoard' }]
  module.apply(ctx)
  const chip = registrations.find((entry) => entry.options && entry.options.name === 'conversation.session.header.utilities')
  mount(chip.component, { sessionId: 'session-1', ctx, fallbackT: chip.options.inject().fallbackT })
  await settle()
  find((node) => node.type === 'button' && typeof node.props.className === 'string' && node.props.className.startsWith('dshp-chip')).props.onClick()
  assert.deepEqual(calls.filter((c) => c.focusedTab !== undefined || c.toggledExpanded !== undefined), [{ focusedTab: 'tab-board-9' }, { toggledExpanded: true }])
})

test('header chip reads live sidebar state on click so rapid external toggles never invert the action', async () => {
  const { React, mount, find } = createReact()
  const { module } = loadClient(React)
  const { ctx, calls, registrations, rightState } = clientContext({ 'projects/list': { items: [{ ...project, threadCount: 2, attentionCount: 0, workingCount: 0 }] } })
  rightState.tabs = [{ sessionId: 'session-1', tabId: 'tab-live', kind: 'projectsBoard', contentId: 'dsh-page://projectsBoard' }]
  module.apply(ctx)
  const chip = registrations.find((entry) => entry.options && entry.options.name === 'conversation.session.header.utilities')
  mount(chip.component, { sessionId: 'session-1', ctx, fallbackT: chip.options.inject().fallbackT })
  await settle()
  const chipButton = () => find((node) => node.type === 'button' && typeof node.props.className === 'string' && node.props.className.startsWith('dshp-chip'))

  // User just opened Overview via native sidebar (+): React hook state may still say closed, click must close, not open.
  rightState.expanded = true
  rightState.active = { id: 'tab-live', kind: 'projectsBoard' }
  calls.length = 0
  chipButton().props.onClick()
  assert.deepEqual(calls.filter((c) => c.hiddenTab !== undefined), [{ hiddenTab: 'tab-live' }], 'closes live-open Overview immediately without waiting for poll')
  assert.equal(calls.some((c) => c.openedTab !== undefined), false)

  // Native collapse hides dock but keeps activeTabId: clicking chip must expand/open, not call no-op hide().
  rightState.expanded = false
  rightState.active = { id: 'tab-live', kind: 'projectsBoard' }
  calls.length = 0
  chipButton().props.onClick()
  assert.equal(calls.some((c) => c.hiddenTab !== undefined), false, 'does not call hide on an already-collapsed sidebar')
  assert.deepEqual(calls.filter((c) => c.focusedTab !== undefined || c.toggledExpanded !== undefined), [{ focusedTab: 'tab-live' }, { toggledExpanded: true }])
})

test('the board lists flat grouped threads with search and opens thread detail in place', async () => {
  const { React, mount, find } = createReact()
  const { module } = loadClient(React)
  const answers = {
    'projects/detail': {
      project,
      threads: [
        { ...thread, id: 'child-review', label: 'review me', stage: 'attention', reason: 'review', humanAction: '', summary: 'Done' },
        thread,
        { ...thread, id: 'child-work', label: 'faq', stage: 'working', reason: 'running', humanAction: '', summary: 'Drafting', running: true },
        { ...thread, id: 'child-idle', label: 'idle one', stage: 'idle', reason: 'quiet', humanAction: '', running: false },
        { ...thread, id: 'child-end', label: 'done one', stage: 'ended', reason: 'dropped', humanAction: '', running: false },
      ],
      threadError: '',
      memory: [],
      tasks: { available: true, items: [] },
      suggestions: [],
      capacity: { max: 8, active: 2, full: false },
    },
    'projects/message': { messageId: 'm-reply' },
  }
  const { ctx, calls, registrations } = clientContext(answers)
  module.apply(ctx)
  const board = registrations.find((entry) => entry.options && entry.options.name === 'sidebar.right.pane.tab' && entry.component)
  const text = mount(board.component, { sessionId: 'session-1', ctx, fallbackT: board.options.inject().fallbackT })
  await settle()
  assert.equal(calls[0].endpoint, 'projects/detail')
  assert.deepEqual(calls[0].payload, { args: { projectId: 'session-1' } })
  assert.match(text(), /Launch/)
  for (const label of ['Waiting on you', 'Ready for review', 'Working', 'Idle', 'Resolved']) assert.match(text(), new RegExp(label))
  assert.ok(text().indexOf('Waiting on you') < text().indexOf('Ready for review'), 'Waiting on you first')
  assert.ok(text().indexOf('Ready for review') < text().indexOf('Working'), 'Ready for review before Working')
  assert.ok(text().indexOf('Working') < text().indexOf('Idle'), 'Working before Idle')
  assert.ok(text().indexOf('Idle') < text().indexOf('Resolved'), 'Idle before Resolved')
  assert.equal(find((node) => node.props?.className === 'dshp-badge dshp-badge-alert'), undefined, 'no status pills on thread rows')

  // Search filters rows in place.
  find((node) => node.type === 'input' && node.props.className === 'dshp-bsearch-input').props.onChange({ target: { value: 'faq' } })
  await settle()
  assert.match(text(), /faq/)
  assert.equal(text().includes('release page'), false, 'non-matching threads filtered out')
  find((node) => node.type === 'input' && node.props.className === 'dshp-bsearch-input').props.onChange({ target: { value: '' } })
  await settle()

  // Clicking a row opens thread detail inside the panel, not a separate tab.
  find((node) => node.type === 'button' && node.props.className === 'dshp-thread-open').props.onClick()
  await settle()
  assert.equal(calls.some((call) => call.openedResource !== undefined), false, 'no subagentchat tab opened')
  assert.equal(find((node) => node.type === 'input' && node.props.placeholder === 'Reply directly to this thread…') !== undefined, true)
  assert.equal(find((node) => node.type === 'select' && node.props.className === 'dshp-tv-select') !== undefined, true, 'thread switcher dropdown present')

  // Reply directly to the thread from the detail view.
  find((node) => node.type === 'input' && node.props.placeholder === 'Reply directly to this thread…').props.onChange({ target: { value: 'Use option A' } })
  await settle()
  find((node) => node.type === 'button' && node.props.children === 'Send').props.onClick()
  await settle()
  const sent = calls.find((call) => call.endpoint === 'projects/message')
  assert.equal(sent.payload.args.input.text, 'Use option A')
  assert.equal(sent.payload.args.input.childSessionId, 'child-1')

  // Back returns to the list.
  find((node) => node.type === 'button' && node.props['aria-label'] === 'All threads').props.onClick()
  await settle()
  assert.match(text(), /Waiting on you/)
})

test('thread detail embeds the native conversation through SessionProvider and releases references', async () => {
  const { React, mount, find } = createReact()
  const { module } = loadClient(React)
  const retainCalls = []
  let released = 0
  const sessions = {
    retain: (target, options) => {
      const ref = { sessionId: target.childSessionId, release: () => { released += 1 } }
      retainCalls.push({ target, options, ref })
      return ref
    },
  }
  const answers = {
    'projects/detail': {
      project,
      threads: [thread, { ...thread, id: 'child-2', label: 'faq', stage: 'working', reason: 'running', humanAction: '', summary: 'Drafting', running: true }],
      threadError: '', memory: [], tasks: { available: true, items: [] }, suggestions: [], capacity: { max: 8, active: 1, full: false },
    },
  }
  const { ctx, calls, registrations } = clientContext(answers, { sessions })
  module.apply(ctx)
  const board = registrations.find((entry) => entry.options && entry.options.name === 'sidebar.right.pane.tab' && entry.component)
  const providerSessions = []
  function FakeSessionProvider(p) { providerSessions.push(p.session); return p.children }
  const renderedSlots = []
  const fakeRenderSlot = (key) => { renderedSlots.push(key); return { type: 'div', props: { className: 'fake-native-chat' }, children: [key] } }
  const text = mount(board.component, {
    sessionId: 'session-1', ctx, fallbackT: board.options.inject().fallbackT,
    SessionProvider: FakeSessionProvider, renderSlot: fakeRenderSlot,
  })
  await settle()
  find((node) => node.type === 'button' && node.props.className === 'dshp-thread-open').props.onClick()
  await settle()
  assert.equal(retainCalls.length, 1)
  assert.deepEqual(retainCalls[0].target, { parentSessionId: 'session-1', childSessionId: 'child-1', mode: 'continuable' })
  assert.deepEqual(retainCalls[0].options.facets, { conversation: true })
  assert.equal(providerSessions.at(-1), retainCalls[0].ref, 'SessionProvider wraps the slot with the thread reference')
  assert.equal(renderedSlots.includes('dsh-projects.thread.conversation'), true, 'native thread conversation slot rendered')
  assert.match(text(), /dsh-projects\.thread\.conversation/)
  assert.equal(calls.some((call) => call.openedResource !== undefined), false)

  // Switching threads through the dropdown releases the previous reference.
  find((node) => node.type === 'select' && node.props.className === 'dshp-tv-select').props.onChange({ target: { value: 'child-2' } })
  await settle()
  assert.equal(retainCalls.length, 2)
  assert.equal(released, 1, 'first thread reference released on switch')
  assert.equal(providerSessions.at(-1), retainCalls[1].ref)

  // Back to list releases the second reference.
  find((node) => node.type === 'button' && node.props['aria-label'] === 'All threads').props.onClick()
  await settle()
  assert.equal(released, 2, 'reference released on back to list')
})

test('overview navigation params from the dock open that thread in place when revision changes', async () => {
  const { React, mount, find } = createReact()
  const { module } = loadClient(React)
  const retainCalls = []
  const sessions = {
    retain: (target) => {
      const ref = { sessionId: target.childSessionId, release() {} }
      retainCalls.push(target)
      return ref
    },
  }
  const answers = {
    'projects/detail': {
      project,
      threads: [thread, { ...thread, id: 'child-2', label: 'faq', stage: 'working', reason: 'running', humanAction: '', summary: 'Drafting', running: true }],
      threadError: '', memory: [], tasks: { available: true, items: [] }, suggestions: [], capacity: { max: 8, active: 2, full: false },
    },
  }
  const { ctx, registrations } = clientContext(answers, { sessions })
  module.apply(ctx)
  const board = registrations.find((entry) => entry.options && entry.options.name === 'sidebar.right.pane.tab' && entry.component)
  const nav = { revision: 0, params: undefined }
  const useTabInfo = () => ({ tab: { navigation: nav } })
  const props = {
    sessionId: 'session-1', ctx, fallbackT: board.options.inject().fallbackT,
    useTabInfo, renderSlot: () => h0(), SessionProvider: (p) => p.children,
  }
  function h0() { return null }
  const text = mount(board.component, props)
  await settle()
  assert.equal(nav.revision, 0)
  assert.equal(retainCalls.length, 0, 'stays on list until navigation arrives')

  nav.revision = 1
  nav.params = { threadId: 'child-2' }
  mount(board.component, props)
  await settle()
  assert.equal(retainCalls.length, 1)
  assert.equal(retainCalls[0].childSessionId, 'child-2')
  assert.equal(find((node) => node.type === 'select' && node.props.className === 'dshp-tv-select' && node.props.value === 'child-2') !== undefined, true)
})

test('overview view=list navigation from the dock returns from detail to list and clears search', async () => {
  const { React, mount, find } = createReact()
  const { module } = loadClient(React)
  const answers = {
    'projects/detail': {
      project,
      threads: [thread, { ...thread, id: 'child-2', label: 'faq', stage: 'working', reason: 'running', humanAction: '', summary: 'Drafting', running: true }],
      threadError: '', memory: [], tasks: { available: true, items: [] }, suggestions: [], capacity: { max: 8, active: 2, full: false },
    },
  }
  const { ctx, registrations } = clientContext(answers)
  module.apply(ctx)
  const board = registrations.find((entry) => entry.options && entry.options.name === 'sidebar.right.pane.tab' && entry.component)
  const nav = { revision: 1, params: { threadId: 'child-1' } }
  const text = mount(board.component, { sessionId: 'session-1', ctx, fallbackT: board.options.inject().fallbackT, useTabInfo: () => ({ tab: { navigation: nav } }) })
  await settle()
  assert.equal(find((node) => node.type === 'select' && node.props.className === 'dshp-tv-select') !== undefined, true)

  nav.revision = 2
  nav.params = { view: 'list' }
  mount(board.component, { sessionId: 'session-1', ctx, fallbackT: board.options.inject().fallbackT, useTabInfo: () => ({ tab: { navigation: nav } }) })
  await settle()
  assert.equal(find((node) => node.type === 'select' && node.props.className === 'dshp-tv-select') === undefined, true, 'returned to flat list')
  assert.match(text(), /release page/)
})

test('thread detail header stop confirms before interrupt and shows errors alongside embedded chat', async () => {
  const { React, mount, find } = createReact()
  const { module } = loadClient(React)
  const sessions = { retain: (target) => ({ sessionId: target.childSessionId, release() {} }) }
  let failInterrupt = true
  const answers = {
    'projects/detail': { project, threads: [thread], threadError: '', memory: [], tasks: { available: true, items: [] }, suggestions: [], capacity: { max: 8, active: 1, full: false } },
    'projects/interrupt': () => {
      if (failInterrupt) throw new Error('interrupt boom')
      return { stopped: true }
    },
  }
  const { ctx, calls, registrations } = clientContext(answers, { sessions })
  module.apply(ctx)
  const board = registrations.find((entry) => entry.options && entry.options.name === 'sidebar.right.pane.tab' && entry.component)
  const text = mount(board.component, {
    sessionId: 'session-1', ctx, fallbackT: board.options.inject().fallbackT,
    SessionProvider: (p) => p.children, renderSlot: () => ({ type: 'div', props: { className: 'fake-native-chat' }, children: [] }),
  })
  await settle()
  find((node) => node.type === 'button' && node.props.className === 'dshp-thread-open').props.onClick()
  await settle()

  find((node) => node.type === 'button' && node.props['aria-label'] === 'Stop').props.onClick()
  await settle()
  assert.equal(calls.some((c) => c.endpoint === 'projects/interrupt'), false, 'first click only arms confirmation')
  find((node) => node.type === 'button' && node.props['aria-label'] === 'Confirm stop').props.onClick()
  await settle()
  assert.equal(calls.filter((c) => c.endpoint === 'projects/interrupt').length, 1)
  assert.match(text(), /interrupt boom/, 'error visible in embedded mode')
  assert.equal(find((node) => node.props?.role === 'alert') !== undefined, true)

  // Row open-in-separate-tab handles synchronous openResource throw gracefully.
  failInterrupt = false
  find((node) => node.type === 'button' && node.props['aria-label'] === 'All threads').props.onClick()
  await settle()
  ctx.get('sidebarRight').openResource = () => { throw new Error('no surface') }
  find((node) => node.type === 'button' && node.props['aria-label'] === 'Open in separate tab').props.onClick()
  await settle()
  assert.match(text(), /sidebarRight service unavailable/)
})

test('panel rows and detail header expose accept/resolve/reopen controls wired to projects/resolveThread', async () => {
  const { React, mount, find } = createReact()
  const { module } = loadClient(React)
  let detailState = {
    project,
    threads: [
      { ...thread, id: 'child-rev', label: 'pr-42-verify', stage: 'attention', reason: 'review', state: 'ready', humanAction: '', summary: 'Ready to ship', running: false },
      { ...thread, id: 'child-done', label: 'already shipped', stage: 'ended', reason: 'resolved', state: 'ready', humanAction: '', summary: 'Done', running: false, resolved: true, resolutionNote: 'PR !42 merged' },
    ],
    threadError: '', memory: [], tasks: { available: true, items: [] }, suggestions: [], capacity: { max: 8, active: 0, full: false },
  }
  const answers = {
    'projects/detail': () => detailState,
    'projects/resolveThread': (args) => {
      const { childSessionId, resolved } = args.input
      detailState = {
        ...detailState,
        threads: detailState.threads.map((item) => item.id === childSessionId
          ? { ...item, stage: resolved ? 'ended' : 'attention', reason: resolved ? 'resolved' : 'review', resolved }
          : item),
      }
      return { childSessionId, resolved, stage: resolved ? 'ended' : 'attention', reason: resolved ? 'resolved' : 'review' }
    },
  }
  const { ctx, calls, registrations } = clientContext(answers)
  module.apply(ctx)
  const board = registrations.find((entry) => entry.options && entry.options.name === 'sidebar.right.pane.tab' && entry.component)
  const text = mount(board.component, { sessionId: 'session-1', ctx, fallbackT: board.options.inject().fallbackT })
  await settle()

  assert.match(text(), /Resolved/)
  assert.match(text(), /already shipped/)
  assert.equal(find((node) => node.props?.['aria-label'] === 'Accept review') !== undefined, true, 'review row shows accept icon button')
  assert.equal(find((node) => node.props?.['aria-label'] === 'Reopen thread') !== undefined, true, 'resolved row shows reopen icon button')

  // Row accept does not open detail or propagate to row click.
  let stopped = false
  find((node) => node.props?.['aria-label'] === 'Accept review').props.onClick({ stopPropagation() { stopped = true } })
  await settle()
  assert.equal(stopped, true)
  const resolveCalls = calls.filter((call) => call.endpoint === 'projects/resolveThread')
  assert.equal(resolveCalls.length, 1)
  assert.deepEqual(resolveCalls[0].payload.args.input, { projectId: 'session-1', childSessionId: 'child-rev', resolved: true })
  assert.equal(find((node) => node.type === 'select' && node.props.className === 'dshp-tv-select') === undefined, true, 'row action does not open detail view')
  // Resolved row now shows Resolved status and dropdown offers status suffix on resolved items.
  assert.match(text(), /Resolved/)

  // Open the now-resolved child-rev row into detail, reopen from header, then accept from header.
  find((node) => node.type === 'button' && node.props.className === 'dshp-thread-open').props.onClick()
  await settle()
  assert.equal(find((node) => node.type === 'button' && node.props['aria-label'] === 'Reopen thread') !== undefined, true, 'resolved thread detail header offers reopen')
  find((node) => node.type === 'button' && node.props['aria-label'] === 'Reopen thread').props.onClick()
  await settle()
  assert.equal(find((node) => node.type === 'button' && node.props['aria-label'] === 'Accept review') !== undefined, true, 'detail header has accept button after reopen')
  find((node) => node.type === 'button' && node.props['aria-label'] === 'Accept review').props.onClick()
  await settle()
  const lastResolve = calls.filter((call) => call.endpoint === 'projects/resolveThread').at(-1)
  assert.deepEqual(lastResolve.payload.args.input, { projectId: 'session-1', childSessionId: 'child-rev', resolved: true })

  // Reopen from list row calls resolveThread with resolved: false.
  find((node) => node.type === 'button' && node.props['aria-label'] === 'All threads').props.onClick()
  await settle()
  find((node) => node.props?.['aria-label'] === 'Reopen thread').props.onClick({ stopPropagation() {} })
  await settle()
  assert.deepEqual(calls.filter((call) => call.endpoint === 'projects/resolveThread').at(-1).payload.args.input, { projectId: 'session-1', childSessionId: 'child-rev', resolved: false })
})

test('rows and the detail header rename threads inline with Enter and cancel on Escape', async () => {
  const { React, mount, find } = createReact()
  const { module } = loadClient(React)
  const answers = {
    'projects/detail': {
      project,
      threads: [{ ...thread, id: 'child-42', label: '本地验证 PR #42（acme/web）', name: 'pr-42-verify', stage: 'attention', reason: 'review', state: 'ready', humanAction: '', summary: '', running: false }],
      threadError: '', memory: [], tasks: { available: true, items: [] }, suggestions: [], capacity: { max: 8, active: 0, full: false },
    },
    'projects/renameThread': (args) => ({ childSessionId: args.input.childSessionId, title: args.input.title }),
  }
  const { ctx, calls, registrations } = clientContext(answers)
  module.apply(ctx)
  const board = registrations.find((entry) => entry.options && entry.options.name === 'sidebar.right.pane.tab' && entry.component)
  const text = mount(board.component, { sessionId: 'session-1', ctx, fallbackT: board.options.inject().fallbackT })
  await settle()

  // Row rename: click pencil -> input -> Escape cancels without RPC.
  find((node) => node.type === 'button' && node.props?.['aria-label'] === 'Rename thread').props.onClick({ stopPropagation() {} })
  await settle()
  let input = find((node) => node.type === 'input' && node.props.className === 'dshp-input dshp-row-rename')
  assert.equal(input !== undefined, true, 'row rename input appears')
  assert.equal(input.props.value, '本地验证 PR #42（acme/web）')
  input.props.onChange({ target: { value: 'Discarded' } })
  await settle()
  find((node) => node.type === 'input' && node.props.className === 'dshp-input dshp-row-rename').props.onKeyDown({ key: 'Escape' })
  await settle()
  assert.equal(calls.some((c) => c.endpoint === 'projects/renameThread'), false, 'Escape cancels without RPC')
  assert.equal(find((node) => node.type === 'input' && node.props.className === 'dshp-input dshp-row-rename') === undefined, true)

  // Row rename: Enter sends projects/renameThread with the trimmed title.
  find((node) => node.type === 'button' && node.props?.['aria-label'] === 'Rename thread').props.onClick({ stopPropagation() {} })
  await settle()
  find((node) => node.type === 'input' && node.props.className === 'dshp-input dshp-row-rename').props.onChange({ target: { value: '  resume 不回放历史的本地验证  ' } })
  await settle()
  find((node) => node.type === 'input' && node.props.className === 'dshp-input dshp-row-rename').props.onKeyDown({ key: 'Enter', isComposing: false })
  await settle()
  const rowCall = calls.filter((c) => c.endpoint === 'projects/renameThread').at(-1)
  assert.deepEqual(rowCall.payload.args.input, { projectId: 'session-1', childSessionId: 'child-42', title: 'resume 不回放历史的本地验证' })

  // Detail header rename: open thread, click header pencil, edit, Enter.
  find((node) => node.type === 'button' && node.props.className === 'dshp-thread-open').props.onClick()
  await settle()
  find((node) => node.type === 'button' && node.props?.['aria-label'] === 'Rename thread').props.onClick()
  await settle()
  const headerInput = find((node) => node.type === 'input' && node.props.className === 'dshp-tv-rename')
  assert.equal(headerInput !== undefined, true, 'detail header rename input appears')
  headerInput.props.onChange({ target: { value: '排查权限与删除方式' } })
  await settle()
  find((node) => node.type === 'input' && node.props.className === 'dshp-tv-rename').props.onKeyDown({ key: 'Enter', isNativeEvent: false, isComposing: false })
  await settle()
  const headerCall = calls.filter((c) => c.endpoint === 'projects/renameThread').at(-1)
  assert.deepEqual(headerCall.payload.args.input, { projectId: 'session-1', childSessionId: 'child-42', title: '排查权限与删除方式' })
})

test('a dropped thread shows Dropped status and no resolve or reopen action', async () => {
  const { React, mount, find } = createReact()
  const { module } = loadClient(React)
  const answers = {
    'projects/detail': {
      project,
      threads: [{ ...thread, id: 'child-drop', label: 'abandoned task', stage: 'ended', reason: 'dropped', state: 'dropped', resolved: false, running: false }],
      threadError: '', memory: [], tasks: { available: true, items: [] }, suggestions: [], capacity: { max: 8, active: 0, full: false },
    },
  }
  const { ctx, registrations } = clientContext(answers)
  module.apply(ctx)
  const board = registrations.find((entry) => entry.options && entry.options.name === 'sidebar.right.pane.tab' && entry.component)
  const text = mount(board.component, { sessionId: 'session-1', ctx, fallbackT: board.options.inject().fallbackT })
  await settle()
  assert.match(text(), /Resolved/)
  assert.match(text(), /Dropped/)
  assert.equal(find((node) => node.type === 'button' && node.props?.['aria-label'] === 'Reopen thread') === undefined, true)
  assert.equal(find((node) => node.type === 'button' && node.props?.['aria-label'] === 'Accept review') === undefined, true)
  assert.equal(find((node) => node.type === 'button' && node.props?.['aria-label'] === 'Mark resolved') === undefined, true)
})

test('an empty board shows a Claude-style welcome with icon, guidance and suggested threads', async () => {
  const { React, mount, find } = createReact()
  const { module } = loadClient(React)
  const answers = {
    'projects/detail': {
      project, threads: [], threadError: '', memory: [], tasks: { available: true, items: [] },
      suggestions: [{ id: 's1', title: 'Draft launch plan', why: 'Start from a clear outline', estimate: '' }],
      capacity: { max: 8, active: 0, full: false },
    },
  }
  const { ctx, registrations } = clientContext(answers)
  module.apply(ctx)
  const board = registrations.find((entry) => entry.options && entry.options.name === 'sidebar.right.pane.tab' && entry.component)
  const text = mount(board.component, { sessionId: 'session-1', ctx, fallbackT: board.options.inject().fallbackT })
  await settle()
  assert.match(text(), /Welcome/)
  assert.match(text(), /Tell the coordinator what to work on/)
  assert.match(text(), /Draft launch plan/)
  assert.equal(find((node) => node.props?.className === 'dshp-welcome-icon') !== undefined, true, 'empty-state icon present')
})

test('the board explains itself in a session that is not a project', async () => {
  const { React, mount, find } = createReact()
  const { module } = loadClient(React)
  const { ctx, registrations } = clientContext({ 'projects/detail': () => { throw new Error('unknown project session-9') } })
  module.apply(ctx)
  const board = registrations.find((entry) => entry.options && entry.options.name === 'sidebar.right.pane.tab')
  const text = mount(board.component, { sessionId: 'session-9', ctx, fallbackT: board.options.inject().fallbackT })
  await settle()
  assert.match(text(), /not a project coordinator/)
  find((node) => node.type === 'button' && node.props.children === 'Open the project list').props.onClick()
})

test('the dock shows active project threads above the composer and opens them in Overview', async () => {
  const { React, mount, find } = createReact()
  const { module } = loadClient(React)
  const answers = {
    'projects/detail': {
      project,
      threads: [thread, { ...thread, id: 'child-2', label: 'faq', stage: 'working', reason: 'running', humanAction: '', summary: 'Drafting', running: true }],
      threadError: '',
      memory: [],
      tasks: { available: true, items: [] },
      suggestions: [],
      capacity: { max: 8, active: 2, full: false },
    },
  }
  const { ctx, calls, registrations } = clientContext(answers)
  module.apply(ctx)
  const dock = registrations.find((entry) => entry.options && entry.options.name === 'conversation.input.dock')
  const text = mount(dock.component, { sessionId: 'session-1', ctx, fallbackT: dock.options.inject().fallbackT })
  await settle()
  assert.match(text(), /Launch/)
  assert.match(text(), /release page/)
  assert.match(text(), /need you/)
  assert.match(text(), /Working/)
  // needs-you first
  assert.ok(text().indexOf('release page') < text().indexOf('faq'))
  find((node) => node.type === 'button' && typeof node.props.className === 'string' && node.props.className.startsWith('dshp-strip-line')).props.onClick()
  assert.deepEqual(calls.at(-1), { openedTab: 'projectsBoard', options: { params: { threadId: 'child-1' } } })
})

test('the dock shows at most four threads and folds the rest', async () => {
  const { React, mount } = createReact()
  const { module } = loadClient(React)
  const many = [1, 2, 3, 4, 5].map((n) => ({ ...thread, id: 'child-' + n, label: 'thread ' + n, stage: 'working', reason: 'running', humanAction: '', running: true }))
  const answers = {
    'projects/detail': { project, threads: many, threadError: '', memory: [], tasks: { available: true, items: [] }, suggestions: [], capacity: { max: 8, active: 5, full: false } },
  }
  const { ctx, registrations } = clientContext(answers)
  module.apply(ctx)
  const dock = registrations.find((entry) => entry.options && entry.options.name === 'conversation.input.dock')
  const text = mount(dock.component, { sessionId: 'session-1', ctx, fallbackT: dock.options.inject().fallbackT })
  await settle()
  assert.match(text(), /thread 1/)
  assert.match(text(), /thread 4/)
  assert.equal(text().includes('thread 5'), false, 'the fifth thread is folded away')
  assert.match(text(), /1 more/)
})

test('the dock does not render at all when nothing is running, waiting or suggested', async () => {
  const { React, mount } = createReact()
  const { module } = loadClient(React)
  const quiet = [
    { ...thread, id: 'child-9', label: 'idle thread', stage: 'idle', reason: 'quiet', humanAction: '', running: false },
    { ...thread, id: 'child-10', label: 'done thread', stage: 'ended', reason: 'dropped', humanAction: '', running: false },
  ]
  const answers = {
    'projects/detail': { project, threads: quiet, threadError: '', memory: [], tasks: { available: true, items: [] }, suggestions: [], capacity: { max: 8, active: 0, full: false } },
  }
  const { ctx, registrations } = clientContext(answers)
  module.apply(ctx)
  const dock = registrations.find((entry) => entry.options && entry.options.name === 'conversation.input.dock')
  const text = mount(dock.component, { sessionId: 'session-1', ctx, fallbackT: dock.options.inject().fallbackT })
  await settle()
  assert.equal(text(), '', 'idle project renders no dock above the composer')
})

test('the dock never renders inside an embedded subagent conversation', async () => {
  const { React, mount } = createReact()
  const { module } = loadClient(React)
  const answers = { 'projects/detail': { project, threads: [thread], threadError: '', memory: [], tasks: { available: true, items: [] }, suggestions: [] } }
  const { ctx, calls, registrations } = clientContext(answers)
  module.apply(ctx)
  const dock = registrations.find((entry) => entry.options && entry.options.name === 'conversation.input.dock')
  const text = mount(dock.component, {
    sessionId: 'child-1', ctx, fallbackT: dock.options.inject().fallbackT,
    useSession: (select) => select({ subagent: { address: { mode: 'continuable' } } }),
  })
  await settle()
  assert.equal(text(), '')
  assert.equal(calls.some((call) => call.endpoint === 'projects/detail'), false, 'no polling for child session dock')
})

test('the dock is empty in a session that is not a project', async () => {
  const { React, mount } = createReact()
  const { module } = loadClient(React)
  const { ctx, registrations } = clientContext({ 'projects/detail': () => { throw new Error('unknown project session-9') } })
  module.apply(ctx)
  const dock = registrations.find((entry) => entry.options && entry.options.name === 'conversation.input.dock')
  const text = mount(dock.component, { sessionId: 'session-9', ctx, fallbackT: dock.options.inject().fallbackT })
  await settle()
  assert.equal(text(), '')
})

test('a suggestion card starts threads one by one or all at once', async () => {
  const { React, mount, find } = createReact()
  const { module } = loadClient(React)
  const suggestions = [{ id: 's1', title: 'Establish a baseline', why: 'No edit can be checked without one.' }, { id: 's2', title: 'Fill the fixture gap', why: 'Triage degrades without it.' }]
  const answers = {
    'projects/detail': { project, threads: [], threadError: '', memory: [], tasks: { available: true, items: [] }, suggestions, capacity: { max: 8, active: 0, full: false } },
    'projects/startThread': { childSessionId: 'child-new', name: 'x' },
    'projects/dismissSuggestion': { remaining: 1 },
  }
  const { ctx, calls, registrations } = clientContext(answers)
  module.apply(ctx)
  const dock = registrations.find((entry) => entry.options && entry.options.name === 'conversation.input.dock')
  const text = mount(dock.component, { sessionId: 'session-1', ctx, fallbackT: dock.options.inject().fallbackT })
  await settle()
  assert.match(text(), /Threads I could pick up/)
  assert.match(text(), /Establish a baseline/)
  assert.match(text(), /Start all/)
  find((node) => node.type === 'button' && node.props.children === 'Start').props.onClick()
  await settle()
  const started = calls.find((call) => call.endpoint === 'projects/startThread')
  assert.equal(started.payload.args.input.projectId, 'session-1')
  assert.equal(started.payload.args.input.title, 'Establish a baseline')
  assert.match(started.payload.args.input.prompt, /project_report/)
  assert.equal(calls.filter((call) => call.endpoint === 'projects/dismissSuggestion').length, 1)
})

test('the board shows the project record with dated decisions and results', async () => {
  const { React, mount, find } = createReact()
  const { module } = loadClient(React)
  const answers = {
    'projects/detail': {
      project,
      threads: [{ ...thread, state: 'ready', summary: 'Page shipped' }],
      threadError: '',
      memory: [
        { id: 'm1', kind: 'decision', text: 'Launch moved to Friday', source: 'coordinator', at: '2026-12-04T00:00:00.000Z' },
        { id: 'm2', kind: 'finding', text: 'FAQ needs three languages', source: 'page', at: '2026-12-04T01:00:00.000Z' },
      ],
      tasks: { available: true, items: [] },
      suggestions: [],
      capacity: { max: 8, active: 0, full: false },
    },
  }
  const { ctx, registrations } = clientContext(answers)
  module.apply(ctx)
  const board = registrations.find((entry) => entry.options && entry.options.name === 'sidebar.right.pane.tab')
  const text = mount(board.component, { sessionId: 'session-1', ctx, fallbackT: board.options.inject().fallbackT })
  await settle()
  find((node) => node.type === 'button' && node.props.role === 'tab' && node.props['aria-selected'] === false).props.onClick()
  await settle()
  assert.match(text(), /Project record/)
  assert.equal(text().includes('none yet'), false, 'empty layers stay out of the record')
  assert.match(text(), /Launch moved to Friday/)
  assert.match(text(), /FAQ needs three languages/)
  assert.match(text(), /Page shipped/)
  assert.match(text(), /Be brief\./)
})

test('a failed project read is visible in the chip instead of looking like no project', async () => {
  const { React, mount } = createReact()
  const { module } = loadClient(React)
  const { ctx, registrations } = clientContext({})   // no answers: every endpoint fails
  module.apply(ctx)
  const chip = registrations.find((entry) => entry.options && entry.options.name === 'conversation.session.header.utilities')
  const text = mount(chip.component, { sessionId: 'session-1', ctx, fallbackT: chip.options.inject().fallbackT })
  await settle()
  assert.match(text(), /gateway\/invocation-unavailable/, 'the chip names the failure')
  assert.match(text(), /Project data failed to load/)
})

test('a failing endpoint shows an error instead of crashing', async () => {
  const { React, mount } = createReact()
  const { module } = loadClient(React)
  const { ctx, registrations } = clientContext({})
  module.apply(ctx)
  const main = registrations.find((entry) => entry.options && entry.options.name === 'main')
  const text = mount(main.component, { ctx, fallbackT: main.options.inject().fallbackT })
  await settle()
  assert.match(text(), /gateway\/invocation-unavailable/)
})
