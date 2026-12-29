/**
 * Projects — Client half.
 *
 * Registers the sidebar entry and the main panel that lists projects, creates
 * one, and shows a project's threads, shared tasks and memory. The panel is
 * plain `React.createElement`; it talks to the Host half through the `/api`
 * logical channel (`projects/<method>`) and polls, because a third-party
 * bundle cannot forward its own Host events to the browser.
 */
window.__ModuleLoader__.load({
  id: 'dsh-claude-projects',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const NS = 'dshProjects'
    const PANEL_ID = 'projects'
    const STYLE_ID = 'dsh-projects-style'
    const ROUTE_KEY = 'dsh-projects/route'

    const zh = {
      panel: '项目',
      'list.title': '项目',
      'list.sub': '一个协调者对话，加上若干条并行线程。你只跟协调者说话，它把工作拆给线程。',
      'list.search': '搜索项目',
      'list.filter.all': '全部',
      'list.filter.active': '进行中',
      'list.filter.archived': '已归档',
      'list.total': '共 {count} 个项目',
      'kpi.activeProjects': '进行中项目',
      'kpi.runningThreads': '运行中线程',
      'kpi.needsYou': '待你确认',
      'kpi.capacity': '并发槽位',
      'kpi.totalThreads': '总线程',
      'detail.allClear': '当前没有需要你确认的事项',
      'action.cancel': '取消',
      'action.confirmStop': '确认停止',
      'action.send': '发送',
      'action.editTitle': '重命名项目',
      'reply.ph': '直接回复该线程…',
      'section.otherThreads': '其他线程',
      'archive.addMemory': '快速记一条…',
      'archive.editRules': '编辑项目规则',
      'thread.new': '新建线程',
      'thread.new.sub': '独立上下文，自动继承项目规则与已沉淀记忆',
      'thread.new.title': '线程主题',
      'thread.new.title.ph': '例如：起草 FAQ / 排查登录超时（不要写 PR/issue 编号）',
      'thread.new.prompt': '任务或问题',
      'thread.new.prompt.ph': '描述这条线程要专注完成的事…',
      'thread.new.submit': '启动线程',
      'context.assetSummary': '新线程自动继承：{decisions} 条决策 · {notes} 条记忆{rules}',
      'context.withRules': ' · 项目规则',
      'field.goal': '项目目标（可选）',
      'field.goal.ph': '例如：降低结账接口 p75 延迟，或下线 v1 接口',
      'board.needsDecision': '等你处理',
      'board.readyReview': '待你验收',
      'action.settings': '项目详情与设置',
      'action.review': '去验收',
      'list.updated': '更新于 {when}',
      'list.updated.now': '刚刚',
      'list.updated.minutes': '{count} 分钟前',
      'list.updated.hours': '{count} 小时前',
      'list.updated.days': '{count} 天前',
      'list.updated.weeks': '{count} 周前',
      'list.menu': '更多操作',
      'form.hint': '绑定后，目录下的项目规则文件会自动生效',
      'form.createHint': '创建后会生成一个协调者对话',
      'form.after': '之后可以随时修改',
      'field.title.ph': '例如：发布助手',
      'field.directory.ph': '~/workspace/my-project',
      'field.instructions.ph': '发给每个新线程的固定说明',
      'list.new': '新建项目',
      'field.title': '标题',
      'field.directory': '目录（可选）',
      'field.instructions': '项目规则（可选）',
      'field.memory': '记一条',
      'action.create': '创建',
      'action.createProject': '创建项目',
      'action.browse': '浏览…',
      'action.open': '打开',
      'action.openCoordinator': '打开协调者对话',
      'action.openThread': '打开线程',
      'action.retry': '继续',
      'action.stop': '停止',
      'action.accept': '验收通过',
      'action.resolve': '标记已解决',
      'action.reopen': '重新打开',
      'action.rename': '重命名',
      'thread.rename.ph': '线程标题（说清具体做什么）',
      'confirm.stop': '停止这个线程当前的运行？它的对话和待处理输入会保留。',
      'retry.text': '请继续：上一次没有完成。先用 project_report 上报当前状态，再接着做。',
      'thread.task': '任务',
      'thread.elapsed': '已运行',
      'mark.title': '项目协调者',
      'chip.title': '打开项目面板',
      'chip.error': '项目数据读取失败：{message}',
      'board.title': '项目',
      'board.empty': '这个会话不是项目协调者。到侧边栏「项目」里打开一个项目，或新建一个。',
      'board.openPanel': '打开项目列表',
      'board.coordinator': '协调者',
      'board.threads': '线程',
      'dock.title': '项目线程',
      'dock.needsYou': '{count} 个需要你',
      'dock.working': '{count} 个进行中',
      'dock.open': '全部线程',
      'dock.more': '还有 {count} 个线程',
      'dock.noThreads': '暂无线程',
      'dock.allIdle': '待命',
      'suggest.title': '可以开工的线程',
      'suggest.start': '开始',
      'suggest.startAll': '开始 {count} 个线程',
      'suggest.dismiss': '忽略',
      'suggest.after': '开始后线程会并行运行，随时可以把新任务派给它',
      'suggest.starting': '启动中…',
      'archive.title': '项目档案',
      'archive.memory': '记忆',
      'archive.decisions': '决策',
      'archive.results': '结果',
      'archive.instructions': '指令',
      'archive.empty': '还没有',
      'status.working': '运行中',
      'status.done': '已解决',
      'status.dropped': '已放弃',
      'status.needsYou': '需要确认',
      'status.idle': '待命',
      'status.answer': '待回答',
      'status.review': '待验收',
      'status.blocked': '受阻',
      'status.failed': '失败',
      'chip.threads': '{count} 线程',
      'thread.noReport': '暂无进展摘要',
      'thread.noReport.tip': '这条线程从没调用 project_report，所以协调者和面板都不知道它在做什么',
      'thread.open': '进入对话',
      'thread.openTip': '在右栏打开这个线程的对话',
      'thread.retryTip': '发一条消息：让线程先上报状态，再接着做',
      'thread.stopTip': '停止线程当前的运行',
      'board.allClear': '没有需要你处理的事',
      'board.working': '运行中',
      'board.other': '其他',
      'board.openList': '全部项目',
      'board.allClear': '没有需要你处理的事',
      'board.idle': '待命',
      'board.answer': '去回答',
      'board.footer': '点任意线程可在侧边打开对话',
      'board.record': '项目档案',
      'board.suggest': '建议线程',
      'board.startAll': '全部开始',
      'board.noThreads': '还没有线程。在协调者对话里描述要做的事。',
      'board.idleHint': '在左侧对话里告诉协调者要做什么，它会拆解成并行线程推进，进度和结果都会出现在这里。',
      'archive.more': '展开全部 {count} 条',
      'archive.less': '收起',
      'action.back': '全部项目',
      'action.archive': '归档',
      'action.unarchive': '取消归档',
      'action.save': '保存',
      'action.add': '添加',
      'action.delete': '删除',
      'action.retry': '继续',
      'section.needsYou': '需要你处理',
      'board.needsYou': '需要你确认',
      'board.done': '已解决',
      'section.threads': '子线程',
      'tab.threads': '子线程',
      'tab.context': '项目档案',
      'section.tasks': '共享任务',
      'section.memory': '项目记忆',
      'section.rules': '项目规则',
      'section.archived': '已归档',
      'empty.projects': '还没有项目。',
      'empty.threads': '还没有线程。在协调者对话里描述要做的事。',
      'empty.needsYou': '没有需要你处理的事。',
      'empty.tasks': '没有共享任务。',
      'empty.memory': '还没有记忆。',
      'stage.attention': '需要你',
      'stage.working': '进行中',
      'stage.idle': '空闲',
      'stage.ended': '已结束',
      'reason.failed': '失败',
      'reason.answer': '待回答',
      'reason.review': '待审阅',
      'reason.blocked': '受阻',
      'reason.running': '运行中',
      'reason.waiting': '等待中',
      'reason.reported': '已上报',
      'reason.quiet': '无上报',
      'reason.corrupt': '不可用',
      'reason.unsupported': '不支持',
      'reason.unavailable': '不可用',
      'capacity.full': '线程已满（{active}/{max}）。有线程结束后才能再开新线程。',
      'threads.error': '线程列表不可用：{error}',
      'tasks.unavailable': '协调者对话打开后才能读取共享任务板；当前会话的预设若不含团队任务工具，这一栏会一直是空的。',
      'memory.decision': '决定',
      'memory.convention': '约定',
      'memory.finding': '发现',
      'count.threads': '{count} 个线程',
      'count.attention': '{count} 个需要你',
      'count.working': '{count} 个进行中',
      loading: '加载中…',
      'error.prefix': '错误：{message}',
      untitled: '未命名线程',
      'mode.one-shot': '一次性',
      'mode.external': '外部',
      'mode.continuable': '可继续',
      'mode.unknown': '未知',
      'task.status.pending': '待处理',
      'task.status.in_progress': '进行中',
      'task.status.completed': '已完成',
      'task.status.deleted': '已删除',
      'chip.toggleTip': '显示或隐藏项目概览面板',
      'board.searchThreads': '搜索线程…',
      'board.noMatch': '没有匹配的线程',
      'thread.missing': '未找到该线程，可能已被移除',
      'board.welcomeTitle': '欢迎',
      'thread.back': '全部线程',
      'thread.openInTab': '在独立标签页打开',
      'thread.switch': '切换线程',
      saved: '已保存',
    }

    const en = {
      panel: 'Projects',
      'list.title': 'Projects',
      'list.sub': 'One coordinator conversation plus parallel threads. You talk to the coordinator; it hands the work to threads.',
      'list.search': 'Search projects',
      'list.filter.all': 'All',
      'list.filter.active': 'Active',
      'list.filter.archived': 'Archived',
      'list.total': '{count} projects',
      'kpi.activeProjects': 'Active projects',
      'kpi.runningThreads': 'Running threads',
      'kpi.needsYou': 'Needs you',
      'kpi.capacity': 'Capacity',
      'kpi.totalThreads': 'Total threads',
      'detail.allClear': 'Nothing needs your attention right now',
      'action.cancel': 'Cancel',
      'action.confirmStop': 'Confirm stop',
      'action.send': 'Send',
      'action.editTitle': 'Rename project',
      'reply.ph': 'Reply directly to this thread…',
      'section.otherThreads': 'Other threads',
      'archive.addMemory': 'Quick memory note…',
      'archive.editRules': 'Edit rules',
      'thread.new': 'New thread',
      'thread.new.sub': 'Clean context that automatically inherits project rules & memory',
      'thread.new.title': 'Thread title',
      'thread.new.title.ph': 'e.g. Draft FAQ / Debug login timeout (no PR or issue numbers)',
      'thread.new.prompt': 'Task or question',
      'thread.new.prompt.ph': 'Describe what this thread should focus on…',
      'thread.new.submit': 'Start thread',
      'context.assetSummary': 'Auto-injected into new threads: {decisions} decisions · {notes} notes{rules}',
      'context.withRules': ' · project rules',
      'field.goal': 'Project goal (optional)',
      'field.goal.ph': 'e.g. Reduce checkout p75 latency, or retire v1 API',
      'board.needsDecision': 'Waiting on you',
      'board.readyReview': 'Ready for review',
      'action.settings': 'Project details',
      'action.review': 'Review',
      'list.updated': 'updated {when}',
      'list.updated.now': 'just now',
      'list.updated.minutes': '{count} min ago',
      'list.updated.hours': '{count} h ago',
      'list.updated.days': '{count} days ago',
      'list.updated.weeks': '{count} weeks ago',
      'list.menu': 'More actions',
      'form.hint': 'Once bound, the project rules file in that directory applies automatically',
      'form.createHint': 'Creating it opens a coordinator conversation',
      'form.after': 'You can change all of this later',
      'field.title.ph': 'e.g. Release helper',
      'field.directory.ph': '~/workspace/my-project',
      'field.instructions.ph': 'Standing instructions every new thread receives',
      'list.new': 'New project',
      'field.title': 'Title',
      'field.directory': 'Directory (optional)',
      'field.instructions': 'Project rules (optional)',
      'field.memory': 'Add an entry',
      'action.create': 'Create',
      'action.createProject': 'Create project',
      'action.browse': 'Browse…',
      'action.open': 'Open',
      'action.openCoordinator': 'Open coordinator',
      'action.openThread': 'Open thread',
      'action.retry': 'Continue',
      'action.stop': 'Stop',
      'action.accept': 'Accept review',
      'action.resolve': 'Mark resolved',
      'action.reopen': 'Reopen thread',
      'action.rename': 'Rename thread',
      'thread.rename.ph': 'Thread title (plain description of the work)',
      'confirm.stop': 'Stop this thread\'s current run? Its conversation and pending input stay.',
      'retry.text': 'Please continue: the last attempt did not finish. Report your state with project_report first, then keep going.',
      'thread.task': 'Task',
      'thread.elapsed': 'Elapsed',
      'mark.title': 'Project coordinator',
      'chip.title': 'Open the project panel',
      'chip.error': 'Project data failed to load: {message}',
      'board.title': 'Project',
      'board.empty': 'This conversation is not a project coordinator. Open a project from Projects in the sidebar, or create one.',
      'board.openPanel': 'Open the project list',
      'board.coordinator': 'Coordinator',
      'board.threads': 'Threads',
      'dock.title': 'Project threads',
      'dock.needsYou': '{count} need you',
      'dock.working': '{count} working',
      'dock.open': 'All threads',
      'dock.more': '{count} more',
      'dock.noThreads': 'no threads yet',
      'dock.allIdle': 'idle',
      'suggest.title': 'Threads I could pick up',
      'suggest.start': 'Start',
      'suggest.startAll': 'Start {count} threads',
      'suggest.dismiss': 'Dismiss',
      'suggest.after': 'Threads run in parallel once started; you can hand them more work at any time',
      'suggest.starting': 'Starting…',
      'archive.title': 'Project record',
      'archive.memory': 'Memory',
      'archive.decisions': 'Decisions',
      'archive.results': 'Results',
      'archive.instructions': 'Instructions',
      'archive.empty': 'none yet',
      'status.working': 'Working',
      'status.done': 'Resolved',
      'status.dropped': 'Dropped',
      'status.needsYou': 'Needs you',
      'status.idle': 'Idle',
      'status.answer': 'Question',
      'status.review': 'Review',
      'status.blocked': 'Blocked',
      'status.failed': 'Failed',
      'chip.threads': '{count} threads',
      'thread.noReport': 'No summary yet',
      'thread.noReport.tip': 'This thread has never called project_report, so neither the coordinator nor the panel knows what it is doing',
      'thread.open': 'Open',
      'thread.openTip': 'Open this thread beside the coordinator',
      'thread.retryTip': 'Send a message: report your state first, then keep going',
      'thread.stopTip': 'Stop the thread\'s current run',
      'board.allClear': 'Nothing needs you',
      'board.working': 'Working',
      'board.other': 'Other',
      'board.openList': 'All projects',
      'board.allClear': 'Nothing needs you',
      'board.idle': 'Idle',
      'board.answer': 'Answer',
      'board.footer': 'Click a thread to open its conversation beside this one',
      'board.record': 'Project record',
      'board.suggest': 'Suggested threads',
      'board.startAll': 'Start all',
      'board.noThreads': 'No threads yet. Describe the work in the coordinator conversation.',
      'board.idleHint': 'Tell the coordinator what to work on in the conversation on the left — it will split the work into parallel threads and track them here.',
      'archive.more': 'Show all {count}',
      'archive.less': 'Show less',
      'action.back': 'All projects',
      'action.archive': 'Archive',
      'action.unarchive': 'Unarchive',
      'action.save': 'Save',
      'action.add': 'Add',
      'action.delete': 'Delete',
      'action.retry': 'Continue',
      'section.needsYou': 'Needs you',
      'board.needsYou': 'Needs you',
      'board.done': 'Resolved',
      'section.threads': 'Threads',
      'tab.threads': 'Threads',
      'tab.context': 'Context',
      'section.tasks': 'Shared tasks',
      'section.memory': 'Project memory',
      'section.rules': 'Project rules',
      'section.archived': 'Archived',
      'empty.projects': 'No projects yet.',
      'empty.threads': 'No threads yet. Describe the work in the coordinator conversation.',
      'empty.needsYou': 'Nothing needs you.',
      'empty.tasks': 'No shared tasks.',
      'empty.memory': 'No memory yet.',
      'stage.attention': 'Needs you',
      'stage.working': 'Working',
      'stage.idle': 'Idle',
      'stage.ended': 'Ended',
      'reason.failed': 'Failed',
      'reason.answer': 'Question',
      'reason.review': 'Ready for review',
      'reason.blocked': 'Blocked',
      'reason.running': 'Running',
      'reason.waiting': 'Waiting',
      'reason.reported': 'Reported',
      'reason.quiet': 'No report',
      'reason.corrupt': 'Unavailable',
      'reason.unsupported': 'Unsupported',
      'reason.unavailable': 'Unavailable',
      'capacity.full': 'Thread limit reached ({active}/{max}). New threads are refused until one finishes.',
      'threads.error': 'Thread list unavailable: {error}',
      'tasks.unavailable': 'Open the coordinator conversation to load the shared task board. It stays empty when that session\'s preset has no team task tools.',
      'memory.decision': 'Decision',
      'memory.convention': 'Convention',
      'memory.finding': 'Finding',
      'count.threads': '{count} threads',
      'count.attention': '{count} need you',
      'count.working': '{count} working',
      loading: 'Loading…',
      'error.prefix': 'Error: {message}',
      untitled: 'Untitled thread',
      'mode.one-shot': 'one-shot',
      'mode.external': 'external',
      'mode.continuable': 'continuable',
      'mode.unknown': 'unknown',
      'task.status.pending': 'pending',
      'task.status.in_progress': 'in progress',
      'task.status.completed': 'completed',
      'task.status.deleted': 'deleted',
      'chip.toggleTip': 'Show or hide the project overview panel',
      'board.searchThreads': 'Search threads…',
      'board.noMatch': 'No matching threads',
      'thread.missing': 'Thread not found — it may have been removed',
      'board.welcomeTitle': 'Welcome',
      'thread.back': 'All threads',
      'thread.openInTab': 'Open in separate tab',
      'thread.switch': 'Switch thread',
      saved: 'Saved',
    }

    const CSS = `
/* ---- Refined formal design system: quiet editorial hierarchy, soft layers, crisp hairlines ---- */
.dshp-page, .dshp-board, .dshp-strip, .dshp-thread-view, .dshp-chip, .dshp-mark, .dshp-icon-dot {
  --dshp-r-xs: 5px;
  --dshp-r-sm: 8px;
  --dshp-r-md: 11px;
  --dshp-r-lg: 14px;
  --dshp-r-xl: 18px;
  --dshp-r-pill: 999px;
  --dshp-font: var(--dsw-font-family, -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Helvetica Neue", sans-serif);
  --dshp-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  --dshp-text: var(--dsw-alias-label-primary);
  --dshp-text-2: var(--dsw-alias-label-secondary);
  --dshp-text-3: color-mix(in srgb, var(--dsw-alias-label-primary) 58%, transparent);
  --dshp-bg: var(--dsw-alias-bg-base);
  --dshp-surface: var(--dsw-alias-bg-layer-1);
  --dshp-layer-2: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-layer-1));
  --dshp-overlay: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1));
  --dshp-hover: color-mix(in srgb, var(--dsw-alias-label-primary) 4%, transparent);
  --dshp-subtle: color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent);
  --dshp-active: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);
  --dshp-line: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);
  --dshp-line-2: color-mix(in srgb, var(--dsw-alias-label-primary) 13%, transparent);
  --dshp-line-3: color-mix(in srgb, var(--dsw-alias-label-primary) 20%, transparent);
  --dshp-accent: var(--dsw-alias-brand-primary);
  --dshp-accent-soft: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent);
  --dshp-ring: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary) 24%, transparent);
  --dshp-warn: var(--dsw-alias-state-warn-primary);
  --dshp-warn-text: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 62%, var(--dsw-alias-label-primary));
  --dshp-row-hover-bg: color-mix(in srgb, var(--dsw-alias-label-primary) 4%, var(--dshp-bg));
  --dshp-ok: var(--dsw-alias-state-success-primary);
  --dshp-ok-text: color-mix(in srgb, var(--dsw-alias-state-success-primary) 55%, var(--dsw-alias-label-primary));
  --dshp-err: var(--dsw-alias-state-error-primary);
  --dshp-warn-soft: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 9%, transparent);
  --dshp-warn-line: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 28%, transparent);
  --dshp-ok-soft: color-mix(in srgb, var(--dsw-alias-state-success-primary) 11%, transparent);
  --dshp-err-soft: color-mix(in srgb, var(--dsw-alias-state-error-primary) 9%, transparent);
  --dshp-shadow-xs: 0 1px 2px rgba(0, 0, 0, .05);
  --dshp-shadow-sm: 0 1px 2px rgba(0, 0, 0, .05), 0 3px 8px -2px rgba(0, 0, 0, .07);
  --dshp-shadow-md: 0 2px 4px rgba(0, 0, 0, .05), 0 10px 24px -6px rgba(0, 0, 0, .12);
  --dshp-shadow-lg: 0 18px 48px -12px rgba(0, 0, 0, .28), 0 2px 8px rgba(0, 0, 0, .08);
  font-family: var(--dshp-font);
  color: var(--dshp-text);
  font-size: 13px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-rendering: optimizeLegibility;
}
.dshp-page *, .dshp-board *, .dshp-strip *, .dshp-thread-view *, .dshp-thread-view { box-sizing: border-box }
.dshp-page ::selection, .dshp-board ::selection, .dshp-strip ::selection { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, transparent) }

/* ---- focus rings ---- */
.dshp-page button:focus-visible, .dshp-page input:focus-visible, .dshp-page textarea:focus-visible, .dshp-page select:focus-visible,
.dshp-board button:focus-visible, .dshp-strip button:focus-visible, .dshp-chip:focus-visible, .dshp-mark:focus-visible {
  outline: 2px solid var(--dshp-accent); outline-offset: 1px;
}

/* ---- buttons ---- */
.dshp-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  height: 32px; padding: 0 13px;
  border: 1px solid var(--dshp-line-2); border-radius: var(--dshp-r-sm);
  background: var(--dshp-surface); color: var(--dshp-text);
  font: inherit; font-size: 12.5px; font-weight: 500; letter-spacing: .005em;
  cursor: pointer; white-space: nowrap;
  box-shadow: var(--dshp-shadow-xs);
  transition: background-color .14s ease, border-color .14s ease, box-shadow .14s ease, opacity .14s ease, transform .08s ease;
}
.dshp-btn:hover { background: var(--dshp-hover); border-color: var(--dshp-line-3) }
.dshp-btn:active { transform: translateY(.5px) }
.dshp-btn:disabled { opacity: .42; cursor: default; box-shadow: none; transform: none }
.dshp-btn-solid { border-color: transparent; background: var(--dshp-text); color: var(--dshp-bg); font-weight: 600; box-shadow: 0 1px 2px rgba(0, 0, 0, .14) }
.dshp-btn-solid:hover { background: var(--dshp-text); opacity: .9; border-color: transparent }
.dshp-btn-ghost { border-color: transparent; background: transparent; color: var(--dshp-text-2); box-shadow: none }
.dshp-btn-ghost:hover { background: var(--dshp-hover); color: var(--dshp-text); border-color: transparent }
.dshp-btn-compact { height: 26px; padding: 0 9px; font-size: 12px; gap: 4px }
.dshp-btn-danger { color: var(--dshp-err); border-color: transparent; background: transparent; box-shadow: none }
.dshp-btn-danger:hover { background: var(--dshp-err-soft); border-color: transparent }
.dshp-btn-wide { width: 100%; height: 36px; font-size: 13px }

.dshp-icon-btn {
  display: inline-flex; align-items: center; justify-content: center;
  width: 28px; height: 28px; padding: 0; border: none; border-radius: var(--dshp-r-sm);
  background: transparent; color: var(--dshp-text-2); cursor: pointer;
  transition: background-color .14s ease, color .14s ease;
}
.dshp-icon-btn:hover { background: var(--dshp-hover); color: var(--dshp-text) }
.dshp-icon-btn:disabled { opacity: .4; cursor: default }
.dshp-icon-btn-sm { width: 24px; height: 24px }
.dshp-icon-btn-danger:hover { color: var(--dshp-err); background: var(--dshp-err-soft) }
.dshp-board-add {
  width: 30px; height: 30px; flex: none;
  border: 1px solid var(--dshp-line-2); border-radius: var(--dshp-r-sm);
  background: var(--dshp-surface); color: var(--dshp-text-2); box-shadow: var(--dshp-shadow-xs);
}
.dshp-board-add:hover { background: var(--dshp-hover); border-color: var(--dshp-line-3); color: var(--dshp-text) }

.dshp-link {
  display: inline-flex; align-items: center; gap: 4px; padding: 0;
  border: none; background: transparent; color: var(--dshp-text-2);
  font: inherit; font-size: 12px; font-weight: 500; cursor: pointer;
  transition: color .14s ease;
}
.dshp-link:hover { color: var(--dshp-text) }

/* ---- status dots & subtle badges ---- */
.dshp-node { width: 6px; height: 6px; border-radius: 50%; background: var(--dshp-text-3); flex: none }
.dshp-node-working { background: var(--dshp-ok); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-success-primary) 16%, transparent); animation: dshp-breathe 2.4s ease-in-out infinite }
.dshp-node-alert { background: var(--dshp-warn); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-warn-primary) 14%, transparent) }
.dshp-node-done { background: var(--dshp-text-3); opacity: .45; box-shadow: none }
.dshp-node-hollow { background: transparent; box-shadow: inset 0 0 0 1.2px var(--dshp-text-3) }
@keyframes dshp-breathe { 0%, 100% { box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-state-success-primary) 18%, transparent) } 50% { box-shadow: 0 0 0 4px color-mix(in srgb, var(--dsw-alias-state-success-primary) 8%, transparent) } }
@media (prefers-reduced-motion: reduce) { .dshp-node-working { animation: none } .dshp-page *, .dshp-board *, .dshp-strip * { transition-duration: .01ms !important } }

.dshp-badge, .dshp-tagx {
  display: inline-flex; align-items: center; gap: 5px; flex: none;
  height: 21px; padding: 0 8px; border-radius: var(--dshp-r-pill);
  border: 1px solid var(--dshp-line);
  background: var(--dshp-subtle); color: var(--dshp-text-2);
  font-size: 11px; font-weight: 500; letter-spacing: .005em; white-space: nowrap; font-variant-numeric: tabular-nums;
}
.dshp-badge-alert, .dshp-tagx-alert { background: var(--dshp-warn-soft); border-color: var(--dshp-warn-line); color: var(--dshp-warn-text) }
.dshp-badge-ok { background: var(--dshp-ok-soft); border-color: color-mix(in srgb, var(--dshp-ok) 22%, transparent); color: var(--dshp-ok-text) }
.dshp-badge-accent { background: var(--dshp-accent-soft); border-color: color-mix(in srgb, var(--dshp-accent) 24%, transparent); color: var(--dshp-accent) }

.dshp-notice {
  display: flex; gap: 8px; align-items: center; justify-content: space-between;
  padding: 10px 12px; border-radius: var(--dshp-r-sm);
  border: 1px solid var(--dshp-warn-line); background: var(--dshp-warn-soft);
  color: var(--dshp-text); font-size: 12px; line-height: 1.5;
}
.dshp-notice-error { border-color: color-mix(in srgb, var(--dshp-err) 28%, transparent); background: var(--dshp-err-soft); color: var(--dshp-err) }
.dshp-empty { padding: 36px 16px; text-align: center; font-size: 12.5px; color: var(--dshp-text-2); line-height: 1.6 }
.dshp-empty-inline { padding: 8px 0; font-size: 12px; color: var(--dshp-text-2) }
.dshp-clamp { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere }
.dshp-clamp-1 { display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere }
.dshp-code { font-family: var(--dshp-mono); font-size: 11.5px; padding: 1px 5px; border-radius: 4px; background: var(--dshp-subtle); border: 1px solid var(--dshp-line) }
.dshp-path-pill {
  display: inline-flex; align-items: center; gap: 5px; max-width: 100%;
  font-family: var(--dshp-mono); font-size: 11.5px; color: var(--dshp-text-2);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.dshp-muted { font-size: 11.5px; color: var(--dshp-text-2) }
.dshp-label { font-size: 12px; font-weight: 600; letter-spacing: .01em; color: var(--dshp-text) }

.dshp-sec { display: flex; flex-direction: column; gap: 12px }
.dshp-sec-h { margin: 0; font-size: 12px; font-weight: 600; letter-spacing: .01em; color: var(--dshp-text-2) }
.dshp-record-more { align-self: flex-start; padding: 2px 0; border: none; background: transparent; color: var(--dshp-text-2); font: inherit; font-size: 12px; font-weight: 500; cursor: pointer }
.dshp-record-more:hover { color: var(--dshp-text) }
.dshp-suggest-embedded { border: none; padding: 0; background: transparent; box-shadow: none }

/* ---- right sidebar Overview panel ---- */
.dshp-board {
  display: flex; flex-direction: column; flex: 1; height: 100%; min-height: 0; min-width: 0;
  padding: 0; background: var(--dshp-bg); overflow: hidden;
}
.dshp-board-head { display: flex; flex-direction: column; gap: 12px; padding: 14px 14px 0; flex: none }
.dshp-board-scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 12px 10px 24px; display: flex; flex-direction: column; gap: 12px; scrollbar-width: thin; scrollbar-color: var(--dsw-alias-scrollbar-bg-l1, var(--dshp-line-2)) transparent }
.dshp-board-scroll::-webkit-scrollbar { width: 8px }
.dshp-board-scroll::-webkit-scrollbar-thumb { background: var(--dsw-alias-scrollbar-bg-l1, var(--dshp-line-2)); border-radius: 99px; border: 2px solid transparent; background-clip: padding-box }
.dshp-board-scroll::-webkit-scrollbar-thumb:hover { background: var(--dsw-alias-scrollbar-hover-l1, var(--dshp-line-3)); background-clip: padding-box; border: 2px solid transparent }
.dshp-bpad { padding: 0 6px; display: flex; flex-direction: column; gap: 14px }
.dshp-blist { display: flex; flex-direction: column; gap: 12px }

.dshp-proj { display: flex; align-items: center; gap: 10px; min-width: 0 }
.dshp-proj-avatar {
  width: 32px; height: 32px; flex: none; border-radius: 9px;
  display: inline-flex; align-items: center; justify-content: center;
  border: 1px solid var(--dshp-line-2); background: var(--dshp-surface);
  color: var(--dshp-text-2); box-shadow: var(--dshp-shadow-xs);
}
.dshp-proj-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px }
.dshp-proj-name { margin: 0; font-size: 15px; font-weight: 650; line-height: 1.3; letter-spacing: -.012em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.dshp-proj-path { margin: 0; font-family: var(--dshp-mono); font-size: 11px; color: var(--dshp-text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.dshp-avatar {
  display: inline-flex; align-items: center; justify-content: center; flex: none;
  width: 26px; height: 26px; border-radius: 8px; border: 1px solid var(--dshp-line-2);
  background: var(--dshp-subtle); color: var(--dshp-text-2);
}
.dshp-avatar-sm { width: 26px; height: 26px }

.dshp-tabs { display: flex; gap: 20px; border-bottom: 1px solid var(--dshp-line); padding: 0 1px }
.dshp-tab {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 2px 1px 9px; border: none; border-bottom: 2px solid transparent; margin-bottom: -1px;
  background: transparent; color: var(--dshp-text-2);
  font: inherit; font-size: 12.5px; font-weight: 500; letter-spacing: .005em; cursor: pointer;
  transition: color .14s ease, border-color .14s ease;
}
.dshp-tab:hover { color: var(--dshp-text) }
.dshp-tab-on { color: var(--dshp-text); border-bottom-color: var(--dshp-text); font-weight: 600 }
.dshp-tab-n { font-size: 10.5px; font-weight: 500; color: var(--dshp-text-3); font-variant-numeric: tabular-nums; padding: 1px 5px; border-radius: 99px; background: var(--dshp-subtle) }
.dshp-tab-n-alert { color: var(--dshp-warn-text); background: var(--dshp-warn-soft) }

.dshp-bsearch-row { display: flex; align-items: center; gap: 8px }
.dshp-bsearch {
  flex: 1; min-width: 0; display: flex; align-items: center; gap: 7px; height: 32px; padding: 0 10px;
  border: 1px solid var(--dshp-line-2); border-radius: var(--dshp-r-sm);
  background: var(--dshp-surface); color: var(--dshp-text-2); box-shadow: var(--dshp-shadow-xs);
  transition: border-color .14s ease, box-shadow .14s ease;
}
.dshp-bsearch:focus-within { border-color: var(--dshp-accent); box-shadow: var(--dshp-ring); color: var(--dshp-text) }
.dshp-bsearch-input { flex: 1; min-width: 0; border: none; outline: none; background: transparent; color: var(--dshp-text); font: inherit; font-size: 12.5px }
.dshp-bsearch-input::placeholder { color: var(--dshp-text-3) }

.dshp-group { display: flex; flex-direction: column; gap: 3px }
.dshp-sub-h {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  margin: 10px 8px 4px; font-size: 11px; font-weight: 600; letter-spacing: .055em; text-transform: uppercase; color: var(--dshp-text-2);
}
.dshp-sub-h-alert, .dshp-sub-h-review { color: var(--dshp-text-2) }
.dshp-sec-n { font-size: 10.5px; font-weight: 500; letter-spacing: 0; color: var(--dshp-text-3); font-variant-numeric: tabular-nums }

.dshp-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 1px }
.dshp-row-item { display: flex; flex-direction: column; border: none; background: transparent }
.dshp-row-line {
  position: relative; display: flex; align-items: center; gap: 10px; width: 100%; min-height: 36px; padding: 6px 8px;
  border: none; border-radius: var(--dshp-r-sm); background: transparent;
  transition: background-color .14s ease, box-shadow .14s ease;
}
.dshp-row-line:hover { background: var(--dshp-row-hover-bg) }
.dshp-row-item-on .dshp-row-line { background: var(--dshp-subtle) }
.dshp-thread-open {
  display: flex; align-items: center; gap: 10px; flex: 1; min-width: 0;
  padding: 0; border: none; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer;
}
.dshp-row-icon { width: 14px; height: 14px; display: inline-flex; align-items: center; justify-content: center; flex: none }
.dshp-thread-name { min-width: 0; font-size: 13px; font-weight: 450; letter-spacing: -.003em; color: var(--dshp-text); line-height: 1.45 }
.dshp-row-line:hover .dshp-thread-name { color: var(--dshp-text) }
.dshp-row-status { flex: none; margin-left: auto; font-size: 11.5px; font-weight: 450; color: var(--dshp-text-2); white-space: nowrap; font-variant-numeric: tabular-nums; transition: opacity .14s ease }
.dshp-row-status-alert { color: var(--dshp-warn-text) }
.dshp-row-actions {
  position: absolute; right: 4px; top: 50%; transform: translateY(-50%);
  display: flex; align-items: center; gap: 2px; padding-left: 5px; border-radius: var(--dshp-r-sm);
  background: var(--dshp-row-hover-bg); opacity: 0; pointer-events: none; transition: opacity .14s ease;
}
.dshp-row-line:hover .dshp-row-actions, .dshp-row-line:focus-within .dshp-row-actions, .dshp-row-line-armed .dshp-row-actions, .dshp-row-actions-on { opacity: 1; pointer-events: auto }
.dshp-row-line:hover .dshp-row-status, .dshp-row-line:focus-within .dshp-row-status, .dshp-row-line-armed .dshp-row-status { opacity: 0 }
.dshp-row-line-renaming .dshp-row-actions, .dshp-row-line-renaming .dshp-row-status { display: none }
.dshp-row-rename { flex: 1; min-width: 0; height: 26px; padding: 0 8px; font-size: 13px }
.dshp-confirm-btn, .dshp-confirm-btn:hover { color: var(--dshp-err); background: var(--dshp-err-soft) }
.dshp-confirm-inline { display: inline-flex; align-items: center; gap: 4px }

/* ---- Overview empty state & in-place thread detail ---- */
.dshp-welcome { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 10px; padding: 46px 22px 30px }
.dshp-welcome-icon {
  width: 52px; height: 52px; border-radius: 16px; display: flex; align-items: center; justify-content: center;
  border: 1px solid var(--dshp-line-2); background: var(--dshp-surface); color: var(--dshp-text-2);
  box-shadow: var(--dshp-shadow-sm); margin-bottom: 4px;
}
.dshp-welcome-title { font-size: 16px; font-weight: 650; letter-spacing: -.015em; color: var(--dshp-text) }
.dshp-welcome-sub { margin: 0; max-width: 292px; font-size: 12.5px; line-height: 1.62; color: var(--dshp-text-2) }

.dshp-thread-view, .dshp-board-detail { display: flex; flex-direction: column; flex: 1; height: 100%; min-height: 0; min-width: 0 }
.dshp-tv-head {
  display: flex; align-items: center; gap: 6px; padding: 8px 10px; min-height: 48px; flex: none;
  border-bottom: 1px solid var(--dshp-line); background: var(--dshp-bg);
}
.dshp-tv-select-wrap { position: relative; flex: 0 1 auto; min-width: 0; display: flex; align-items: center }
.dshp-tv-select {
  width: 100%; appearance: none; -webkit-appearance: none; border: none; border-radius: var(--dshp-r-sm);
  background: transparent; color: var(--dshp-text); font: inherit; font-size: 13.5px; font-weight: 600; letter-spacing: -.012em;
  padding: 6px 26px 6px 8px; cursor: pointer; outline: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  transition: background-color .14s ease;
}
.dshp-tv-select:hover { background: var(--dshp-hover) }
.dshp-tv-select:focus-visible { outline: 2px solid var(--dsw-alias-label-secondary); outline-offset: -2px; background: var(--dshp-hover) }
.dshp-tv-rename { flex: 1; min-width: 0; height: 30px; padding: 0 10px; border: 1px solid var(--dshp-accent); border-radius: var(--dshp-r-sm); background: var(--dshp-surface); color: var(--dshp-text); font: inherit; font-size: 13px; font-weight: 600; outline: none; box-shadow: var(--dshp-ring) }
.dshp-tv-select-chevron { position: absolute; right: 7px; display: inline-flex; pointer-events: none; color: var(--dshp-text-2) }
.dshp-tv-actions { display: flex; align-items: center; gap: 2px; flex: none; margin-left: auto; padding-left: 8px }
.dshp-tv-body { flex: 1; min-height: 0; min-width: 0; display: flex; flex-direction: column; position: relative }
.dshp-tv-fallback { flex: 1; min-height: 0; overflow-y: auto; padding: 18px 16px; display: flex; flex-direction: column; gap: 12px }
.dshp-tv-fb-status { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 500; color: var(--dshp-text-2) }
.dshp-tv-fb-block { font-size: 13px; line-height: 1.6; color: var(--dshp-text) }
.dshp-tv-fb-reply { display: flex; align-items: center; gap: 8px; margin-top: auto; padding-top: 8px }
.dshp-tv-fb-reply .dshp-input { flex: 1; min-width: 0 }

.dshp-hint { font-size: 12px; color: var(--dshp-text-2); padding: 6px 2px; line-height: 1.55; display: flex; gap: 6px }
.dshp-hint-icon { flex: none; margin-top: 2px }

/* ---- project knowledge / record ---- */
.dshp-asset-bar { font-size: 12px; color: var(--dshp-text-2); display: flex; align-items: center; gap: 6px }
.dshp-record { display: flex; flex-direction: column; border: 1px solid var(--dshp-line-2); border-radius: var(--dshp-r-md); overflow: hidden; background: var(--dshp-surface); box-shadow: var(--dshp-shadow-xs) }
.dshp-rec-row { display: flex; flex-direction: column; gap: 7px; padding: 14px; border-top: 1px solid var(--dshp-line) }
.dshp-rec-row:first-child { border-top: none }
.dshp-rec-label { font-size: 11px; font-weight: 600; letter-spacing: .05em; text-transform: uppercase; color: var(--dshp-text-2) }
.dshp-rec-val { display: flex; flex-direction: column; gap: 7px }
.dshp-record-entry { display: flex; gap: 10px; align-items: baseline }
.dshp-record-date { flex: none; min-width: 44px; font-family: var(--dshp-mono); font-size: 10.5px; color: var(--dshp-text-3) }
.dshp-record-from { flex: none; max-width: 110px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11.5px; font-weight: 600 }
.dshp-record-text { min-width: 0; overflow-wrap: anywhere; font-size: 12.5px; color: var(--dshp-text-2); line-height: 1.55 }
.dshp-quick-mem { display: flex; gap: 8px; align-items: center; padding: 10px 12px; border-top: 1px solid var(--dshp-line); background: var(--dshp-bg) }
.dshp-quick-mem .dshp-select { width: auto; height: 30px; padding: 0 8px; font-size: 12px }
.dshp-quick-mem .dshp-input { flex: 1; min-width: 0; height: 30px; padding: 0 9px; font-size: 12.5px }

/* ---- new thread inline composer ---- */
.dshp-new-thread {
  display: flex; flex-direction: column; gap: 10px; padding: 14px;
  border: 1px solid var(--dshp-line-2); border-radius: var(--dshp-r-md); background: var(--dshp-surface); box-shadow: var(--dshp-shadow-sm);
}
.dshp-new-thread-head, .dshp-sheet-head-row { display: flex; align-items: center; justify-content: space-between; gap: 8px }

/* ---- suggestions ---- */
.dshp-suggest { display: flex; flex-direction: column; gap: 10px; padding: 14px; border: 1px solid var(--dshp-line-2); border-radius: var(--dshp-r-md); background: var(--dshp-surface); box-shadow: var(--dshp-shadow-xs) }
.dshp-suggest-head { display: flex; align-items: center; justify-content: space-between; gap: 8px }
.dshp-suggest-item { display: flex; align-items: flex-start; gap: 10px; padding-top: 10px; border-top: 1px solid var(--dshp-line) }
.dshp-suggest-item:first-of-type { padding-top: 0; border-top: none }
.dshp-suggest-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px }
.dshp-suggest-name { font-size: 13px; font-weight: 550; letter-spacing: -.005em }
.dshp-suggest-why { font-size: 12px; color: var(--dshp-text-2); line-height: 1.5 }
.dshp-suggest-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-top: 8px; border-top: 1px solid var(--dshp-line) }

/* ---- composer dock ---- */
.dshp-strip {
  display: flex; flex-direction: column; gap: 8px;
  width: calc(100% - 2 * var(--dsh-composer-side-clearance, 0px));
  max-width: var(--dsh-composer-card-max-width, 100%);
  margin: 0 auto;
}
.dshp-strip-box { border: 1px solid var(--dshp-line-2); border-radius: var(--dshp-r-lg); background: var(--dshp-surface); overflow: hidden; box-shadow: var(--dshp-shadow-sm) }
.dshp-strip-head { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-bottom: 1px solid var(--dshp-line); background: color-mix(in srgb, var(--dshp-bg) 40%, var(--dshp-surface)) }
.dshp-strip-slim .dshp-strip-head { border-bottom: none }
.dshp-strip-name { min-width: 0; max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; font-weight: 600; letter-spacing: -.005em }
.dshp-strip-sub { min-width: 0; font-size: 11.5px; color: var(--dshp-text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
.dshp-strip-open { margin-left: auto; flex: none; font-size: 12px }
.dshp-strip-items { list-style: none; margin: 0; padding: 0 }
.dshp-strip-line {
  display: flex; align-items: center; gap: 9px; width: 100%;
  padding: 8px 12px; border: none; border-top: 1px solid var(--dshp-line);
  background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer;
  transition: background-color .14s ease;
}
.dshp-strip-items > li:first-child .dshp-strip-line { border-top: none }
.dshp-strip-line:hover { background: var(--dshp-hover) }
.dshp-strip-line-alert { background: transparent }
.dshp-strip-line-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; font-weight: 450 }
.dshp-strip-line-status { flex: none; font-size: 11.5px; color: var(--dshp-text-2) }
.dshp-strip-line-status-alert { color: var(--dshp-warn-text) }
.dshp-strip-more { width: 100%; padding: 8px 12px; border: none; border-top: 1px solid var(--dshp-line); background: transparent; color: var(--dshp-text-2); font: inherit; font-size: 12px; font-weight: 500; text-align: left; cursor: pointer; transition: background-color .14s ease, color .14s ease }
.dshp-strip-more:hover { background: var(--dshp-hover); color: var(--dshp-text) }

/* ---- sidebar mark & header chip ---- */
.dshp-mark { display: inline-flex; align-items: center; justify-content: center; width: 17px; height: 17px; border-radius: 5px; background: var(--dshp-text); color: var(--dshp-bg); font-size: 9.5px; font-weight: 700; letter-spacing: .02em; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--dshp-bg) 14%, transparent) }
.dshp-mark-error { background: var(--dshp-err); color: #fff }
.dshp-chip {
  position: relative; display: inline-flex; align-items: center; gap: 7px; height: 28px; padding: 0 11px;
  border: 1px solid var(--dshp-line-2); border-radius: var(--dshp-r-sm);
  background: var(--dshp-surface); color: var(--dshp-text); font: inherit; font-size: 12.5px; font-weight: 550; letter-spacing: -.005em; cursor: pointer; white-space: nowrap;
  box-shadow: var(--dshp-shadow-xs); transition: background-color .14s ease, border-color .14s ease, box-shadow .14s ease;
}
.dshp-chip:hover { background: var(--dshp-hover); border-color: var(--dshp-line-3) }
.dshp-chip-on { background: var(--dsw-alias-interactive-bg-active, var(--dshp-active)); border-color: var(--dshp-text-2); box-shadow: inset 0 1px 2px rgba(0, 0, 0, .06) }
.dshp-chip-detail { color: var(--dshp-text-2); font-weight: 450 }
.dshp-chip-error { border-color: var(--dshp-err); color: var(--dshp-err) }
.dshp-chip-dot { position: absolute; top: -3px; right: -3px; width: 8px; height: 8px; border-radius: 50%; background: var(--dshp-warn, var(--dsw-alias-state-warn-primary)); box-shadow: 0 0 0 2px var(--dshp-bg, var(--dsw-alias-bg-base)); pointer-events: none }
.dshp-icon-dot { position: absolute; top: 1px; right: 1px; width: 7px; height: 7px; border-radius: 50%; background: var(--dshp-warn); box-shadow: 0 0 0 2px var(--dshp-bg) }

/* ---- full-page Projects Hub ---- */
.dshp-page {
  width: 100%; height: 100%; overflow: auto;
  padding: 40px clamp(22px, 5vw, 60px) 72px;
  background:
    radial-gradient(1100px 380px at 50% -160px, color-mix(in srgb, var(--dsw-alias-label-primary) 3.5%, transparent), transparent 70%),
    var(--dshp-bg);
}
.dshp-wrap { width: 100%; max-width: 960px; margin: 0 auto; display: flex; flex-direction: column; gap: 24px }
.dshp-page-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 18px; flex-wrap: wrap }
.dshp-page-head-main { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 6px }
.dshp-page-title-row { display: flex; align-items: center; gap: 12px; min-width: 0 }
.dshp-page-badge {
  width: 38px; height: 38px; flex: none; border-radius: 11px;
  display: inline-flex; align-items: center; justify-content: center;
  border: 1px solid var(--dshp-line-2); background: var(--dshp-surface); color: var(--dshp-text);
  box-shadow: var(--dshp-shadow-sm);
}
.dshp-page-head-ctrls { display: flex; align-items: center; gap: 8px; flex: none; padding-top: 3px }
.dshp-page-name { margin: 0; font-size: 26px; font-weight: 680; line-height: 1.18; letter-spacing: -.025em }
.dshp-page-sub { margin: 0; font-size: 13px; line-height: 1.55; color: var(--dshp-text-2) }

.dshp-toolbar { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding-top: 2px }
.dshp-find {
  flex: 1; min-width: 230px; display: inline-flex; align-items: center; gap: 8px; height: 38px; padding: 0 12px;
  border: 1px solid var(--dshp-line-2); border-radius: var(--dshp-r-md);
  background: var(--dshp-surface); color: var(--dshp-text-2); box-shadow: var(--dshp-shadow-xs);
  transition: border-color .14s ease, box-shadow .14s ease;
}
.dshp-find:focus-within { border-color: var(--dshp-accent); box-shadow: var(--dshp-ring) }
.dshp-find-icon { display: inline-flex; color: var(--dshp-text-2) }
.dshp-find-input { flex: 1; min-width: 0; border: none; outline: none; background: transparent; color: var(--dshp-text); font: inherit; font-size: 13px }
.dshp-find-input::placeholder { color: var(--dshp-text-3) }

.dshp-segs { display: inline-flex; gap: 2px; padding: 3px; border-radius: var(--dshp-r-md); background: var(--dshp-subtle); border: 1px solid var(--dshp-line) }
.dshp-seg {
  display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 12px;
  border: none; border-radius: 7px; background: transparent; color: var(--dshp-text-2);
  font: inherit; font-size: 12.5px; font-weight: 500; cursor: pointer;
  transition: background-color .14s ease, color .14s ease, box-shadow .14s ease;
}
.dshp-seg:hover { color: var(--dshp-text) }
.dshp-seg-on { background: var(--dshp-surface); color: var(--dshp-text); font-weight: 600; box-shadow: var(--dshp-shadow-xs) }
.dshp-seg-count { font-size: 10.5px; font-weight: 500; color: var(--dshp-text-3); font-variant-numeric: tabular-nums }

/* ---- 2-column Projects card grid ---- */
.dshp-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px }
@media (max-width: 680px) { .dshp-grid { grid-template-columns: minmax(0, 1fr) } }
.dshp-card {
  display: flex; flex-direction: column; gap: 12px; min-height: 144px; padding: 20px 22px;
  border: 1px solid var(--dshp-line-2); border-radius: var(--dshp-r-lg);
  background: var(--dshp-surface); cursor: pointer; text-align: left;
  box-shadow: var(--dshp-shadow-sm);
  transition: border-color .16s ease, box-shadow .16s ease, transform .16s ease, background-color .16s ease;
}
.dshp-card:hover { border-color: var(--dshp-line-3); box-shadow: var(--dshp-shadow-md); transform: translateY(-1px) }
.dshp-card-alert { border-color: color-mix(in srgb, var(--dshp-warn) 30%, var(--dshp-line-2)) }
.dshp-card-dim { opacity: .58 }
.dshp-card-head { display: flex; align-items: flex-start; gap: 12px }
.dshp-card-icon {
  position: relative; width: 34px; height: 34px; flex: none; border-radius: 10px;
  display: inline-flex; align-items: center; justify-content: center;
  border: 1px solid var(--dshp-line-2); background: var(--dshp-subtle); color: var(--dshp-text-2);
}
.dshp-card-alert .dshp-card-icon { border-color: color-mix(in srgb, var(--dshp-warn) 30%, var(--dshp-line-2)); color: var(--dshp-warn-text); background: var(--dshp-warn-soft) }
.dshp-card-icon-dot { position: absolute; top: -3px; right: -3px; width: 8px; height: 8px; border-radius: 50%; background: var(--dshp-warn); box-shadow: 0 0 0 2px var(--dshp-surface) }
.dshp-card-title-wrap { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; padding-top: 1px }
.dshp-item-top { display: flex; align-items: center; gap: 6px; min-width: 0 }
.dshp-item-name { font-size: 15.5px; font-weight: 650; letter-spacing: -.015em; color: var(--dshp-text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.dshp-item-path { font-family: var(--dshp-mono); font-size: 11.5px; color: var(--dshp-text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.dshp-item-info { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 12px; color: var(--dshp-text-2) }
.dshp-item-info > span:first-child { margin-right: 2px }
.dshp-card-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: auto; padding-top: 10px; border-top: 1px solid var(--dshp-line) }
.dshp-items-foot { font-size: 12px; color: var(--dshp-text-2); padding-top: 2px }
.dshp-items-group { display: flex; align-items: center; gap: 8px; margin-top: 10px; font-size: 12px; font-weight: 600; letter-spacing: .01em; color: var(--dshp-text-2) }

.dshp-menu { position: relative }
.dshp-menu-items {
  position: absolute; right: 0; top: calc(100% + 6px); z-index: 20; min-width: 156px; padding: 5px;
  border: 1px solid var(--dshp-line-2); border-radius: var(--dshp-r-md);
  background: var(--dshp-overlay); box-shadow: var(--dshp-shadow-md);
}
.dshp-menu-item {
  display: block; width: 100%; padding: 8px 10px; border: none; border-radius: var(--dshp-r-sm);
  background: transparent; color: var(--dshp-text); font: inherit; font-size: 12.5px; text-align: left; cursor: pointer;
}
.dshp-menu-item:hover { background: var(--dshp-hover) }

/* ---- modal ---- */
.dshp-modal-backdrop {
  position: fixed; inset: 0; z-index: 60; display: flex; align-items: center; justify-content: center; padding: 24px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 32%, transparent); backdrop-filter: blur(4px);
}
.dshp-modal {
  width: 100%; max-width: 480px; max-height: 90vh; overflow: auto;
  display: flex; flex-direction: column; gap: 16px; padding: 24px 26px;
  border: 1px solid var(--dshp-line-2); border-radius: var(--dshp-r-xl);
  background: var(--dshp-overlay); box-shadow: var(--dshp-shadow-lg);
}
.dshp-modal-head { display: flex; align-items: center; justify-content: space-between; gap: 10px }
.dshp-form-head { display: flex; align-items: center; gap: 10px }
.dshp-form-name { margin: 0; font-size: 17px; font-weight: 650; letter-spacing: -.015em }
.dshp-form-sub { margin: -8px 0 0; font-size: 12.5px; line-height: 1.55; color: var(--dshp-text-2) }
.dshp-field-hint, .dshp-form-after { font-size: 11.5px; color: var(--dshp-text-2) }
.dshp-form-after { margin: -4px 0 0; text-align: center }

/* ---- project detail (2-column workspace) ---- */
.dshp-detail-cols { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(300px, 1fr); gap: 26px; align-items: start }
@media (max-width: 820px) { .dshp-detail-cols { grid-template-columns: minmax(0, 1fr) } }
.dshp-col-main, .dshp-col-side { display: flex; flex-direction: column; gap: 18px; min-width: 0 }
.dshp-sheet { display: flex; flex-direction: column; gap: 12px; padding: 18px; border: 1px solid var(--dshp-line-2); border-radius: var(--dshp-r-lg); background: var(--dshp-surface); box-shadow: var(--dshp-shadow-xs) }
.dshp-sheet-alert { border-color: var(--dshp-warn-line); background: var(--dshp-warn-soft) }
.dshp-sheet-h { display: flex; align-items: center; gap: 7px; margin: 0; font-size: 13.5px; font-weight: 650; letter-spacing: -.01em }
.dshp-count { font-size: 11px; font-weight: 500; color: var(--dshp-text-3); font-variant-numeric: tabular-nums }
.dshp-count-alert { color: var(--dshp-warn-text); font-weight: 600 }

.dshp-fields { display: flex; flex-direction: column; gap: 14px }
.dshp-field { display: flex; flex-direction: column; gap: 6px; font-size: 12px; font-weight: 550; color: var(--dshp-text-2) }
.dshp-input, .dshp-textarea, .dshp-select {
  width: 100%; padding: 8px 11px; border: 1px solid var(--dshp-line-2); border-radius: var(--dshp-r-sm);
  background: var(--dshp-bg); color: var(--dshp-text); font: inherit; font-size: 13px;
  transition: border-color .14s ease, box-shadow .14s ease;
}
.dshp-input::placeholder, .dshp-textarea::placeholder { color: var(--dshp-text-3) }
.dshp-input:focus, .dshp-textarea:focus, .dshp-select:focus { border-color: var(--dshp-accent); outline: none; box-shadow: var(--dshp-ring) }
.dshp-textarea { min-height: 88px; resize: vertical; line-height: 1.55 }
.dshp-inline { display: flex; gap: 8px; align-items: flex-end }
.dshp-inline > .dshp-field, .dshp-inline > .dshp-input { flex: 1; min-width: 0 }
.dshp-actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center }
.dshp-title-edit { display: inline-flex; align-items: center; gap: 6px }
.dshp-title-input { font-size: 20px; font-weight: 650; padding: 3px 9px; border: 1px solid var(--dshp-accent); border-radius: var(--dshp-r-sm); background: var(--dshp-surface); color: var(--dshp-text); box-shadow: var(--dshp-ring) }

.dshp-mem { display: flex; flex-direction: column }
.dshp-mem-item { display: flex; align-items: flex-start; gap: 10px; padding: 10px 0; border-top: 1px solid var(--dshp-line) }
.dshp-mem-item:first-child { border-top: none }
.dshp-mem-kind { flex: none; font-size: 11px; font-weight: 550; color: var(--dshp-text-2); min-width: 48px; padding-top: 2px }
.dshp-mem-body { flex: 1; min-width: 0; font-size: 12.5px; line-height: 1.55 }
.dshp-mem-info { margin-top: 3px; font-size: 11px; color: var(--dshp-text-3) }

.dshp-tasks { display: flex; flex-direction: column }
.dshp-task { display: flex; align-items: center; gap: 9px; padding: 9px 0; border-top: 1px solid var(--dshp-line) }
.dshp-task:first-child { border-top: none }
.dshp-task-main { flex: 1; min-width: 0 }
.dshp-task-name { font-size: 12.5px; font-weight: 500 }
.dshp-task-owner { flex: none }
`

    // ---------------------------------------------------------------------
    // Helpers
    // ---------------------------------------------------------------------

    /** Replace `{name}` placeholders. */
    function interpolate(text, params) {
      if (typeof text !== 'string' || params === undefined) return text
      return text.replace(/\{(\w+)\}/gu, (match, name) => (params[name] === undefined ? match : String(params[name])))
    }

    /** A translator that falls back to the bundled dictionaries. */
    function makeTranslator(ctx) {
      const locale = typeof ctx?.get === 'function' ? ctx.get('locale') : undefined
      let bound = null
      if (locale && typeof locale.register === 'function' && typeof locale.bind === 'function') {
        try {
          ctx.effect(() => locale.register(NS, { zh, en }), NS + '.locale')
          bound = locale.bind(NS)
        } catch { bound = null }
      }
      return (key, params) => {
        let value
        if (bound) {
          try { value = bound(key, params) } catch { value = undefined }
        }
        if (typeof value !== 'string' || value === key) {
          let active = ''
          try { active = locale && typeof locale.getLocale === 'function' ? String(locale.getLocale()?.active ?? '') : '' } catch { active = '' }
          const table = active.indexOf('zh') === 0 ? zh : en
          value = table[key] ?? en[key] ?? key
        }
        return interpolate(value, params)
      }
    }

    /** Insert the stylesheet once and remove it with the plugin. */
    function insertStyles(ctx) {
      if (typeof document === 'undefined' || !document.head) return
      ctx.effect(() => {
        let element = document.getElementById(STYLE_ID)
        if (element === null) {
          element = document.createElement('style')
          element.id = STYLE_ID
          element.textContent = CSS
          document.head.appendChild(element)
        }
        return () => { if (element !== null && element.parentNode !== null) element.parentNode.removeChild(element) }
      }, NS + '.styles')
    }

    /** Call one `projects/<method>` endpoint through the `/api` channel. */
    function makeApi(ctx) {
      return async function api(method, args, signal) {
        const connection = typeof ctx?.get === 'function' ? ctx.get('connection') : undefined
        if (connection === undefined || connection.rpc === undefined) throw new Error('connection service unavailable')
        const result = await connection.rpc.call('/api', 'projects/' + method, { args: args === undefined ? {} : args }, signal)
        if (result === null || typeof result !== 'object' || result.ok !== true) {
          const failure = result && result.error
          throw new Error(failure ? `${failure.code}: ${failure.message}` : 'request failed')
        }
        return result.value
      }
    }

    /** Poll one loader while mounted; slower while the document is hidden. */
    function usePolling(load, deps, intervalMs) {
      const [state, setState] = useState({ data: undefined, error: '', loading: true })
      const loader = useRef(load)
      loader.current = load
      const alive = useRef(true)
      const timer = useRef(undefined)
      const run = useRef(() => {})

      useEffect(() => {
        alive.current = true
        let queue = Promise.resolve()
        const once = async () => {
          if (timer.current !== undefined) clearTimeout(timer.current)
          const controller = new AbortController()
          try {
            const value = await loader.current(controller.signal)
            if (alive.current) setState((previous) => (JSON.stringify(previous.data) === JSON.stringify(value) && previous.error === '' ? previous : { data: value, error: '', loading: false }))
          } catch (failure) {
            if (alive.current && controller.signal.aborted === false) {
              setState((previous) => ({ data: previous.data, error: String(failure && failure.message ? failure.message : failure), loading: false }))
            }
          } finally {
            if (alive.current) timer.current = setTimeout(() => { void run.current() }, document.hidden ? intervalMs * 6 : intervalMs)
          }
        }
        run.current = () => { queue = queue.then(once, once) }
        void run.current()
        const onVisible = () => { if (!document.hidden) void run.current() }
        document.addEventListener('visibilitychange', onVisible)
        return () => {
          alive.current = false
          if (timer.current !== undefined) clearTimeout(timer.current)
          document.removeEventListener('visibilitychange', onVisible)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [...deps, intervalMs])

      const reload = useCallback(() => { void run.current() }, [])
      return { ...state, reload }
    }

    /** Remember the open project across reloads. */
    function readRoute() {
      try {
        const stored = JSON.parse(sessionStorage.getItem(ROUTE_KEY) ?? 'null')
        if (stored && typeof stored.projectId === 'string' && stored.projectId !== '') return { projectId: stored.projectId }
      } catch { /* a convenience only */ }
      return { projectId: '' }
    }

    function writeRoute(route) {
      try { sessionStorage.setItem(ROUTE_KEY, JSON.stringify(route)) } catch { /* a convenience only */ }
    }

    function errorText(failure) {
      return failure && failure.message ? failure.message : String(failure)
    }

    // ---------------------------------------------------------------------
    // Components
    // ---------------------------------------------------------------------

    /** Compact elapsed time since a thread started, or '' when unknown. */
    function elapsed(startedAt) {
      if (typeof startedAt !== 'number' || startedAt <= 0) return ''
      const seconds = Math.max(0, Math.round((Date.now() - startedAt) / 1000))
      if (seconds < 60) return seconds + 's'
      const minutes = Math.floor(seconds / 60)
      if (minutes < 60) return minutes + 'm'
      const hours = Math.floor(minutes / 60)
      return hours + 'h ' + (minutes % 60) + 'm'
    }

    /** One linear icon family: 14px box, 1.5 stroke, round joins. */
    const svg = (children, size) => h('svg', { width: size ?? 14, height: size ?? 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, children)
    const Icon = {
      folder: (size) => svg([h('path', { key: 'a', d: 'M1.8 4.2a1.2 1.2 0 0 1 1.2-1.2h3l1.5 1.7h5.5a1.2 1.2 0 0 1 1.2 1.2v6a1.2 1.2 0 0 1-1.2 1.2H3a1.2 1.2 0 0 1-1.2-1.2z' })], size),
      alert: (size) => svg([h('path', { key: 'a', d: 'M8 2.5 1.8 13.5h12.4z' }), h('path', { key: 'b', d: 'M8 6.5v3.2M8 11.6v.1' })], size),
      corner: (size) => svg([h('path', { key: 'a', d: 'M3 3v4.5a2 2 0 0 0 2 2h7' }), h('path', { key: 'b', d: 'M9.5 7l2.5 2.5-2.5 2.5' })], size),
      close: (size) => svg([h('path', { key: 'a', d: 'M4 4l8 8M12 4l-8 8' })], size),
      list: (size) => svg([h('path', { key: 'a', d: 'M5.5 4h8M5.5 8h8M5.5 12h8' }), h('path', { key: 'b', d: 'M2.5 4h.01M2.5 8h.01M2.5 12h.01' })], size),
      panel: (size) => svg([h('rect', { key: 'a', x: 2, y: 3, width: 12, height: 10, rx: 1.5 }), h('path', { key: 'b', d: 'M10 3v10' })], size),
      more: (size) => svg([h('circle', { key: 'a', cx: 3.5, cy: 8, r: 1 }), h('circle', { key: 'b', cx: 8, cy: 8, r: 1 }), h('circle', { key: 'c', cx: 12.5, cy: 8, r: 1 })], size),
      search: (size) => svg([h('circle', { key: 'a', cx: 7, cy: 7, r: 4.2 }), h('path', { key: 'b', d: 'M10.2 10.2 13.5 13.5' })], size),
      chevron: (size) => svg([h('path', { key: 'a', d: 'M6 3.5 10.5 8 6 12.5' })], size),
      chevronDown: (size) => svg([h('path', { key: 'a', d: 'M4 6.5 8 10.5l4-4' })], size),
      back: (size) => svg([h('path', { key: 'a', d: 'M10 3.5 5.5 8 10 12.5' })], size),
      plus: (size) => svg([h('path', { key: 'a', d: 'M8 3.2v9.6M3.2 8h9.6' })], size),
      clock: (size) => svg([h('circle', { key: 'a', cx: 8, cy: 8, r: 5.5 }), h('path', { key: 'b', d: 'M8 5v3.2l2 1.2' })], size),
      book: (size) => svg([h('path', { key: 'a', d: 'M3 3.2h4.2a1.8 1.8 0 0 1 1.8 1.8v8.2a1.4 1.4 0 0 0-1.4-1.4H3zM13 3.2H8.8A1.8 1.8 0 0 0 7 5v8.2a1.4 1.4 0 0 1 1.4-1.4H13z' })], size),
      sliders: (size) => svg([h('path', { key: 'a', d: 'M3 5h10M3 11h10' }), h('circle', { key: 'b', cx: 6, cy: 5, r: 1.5, fill: 'currentColor' }), h('circle', { key: 'c', cx: 10.5, cy: 11, r: 1.5, fill: 'currentColor' })], size),
      edit: (size) => svg([h('path', { key: 'a', d: 'M11.2 2.8a1.5 1.5 0 0 1 2.1 2.1L6 12.2 2.8 13.2l1-3.2z' })], size),
      external: (size) => svg([h('path', { key: 'a', d: 'M6.2 3H2.8v10.2h10.2V9.8' }), h('path', { key: 'b', d: 'M9.2 2.8h4v4M13 3l-5.5 5.5' })], size),
      stop: (size) => svg([h('rect', { key: 'a', x: 3.5, y: 3.5, width: 9, height: 9, rx: 1.5 })], size),
      check: (size) => svg([h('path', { key: 'a', d: 'M2.8 8.2l3.3 3.3 7.1-7.1' })], size),
      reopen: (size) => svg([h('path', { key: 'a', d: 'M3 7.5a5 5 0 1 1 1.4 3.8' }), h('path', { key: 'b', d: 'M2.8 3.4v4h4' })], size),
      layers: (size) => svg([h('path', { key: 'a', d: 'M8 2.2 14 5.5 8 8.8 2 5.5z' }), h('path', { key: 'b', d: 'm2.4 8.4 5.6 3.1 5.6-3.1M2.4 11.2 8 14.3l5.6-3.1' })], size),
    }

    /** Shared project-id set for the sidebar mark, refreshed by one poller. */
    let projectSummaries = []
    const projectIds = new Set()
    const projectListeners = new Set()
    let projectTimer = undefined
    let projectApi = null

    let projectError = ''

    function notifyProjects() {
      for (const listener of projectListeners) listener()
    }

    function refreshProjects() {
      if (projectApi === null) return
      projectApi('list', {}).then((value) => {
        const items = value && Array.isArray(value.items) ? value.items : []
        const sameItems = items.length === projectSummaries.length
          && items.every((project, index) => JSON.stringify(project) === JSON.stringify(projectSummaries[index]))
        if (sameItems && projectError === '') return
        projectError = ''
        projectSummaries = items
        projectIds.clear()
        for (const project of items) projectIds.add(project.id)
        notifyProjects()
      }).catch((failure) => {
        const message = errorText(failure)
        if (message === projectError) return
        projectError = message
        notifyProjects()
      })
    }

    function subscribeProjects(listener) {
      projectListeners.add(listener)
      if (projectTimer === undefined) {
        refreshProjects()
        projectTimer = setInterval(refreshProjects, 5000)
      }
      return () => {
        projectListeners.delete(listener)
        if (projectListeners.size === 0 && projectTimer !== undefined) {
          clearInterval(projectTimer)
          projectTimer = undefined
        }
      }
    }

    /** Find an already-open Overview board tab in the right sidebar, if any. */
    function findBoardTab(right, sessionId) {
      try {
        const source = right.openTabs
        const list = source && typeof source.getSnapshot === 'function' ? source.getSnapshot() : []
        const mine = (Array.isArray(list) ? list : []).filter((entry) => entry && entry.kind === 'projectsBoard' && (sessionId === undefined || entry.sessionId === sessionId))
        return mine.length > 0 ? mine[0] : undefined
      } catch { return undefined }
    }

    /** Reveal the Overview board in the right sidebar, optionally navigating it to a thread. */
    function openBoard(ctx, params) {
      const right = ctx.get('sidebarRight')
      if (right !== undefined && right !== null && typeof right.openTab === 'function') {
        try {
          const mountedSource = right.mounted
          const mountedId = mountedSource && typeof mountedSource.getSnapshot === 'function' ? mountedSource.getSnapshot() : undefined
          const existing = findBoardTab(right, mountedId)
          if (params !== undefined) {
            if (existing !== undefined && typeof right.focus === 'function') {
              try { right.focus(existing.tabId) } catch { /* focus best effort */ }
            }
            right.openTab('projectsBoard', { params })
            return
          }
          if (existing !== undefined && typeof right.focus === 'function') {
            right.focus(existing.tabId)
            if (typeof right.isExpanded === 'function' && !right.isExpanded() && typeof right.toggleExpanded === 'function') right.toggleExpanded()
            return
          }
          right.openTab('projectsBoard')
          return
        } catch { return /* keep the current conversation rather than jumping the main area */ }
      }
      const layout = ctx.get('layout')
      if (layout !== undefined && typeof layout.selectPanel === 'function') layout.selectPanel('projects')
    }

    /** Live expansion and active-tab state of the right sidebar, without network traffic. */
    function useRightSidebarState(ctx) {
      const read = useCallback(() => {
        const right = ctx.get('sidebarRight')
        if (!right || typeof right.isExpanded !== 'function') return { expanded: false, activeKind: '', activeTabId: '' }
        let active
        try { active = typeof right.active === 'function' ? right.active() : undefined } catch { active = undefined }
        return {
          expanded: right.isExpanded() === true,
          activeKind: active && active.kind ? String(active.kind) : '',
          activeTabId: active && active.id ? String(active.id) : '',
        }
      }, [ctx])
      const [state, setState] = useState(read)
      const sync = useCallback(() => {
        const next = read()
        setState((prev) => (prev.expanded === next.expanded && prev.activeKind === next.activeKind && prev.activeTabId === next.activeTabId ? prev : next))
      }, [read])
      useEffect(() => {
        const right = ctx.get('sidebarRight')
        const unsubs = []
        if (right) {
          for (const key of ['mounted', 'openTabs']) {
            const source = right[key]
            if (source && typeof source.subscribe === 'function') {
              try { unsubs.push(source.subscribe(sync)) } catch { /* optional observable */ }
            }
          }
        }
        const timer = setInterval(sync, 250)
        return () => {
          clearInterval(timer)
          for (const off of unsubs) { if (typeof off === 'function') off() }
        }
      }, [ctx, sync])
      return { ...state, sync }
    }

    /** Header chip of a coordinator conversation: toggles the Overview panel; orange dot when attention is needed. */
    function ProjectChip(props) {
      const ctx = props.ctx
      const [state, setState] = useState(() => ({ items: projectSummaries, error: projectError }))
      useEffect(() => subscribeProjects(() => setState({ items: projectSummaries, error: projectError })), [])
      const sb = useRightSidebarState(ctx)
      const t = typeof props.t === 'function' ? (key, params) => interpolate(props.t(key, params), params) : props.fallbackT
      const project = state.items.find((entry) => entry.id === props.sessionId)
      if (project === undefined) {
        return state.error === '' ? null : h('span', { className: 'dshp-chip dshp-chip-error', title: state.error }, Icon.alert(), t('chip.error', { message: state.error }))
      }
      const open = sb.expanded && sb.activeKind === 'projectsBoard'
      const attention = project.attentionCount > 0
      const toggle = () => {
        refreshProjects()
        const right = ctx.get('sidebarRight')
        let liveOpen = open
        let liveTabId = sb.activeTabId
        try {
          if (right && typeof right.isExpanded === 'function') {
            const expandedNow = right.isExpanded() === true
            let activeNow
            try { activeNow = typeof right.active === 'function' ? right.active() : undefined } catch { activeNow = undefined }
            liveOpen = expandedNow && Boolean(activeNow && activeNow.kind === 'projectsBoard')
            liveTabId = activeNow && activeNow.id ? String(activeNow.id) : ''
          }
        } catch { /* fall back to last observed state */ }
        if (!liveOpen || !right) { openBoard(ctx); sb.sync(); return }
        try {
          if (liveTabId !== '' && typeof right.hide === 'function') { right.hide(liveTabId); sb.sync(); return }
          if (typeof right.toggleExpanded === 'function') { right.toggleExpanded(); sb.sync(); return }
        } catch { /* fall back to opening */ }
        openBoard(ctx)
        sb.sync()
      }
      const tip = attention ? t('count.attention', { count: project.attentionCount }) + ' · ' + t('chip.toggleTip') : t('chip.toggleTip')
      return h('button', {
        className: 'dshp-chip' + (open ? ' dshp-chip-on' : ''), type: 'button', title: tip,
        'aria-pressed': open, 'aria-expanded': open,
        onClick: toggle,
      },
        Icon.panel(13),
        h('span', null, project.title),
        h('span', { className: 'dshp-chip-detail' }, '· ' + t('chip.threads', { count: project.threadCount })),
        attention ? h('span', { className: 'dshp-chip-dot', 'aria-hidden': true }) : null)
    }

    /** Leading mark on the sidebar row of a project's coordinator session. */
    function ProjectMark(props) {
      const [state, setState] = useState(() => ({ ids: new Set(projectIds), error: projectError }))
      useEffect(() => subscribeProjects(() => setState({ ids: new Set(projectIds), error: projectError })), [])
      if (!state.ids.has(props.sessionId)) {
        return state.error === '' ? null : h('span', { className: 'dshp-mark dshp-mark-error', title: state.error }, '!')
      }
      const label = typeof props.t === 'function' ? props.t('mark.title') : 'Project'
      return h('span', { className: 'dshp-mark', title: label, 'aria-label': label }, 'P')
    }

    /** Relative time for a project row: just now, 5 min ago, 3 days ago. */
    function relativeTime(t, iso) {
      const time = Date.parse(iso)
      if (!Number.isFinite(time)) return ''
      const minutes = Math.max(0, Math.round((Date.now() - time) / 60000))
      if (minutes < 1) return t('list.updated.now')
      if (minutes < 60) return t('list.updated.minutes', { count: minutes })
      const hours = Math.round(minutes / 60)
      if (hours < 24) return t('list.updated.hours', { count: hours })
      const days = Math.round(hours / 24)
      if (days < 14) return t('list.updated.days', { count: days })
      return t('list.updated.weeks', { count: Math.round(days / 7) })
    }

    /** One short status phrase for a thread's right-hand status text. */
    function statusWord(t, thread) {
      if (thread.stage === 'attention') {
        if (thread.reason === 'review') return t('status.review')
        if (thread.reason === 'blocked') return t('status.blocked')
        if (thread.reason === 'failed') return t('status.failed')
        return t('status.answer')
      }
      if (thread.stage === 'working') return t('status.working')
      if (thread.stage === 'ended') return thread.reason === 'dropped' ? t('status.dropped') : t('status.done')
      return t('status.idle')
    }

    /** Status node colour class for one thread. */
    function nodeClass(thread) {
      if (thread.stage === 'attention') return 'dshp-node dshp-node-alert'
      if (thread.stage === 'working') return 'dshp-node dshp-node-working'
      if (thread.stage === 'ended') return 'dshp-node dshp-node-done'
      return 'dshp-node'
    }

    /** Threads of the open project, live; `enabled` skips RPCs inside subagent threads. */
    function useProjectDetail(ctx, sessionId, intervalMs, enabled = true) {
      const api = useMemo(() => makeApi(ctx), [ctx])
      const [notProject, setNotProject] = useState(false)
      const poll = usePolling((signal) => (enabled ? api('detail', { projectId: sessionId }, signal) : Promise.resolve(null)), [api, sessionId, enabled], intervalMs)
      useEffect(() => { setNotProject(/unknown project/u.test(poll.error)) }, [poll.error])
      return { ...poll, api, notProject }
    }

    /** Above the composer: hidden while idle; only appears for running, waiting or suggested threads. */
    function ProjectDock(props) {
      const ctx = props.ctx
      const t = typeof props.t === 'function' ? (key, params) => interpolate(props.t(key, params), params) : props.fallbackT
      const subagent = typeof props.useSession === 'function' ? props.useSession((s) => (s && s.subagent ? s.subagent : null)) : null
      const { data, notProject, reload } = useProjectDetail(ctx, props.sessionId, 2500, subagent === null)
      if (subagent !== null || notProject) return null
      const threads = data && Array.isArray(data.threads) ? data.threads : []
      const suggestions = data && Array.isArray(data.suggestions) ? data.suggestions : []
      const activeThreads = threads.filter((thread) => thread.stage === 'attention' || thread.stage === 'working')
      if (activeThreads.length === 0 && suggestions.length === 0) return null
      const attention = activeThreads.filter((thread) => thread.stage === 'attention')
      const working = activeThreads.filter((thread) => thread.stage === 'working')
      const shown = activeThreads.slice(0, 4)
      const hidden = Math.max(0, activeThreads.length - shown.length)
      const title = data && data.project ? data.project.title : t('dock.title')
      const state = attention.length > 0 ? t('dock.needsYou', { count: attention.length }) : t('dock.working', { count: working.length })
      const open = (thread) => {
        const right = ctx.get('sidebarRight')
        if (right && typeof right.openTab === 'function') { openBoard(ctx, { threadId: thread.id }); return }
        if (!openThreadBeside(ctx, thread, props.sessionId)) openBoard(ctx)
      }
      const row = (thread) => {
        const name = thread.label || thread.name || t('untitled')
        const alert = thread.stage === 'attention'
        return h('li', { key: thread.id },
          h('button', {
            className: 'dshp-strip-line', type: 'button', title: thread.summary || name,
            onClick: () => open(thread),
          },
            h('span', { className: nodeClass(thread), 'aria-hidden': true }),
            h('span', { className: 'dshp-strip-line-name' }, name),
            h('span', { className: 'dshp-strip-line-status' + (alert ? ' dshp-strip-line-status-alert' : '') }, statusWord(t, thread))))
      }
      return h('div', { className: 'dshp-strip' },
        activeThreads.length === 0 ? null : h('div', { className: 'dshp-strip-box' + (shown.length === 0 ? ' dshp-strip-slim' : '') },
          h('div', { className: 'dshp-strip-head' },
            h('span', { className: attention.length > 0 ? 'dshp-node dshp-node-alert' : 'dshp-node dshp-node-working' }),
            h('span', { className: 'dshp-strip-name', title }, title),
            h('span', { className: 'dshp-strip-sub' }, state),
            h('button', { className: 'dshp-link dshp-strip-open', type: 'button', onClick: () => openBoard(ctx, { view: 'list' }) }, t('dock.open'), Icon.chevron(12))),
          shown.length === 0 ? null : h('ul', { className: 'dshp-strip-items' }, shown.map(row)),
          hidden > 0 ? h('button', { className: 'dshp-strip-more', type: 'button', onClick: () => openBoard(ctx, { view: 'list' }) }, t('dock.more', { count: hidden })) : null),
        suggestions.length === 0 ? null : h(SuggestionCard, { t, ctx, projectId: props.sessionId, suggestions, api: makeApi(ctx), reload }))
    }

    /** Suggested threads: one Start per proposal, one button for all of them. */
    function SuggestionCard({ t, ctx, projectId, suggestions, api, reload, embedded }) {
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      if (!Array.isArray(suggestions) || suggestions.length === 0) return null
      const brief = (item) => `${item.title}\n\n${item.why}\n\nYou are a thread of this project. Do this piece of work, report your state with project_report, and finish with a short result summary.`
      const start = async (items) => {
        if (busy !== '') return
        setBusy(items.length === 1 ? items[0].id : 'all')
        setError('')
        try {
          for (const item of items) {
            await api('startThread', { input: { projectId, title: item.title, prompt: brief(item) } })
            await api('dismissSuggestion', { input: { projectId, id: item.id } })
          }
          reload()
        } catch (failure) { setError(errorText(failure)) } finally { setBusy('') }
      }
      const startAll = h('button', { className: 'dshp-btn dshp-btn-compact', type: 'button', disabled: busy !== '', onClick: () => start(suggestions) }, busy === 'all' ? t('suggest.starting') : t('board.startAll'))
      const rows = suggestions.map((item) => h('div', { key: item.id, className: 'dshp-suggest-item' },
        h('span', { className: 'dshp-node dshp-node-hollow', 'aria-hidden': true }),
        h('div', { className: 'dshp-suggest-main' },
          h('div', { className: 'dshp-suggest-name' }, item.title),
          h('div', { className: 'dshp-suggest-why' }, item.estimate === '' ? item.why : item.estimate)),
        h('button', { className: 'dshp-btn dshp-btn-compact', type: 'button', disabled: busy !== '', onClick: () => start([item]) }, busy === item.id ? t('suggest.starting') : t('suggest.start')),
        h('button', { className: 'dshp-icon-btn', type: 'button', disabled: busy !== '', title: t('suggest.dismiss'), 'aria-label': t('suggest.dismiss'), onClick: async () => { try { await api('dismissSuggestion', { input: { projectId, id: item.id } }); reload() } catch (failure) { setError(errorText(failure)) } } }, Icon.close())))
      if (embedded === true) {
        return h('div', { className: 'dshp-suggest dshp-suggest-embedded' },
          error === '' ? null : h('div', { className: 'dshp-notice dshp-notice-error' }, t('error.prefix', { message: error })),
          rows,
          h('div', { className: 'dshp-suggest-foot' }, startAll))
      }
      return h('div', { className: 'dshp-suggest' },
        h('div', { className: 'dshp-suggest-head' }, h('span', { className: 'dshp-label' }, t('suggest.title')), startAll),
        error === '' ? null : h('div', { className: 'dshp-notice dshp-notice-error' }, t('error.prefix', { message: error })),
        rows,
        h('div', { className: 'dshp-suggest-foot' }, h('span', { className: 'dshp-muted' }, t('suggest.after'))))
    }

    /** Inline markdown: **bold**, `code`, [text](url). Anything else stays literal. */
    function InlineText({ text }) {
      if (typeof text !== 'string' || text === '') return null
      const parts = []
      const pattern = /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g
      let last = 0
      let key = 0
      let match
      while ((match = pattern.exec(text)) !== null) {
        if (match.index > last) parts.push(text.slice(last, match.index))
        if (match[1] !== undefined) parts.push(h('strong', { key: key++ }, match[1]))
        else if (match[2] !== undefined) parts.push(h('code', { key: key++, className: 'dshp-code' }, match[2]))
        else parts.push(h('a', { key: key++, className: 'dshp-link', href: match[4], target: '_blank', rel: 'noreferrer' }, match[3]))
        last = pattern.lastIndex
      }
      if (last < text.length) parts.push(text.slice(last))
      return h('span', null, parts)
    }

    /** One long entry: two lines by default, expandable on click. */
    function ClampedText({ text }) {
      const [open, setOpen] = useState(false)
      const long = typeof text === 'string' && text.length > 140
      return h('span', {
        className: long && !open ? 'dshp-clamp' : undefined,
        title: long && !open ? text : undefined,
        onClick: long ? () => setOpen((value) => !value) : undefined,
        style: long ? { cursor: 'pointer' } : undefined,
      }, h(InlineText, { text }))
    }

    /** Start a standalone project thread directly (inherits project rules & memory). */
    function NewThreadComposer({ t, projectId, api, ctx, reload, onClose, openBeside, onStarted }) {
      const [title, setTitle] = useState('')
      const [prompt, setPrompt] = useState('')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const submit = async () => {
        if (busy || title.trim() === '' || prompt.trim() === '') return
        setBusy(true)
        setError('')
        try {
          const res = await api('startThread', { input: { projectId, title: title.trim(), prompt: prompt.trim() } })
          setTitle('')
          setPrompt('')
          if (reload) reload()
          if (openBeside && res && res.childSessionId) {
            openThreadBeside(ctx, { id: res.childSessionId, parentId: projectId, mode: 'continuable' }, projectId)
          } else if (typeof onStarted === 'function' && res && res.childSessionId) {
            onStarted(res.childSessionId)
          }
          if (onClose) onClose()
        } catch (failure) {
          setError(errorText(failure))
        } finally {
          setBusy(false)
        }
      }
      return h('div', { className: 'dshp-new-thread' },
        h('div', { className: 'dshp-new-thread-head' },
          h('span', { className: 'dshp-label' }, t('thread.new')),
          onClose ? h('button', { className: 'dshp-icon-btn', type: 'button', 'aria-label': t('action.cancel'), onClick: onClose }, Icon.close(13)) : null),
        h('div', { className: 'dshp-muted', style: { marginTop: -4 } }, t('thread.new.sub')),
        error === '' ? null : h('div', { className: 'dshp-notice dshp-notice-error' }, t('error.prefix', { message: error })),
        h('input', {
          className: 'dshp-input', value: title, placeholder: t('thread.new.title.ph'), 'aria-label': t('thread.new.title.ph'), disabled: busy,
          onChange: (event) => setTitle(event.target.value),
        }),
        h('textarea', {
          className: 'dshp-textarea', style: { minHeight: 68 }, value: prompt, placeholder: t('thread.new.prompt.ph'), 'aria-label': t('thread.new.prompt.ph'), disabled: busy,
          onChange: (event) => setPrompt(event.target.value),
          onKeyDown: (event) => { if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') void submit() },
        }),
        h('div', { className: 'dshp-actions', style: { justifyContent: 'flex-end' } },
          onClose ? h('button', { className: 'dshp-btn dshp-btn-compact dshp-btn-ghost', type: 'button', disabled: busy, onClick: onClose }, t('action.cancel')) : null,
          h('button', { className: 'dshp-btn dshp-btn-compact dshp-btn-solid', type: 'button', disabled: busy || title.trim() === '' || prompt.trim() === '', onClick: submit }, t('thread.new.submit'))))
    }

    /** The project's record: dated decisions, results, memory, instructions + inline quick-add memory. */
    function ProjectArchive({ t, detail, api, reload }) {
      const [showAll, setShowAll] = useState(false)
      const [kind, setKind] = useState('decision')
      const [note, setNote] = useState('')
      const [saving, setSaving] = useState(false)
      const [err, setErr] = useState('')
      const [editingRules, setEditingRules] = useState(false)
      const [rulesDraft, setRulesDraft] = useState('')
      const memory = Array.isArray(detail.memory) ? detail.memory : []
      const projectId = detail.project && detail.project.id
      const addMemory = async () => {
        if (!api || !projectId || note.trim() === '' || saving) return
        setSaving(true)
        setErr('')
        try {
          await api('memoryAdd', { input: { projectId, kind, text: note.trim() } })
          setNote('')
          if (reload) reload()
        } catch (failure) { setErr(errorText(failure)) } finally { setSaving(false) }
      }
      const decisions = memory.filter((entry) => entry.kind === 'decision')
      const notes = memory.filter((entry) => entry.kind !== 'decision')
      const threads = Array.isArray(detail.threads) ? detail.threads : []
      const results = threads.filter((thread) => thread.state === 'ready' || thread.state === 'dropped')
      const instructions = detail.project && detail.project.instructions !== '' ? detail.project.instructions : ''
      const day = (iso) => { const time = Date.parse(iso); return Number.isFinite(time) ? new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '' }
      const limit = showAll ? 50 : 3
      const rows = []
      const layer = (label, count, children) => rows.push(h('div', { key: label, className: 'dshp-rec-row' },
        h('div', { className: 'dshp-rec-label' }, label, count > 1 ? h('span', { className: 'dshp-sec-n' }, ' ' + count) : null),
        h('div', { className: 'dshp-rec-val' }, children)))
      if (decisions.length > 0) layer(t('archive.decisions'), decisions.length,
        decisions.slice(0, limit).map((entry) => h('div', { key: entry.id, className: 'dshp-record-entry' },
          day(entry.at) === '' ? null : h('span', { className: 'dshp-record-date' }, day(entry.at)),
          h('span', { className: 'dshp-record-text' }, h(ClampedText, { text: entry.text })))))
      if (results.length > 0) layer(t('archive.results'), results.length,
        results.slice(0, limit).map((thread) => h('div', { key: thread.id, className: 'dshp-record-entry' },
          h('span', { className: 'dshp-record-from', title: thread.label || thread.name }, thread.label || thread.name || t('untitled')),
          h('span', { className: 'dshp-record-text' }, h(ClampedText, { text: thread.summary === '' ? '—' : thread.summary })))))
      if (notes.length > 0) layer(t('archive.memory'), notes.length,
        notes.slice(0, limit).map((entry) => h('div', { key: entry.id, className: 'dshp-record-text' }, h(ClampedText, { text: entry.text }))))
      if (instructions !== '') layer(t('archive.instructions'), 1, h('div', { className: 'dshp-record-text' }, h(ClampedText, { text: instructions })))
      const total = decisions.length + results.length + notes.length + (instructions === '' ? 0 : 1)
      const saveRules = async () => {
        if (!api || !projectId || saving) return
        setSaving(true)
        setErr('')
        try {
          await api('update', { input: { projectId, instructions: rulesDraft } })
          setEditingRules(false)
          if (reload) reload()
        } catch (failure) { setErr(errorText(failure)) } finally { setSaving(false) }
      }
      const assetSummary = (decisions.length > 0 || notes.length > 0 || instructions !== '')
        ? h('div', { className: 'dshp-asset-bar' },
            Icon.book(13),
            h('span', null, t('context.assetSummary', {
              decisions: decisions.length,
              notes: notes.length,
              rules: instructions !== '' ? t('context.withRules') : '',
            })))
        : null
      const quickAdd = api && projectId ? h('div', { className: 'dshp-quick-mem' },
        h('select', { className: 'dshp-select', value: kind, onChange: (event) => setKind(event.target.value) },
          h('option', { value: 'decision' }, t('memory.decision')),
          h('option', { value: 'convention' }, t('memory.convention')),
          h('option', { value: 'finding' }, t('memory.finding'))),
        h('input', {
          className: 'dshp-input', value: note, placeholder: t('archive.addMemory'), disabled: saving,
          onChange: (event) => setNote(event.target.value),
          onKeyDown: (event) => { if (event.key === 'Enter') void addMemory() },
        }),
        h('button', { className: 'dshp-btn dshp-btn-compact', type: 'button', disabled: saving || note.trim() === '', onClick: addMemory }, t('action.add'))) : null
      return h('section', { className: 'dshp-sec' },
        h('div', { className: 'dshp-sheet-head-row' },
          h('h4', { className: 'dshp-sec-h' }, t('archive.title')),
          api && projectId && !editingRules ? h('button', {
            className: 'dshp-link', type: 'button',
            onClick: () => { setRulesDraft(instructions); setEditingRules(true) },
          }, Icon.sliders(12), t('archive.editRules')) : null),
        assetSummary,
        err === '' ? null : h('div', { className: 'dshp-notice dshp-notice-error' }, t('error.prefix', { message: err })),
        editingRules ? h('div', { className: 'dshp-new-thread' },
          h('span', { className: 'dshp-label' }, t('section.rules')),
          h('textarea', { className: 'dshp-textarea', value: rulesDraft, onChange: (event) => setRulesDraft(event.target.value) }),
          h('div', { className: 'dshp-actions', style: { justifyContent: 'flex-end' } },
            h('button', { className: 'dshp-btn dshp-btn-compact dshp-btn-ghost', type: 'button', disabled: saving, onClick: () => setEditingRules(false) }, t('action.cancel')),
            h('button', { className: 'dshp-btn dshp-btn-compact dshp-btn-solid', type: 'button', disabled: saving, onClick: saveRules }, t('action.save')))) : null,
        rows.length === 0
          ? h('div', { className: 'dshp-record' }, h('div', { className: 'dshp-empty', style: { border: 'none' } }, t('archive.empty')), quickAdd)
          : h('div', { className: 'dshp-record' }, rows, quickAdd),
        total > 3 ? h('button', { className: 'dshp-link dshp-record-more', type: 'button', onClick: () => setShowAll((value) => !value) }, showAll ? t('archive.less') : t('archive.more', { count: total })) : null)
    }

    /** Canonical right-sidebar address of one thread's conversation. */
    function threadAddress(thread, projectId) {
      const query = `parent=${encodeURIComponent(thread.parentId || projectId)}&mode=${encodeURIComponent(thread.mode === 'continuable' || thread.mode === 'one-shot' ? thread.mode : 'unknown')}`
      return `dsh-resource://subagentchat/session/${encodeURIComponent(thread.id)}?${query}`
    }

    /** Open one thread beside the coordinator, never in place of it. */
    function openThreadBeside(ctx, thread, projectId) {
      try {
        const right = ctx.get('sidebarRight')
        if (right === undefined || right === null || typeof right.openResource !== 'function') return false
        right.openResource(threadAddress(thread, projectId), { kind: 'subagentchat', destination: 'sidebar' })
        return true
      } catch { return false }
    }

    /** Flat thread row: status icon + title + right status text, with quiet icon actions on hover. */
    function BoardThread({ t, thread, projectId, api, ctx, reload, onError, onOpen, selected }) {
      const [busy, setBusy] = useState(false)
      const [confirmStop, setConfirmStop] = useState(false)
      const [renaming, setRenaming] = useState(false)
      const [draft, setDraft] = useState('')
      useEffect(() => {
        if (!confirmStop) return undefined
        const timer = setTimeout(() => setConfirmStop(false), 3500)
        return () => clearTimeout(timer)
      }, [confirmStop])
      const alert = thread.stage === 'attention'
      const name = thread.label || thread.name || t('untitled')
      const run = async (method, input) => {
        if (busy) return false
        setBusy(true)
        if (onError) onError('')
        try { await api(method, { input }); setConfirmStop(false); if (reload) reload(); return true } catch (failure) { if (onError) onError(errorText(failure)); return false } finally { setBusy(false) }
      }
      const startRename = (event) => {
        if (event) event.stopPropagation()
        setDraft(name)
        setRenaming(true)
      }
      const saveRename = async () => {
        const next = draft.trim()
        if (next === '' || next === name) { setRenaming(false); return }
        const ok = await run('renameThread', { projectId, childSessionId: thread.id, title: next })
        if (ok) setRenaming(false)
      }
      const open = () => {
        if (typeof onOpen === 'function') { onOpen(thread); return }
        if (!openThreadBeside(ctx, thread, projectId) && onError) onError('sidebarRight service unavailable')
      }
      const openSeparate = (event) => {
        if (event) event.stopPropagation()
        if (!openThreadBeside(ctx, thread, projectId) && onError) onError('sidebarRight service unavailable')
      }
      return h('li', { className: 'dshp-row-item' + (selected ? ' dshp-row-item-on' : '') },
        h('div', { className: 'dshp-row-line' + (busy || confirmStop ? ' dshp-row-line-armed' : '') + (renaming ? ' dshp-row-line-renaming' : '') },
          renaming
            ? h('input', {
                className: 'dshp-input dshp-row-rename', value: draft, 'aria-label': t('thread.rename.ph'), placeholder: t('thread.rename.ph'), disabled: busy,
                onChange: (event) => setDraft(event.target.value),
                onClick: (event) => event.stopPropagation(),
                onKeyDown: (event) => {
                  if (event.key === 'Enter' && !(event.nativeEvent && event.nativeEvent.isComposing) && !event.isComposing) void saveRename()
                  if (event.key === 'Escape') setRenaming(false)
                },
              })
            : h('button', {
                className: 'dshp-thread-open', type: 'button',
                title: thread.resolved && thread.resolutionNote ? name + ' — ' + thread.resolutionNote : (thread.summary && thread.summary !== '' ? name + ' — ' + thread.summary : name),
                onClick: open,
              },
                h('span', { className: 'dshp-row-icon', 'aria-hidden': true }, h('span', { className: nodeClass(thread) })),
                h('span', { className: 'dshp-thread-name dshp-clamp-1' }, name)),
          h('span', { className: 'dshp-row-status' + (alert ? ' dshp-row-status-alert' : '') }, statusWord(t, thread)),
          h('div', { className: 'dshp-row-actions' + (busy || confirmStop ? ' dshp-row-actions-on' : '') },
            h('button', {
              className: 'dshp-icon-btn dshp-icon-btn-sm', type: 'button', disabled: busy,
              title: t('action.rename'), 'aria-label': t('action.rename'),
              onClick: startRename,
            }, Icon.edit(12)),
            thread.stage !== 'ended'
              ? h('button', {
                  className: 'dshp-icon-btn dshp-icon-btn-sm', type: 'button', disabled: busy,
                  title: thread.stage === 'attention' && thread.reason === 'review' ? t('action.accept') : t('action.resolve'),
                  'aria-label': thread.stage === 'attention' && thread.reason === 'review' ? t('action.accept') : t('action.resolve'),
                  onClick: (event) => { if (event) event.stopPropagation(); void run('resolveThread', { projectId, childSessionId: thread.id, resolved: true }) },
                }, Icon.check(12))
              : thread.reason === 'resolved'
                ? h('button', {
                    className: 'dshp-icon-btn dshp-icon-btn-sm', type: 'button', disabled: busy,
                    title: t('action.reopen'), 'aria-label': t('action.reopen'),
                    onClick: (event) => { if (event) event.stopPropagation(); void run('resolveThread', { projectId, childSessionId: thread.id, resolved: false }) },
                  }, Icon.reopen(12))
                : null,
            thread.running === true
              ? (confirmStop
                ? h('button', {
                    className: 'dshp-icon-btn dshp-icon-btn-sm dshp-icon-btn-danger dshp-confirm-btn', type: 'button', disabled: busy,
                    title: t('action.confirmStop'), 'aria-label': t('action.confirmStop'),
                    onClick: (event) => { if (event) event.stopPropagation(); void run('interrupt', { projectId, childSessionId: thread.id }) },
                  }, Icon.check(12))
                : h('button', {
                    className: 'dshp-icon-btn dshp-icon-btn-sm', type: 'button', title: t('thread.stopTip'), 'aria-label': t('action.stop'), disabled: busy,
                    onClick: (event) => { if (event) event.stopPropagation(); setConfirmStop(true) },
                  }, Icon.stop(12)))
              : null,
            h('button', {
              className: 'dshp-icon-btn dshp-icon-btn-sm', type: 'button', title: t('thread.openInTab'), 'aria-label': t('thread.openInTab'),
              onClick: openSeparate,
            }, Icon.external(12)))))
    }

    /** Fixed Chat view for the embedded thread conversation (no Trajectory tabs inside Overview). */
    function FixedChatView(props) {
      return props.renderSlot('conversation.session', { view: 'chat' })
    }

    /** Native DSH conversation body for a thread session, bound by the enclosing SessionProvider. */
    function ThreadConversationContent(props) {
      const { sessionId, useSession, useConversation, useSessions, renderFactorySlot, openWorkspace } = props
      const session = useSession((value) => value)
      const conversation = useConversation((value) => value)
      const active = Boolean(conversation && conversation.activeTargets && conversation.activeTargets.size > 0)
        || Boolean(session && (!session.blank && !session.awaitingFirstTurn))
        || Boolean(session && session.running)
      const shellPhase = active ? 'active' : session && session.promptAttempted ? 'engaging' : 'blank'
      const summaryBlank = useSessions((state) => (state && state.byId && state.byId[sessionId] ? state.byId[sessionId].blank : undefined))
      const openState = session && session.openState ? session.openState : ''
      const settling = shellPhase === 'blank' && openState === 'loading' && summaryBlank !== true
      const hero = shellPhase === 'blank' && (openState === 'open' || summaryBlank === true)
      const phase = settling ? 'settling' : hero ? 'hero' : 'active'
      const onWorkspace = typeof openWorkspace === 'function' ? openWorkspace : () => Promise.resolve()
      return renderFactorySlot('conversation.content', { variant: 'embedded', phase, hero, onWorkspaceSelected: onWorkspace }, {
        slots: { views: FixedChatView },
      })
    }

    /** Retain a thread's SessionReference with conversation assembly for as long as it is viewed. */
    function useThreadSessionRef(ctx, thread, projectId) {
      const targetKey = thread ? (thread.parentId || projectId) + ':' + thread.id + ':' + thread.mode : ''
      const threadRef = useRef(thread)
      threadRef.current = thread
      const [state, setState] = useState({ key: '', ref: undefined, error: '' })
      useEffect(() => {
        const current = threadRef.current
        if (!current || targetKey === '') { setState({ key: '', ref: undefined, error: '' }); return undefined }
        const sessions = ctx.get('sessions')
        if (!sessions || typeof sessions.retain !== 'function') {
          setState({ key: targetKey, ref: undefined, error: '' })
          return undefined
        }
        const controller = new AbortController()
        const target = {
          parentSessionId: current.parentId || projectId,
          childSessionId: current.id,
          mode: current.mode === 'continuable' || current.mode === 'one-shot' ? current.mode : 'unknown',
        }
        let ref
        try {
          ref = sessions.retain(target, { source: 'sidebarChat', facets: { conversation: true }, signal: controller.signal })
        } catch (failure) {
          setState({ key: targetKey, ref: undefined, error: errorText(failure) })
          return undefined
        }
        setState({ key: targetKey, ref, error: '' })
        return () => {
          controller.abort()
          try { ref.release() } catch { /* already released */ }
        }
      }, [ctx, targetKey, projectId])
      return state
    }

    /** Thread conversation in place inside the Overview panel, with switcher dropdown and its own composer. */
    function ThreadDetailView(props) {
      const { t, ctx, projectId, thread, threads, loading, onBack, onSelectThread, renderSlot, SessionProvider, api, reload } = props
      const retained = useThreadSessionRef(ctx, thread, projectId)
      const [replyText, setReplyText] = useState('')
      const [busy, setBusy] = useState(false)
      const [confirmStop, setConfirmStop] = useState(false)
      const [renaming, setRenaming] = useState(false)
      const [titleDraft, setTitleDraft] = useState('')
      const [sendError, setSendError] = useState('')
      useEffect(() => { setReplyText(''); setSendError(''); setConfirmStop(false); setRenaming(false) }, [thread ? thread.id : ''])
      useEffect(() => {
        if (!confirmStop) return undefined
        const timer = setTimeout(() => setConfirmStop(false), 3500)
        return () => clearTimeout(timer)
      }, [confirmStop])
      const runAction = async (method, input) => {
        if (busy) return false
        setBusy(true)
        setSendError('')
        try { await api(method, { input }); setConfirmStop(false); if (reload) reload(); return true } catch (failure) { setSendError(errorText(failure)); return false } finally { setBusy(false) }
      }
      const sendReply = async () => {
        const text = replyText.trim()
        if (text === '' || busy || !thread) return
        const ok = await runAction('message', { projectId, childSessionId: thread.id, text })
        if (ok) setReplyText('')
      }
      const startRename = () => {
        if (!thread) return
        setTitleDraft(thread.label || thread.name || '')
        setRenaming(true)
      }
      const saveRename = async () => {
        if (!thread) return
        const current = thread.label || thread.name || ''
        const next = titleDraft.trim()
        if (next === '' || next === current) { setRenaming(false); return }
        const ok = await runAction('renameThread', { projectId, childSessionId: thread.id, title: next })
        if (ok) setRenaming(false)
      }
      const canEmbed = thread !== undefined && typeof renderSlot === 'function' && typeof SessionProvider === 'function' && retained.ref !== undefined
      return h('div', { className: 'dshp-thread-view' },
        h('div', { className: 'dshp-tv-head' },
          h('button', { className: 'dshp-icon-btn', type: 'button', title: t('thread.back'), 'aria-label': t('thread.back'), onClick: onBack }, Icon.back(14)),
          renaming
            ? h('input', {
                className: 'dshp-tv-rename', value: titleDraft, 'aria-label': t('thread.rename.ph'), placeholder: t('thread.rename.ph'), disabled: busy,
                onChange: (event) => setTitleDraft(event.target.value),
                onKeyDown: (event) => {
                  if (event.key === 'Enter' && !(event.nativeEvent && event.nativeEvent.isComposing) && !event.isComposing) void saveRename()
                  if (event.key === 'Escape') setRenaming(false)
                },
              })
            : h('div', { className: 'dshp-tv-select-wrap' },
                h('select', {
                  className: 'dshp-tv-select', value: thread ? thread.id : (props.selectedId || '__all__'), 'aria-label': t('thread.switch'),
                  onChange: (event) => {
                    const value = event.target.value
                    if (value === '__all__') onBack()
                    else onSelectThread(value)
                  },
                },
                  thread === undefined && props.selectedId ? h('option', { value: props.selectedId }, t('loading')) : null,
                  h('option', { value: '__all__' }, t('thread.back') + (threads.length > 0 ? ' (' + threads.length + ')' : '')),
                  threads.map((item) => h('option', { key: item.id, value: item.id },
                    (item.label || item.name || t('untitled')) + (item.stage === 'attention' || item.stage === 'ended' ? ' · ' + statusWord(t, item) : '')))),
                h('span', { className: 'dshp-tv-select-chevron', 'aria-hidden': true }, Icon.chevronDown(12))),
          h('div', { className: 'dshp-tv-actions' },
            thread
              ? h('button', {
                  className: 'dshp-icon-btn', type: 'button', disabled: busy,
                  title: t('action.rename'), 'aria-label': t('action.rename'),
                  onClick: startRename,
                }, Icon.edit(13))
              : null,
            thread && thread.stage !== 'ended'
              ? h('button', {
                  className: 'dshp-icon-btn', type: 'button', disabled: busy,
                  title: thread.stage === 'attention' && thread.reason === 'review' ? t('action.accept') : t('action.resolve'),
                  'aria-label': thread.stage === 'attention' && thread.reason === 'review' ? t('action.accept') : t('action.resolve'),
                  onClick: () => { void runAction('resolveThread', { projectId, childSessionId: thread.id, resolved: true }) },
                }, Icon.check(13))
              : thread && thread.reason === 'resolved'
                ? h('button', {
                    className: 'dshp-icon-btn', type: 'button', disabled: busy,
                    title: t('action.reopen'), 'aria-label': t('action.reopen'),
                    onClick: () => { void runAction('resolveThread', { projectId, childSessionId: thread.id, resolved: false }) },
                  }, Icon.reopen(13))
                : null,
            thread && thread.running === true
              ? (confirmStop
                ? h('button', {
                    className: 'dshp-icon-btn dshp-confirm-btn', type: 'button', title: t('action.confirmStop'), 'aria-label': t('action.confirmStop'), disabled: busy,
                    onClick: () => { void runAction('interrupt', { projectId, childSessionId: thread.id }) },
                  }, Icon.check(13))
                : h('button', { className: 'dshp-icon-btn', type: 'button', title: t('thread.stopTip'), 'aria-label': t('action.stop'), disabled: busy, onClick: () => setConfirmStop(true) }, Icon.stop(13)))
              : null,
            thread
              ? h('button', {
                  className: 'dshp-icon-btn', type: 'button', title: t('thread.openInTab'), 'aria-label': t('thread.openInTab'),
                  onClick: () => { if (!openThreadBeside(ctx, thread, projectId)) setSendError('sidebarRight service unavailable') },
                }, Icon.external(13))
              : null)),
        h('div', { className: 'dshp-tv-body' },
          sendError === '' ? null : h('div', { className: 'dshp-notice dshp-notice-error', role: 'alert', style: { margin: '8px 12px 0', flex: 'none' } }, t('error.prefix', { message: sendError })),
          thread === undefined
            ? h('div', { className: 'dshp-empty' },
                h('div', null, loading ? t('loading') : t('thread.missing')),
                loading ? null : h('button', { className: 'dshp-btn dshp-btn-compact dshp-btn-ghost', type: 'button', style: { marginTop: 10 }, onClick: onBack }, t('thread.back')))
            : canEmbed
              ? h(SessionProvider, { session: retained.ref, key: thread.id }, renderSlot('dsh-projects.thread.conversation', {}))
              : h('div', { className: 'dshp-tv-fallback' },
                  h('div', { className: 'dshp-tv-fb-status' },
                    h('span', { className: nodeClass(thread), 'aria-hidden': true }),
                    h('span', null, statusWord(t, thread)),
                    h('span', { className: 'dshp-muted' }, thread.label || thread.name || '')),
                  thread.summary === '' ? null : h('div', { className: 'dshp-tv-fb-block' }, h(ClampedText, { text: thread.summary })),
                  thread.humanAction === '' ? null : h('div', { className: 'dshp-tv-fb-block' }, h(ClampedText, { text: thread.humanAction })),
                  retained.error === '' ? null : h('div', { className: 'dshp-muted' }, retained.error),
                  thread.continuable === true
                    ? h('div', { className: 'dshp-tv-fb-reply' },
                        h('input', {
                          className: 'dshp-input', value: replyText, placeholder: t('reply.ph'), disabled: busy,
                          onChange: (event) => setReplyText(event.target.value),
                          onKeyDown: (event) => { if (event.key === 'Enter' && !(event.nativeEvent && event.nativeEvent.isComposing) && !event.isComposing) void sendReply() },
                        }),
                        h('button', { className: 'dshp-btn dshp-btn-solid', type: 'button', disabled: busy || replyText.trim() === '', onClick: sendReply }, t('action.send')))
                    : null)))
    }

    /** Read tab navigation info when hosted in the right sidebar (absent in bare unit tests). */
    function useOptionalTabInfo(hook) {
      if (typeof hook !== 'function') return undefined
      try { return hook() } catch { return undefined }
    }
    /** The Overview panel: flat grouped thread list with search, and in-place thread conversations. */
    function ProjectBoard(props) {
      const ctx = props.ctx
      const t = typeof props.t === 'function' ? (key, params) => interpolate(props.t(key, params), params) : props.fallbackT
      const api = useMemo(() => makeApi(ctx), [ctx])
      const sessionId = props.sessionId
      const [actionError, setActionError] = useState('')
      const [tab, setTab] = useState('threads')
      const [query, setQuery] = useState('')
      const [addingThread, setAddingThread] = useState(false)
      const [selectedId, setSelectedId] = useState('')
      const [pendingId, setPendingId] = useState('')
      const { data, error, loading, reload } = usePolling((signal) => api('detail', { projectId: sessionId }, signal), [api, sessionId], 2500)
      const tabInfo = useOptionalTabInfo(props.useTabInfo)
      const navRevision = tabInfo && tabInfo.tab && tabInfo.tab.navigation ? tabInfo.tab.navigation.revision : 0
      const openPanel = () => { const layout = ctx.get('layout'); if (layout && typeof layout.selectPanel === 'function') layout.selectPanel('projects') }

      useEffect(() => { setSelectedId(''); setQuery(''); setTab('threads'); setPendingId('') }, [sessionId])
      useEffect(() => {
        if (pendingId === '') return undefined
        const timer = setTimeout(() => setPendingId(''), 15000)
        return () => clearTimeout(timer)
      }, [pendingId])
      useEffect(() => {
        if (navRevision === 0 || !tabInfo || !tabInfo.tab || !tabInfo.tab.navigation) return
        const params = tabInfo.tab.navigation.params
        if (!params || typeof params !== 'object') return
        if (typeof params.threadId === 'string' && params.threadId !== '') {
          setSelectedId(params.threadId)
          setTab('threads')
          setQuery('')
        } else if (params.view === 'list' || params.threadId === null) {
          setSelectedId('')
          setTab('threads')
          setQuery('')
        }
      }, [navRevision])

      if (error !== '' && /unknown project/u.test(error)) {
        return h('div', { className: 'dshp-board' },
          h('div', { className: 'dshp-board-scroll' },
            h('div', { className: 'dshp-empty' }, t('board.empty')),
            h('div', { className: 'dshp-actions', style: { justifyContent: 'center' } },
              h('button', { className: 'dshp-btn', type: 'button', onClick: openPanel }, t('board.openPanel')))))
      }
      const detail = data
      const project = detail && detail.project
      const threads = detail && Array.isArray(detail.threads) ? detail.threads : []
      const suggestions = detail && Array.isArray(detail.suggestions) ? detail.suggestions : []
      const memory = detail && Array.isArray(detail.memory) ? detail.memory : []
      const contextCount = memory.length + (project && project.instructions !== '' ? 1 : 0)

      if (selectedId !== '') {
        const selectedThread = threads.find((thread) => thread.id === selectedId)
        const awaitingThread = selectedThread === undefined && pendingId !== '' && selectedId === pendingId
        return h('div', { className: 'dshp-board dshp-board-detail' },
          h(ThreadDetailView, {
            t, ctx, projectId: sessionId, thread: selectedThread, threads, loading: loading || awaitingThread, selectedId,
            onBack: () => setSelectedId(''),
            onSelectThread: (id) => setSelectedId(id),
            renderSlot: props.renderSlot, SessionProvider: props.SessionProvider,
            api, reload,
          }))
      }

      const needle = query.trim().toLowerCase()
      const matches = (thread) => needle === '' || [thread.label, thread.name, thread.summary, thread.humanAction].filter(Boolean).join(' ').toLowerCase().includes(needle)
      const attention = threads.filter((thread) => thread.stage === 'attention')
      const needsDecision = threads.filter((thread) => thread.stage === 'attention' && thread.reason !== 'review' && matches(thread))
      const readyReview = threads.filter((thread) => thread.stage === 'attention' && thread.reason === 'review' && matches(thread))
      const working = threads.filter((thread) => thread.stage === 'working' && matches(thread))
      const idle = threads.filter((thread) => thread.stage === 'idle' && matches(thread))
      const done = threads.filter((thread) => thread.stage === 'ended' && matches(thread))
      const shownTotal = needsDecision.length + readyReview.length + working.length + idle.length + done.length

      const group = (title, items) => items.length === 0 ? null : h('div', { key: title, className: 'dshp-group' },
        h('h5', { className: 'dshp-sub-h' }, h('span', null, title), h('span', { className: 'dshp-sec-n' }, String(items.length))),
        h('ul', { className: 'dshp-list' }, items.map((thread) => h(BoardThread, {
          key: thread.id, t, thread, projectId: sessionId, api, ctx, reload,
          onError: setActionError, onOpen: (item) => setSelectedId(item.id), selected: thread.id === selectedId,
        }))))

      return h('div', { className: 'dshp-board' },
        h('div', { className: 'dshp-board-head' },
          project === undefined
            ? null
            : h('header', { className: 'dshp-proj' },
                h('span', { className: 'dshp-proj-avatar', 'aria-hidden': true }, Icon.layers(15)),
                h('div', { className: 'dshp-proj-main' },
                  h('h2', { className: 'dshp-proj-name' }, project.title),
                  project.workspacePath ? h('p', { className: 'dshp-proj-path', title: project.workspacePath }, project.workspacePath) : null),
                h('button', { className: 'dshp-btn dshp-btn-compact dshp-btn-ghost', type: 'button', onClick: openPanel }, t('board.openList'))),
          project === undefined ? null : h('div', { className: 'dshp-tabs', role: 'tablist' },
            h('button', {
              className: 'dshp-tab' + (tab === 'threads' ? ' dshp-tab-on' : ''), type: 'button', role: 'tab', 'aria-selected': tab === 'threads',
              onClick: () => setTab('threads'),
            }, t('tab.threads'), h('span', { className: 'dshp-tab-n' + (attention.length > 0 ? ' dshp-tab-n-alert' : '') }, String(threads.length))),
            h('button', {
              className: 'dshp-tab' + (tab === 'context' ? ' dshp-tab-on' : ''), type: 'button', role: 'tab', 'aria-selected': tab === 'context',
              onClick: () => setTab('context'),
            }, t('tab.context'), contextCount > 0 ? h('span', { className: 'dshp-tab-n' }, String(contextCount)) : null)),
          project === undefined || tab !== 'threads' ? null : h('div', { className: 'dshp-bsearch-row' },
            h('label', { className: 'dshp-bsearch' },
              Icon.search(13),
              h('input', { className: 'dshp-bsearch-input', type: 'search', value: query, placeholder: t('board.searchThreads'), 'aria-label': t('board.searchThreads'), onChange: (event) => setQuery(event.target.value) })),
            h('button', { className: 'dshp-icon-btn dshp-board-add', type: 'button', title: t('thread.new'), 'aria-label': t('thread.new'), 'aria-expanded': addingThread, onClick: () => setAddingThread((value) => !value) }, Icon.plus(15)))),
        h('div', { className: 'dshp-board-scroll' },
          error === '' ? null : h('div', { className: 'dshp-notice dshp-notice-error', role: 'alert' }, t('error.prefix', { message: error })),
          actionError === '' ? null : h('div', { className: 'dshp-notice dshp-notice-error', role: 'alert' }, t('error.prefix', { message: actionError })),
          project === undefined
            ? h('div', { className: 'dshp-empty' }, loading ? t('loading') : t('board.empty'))
            : tab !== 'threads'
              ? h('div', { className: 'dshp-bpad' }, h(ProjectArchive, { t, detail, api, reload }))
              : h('div', { className: 'dshp-blist' },
                  addingThread
                    ? h(NewThreadComposer, { t, projectId: sessionId, api, ctx, reload, openBeside: false, onStarted: (id) => { setAddingThread(false); setPendingId(id); setSelectedId(id); setQuery(''); reload() }, onClose: () => setAddingThread(false) })
                    : threads.length === 0
                      ? h('div', { className: 'dshp-welcome' },
                          h('div', { className: 'dshp-welcome-icon', 'aria-hidden': true }, Icon.layers(20)),
                          h('div', { className: 'dshp-welcome-title' }, t('board.welcomeTitle')),
                          h('p', { className: 'dshp-welcome-sub' }, t('board.idleHint')),
                          h('button', { className: 'dshp-btn dshp-btn-compact dshp-btn-ghost', type: 'button', onClick: () => setAddingThread(true) }, Icon.plus(12), t('thread.new')))
                      : shownTotal === 0 && needle !== '' ? h('div', { className: 'dshp-empty' }, t('board.noMatch')) : null,
                  group(t('board.needsDecision'), needsDecision),
                  group(t('board.readyReview'), readyReview),
                  group(t('board.working'), working),
                  group(t('board.idle'), idle),
                  group(t('board.done'), done),
                  suggestions.length === 0 ? null : h('div', { className: 'dshp-group' },
                    h('h5', { className: 'dshp-sub-h' }, h('span', null, t('board.suggest')), h('span', { className: 'dshp-sec-n' }, String(suggestions.length))),
                    h(SuggestionCard, { t, ctx, projectId: sessionId, suggestions, api, reload, embedded: true })),
                  detail.tasks && detail.tasks.available === true && detail.tasks.items.length > 0 ? h('div', { className: 'dshp-group' },
                    h('h5', { className: 'dshp-sub-h' }, h('span', null, t('section.tasks')), h('span', { className: 'dshp-sec-n' }, String(detail.tasks.items.length))),
                    h(TaskTable, { t, tasks: detail.tasks })) : null)))
    }
    function ProjectsIcon({ size }) {
      const px = typeof size === 'number' ? size : 20
      const [attention, setAttention] = useState(() => projectSummaries.reduce((total, project) => total + (project.attentionCount || 0), 0))
      useEffect(() => subscribeProjects(() => setAttention(projectSummaries.reduce((total, project) => total + (project.attentionCount || 0), 0))), [])
      return h('span', { style: { position: 'relative', display: 'inline-flex' } },
        h('svg', { width: px, height: px, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('rect', { x: 3.5, y: 4, width: 17, height: 16, rx: 2.5 }),
        h('path', { d: 'M3.5 9.5h17' }),
        h('path', { d: 'M8.5 13.5h3M8.5 16.5h7' }),
        h('circle', { cx: 6.5, cy: 6.75, r: 0.9, fill: 'currentColor', stroke: 'none' }),
        h('circle', { cx: 10, cy: 6.75, r: 0.9, fill: 'currentColor', stroke: 'none' })),
        attention > 0 ? h('span', { className: 'dshp-icon-dot', title: String(attention) }) : null)
    }

    function Banner({ tone, children }) {
      return h('div', { className: 'dshp-notice' + (tone === 'error' ? ' dshp-notice-error' : '') }, children)
    }

    /** New-project modal dialog, triggered by the primary button in Projects Hub. */
    function NewProjectModal({ t, api, pickDirectory, onCreated, onClose }) {
      const [title, setTitle] = useState('')
      const [goal, setGoal] = useState('')
      const [directory, setDirectory] = useState('')
      const [instructions, setInstructions] = useState('')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const submit = async () => {
        if (busy) return
        setBusy(true)
        setError('')
        try {
          const mergedInstructions = goal.trim() === ''
            ? instructions
            : ('Goal: ' + goal.trim() + (instructions.trim() === '' ? '' : '\n\n' + instructions.trim()))
          const value = await api('create', { input: { title, workspacePath: directory, instructions: mergedInstructions } })
          setTitle('')
          setGoal('')
          setDirectory('')
          setInstructions('')
          onCreated(value.project.id)
        } catch (failure) {
          setError(errorText(failure))
        } finally {
          setBusy(false)
        }
      }
      const browse = async () => {
        try {
          const picked = await pickDirectory()
          if (typeof picked === 'string' && picked !== '') setDirectory(picked)
        } catch (failure) { setError(errorText(failure)) }
      }
      return h('div', {
        className: 'dshp-modal-backdrop', role: 'dialog', 'aria-modal': true,
        onClick: (event) => { if (event.target === event.currentTarget && onClose) onClose() },
      },
        h('div', { className: 'dshp-modal' },
          h('div', { className: 'dshp-modal-head' },
            h('div', { className: 'dshp-form-head' },
              h('span', { className: 'dshp-avatar dshp-avatar-sm' }, Icon.plus(13)),
              h('h2', { className: 'dshp-form-name' }, t('list.new'))),
            h('button', { className: 'dshp-icon-btn', type: 'button', 'aria-label': t('action.cancel'), onClick: onClose }, Icon.close())),
          h('p', { className: 'dshp-form-sub' }, t('form.createHint')),
        error === '' ? null : h('div', { className: 'dshp-notice dshp-notice-error' }, t('error.prefix', { message: error })),
        h('div', { className: 'dshp-fields' },
          h('label', { className: 'dshp-field' }, t('field.title'),
            h('input', { className: 'dshp-input', value: title, placeholder: t('field.title.ph'), onChange: (event) => setTitle(event.target.value) })),
          h('label', { className: 'dshp-field' }, t('field.goal'),
            h('input', { className: 'dshp-input', value: goal, placeholder: t('field.goal.ph'), onChange: (event) => setGoal(event.target.value) })),
          h('div', { className: 'dshp-field' },
            h('span', null, t('field.directory')),
            h('div', { className: 'dshp-inline' },
              h('input', { className: 'dshp-input', value: directory, placeholder: t('field.directory.ph'), onChange: (event) => setDirectory(event.target.value) }),
              h('button', { className: 'dshp-btn', type: 'button', onClick: browse }, t('action.browse'))),
            h('span', { className: 'dshp-field-hint' }, t('form.hint'))),
          h('label', { className: 'dshp-field' }, t('field.instructions'),
            h('textarea', { className: 'dshp-textarea', value: instructions, placeholder: t('field.instructions.ph'), onChange: (event) => setInstructions(event.target.value) }))),
          h('button', { className: 'dshp-btn dshp-btn-solid dshp-btn-wide', type: 'button', disabled: busy || title.trim() === '', onClick: submit }, t('action.createProject')),
          h('p', { className: 'dshp-form-after' }, t('form.after'))))
    }

    /** One project card: clickable surface, identity, path, live badges, and actions. */
    function ProjectRow({ t, project, onOpen, onOpenDetail, onToggleArchive, dimmed }) {
      const [menuOpen, setMenuOpen] = useState(false)
      const archived = project.archivedAt !== ''
      const updated = relativeTime(t, project.updatedAt)
      return h('div', {
        className: 'dshp-card' + (dimmed ? ' dshp-card-dim' : '') + (project.attentionCount > 0 ? ' dshp-card-alert' : ''),
        onClick: () => { if (!archived) onOpen(project.id) },
      },
        h('div', { className: 'dshp-card-head' },
          h('span', { className: 'dshp-card-icon' },
            Icon.folder(17),
            project.attentionCount > 0 ? h('span', { className: 'dshp-card-icon-dot' }) : null),
          h('div', { className: 'dshp-card-title-wrap' },
            h('div', { className: 'dshp-item-top' },
              h('div', { className: 'dshp-item-name' }, project.title)),
            project.workspacePath === '' ? null : h('div', { className: 'dshp-item-path', title: project.workspacePath }, project.workspacePath)),
          h('div', { className: 'dshp-menu', onClick: (event) => event.stopPropagation() },
            h('button', { className: 'dshp-icon-btn', type: 'button', title: t('list.menu'), 'aria-label': t('list.menu'), 'aria-expanded': menuOpen, onClick: () => setMenuOpen((value) => !value) }, Icon.more()),
            menuOpen ? h('div', { className: 'dshp-menu-items', role: 'menu' },
              onOpenDetail ? h('button', { className: 'dshp-menu-item', type: 'button', role: 'menuitem', onClick: () => { setMenuOpen(false); onOpenDetail(project.id) } }, t('action.settings')) : null,
              h('button', { className: 'dshp-menu-item', type: 'button', role: 'menuitem', onClick: () => { setMenuOpen(false); onToggleArchive(project) } }, archived ? t('action.unarchive') : t('action.archive'))) : null)),
        h('div', { className: 'dshp-item-info' },
          h('span', null, t('count.threads', { count: project.threadCount })),
          project.workingCount > 0 ? h('span', { className: 'dshp-badge dshp-badge-ok' }, h('span', { className: 'dshp-node dshp-node-working' }), t('count.working', { count: project.workingCount })) : null,
          project.attentionCount > 0 ? h('span', { className: 'dshp-tagx dshp-tagx-alert' }, t('count.attention', { count: project.attentionCount })) : null),
        h('div', { className: 'dshp-card-foot' },
          h('span', { className: 'dshp-muted' }, updated === '' ? '' : t('list.updated', { when: updated })),
          archived
            ? h('button', { className: 'dshp-btn dshp-btn-compact', type: 'button', onClick: (event) => { event.stopPropagation(); onToggleArchive(project) } }, t('action.unarchive'))
            : null))
    }

    function ProjectList({ t, api, pickDirectory, onOpen, onOpenCoordinator, reload }) {
      const { data, error, loading, reload: refresh } = usePolling((signal) => api('list', {}, signal), [api], 4000)
      const [query, setQuery] = useState('')
      const [filter, setFilter] = useState('all')
      const [creating, setCreating] = useState(false)
      const [actionError, setActionError] = useState('')
      const items = data && Array.isArray(data.items) ? data.items : []
      const active = items.filter((project) => project.archivedAt === '')
      const archived = items.filter((project) => project.archivedAt !== '')
      const needle = query.trim().toLowerCase()
      const matches = (project) => needle === '' || project.title.toLowerCase().includes(needle) || project.workspacePath.toLowerCase().includes(needle)
      const shownActive = filter === 'archived' ? [] : active.filter(matches)
      const shownArchived = filter === 'active' ? [] : archived.filter(matches)
      const created = (id) => { reload(); onOpen(id) }
      const toggleArchive = async (project) => {
        setActionError('')
        try {
          await api('update', { input: { projectId: project.id, archived: project.archivedAt === '' } })
          refresh()
          reload()
        } catch (failure) { setActionError(errorText(failure)) }
      }
      const segment = (key, label, count) => h('button', {
        className: 'dshp-seg' + (filter === key ? ' dshp-seg-on' : ''), type: 'button', 'aria-pressed': filter === key,
        onClick: () => setFilter(key),
      }, label, h('span', { className: 'dshp-seg-count' }, String(count)))
      const totalWorking = active.reduce((sum, p) => sum + (p.workingCount || 0), 0)
      const totalAttention = active.reduce((sum, p) => sum + (p.attentionCount || 0), 0)
      return h('div', { className: 'dshp-wrap' },
        h('header', { className: 'dshp-page-head' },
          h('div', { className: 'dshp-page-head-main' },
            h('div', { className: 'dshp-page-title-row' },
              h('span', { className: 'dshp-page-badge', 'aria-hidden': true }, Icon.layers(20)),
              h('h1', { className: 'dshp-page-name' }, t('list.title'))),
            h('p', { className: 'dshp-page-sub' }, t('list.sub'))),
          h('div', { className: 'dshp-page-head-ctrls' },
            h('button', { className: 'dshp-btn dshp-btn-solid', type: 'button', onClick: () => setCreating(true) }, Icon.plus(14), t('list.new')))),

        error === '' ? null : h('div', { className: 'dshp-notice dshp-notice-error' }, t('error.prefix', { message: error }),
          h('button', { className: 'dshp-link', type: 'button', onClick: refresh }, t('action.retry'))),
        actionError === '' ? null : h('div', { className: 'dshp-notice dshp-notice-error' }, t('error.prefix', { message: actionError })),
        h('div', { className: 'dshp-toolbar' },
          h('div', { className: 'dshp-segs', role: 'group' },
            segment('all', t('list.filter.all'), items.length),
            segment('active', t('list.filter.active'), active.length),
            segment('archived', t('list.filter.archived'), archived.length)),
          h('label', { className: 'dshp-find' },
            h('span', { className: 'dshp-find-icon' }, Icon.search()),
            h('input', { className: 'dshp-find-input', value: query, placeholder: t('list.search'), onChange: (event) => setQuery(event.target.value) }))),
        h('div', { className: 'dshp-col-main' },
          loading && items.length === 0 ? h('div', { className: 'dshp-empty' }, t('loading'))
            : shownActive.length === 0 && shownArchived.length === 0 ? h('div', { className: 'dshp-empty' }, t('empty.projects'))
              : shownActive.length === 0 ? null : h('div', { className: 'dshp-grid' }, shownActive.map((project) => h(ProjectRow, { key: project.id, t, project, onOpen: onOpenCoordinator || onOpen, onOpenDetail: onOpen, onToggleArchive: toggleArchive }))),
          shownActive.length > 0 ? h('div', { className: 'dshp-items-foot' }, t('list.total', { count: shownActive.length })) : null,
          shownArchived.length > 0 ? h('div', { className: 'dshp-items-group' }, t('section.archived'), h('span', { className: 'dshp-count' }, String(shownArchived.length))) : null,
          shownArchived.length === 0 ? null : h('div', { className: 'dshp-grid' }, shownArchived.map((project) => h(ProjectRow, { key: project.id, t, project, onOpen: onOpenCoordinator || onOpen, onOpenDetail: onOpen, onToggleArchive: toggleArchive, dimmed: true })))),
        creating ? h(NewProjectModal, { t, api, pickDirectory, onCreated: (id) => { setCreating(false); created(id) }, onClose: () => setCreating(false) }) : null)
    }

    /** Threads of one project as the rail, nested threads indented. */
    function ThreadTable({ t, threads, projectId, api, openThread, reload, onError, ctx }) {
      if (threads.length === 0) return h('div', { className: 'dshp-empty' }, t('empty.threads'))
      return h('ul', { className: 'dshp-list' }, threads.map((thread) => h(BoardThread, { key: thread.id, t, thread, projectId, api, ctx, reload, onError, onOpen: openThread })))
    }

    /** Shared tasks as a quiet list. */
    function TaskTable({ t, tasks }) {
      if (tasks.available !== true) return h('div', { className: 'dshp-empty' }, t('tasks.unavailable'))
      if (tasks.items.length === 0) return h('div', { className: 'dshp-empty' }, t('empty.tasks'))
      return h('div', { className: 'dshp-tasks' }, tasks.items.map((task) => h('div', { key: task.id, className: 'dshp-task' },
        h('span', { className: task.status === 'completed' ? 'dshp-node dshp-node-done' : task.status === 'in_progress' ? 'dshp-node dshp-node-working' : 'dshp-node', 'aria-hidden': true }),
        h('div', { className: 'dshp-task-main' },
          h('div', { className: 'dshp-task-name' }, task.subject),
          task.description === '' ? null : h('div', { className: 'dshp-muted dshp-clamp-1' }, task.description)),
        h('span', { className: 'dshp-badge' + (task.status === 'in_progress' ? ' dshp-badge-ok' : '') + ' dshp-task-owner' }, t('task.status.' + task.status)))))
    }

    function MemoryPanel({ t, projectId, memory, api, reload }) {
      const [kind, setKind] = useState('decision')
      const [text, setText] = useState('')
      const [error, setError] = useState('')
      const add = async () => {
        if (text.trim() === '') return
        setError('')
        try {
          await api('memoryAdd', { input: { projectId, kind, text } })
          setText('')
          reload()
        } catch (failure) { setError(errorText(failure)) }
      }
      const remove = async (entryId) => {
        setError('')
        try { await api('memoryRemove', { input: { projectId, entryId } }); reload() } catch (failure) { setError(errorText(failure)) }
      }
      return h('section', { className: 'dshp-sheet' },
        h('h3', { className: 'dshp-sheet-h dshp-label' }, Icon.book(14), t('section.memory'), h('span', { className: 'dshp-count' }, String(memory.length))),
        error === '' ? null : h(Banner, { tone: 'error' }, t('error.prefix', { message: error })),
        h('div', { className: 'dshp-inline' },
          h('label', { className: 'dshp-field', style: { maxWidth: 160 } }, t('field.memory'),
            h('select', { className: 'dshp-select', value: kind, onChange: (event) => setKind(event.target.value) },
              h('option', { value: 'decision' }, t('memory.decision')),
              h('option', { value: 'convention' }, t('memory.convention')),
              h('option', { value: 'finding' }, t('memory.finding')))),
          h('label', { className: 'dshp-field' }, '\u00a0',
            h('input', { className: 'dshp-input', value: text, onChange: (event) => setText(event.target.value), onKeyDown: (event) => { if (event.key === 'Enter') void add() } })),
          h('button', { className: 'dshp-btn', type: 'button', onClick: add, disabled: text.trim() === '' }, t('action.add'))),
        memory.length === 0 ? h('div', { className: 'dshp-empty' }, t('empty.memory'))
          : h('div', { className: 'dshp-mem' }, memory.map((entry) => h('div', { key: entry.id, className: 'dshp-mem-item' },
            h('span', { className: 'dshp-mem-kind dshp-mem-kind-' + entry.kind }, t('memory.' + entry.kind)),
            h('div', { className: 'dshp-mem-body' },
              h(ClampedText, { text: entry.text }),
              h('div', { className: 'dshp-mem-info' }, [entry.source, new Date(entry.at).toLocaleString()].filter(Boolean).join(' · '))),
            h('button', { className: 'dshp-icon-btn dshp-icon-btn-danger', type: 'button', title: t('action.delete'), 'aria-label': t('action.delete'), onClick: () => remove(entry.id) }, Icon.close())))))
    }

    function RulesPanel({ t, project, api, reload }) {
      const [value, setValue] = useState(project.instructions)
      const [saved, setSaved] = useState(false)
      const [error, setError] = useState('')
      useEffect(() => { setValue(project.instructions) }, [project.id, project.instructions])
      const save = async () => {
        setError('')
        setSaved(false)
        try {
          await api('update', { input: { projectId: project.id, instructions: value } })
          setSaved(true)
          reload()
        } catch (failure) { setError(errorText(failure)) }
      }
      return h('section', { className: 'dshp-sheet' },
        h('h3', { className: 'dshp-sheet-h dshp-label' }, Icon.sliders(14), t('section.rules')),
        error === '' ? null : h(Banner, { tone: 'error' }, t('error.prefix', { message: error })),
        h('textarea', { className: 'dshp-textarea', value, onChange: (event) => setValue(event.target.value) }),
        h('div', { className: 'dshp-actions' },
          h('button', { className: 'dshp-btn', type: 'button', onClick: save }, t('action.save')),
          saved ? h('span', { className: 'dshp-muted' }, t('saved')) : null))
    }

    function ProjectDetail({ t, projectId, api, openSession, onBack, ctx }) {
      const { data, error, loading, reload } = usePolling((signal) => api('detail', { projectId }, signal), [api, projectId], 2500)
      const [actionError, setActionError] = useState('')
      const [editingTitle, setEditingTitle] = useState(false)
      const [titleDraft, setTitleDraft] = useState('')
      const [addingThread, setAddingThread] = useState(false)
      const detail = data
      const project = detail && detail.project
      const threads = detail && Array.isArray(detail.threads) ? detail.threads : []
      const attention = threads.filter((thread) => thread.stage === 'attention')
      const otherThreads = threads.filter((thread) => thread.stage !== 'attention')
      const saveTitle = async () => {
        const next = titleDraft.trim()
        if (next === '' || (project && next === project.title)) { setEditingTitle(false); return }
        setActionError('')
        try {
          await api('update', { input: { projectId, title: next } })
          setEditingTitle(false)
          reload()
        } catch (failure) { setActionError(errorText(failure)) }
      }
      const openThread = (thread) => { if (!openThreadBeside(ctx, thread, projectId)) openSession({ parentSessionId: thread.parentId || projectId, childSessionId: thread.id, mode: thread.mode === 'continuable' || thread.mode === 'one-shot' ? thread.mode : 'unknown' }) }
      const toggleArchive = async () => {
        setActionError('')
        try {
          await api('update', { input: { projectId, archived: project.archivedAt === '' } })
          reload()
        } catch (failure) { setActionError(errorText(failure)) }
      }
      if (project === undefined) {
        return h('div', { className: 'dshp-wrap' },
          h('div', { className: 'dshp-actions' }, h('button', { className: 'dshp-btn', type: 'button', onClick: onBack }, t('action.back'))),
          error === '' ? h('div', { className: 'dshp-empty' }, t('loading')) : h(Banner, { tone: 'error' }, t('error.prefix', { message: error })))
      }
      const workingCount = threads.filter((thread) => thread.stage === 'working').length
      const cap = detail.capacity || { active: 0, max: 8, full: false }
      const capPct = cap.max > 0 ? Math.min(100, Math.round((cap.active / cap.max) * 100)) : 0
      return h('div', { className: 'dshp-wrap' },
        h('div', { className: 'dshp-page-head' },
          h('div', { className: 'dshp-page-head-main' },
            h('div', { className: 'dshp-actions', style: { marginBottom: 4 } },
              h('button', { className: 'dshp-link', type: 'button', onClick: onBack }, Icon.back(13), t('action.back'))),
            editingTitle
              ? h('div', { className: 'dshp-title-edit' },
                  h('input', {
                    className: 'dshp-title-input', value: titleDraft,
                    onChange: (event) => setTitleDraft(event.target.value),
                    onKeyDown: (event) => { if (event.key === 'Enter') void saveTitle(); if (event.key === 'Escape') setEditingTitle(false) },
                  }),
                  h('button', { className: 'dshp-btn dshp-btn-compact dshp-btn-solid', type: 'button', onClick: saveTitle }, t('action.save')),
                  h('button', { className: 'dshp-btn dshp-btn-compact dshp-btn-ghost', type: 'button', onClick: () => setEditingTitle(false) }, t('action.cancel')))
              : h('div', { className: 'dshp-actions' },
                  h('h1', { className: 'dshp-page-name' }, project.title),
                  h('button', { className: 'dshp-icon-btn', type: 'button', title: t('action.editTitle'), 'aria-label': t('action.editTitle'), onClick: () => { setTitleDraft(project.title); setEditingTitle(true) } }, Icon.edit(13))),
            project.workspacePath === '' ? null : h('span', { className: 'dshp-path-pill', title: project.workspacePath }, Icon.folder(12), project.workspacePath)),
          h('div', { className: 'dshp-actions' },
            h('button', { className: 'dshp-btn dshp-btn-solid', type: 'button', onClick: () => openSession(projectId) }, t('action.openCoordinator')),
            h('button', { className: 'dshp-btn', type: 'button', onClick: toggleArchive }, project.archivedAt === '' ? t('action.archive') : t('action.unarchive')))),

        error === '' ? null : h(Banner, { tone: 'error' }, t('error.prefix', { message: error })),
        actionError === '' ? null : h(Banner, { tone: 'error' }, t('error.prefix', { message: actionError })),
        detail.capacity && detail.capacity.full ? h(Banner, null, t('capacity.full', { active: detail.capacity.active, max: detail.capacity.max })) : null,
        detail.threadError === '' ? null : h(Banner, null, t('threads.error', { error: detail.threadError })),
        h('div', { className: 'dshp-detail-cols' },
          h('div', { className: 'dshp-col-main' },
            h('section', { className: 'dshp-sheet' + (attention.length > 0 ? ' dshp-sheet-alert' : '') },
              h('h3', { className: 'dshp-sheet-h dshp-label' }, Icon.alert(14), t('section.needsYou'), h('span', { className: 'dshp-count' + (attention.length > 0 ? ' dshp-count-alert' : '') }, String(attention.length))),
              attention.length === 0
                ? h('div', { className: 'dshp-empty-inline' }, t('empty.needsYou'))
                : h('ul', { className: 'dshp-list' }, attention.map((thread) => h(BoardThread, { key: thread.id, t, thread, projectId, api, ctx, reload, onError: setActionError, onOpen: openThread })))),
            h('section', { className: 'dshp-sheet' },
              h('div', { className: 'dshp-sheet-head-row' },
                h('h3', { className: 'dshp-sheet-h dshp-label' }, Icon.panel(14), attention.length > 0 ? t('section.otherThreads') : t('section.threads'), h('span', { className: 'dshp-count' }, String(attention.length > 0 ? otherThreads.length : threads.length))),
                !addingThread ? h('button', { className: 'dshp-btn dshp-btn-compact', type: 'button', onClick: () => setAddingThread(true) }, Icon.plus(13), t('thread.new')) : null),
              addingThread ? h(NewThreadComposer, { t, projectId, api, ctx, reload, openBeside: true, onClose: () => setAddingThread(false) }) : null,
              loading && threads.length === 0 ? h('div', { className: 'dshp-empty' }, t('loading')) : h(ThreadTable, { t, threads: attention.length > 0 ? otherThreads : threads, projectId, api, openThread, reload, onError: setActionError, ctx })),
            h('section', { className: 'dshp-sheet' },
              h('h3', { className: 'dshp-sheet-h dshp-label' }, Icon.list(14), t('section.tasks'), detail.tasks && detail.tasks.items ? h('span', { className: 'dshp-count' }, String(detail.tasks.items.length)) : null),
              h(TaskTable, { t, tasks: detail.tasks }))),
          h('div', { className: 'dshp-col-side' },
            h(MemoryPanel, { t, projectId, memory: detail.memory, api, reload }),
            h(RulesPanel, { t, project, api, reload }))))
    }

    function ProjectsPage(props) {
      const ctx = props.ctx
      const t = useMemo(() => (typeof props.t === 'function' ? (key, params) => interpolate(props.t(key, params), params) : props.fallbackT), [props.t, props.fallbackT])
      const api = useMemo(() => makeApi(ctx), [ctx])
      const [route, setRoute] = useState(readRoute)
      const [notice, setNotice] = useState('')
      const open = useCallback((projectId) => { const next = { projectId }; setRoute(next); writeRoute(next) }, [])
      const back = useCallback(() => { const next = { projectId: '' }; setRoute(next); writeRoute(next) }, [])
      const openSession = useCallback((target) => {
        try {
          const workspace = ctx.get('uiWorkspace')
          if (workspace === undefined) throw new Error('uiWorkspace service unavailable')
          workspace.openSession(target)
        } catch (failure) { setNotice(errorText(failure)) }
      }, [ctx])
      const pickDirectory = useCallback(async () => {
        const workspace = ctx.get('uiWorkspace')
        return workspace && typeof workspace.pickDirectory === 'function' ? workspace.pickDirectory() : null
      }, [ctx])
      const [reloadToken, setReloadToken] = useState(0)
      const reload = useCallback(() => setReloadToken((value) => value + 1), [])
      return h('div', { className: 'dshp-page' },
        notice === '' ? null : h('div', { className: 'dshp-wrap' }, h(Banner, { tone: 'error' }, t('error.prefix', { message: notice }))),
        route.projectId === ''
          ? h(ProjectList, { t, api, pickDirectory, onOpen: open, onOpenCoordinator: (id) => { openSession(id); openBoard(ctx) }, reload, key: 'list-' + reloadToken })
          : h(ProjectDetail, { t, projectId: route.projectId, api, openSession, onBack: back, ctx, key: 'detail-' + route.projectId }))
    }

    const inject = ['slots', 'locale', 'connection', 'uiWorkspace', 'layout', 'sidebarRight', 'sidebarRightTabs']

    function apply(ctx) {
      insertStyles(ctx)
      const t = makeTranslator(ctx)
      let slots
      try { slots = ctx.get('slots') } catch { slots = undefined }
      if (slots === undefined || typeof slots.inject !== 'function' || typeof slots.register !== 'function') {
        console.error('[dsh-projects] slots service unavailable; the Projects panel is not registered')
        return
      }
      ctx.effect(() => slots.inject('main', () => slots.register({
        name: 'main', key: PANEL_ID, locale: NS, inject: () => ({ ctx, fallbackT: t }),
      }, ProjectsPage)), NS + '.main')
      ctx.effect(() => slots.inject('sidebar.panellist', () => slots.register({
        name: 'sidebar.panellist', id: PANEL_ID, order: 12, locale: NS, label: () => t('panel'),
      }, ProjectsIcon)), NS + '.sidebar')
      projectApi = makeApi(ctx)
      ctx.effect(() => slots.inject('sidebar.session.row.leading', () => slots.register({
        name: 'sidebar.session.row.leading', id: 'projects-mark', order: 11, locale: NS,
      }, ProjectMark)), NS + '.mark')
      ctx.effect(() => slots.inject('conversation.session.header.utilities', () => slots.register({
        name: 'conversation.session.header.utilities', id: 'projects-chip', order: -4, locale: NS,
        inject: () => ({ ctx, fallbackT: t }),
      }, ProjectChip)), NS + '.chip')

      // Threads in the conversation itself: a live strip above the composer.
      ctx.effect(() => slots.inject('conversation.input.dock', () => slots.register({
        name: 'conversation.input.dock', id: 'projects-dock', order: 30, locale: NS,
        inject: () => ({ ctx, fallbackT: t }),
      }, ProjectDock)), NS + '.dock')

      // The board: one page per pane, bound to the open Session, beside the coordinator.
      const boardId = 'dsh-projects/board'
      const tabRegistry = ctx.get('sidebarRightTabs')
      if (tabRegistry !== undefined && typeof tabRegistry.register === 'function') {
        ctx.effect(() => tabRegistry.register({ id: boardId, kind: 'projectsBoard', title: () => t('board.title') }), NS + '.boardType')
      }
      const threadSlotId = 'dsh-projects.thread.conversation'
      const openWorkspace = (workspaceId, adopt) => {
        const workspace = ctx.get('uiWorkspace')
        return workspace && typeof workspace.openWorkspace === 'function' ? workspace.openWorkspace(workspaceId, adopt) : Promise.resolve()
      }
      ctx.effect(() => slots.inject('sidebar.right.pane.tab', () => slots.register({
        name: 'sidebar.right.pane.tab', key: boardId, locale: NS,
        children: { [threadSlotId]: { kind: 'single', scope: 'session', inject: { openWorkspace } } },
        inject: () => ({ ctx, fallbackT: t }),
      }, ProjectBoard)), NS + '.board')
      ctx.effect(() => slots.inject(threadSlotId, () => slots.register({
        name: threadSlotId,
      }, ThreadConversationContent)), NS + '.threadConversation')
      ctx.effect(() => slots.inject('sidebar.right.pane.tab.title', () => slots.register({
        name: 'sidebar.right.pane.tab.title', key: boardId, locale: NS, inject: () => ({ ctx, fallbackT: t }),
      }, function BoardTitle(props) {
        const title = typeof props.t === 'function' ? props.t('board.title') : props.fallbackT('board.title')
        return h('span', null, title)
      })), NS + '.boardTitle')
    }

    return { inject, apply }
  },
})
