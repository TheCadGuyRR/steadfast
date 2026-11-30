import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  Archive,
  ArrowDownToLine,
  ArrowUpFromLine,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  CircleAlert,
  Clock3,
  FileText,
  FolderKanban,
  LayoutDashboard,
  ListChecks,
  Menu,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
  type LucideIcon,
} from 'lucide-react'
import {
  DEFAULT_CATEGORIES,
  EMPTY_DATABASE,
  daysFromToday,
  formatDate,
  formatEffort,
  makeId,
  recommendPriority,
  type Closure,
  type Commitment,
  type CommitmentType,
  type Database,
  type Milestone,
  type Priority,
} from './model'

type View = 'dashboard' | 'commitments' | 'projects' | 'closure' | 'weekly'
type ModalStep = 'form' | 'decision'

interface Draft {
  type: CommitmentType
  title: string
  category: string
  deadline: string
  estimated: string
  priority: Priority
  manualPriority: boolean
  finalDeliverable: string
  consequence: string
  required: boolean
  major: boolean
  displacedCommitment: string
  delegationPlan: string
  milestoneLines: string
  frequency: string
  nextReview: string
  successCriteria: string
}

interface MilestoneDraft {
  title: string
  dueDate: string
  estimatedMinutes: string
}

const STORAGE_KEY = 'steadfast.commitments.v1'
const priorityOrder: Record<Priority, number> = { P0: 0, P1: 1, P2: 2, P3: 3 }
const priorityLabels: Record<Priority, string> = {
  P0: 'Critical',
  P1: 'High',
  P2: 'Normal',
  P3: 'Low',
}

const navigation: { id: View; label: string; icon: LucideIcon }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'commitments', label: 'Commitments', icon: ListChecks },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'closure', label: 'Closure log', icon: CheckCircle2 },
  { id: 'weekly', label: 'Weekly review', icon: CalendarDays },
]

function makeDraft(categories: string[]): Draft {
  return {
    type: 'action',
    title: '',
    category: categories[0] ?? DEFAULT_CATEGORIES[0],
    deadline: '',
    estimated: '',
    priority: 'P2',
    manualPriority: false,
    finalDeliverable: '',
    consequence: '',
    required: false,
    major: false,
    displacedCommitment: '',
    delegationPlan: '',
    milestoneLines: '',
    frequency: 'Weekly',
    nextReview: daysFromToday(7),
    successCriteria: '',
  }
}

function readDatabase(): Database {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (!saved) return EMPTY_DATABASE
    const parsed = JSON.parse(saved) as Partial<Database>
    return {
      commitments: Array.isArray(parsed.commitments) ? parsed.commitments : [],
      closures: Array.isArray(parsed.closures) ? parsed.closures : [],
      categories: [...new Set([...DEFAULT_CATEGORIES, ...(Array.isArray(parsed.categories) ? parsed.categories : [])])],
    }
  } catch {
    return EMPTY_DATABASE
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isMilestone(value: unknown): value is Milestone {
  if (!isRecord(value)) return false
  return typeof value.id === 'string'
    && typeof value.title === 'string'
    && typeof value.dueDate === 'string'
    && (typeof value.estimatedMinutes === 'number' || value.estimatedMinutes === null)
    && typeof value.done === 'boolean'
}

function isCommitment(value: unknown): value is Commitment {
  if (!isRecord(value)) return false
  return typeof value.id === 'string'
    && ['project', 'action', 'responsibility'].includes(String(value.type))
    && ['active', 'backlog', 'archived', 'closed'].includes(String(value.status))
    && typeof value.title === 'string'
    && typeof value.category === 'string'
    && ['P0', 'P1', 'P2', 'P3'].includes(String(value.priority))
    && typeof value.deadline === 'string'
    && (typeof value.estimatedMinutes === 'number' || value.estimatedMinutes === null)
    && typeof value.finalDeliverable === 'string'
    && typeof value.consequence === 'string'
    && typeof value.required === 'boolean'
    && typeof value.major === 'boolean'
    && typeof value.displacedCommitment === 'string'
    && typeof value.delegationPlan === 'string'
    && Array.isArray(value.milestones)
    && value.milestones.every(isMilestone)
    && typeof value.frequency === 'string'
    && typeof value.nextReview === 'string'
    && typeof value.successCriteria === 'string'
    && typeof value.createdAt === 'string'
}

function isClosure(value: unknown): value is Closure {
  if (!isRecord(value)) return false
  return typeof value.id === 'string'
    && typeof value.title === 'string'
    && typeof value.completedAt === 'string'
    && typeof value.category === 'string'
    && (typeof value.estimatedMinutes === 'number' || value.estimatedMinutes === null)
    && typeof value.finalDeliverable === 'string'
    && typeof value.reflection === 'string'
    && ['project', 'action', 'responsibility'].includes(String(value.type))
}

function parseBackup(content: string, markdown: boolean): Database {
  const json = markdown
    ? content.match(/```json\s*([\s\S]*?)```/i)?.[1]
    : content
  if (!json) throw new Error('This Markdown file does not contain a Steadfast JSON backup.')

  const parsed: unknown = JSON.parse(json)
  if (!isRecord(parsed)
    || !Array.isArray(parsed.commitments)
    || !parsed.commitments.every(isCommitment)
    || !Array.isArray(parsed.closures)
    || !parsed.closures.every(isClosure)
    || !Array.isArray(parsed.categories)
    || !parsed.categories.every((category) => typeof category === 'string')) {
    throw new Error('This file does not look like a valid Steadfast backup.')
  }
  return {
    commitments: parsed.commitments,
    closures: parsed.closures,
    categories: [...new Set([...DEFAULT_CATEGORIES, ...parsed.categories])],
  }
}

function downloadFile(filename: string, content: string, mimeType: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

function App() {
  const [database, setDatabase] = useState<Database>(readDatabase)
  const [view, setView] = useState<View>('dashboard')
  const [modalOpen, setModalOpen] = useState(false)
  const [modalStep, setModalStep] = useState<ModalStep>('form')
  const [draft, setDraft] = useState<Draft>(() => makeDraft(DEFAULT_CATEGORIES))
  const [editingId, setEditingId] = useState<string | null>(null)
  const [pendingCommitment, setPendingCommitment] = useState<Commitment | null>(null)
  const [expandedProjects, setExpandedProjects] = useState<string[]>([])
  const [milestoneInputs, setMilestoneInputs] = useState<Record<string, MilestoneDraft>>({})
  const [filterType, setFilterType] = useState<'all' | CommitmentType>('all')
  const [filterPriority, setFilterPriority] = useState<'all' | Priority>('all')
  const [showArchived, setShowArchived] = useState(false)
  const [search, setSearch] = useState('')
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const importRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(database))
  }, [database])

  const active = database.commitments.filter((item) => item.status === 'active')
  const activeProjects = active.filter((item) => item.type === 'project')
  const activeMajorProjects = activeProjects.filter((item) => item.major && !item.required)
  const activeActions = active.filter((item) => item.type === 'action')
  const activeResponsibilities = active.filter((item) => item.type === 'responsibility')
  const today = new Date().toISOString().slice(0, 10)
  const weekEnd = daysFromToday(7)

  const sortedFocus = useMemo(() => active
    .filter((item) => item.type !== 'responsibility')
    .sort((left, right) => {
      const priorityDifference = priorityOrder[left.priority] - priorityOrder[right.priority]
      if (priorityDifference !== 0) return priorityDifference
      if (!left.deadline) return right.deadline ? 1 : 0
      if (!right.deadline) return -1
      return left.deadline.localeCompare(right.deadline)
    })
    .slice(0, 3), [database.commitments])

  const upcoming = useMemo(() => active
    .filter((item) => item.type !== 'responsibility' && item.deadline >= today && item.deadline <= weekEnd)
    .sort((left, right) => left.deadline.localeCompare(right.deadline)), [database.commitments, today, weekEnd])

  const pageTitle = navigation.find((item) => item.id === view)?.label ?? 'Dashboard'

  function updateDatabase(updater: (current: Database) => Database) {
    setDatabase((current) => updater(current))
  }

  function updateCommitment(id: string, updater: (item: Commitment) => Commitment) {
    updateDatabase((current) => ({
      ...current,
      commitments: current.commitments.map((item) => item.id === id ? updater(item) : item),
    }))
  }

  function openCreate() {
    setEditingId(null)
    setDraft(makeDraft(database.categories))
    setPendingCommitment(null)
    setModalStep('form')
    setModalOpen(true)
  }

  function openEdit(item: Commitment) {
    setEditingId(item.id)
    setDraft({
      ...makeDraft(database.categories),
      type: item.type,
      title: item.title,
      category: item.category,
      deadline: item.deadline,
      estimated: item.estimatedMinutes === null ? '' : String(item.estimatedMinutes),
      priority: item.priority,
      manualPriority: true,
      finalDeliverable: item.finalDeliverable,
      consequence: item.consequence,
      required: item.required,
      major: item.major,
      displacedCommitment: item.displacedCommitment,
      delegationPlan: item.delegationPlan,
      milestoneLines: item.milestones.map((milestone) => milestone.title).join('\n'),
      frequency: item.frequency || 'Weekly',
      nextReview: item.nextReview || daysFromToday(7),
      successCriteria: item.successCriteria,
    })
    setModalStep('form')
    setModalOpen(true)
  }

  function submitDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const existing = editingId ? database.commitments.find((item) => item.id === editingId) : undefined
    const milestones: Milestone[] = draft.milestoneLines.split('\n').map((line) => line.trim()).filter(Boolean).map((title) => {
      const prior = existing?.milestones.find((item) => item.title === title)
      return prior ?? { id: makeId(), title, dueDate: '', estimatedMinutes: null, done: false }
    })
    const item: Commitment = {
      id: existing?.id ?? makeId(),
      type: draft.type,
      status: existing?.status ?? 'active',
      title: draft.title.trim(),
      category: draft.category,
      priority: draft.manualPriority
        ? draft.priority
        : recommendPriority(draft.deadline, draft.consequence, draft.required),
      deadline: draft.deadline,
      estimatedMinutes: draft.estimated ? Number(draft.estimated) : null,
      finalDeliverable: draft.type === 'project' ? draft.finalDeliverable.trim() : '',
      consequence: draft.consequence.trim(),
      required: draft.required,
      major: draft.type === 'project' && draft.major,
      displacedCommitment: draft.displacedCommitment.trim(),
      delegationPlan: draft.delegationPlan.trim(),
      milestones: draft.type === 'project' ? milestones : [],
      frequency: draft.type === 'responsibility' ? draft.frequency : '',
      nextReview: draft.type === 'responsibility' ? draft.nextReview : '',
      successCriteria: draft.type === 'responsibility' ? draft.successCriteria.trim() : '',
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    }

    if (existing) {
      updateCommitment(existing.id, () => item)
      setModalOpen(false)
      return
    }

    if (item.type === 'project' && item.major) {
      setPendingCommitment(item)
      setModalStep('decision')
      return
    }

    updateDatabase((current) => ({ ...current, commitments: [item, ...current.commitments] }))
    setModalOpen(false)
  }

  function resolveProjectDecision(status: 'active' | 'backlog' | 'archived') {
    if (!pendingCommitment) return
    if (status === 'active' && !pendingCommitment.required && activeMajorProjects.length > 0) {
      const replacement = pendingCommitment.displacedCommitment
      if (!replacement && !window.confirm('You already have a major active project. What existing commitment will this replace? Continue without naming one?')) return
    }
    updateDatabase((current) => {
      const exists = current.commitments.some((item) => item.id === pendingCommitment.id)
      return {
        ...current,
        commitments: exists
          ? current.commitments.map((item) => item.id === pendingCommitment.id ? { ...pendingCommitment, status } : item)
          : [{ ...pendingCommitment, status }, ...current.commitments],
      }
    })
    setModalOpen(false)
    setPendingCommitment(null)
  }

  function addClosure(item: Commitment, title = item.title, deliverable = item.finalDeliverable || item.title) {
    const closure: Closure = {
      id: makeId(),
      title,
      completedAt: new Date().toISOString(),
      category: item.category,
      estimatedMinutes: item.estimatedMinutes,
      finalDeliverable: deliverable,
      reflection: '',
      type: item.type,
    }
    updateDatabase((current) => ({ ...current, closures: [closure, ...current.closures] }))
  }

  function completeAction(item: Commitment) {
    addClosure(item, item.title, item.type === 'project' ? item.finalDeliverable : item.title)
    updateCommitment(item.id, (current) => ({ ...current, status: 'closed' }))
  }

  function completeProject(item: Commitment) {
    if (!item.finalDeliverable.trim()) {
      window.alert('Add the final deliverable before closing this project.')
      return
    }
    if (!window.confirm(`Confirm the final deliverable is fulfilled?\n\n${item.finalDeliverable}`)) return
    completeAction(item)
  }

  function completeCommitment(item: Commitment) {
    if (item.type === 'project') completeProject(item)
    else completeAction(item)
  }

  function logResponsibilityReview(item: Commitment) {
    addClosure(item, `Review: ${item.title}`, item.successCriteria || 'Review completed')
    const interval = item.frequency === 'Daily' ? 1 : item.frequency === 'Monthly' ? 30 : item.frequency === 'Quarterly' ? 90 : 7
    const nextReview = new Date(`${item.nextReview || today}T12:00:00`)
    nextReview.setDate(Math.max(nextReview.getTime() < Date.now() ? new Date().getDate() : nextReview.getDate(), new Date().getDate()) + interval)
    updateCommitment(item.id, (current) => ({ ...current, nextReview: nextReview.toISOString().slice(0, 10) }))
  }

  function toggleMilestone(commitmentId: string, milestoneId: string) {
    updateCommitment(commitmentId, (item) => ({
      ...item,
      milestones: item.milestones.map((milestone) => milestone.id === milestoneId ? { ...milestone, done: !milestone.done } : milestone),
    }))
  }

  function addMilestone(item: Commitment) {
    const input = milestoneInputs[item.id] ?? { title: '', dueDate: '', estimatedMinutes: '' }
    const title = input.title.trim()
    if (!title) return
    const milestone: Milestone = {
      id: makeId(),
      title,
      dueDate: input.dueDate,
      estimatedMinutes: input.estimatedMinutes ? Number(input.estimatedMinutes) : null,
      done: false,
    }
    updateCommitment(item.id, (current) => ({ ...current, milestones: [...current.milestones, milestone] }))
    setMilestoneInputs((current) => ({ ...current, [item.id]: { title: '', dueDate: '', estimatedMinutes: '' } }))
  }

  function updateMilestone(commitmentId: string, milestoneId: string, updates: Partial<Milestone>) {
    updateCommitment(commitmentId, (item) => ({
      ...item,
      milestones: item.milestones.map((milestone) => milestone.id === milestoneId ? { ...milestone, ...updates } : milestone),
    }))
  }

  function activateBacklogItem(item: Commitment) {
    if (item.type === 'project' && item.major && !item.required && activeMajorProjects.length > 0) {
      const replacement = window.prompt('You already have a major active project. What existing commitment will this replace?')
      if (replacement === null) return
      if (!replacement.trim() && !window.confirm('Activate without naming an existing commitment to replace?')) return
      updateCommitment(item.id, (current) => ({
        ...current,
        status: 'active',
        displacedCommitment: replacement.trim() || current.displacedCommitment,
      }))
      return
    }
    updateCommitment(item.id, (current) => ({ ...current, status: 'active' }))
  }

  function addCategory() {
    const category = window.prompt('Name the organization or category to add:')
    const normalized = category?.trim()
    if (!normalized) return
    if (database.categories.some((item) => item.toLowerCase() === normalized.toLowerCase())) {
      window.alert('That category already exists.')
      return
    }
    updateDatabase((current) => ({ ...current, categories: [...current.categories, normalized] }))
  }

  function archiveItem(item: Commitment) {
    updateCommitment(item.id, (current) => ({ ...current, status: current.status === 'archived' ? 'active' : 'archived' }))
  }

  function deleteItem(item: Commitment) {
    if (!window.confirm(`Permanently delete “${item.title}”? This will not remove existing closure records.`)) return
    updateDatabase((current) => ({ ...current, commitments: current.commitments.filter((entry) => entry.id !== item.id) }))
  }

  function exportJson() {
    downloadFile('steadfast-backup.json', JSON.stringify(database, null, 2), 'application/json')
  }

  function exportMarkdown() {
    const activeItems = database.commitments.filter((item) => item.status === 'active')
    const backlog = database.commitments.filter((item) => item.status === 'backlog')
    const lines = [
      '# Steadfast backup',
      `Exported ${new Date().toLocaleDateString()}`,
      '',
      '## Active commitments',
      ...(activeItems.length ? activeItems.map((item) => `- **${item.title}** (${item.type}, ${item.category}, ${item.priority}, due ${formatDate(item.deadline)})`) : ['- None']),
      '',
      '## Backlog',
      ...(backlog.length ? backlog.map((item) => `- **${item.title}** (${item.type}, ${item.category})`) : ['- None']),
      '',
      '## Closure log',
      ...(database.closures.length ? database.closures.map((entry) => `- **${entry.title}** — ${new Date(entry.completedAt).toLocaleDateString()} (${entry.category})${entry.finalDeliverable ? `: ${entry.finalDeliverable}` : ''}`) : ['- None']),
      '',
      '## Categories',
      ...database.categories.map((category) => `- ${category}`),
      '',
      '## Steadfast JSON backup',
      '',
      'Import this file in Steadfast to restore all commitments, milestones, closures, and categories.',
      '',
      '```json',
      JSON.stringify(database, null, 2),
      '```',
      '',
    ]
    downloadFile('steadfast-backup.md', lines.join('\n'), 'text/markdown')
  }

  async function importJson(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      const parsed = parseBackup(await file.text(), !file.name.toLowerCase().endsWith('.json'))
      if (window.confirm('Replace this browser’s Steadfast data with the selected backup?')) {
        setDatabase(parsed)
      }
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Could not read this backup file.')
    } finally {
      event.target.value = ''
    }
  }

  function addReflection(closure: Closure) {
    const reflection = window.prompt('Add an optional note about what was completed:', closure.reflection)
    if (reflection === null) return
    updateDatabase((current) => ({
      ...current,
      closures: current.closures.map((entry) => entry.id === closure.id ? { ...entry, reflection } : entry),
    }))
  }

  function switchView(nextView: View) {
    setView(nextView)
    setMobileNavOpen(false)
  }

  const visibleCommitments = database.commitments.filter((item) => {
    const statusMatch = showArchived ? item.status === 'archived' : item.status === 'active' || item.status === 'backlog'
    const typeMatch = filterType === 'all' || item.type === filterType
    const priorityMatch = filterPriority === 'all' || item.priority === filterPriority
    const searchMatch = !search || `${item.title} ${item.category}`.toLowerCase().includes(search.toLowerCase())
    return statusMatch && typeMatch && priorityMatch && searchMatch
  })

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNavOpen ? 'sidebar-open' : ''}`}>
        <div className="brand-lockup">
          <div className="brand-mark"><span /><span /><span /></div>
          <div><strong>steadfast</strong><small>PERSONAL COMMITMENTS</small></div>
          <button className="icon-button sidebar-close" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)}><X size={18} /></button>
        </div>
        <div className="sidebar-label">Workspace</div>
        <nav className="primary-nav" aria-label="Main navigation">
          {navigation.map(({ id, label, icon: Icon }) => (
            <button key={id} className={`nav-item ${view === id ? 'nav-item-active' : ''}`} onClick={() => switchView(id)}>
              <Icon size={17} strokeWidth={1.8} /><span>{label}</span>
              {id === 'closure' && database.closures.length > 0 && <span className="nav-count">{database.closures.length}</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="category-heading"><div className="sidebar-label">Your categories</div><button className="text-button" onClick={addCategory}>+ Add</button></div>
          <div className="category-stack">
            {database.categories.map((category, index) => <div className="category-item" key={category}><i className={`category-dot category-dot-${index % 6}`} />{category}</div>)}
          </div>
          <div className="sidebar-note"><span className="note-line" />Finish what matters<br />before adding what is new.</div>
        </div>
      </aside>

      <main className="main-shell">
        <header className="topbar">
          <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileNavOpen(true)}><Menu size={19} /></button>
          <div className="breadcrumb"><span>Steadfast</span><ChevronRight size={14} /><strong>{pageTitle}</strong></div>
          <div className="topbar-actions">
            <button className="backup-button secondary-button" onClick={exportMarkdown} title="Download a readable Markdown backup"><FileText size={15} /><span>Markdown</span></button>
            <button className="backup-button secondary-button" onClick={exportJson} title="Download a restorable JSON backup"><ArrowDownToLine size={15} /><span>JSON backup</span></button>
            <button className="icon-button import-button" title="Import JSON or Markdown backup" aria-label="Import backup" onClick={() => importRef.current?.click()}><ArrowUpFromLine size={17} /></button>
            <input ref={importRef} className="visually-hidden" type="file" accept=".json,.md,.markdown,application/json,text/markdown" onChange={importJson} />
            <button className="create-button" onClick={openCreate}><Plus size={17} /><span>Create new</span></button>
          </div>
        </header>

        <div className="page-content">
          {view === 'dashboard' && <Dashboard
            active={active}
            activeActions={activeActions}
            activeProjects={activeProjects}
            activeResponsibilities={activeResponsibilities}
            activeMajorProjects={activeMajorProjects}
            focus={sortedFocus}
            upcoming={upcoming}
            closures={database.closures.slice(0, 4)}
            onNavigate={switchView}
            onCreate={openCreate}
            onComplete={completeCommitment}
          />}

          {view === 'commitments' && <section className="page-section">
            <PageHeading eyebrow="THE WHOLE PICTURE" title="Commitments" detail="One clear list. Active work stays separate from ideas for later." action={<button className="create-button" onClick={openCreate}><Plus size={17} />Create new</button>} />
            <div className="list-toolbar">
              <label className="search-field"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search commitments" /></label>
              <select aria-label="Filter by type" value={filterType} onChange={(event) => setFilterType(event.target.value as typeof filterType)}><option value="all">All types</option><option value="project">Projects</option><option value="action">Actions</option><option value="responsibility">Responsibilities</option></select>
              <select aria-label="Filter by priority" value={filterPriority} onChange={(event) => setFilterPriority(event.target.value as typeof filterPriority)}><option value="all">All priorities</option><option value="P0">P0 · Critical</option><option value="P1">P1 · High</option><option value="P2">P2 · Normal</option><option value="P3">P3 · Low</option></select>
              <button className={`text-button ${showArchived ? 'text-button-selected' : ''}`} onClick={() => setShowArchived((value) => !value)}><Archive size={15} />{showArchived ? 'Show active & backlog' : 'Show archived'}</button>
            </div>
            <div className="status-divider"><span>{showArchived ? 'Archived' : 'Active and backlog'}</span><b>{visibleCommitments.length}</b></div>
            {visibleCommitments.length ? <div className="commitment-list">{visibleCommitments.map((item) => <CommitmentRow key={item.id} item={item} onComplete={completeCommitment} onReview={logResponsibilityReview} onEdit={openEdit} onArchive={archiveItem} onDelete={deleteItem} />)}</div> : <EmptyState icon={ListChecks} title={showArchived ? 'Nothing archived' : 'A clear list is a good place to start'} detail={showArchived ? 'Archived commitments will appear here.' : 'Add only the work you have actually committed to. Ideas can stay in the backlog.'} action={!showArchived ? <button className="text-button" onClick={openCreate}><Plus size={15} />Add a commitment</button> : undefined} />}
            {!showArchived && database.commitments.some((item) => item.status === 'backlog') && <Backlog items={database.commitments.filter((item) => item.status === 'backlog')} onActivate={activateBacklogItem} onEdit={openEdit} onArchive={archiveItem} onDelete={deleteItem} />}
          </section>}

          {view === 'projects' && <ProjectsView items={database.commitments.filter((item) => item.type === 'project' && (item.status === 'active' || item.status === 'backlog'))} expanded={expandedProjects} inputs={milestoneInputs} onToggleExpanded={(id) => setExpandedProjects((current) => current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id])} onToggleMilestone={toggleMilestone} onMilestoneInput={(id, value) => setMilestoneInputs((current) => ({ ...current, [id]: { ...(current[id] ?? { title: '', dueDate: '', estimatedMinutes: '' }), ...value } }))} onUpdateMilestone={updateMilestone} onAddMilestone={addMilestone} onComplete={completeProject} onEdit={openEdit} onArchive={archiveItem} onActivate={activateBacklogItem} onDelete={deleteItem} onCreate={openCreate} />}

          {view === 'closure' && <ClosureView closures={database.closures} onReflection={addReflection} />}

          {view === 'weekly' && <WeeklyReview active={active} closures={database.closures} onNavigate={switchView} />}
        </div>
      </main>

      {mobileNavOpen && <button className="nav-scrim" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}

      {modalOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && modalStep === 'form') setModalOpen(false) }}>
        <section className="commitment-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <div className="modal-heading">
            <div><span className="eyebrow">{modalStep === 'decision' ? 'A MOMENT TO CHOOSE' : editingId ? 'UPDATE COMMITMENT' : 'MAKE ROOM FOR WHAT MATTERS'}</span><h2 id="modal-title">{modalStep === 'decision' ? 'How should this project begin?' : editingId ? 'Edit commitment' : 'New commitment'}</h2></div>
            {modalStep === 'form' && <button className="icon-button" aria-label="Close" onClick={() => setModalOpen(false)}><X size={19} /></button>}
          </div>

          {modalStep === 'form' && <form className="commitment-form" onSubmit={submitDraft}>
            <div className="type-switcher" role="group" aria-label="Commitment type">
              {(['action', 'project', 'responsibility'] as CommitmentType[]).map((type) => <button type="button" className={draft.type === type ? 'type-option type-option-active' : 'type-option'} key={type} onClick={() => setDraft((current) => ({ ...current, type }))}>{type === 'action' ? 'Action' : type === 'project' ? 'Project' : 'Ongoing'}</button>)}
            </div>
            <label className="form-field"><span>{draft.type === 'action' ? 'Action title' : draft.type === 'project' ? 'Project title' : 'Responsibility title'} <b>*</b></span><input autoFocus required value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} placeholder={draft.type === 'action' ? 'What needs to be done?' : draft.type === 'project' ? 'Name the final outcome' : 'What needs steady attention?'} /></label>
            <div className="form-grid">
              <label className="form-field"><span>Organization / category</span><select value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })}>{database.categories.map((category) => <option key={category}>{category}</option>)}</select></label>
              {draft.type !== 'responsibility' && <label className="form-field"><span>Deadline <small>Optional</small></span><input type="date" value={draft.deadline} onChange={(event) => setDraft({ ...draft, deadline: event.target.value })} />{!draft.deadline && <small className="field-note">Will be shown as Unconfirmed</small>}</label>}
            </div>
            {draft.type === 'action' && <div className="form-grid">
              <label className="form-field"><span>Estimated time <small>Minutes</small></span><input type="number" min="1" value={draft.estimated} onChange={(event) => setDraft({ ...draft, estimated: event.target.value })} placeholder="e.g. 30" /></label>
              <label className="form-field"><span>Priority</span><div className="priority-control"><select value={draft.priority} onChange={(event) => { setDraft({ ...draft, priority: event.target.value as Priority, manualPriority: true }) }}><option value="P0">P0 · Critical</option><option value="P1">P1 · High</option><option value="P2">P2 · Normal</option><option value="P3">P3 · Low</option></select><button type="button" className="suggest-button" onClick={() => setDraft({ ...draft, priority: recommendPriority(draft.deadline, draft.consequence, draft.required), manualPriority: false })}>Suggest</button></div></label>
            </div>}
            {draft.type === 'project' && <>
              <label className="form-field"><span>Final deliverable <b>*</b></span><input required value={draft.finalDeliverable} onChange={(event) => setDraft({ ...draft, finalDeliverable: event.target.value })} placeholder="What does finished mean?" /></label>
              <div className="form-grid">
                <label className="form-field"><span>Total effort <small>Minutes</small></span><input type="number" min="1" value={draft.estimated} onChange={(event) => setDraft({ ...draft, estimated: event.target.value })} placeholder="e.g. 600" /></label>
                <label className="form-field"><span>Priority</span><div className="priority-control"><select value={draft.priority} onChange={(event) => setDraft({ ...draft, priority: event.target.value as Priority, manualPriority: true })}><option value="P0">P0 · Critical</option><option value="P1">P1 · High</option><option value="P2">P2 · Normal</option><option value="P3">P3 · Low</option></select><button type="button" className="suggest-button" onClick={() => setDraft({ ...draft, priority: recommendPriority(draft.deadline, draft.consequence, draft.required), manualPriority: false })}>Suggest</button></div></label>
              </div>
              <label className="form-field"><span>Consequence of delay <small>Optional</small></span><input value={draft.consequence} onChange={(event) => setDraft({ ...draft, consequence: event.target.value })} placeholder="What changes if this is late?" /></label>
              <label className="form-field"><span>Milestones <small>One per line</small></span><textarea rows={3} value={draft.milestoneLines} onChange={(event) => setDraft({ ...draft, milestoneLines: event.target.value })} placeholder={'Research and outline\nDraft the deliverable\nReview and submit'} /></label>
              <label className="check-field"><input type="checkbox" checked={draft.major} onChange={(event) => setDraft({ ...draft, major: event.target.checked })} /><span>This is a major deep-work project</span></label>
              {draft.major && <div className="commitment-questions">
                <p>Before taking it on, make the tradeoff visible.</p>
                <div className="segmented-choice"><button type="button" className={draft.required ? 'selected' : ''} onClick={() => setDraft({ ...draft, required: true })}>Required</button><button type="button" className={!draft.required ? 'selected' : ''} onClick={() => setDraft({ ...draft, required: false })}>Optional</button></div>
                <label className="form-field"><span>What existing commitment will lose time?</span><input value={draft.displacedCommitment} onChange={(event) => setDraft({ ...draft, displacedCommitment: event.target.value })} placeholder="Name the tradeoff, if activating" /></label>
                <label className="form-field"><span>Could this be delegated, postponed, or declined?</span><input value={draft.delegationPlan} onChange={(event) => setDraft({ ...draft, delegationPlan: event.target.value })} placeholder="Optional plan" /></label>
              </div>}
            </>}
            {draft.type === 'responsibility' && <>
              <div className="form-grid">
                <label className="form-field"><span>Frequency</span><select value={draft.frequency} onChange={(event) => setDraft({ ...draft, frequency: event.target.value })}><option>Daily</option><option>Weekly</option><option>Monthly</option><option>Quarterly</option></select></label>
                <label className="form-field"><span>Next review</span><input type="date" value={draft.nextReview} onChange={(event) => setDraft({ ...draft, nextReview: event.target.value })} /></label>
              </div>
              <label className="form-field"><span>Success criteria</span><textarea rows={2} value={draft.successCriteria} onChange={(event) => setDraft({ ...draft, successCriteria: event.target.value })} placeholder="What does a good review look like?" /></label>
            </>}
            {draft.type !== 'responsibility' && <div className="form-field priority-recommendation"><span>Suggested priority</span><div><span className={`priority-pill priority-${draft.manualPriority ? draft.priority.toLowerCase() : recommendPriority(draft.deadline, draft.consequence, draft.required).toLowerCase()}`}>{draft.manualPriority ? draft.priority : recommendPriority(draft.deadline, draft.consequence, draft.required)} · {priorityLabels[draft.manualPriority ? draft.priority : recommendPriority(draft.deadline, draft.consequence, draft.required)]}</span><small>{draft.manualPriority ? 'Manual override' : 'Based on timing and consequence'}</small></div></div>}
            <div className="modal-footer"><button type="button" className="secondary-button" onClick={() => setModalOpen(false)}>Cancel</button><button type="submit" className="create-button"><span>{editingId ? 'Save changes' : draft.type === 'project' && draft.major ? 'Continue' : 'Add commitment'}</span><ChevronRight size={16} /></button></div>
          </form>}

          {modalStep === 'decision' && pendingCommitment && <div className="decision-step">
            <div className="decision-summary"><div className="project-symbol"><FolderKanban size={18} /></div><div><strong>{pendingCommitment.title}</strong><span>{pendingCommitment.category} · {formatDate(pendingCommitment.deadline)}</span></div></div>
            {!pendingCommitment.required && activeMajorProjects.length > 0 && <div className="capacity-alert"><CircleAlert size={18} /><div><strong>You already have a major active project.</strong><span>What existing commitment will this replace?</span>{pendingCommitment.displacedCommitment && <small>Tradeoff: {pendingCommitment.displacedCommitment}</small>}</div></div>}
            {pendingCommitment.required && <div className="required-note"><CheckCircle2 size={17} />Required academic or institutional work can be activated without blocking.</div>}
            <p className="decision-copy">An idea is not an obligation merely because it has been recorded. Choose what happens next.</p>
            <div className="decision-actions"><button className="decision-activate" onClick={() => resolveProjectDecision('active')}><Check size={17} /><span><strong>Activate</strong><small>Put it among active commitments</small></span></button><button onClick={() => resolveProjectDecision('backlog')}><ChevronDown size={17} /><span><strong>Add to backlog</strong><small>Keep it separate from active work</small></span></button><button onClick={() => resolveProjectDecision('archived')}><Archive size={17} /><span><strong>Decline / archive</strong><small>Record the decision and move on</small></span></button></div>
            <button className="back-link" onClick={() => setModalStep('form')}>Back to project details</button>
          </div>}
        </section>
      </div>}
    </div>
  )
}

function PageHeading({ eyebrow, title, detail, action }: { eyebrow: string; title: string; detail: string; action?: React.ReactNode }) {
  return <div className="page-heading"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{detail}</p></div>{action}</div>
}

function Dashboard({ active, activeActions, activeProjects, activeResponsibilities, activeMajorProjects, focus, upcoming, closures, onNavigate, onCreate, onComplete }: {
  active: Commitment[]; activeActions: Commitment[]; activeProjects: Commitment[]; activeResponsibilities: Commitment[]; activeMajorProjects: Commitment[]; focus: Commitment[]; upcoming: Commitment[]; closures: Closure[]; onNavigate: (view: View) => void; onCreate: () => void; onComplete: (item: Commitment) => void
}) {
  const now = new Date()
  const dateLabel = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(now)
  const dueToday = focus.filter((item) => item.deadline === now.toISOString().slice(0, 10)).length

  return <section className="dashboard-view">
    <div className="dashboard-intro"><div><span className="eyebrow">{dateLabel.toUpperCase()}</span><h1>Make room for<br /><em>what matters.</em></h1><p>Finish what matters before adding what is new.</p></div><div className="today-index"><span className="index-ring"><b>{active.length}</b></span><div><strong>Active commitments</strong><span>{dueToday ? `${dueToday} due today` : 'A clear view of your capacity'}</span></div></div></div>

    {activeMajorProjects.length > 1 && <div className="capacity-banner"><CircleAlert size={18} /><div><strong>You already have a major active project.</strong><span>What existing commitment will this replace?</span></div><button onClick={() => onNavigate('projects')}>Review projects <ChevronRight size={15} /></button></div>}

    <div className="stat-strip">
      <button onClick={() => onNavigate('projects')}><span className="stat-icon stat-green"><FolderKanban size={17} /></span><span className="stat-label">Projects</span><strong>{activeProjects.length}</strong></button>
      <button onClick={() => onNavigate('commitments')}><span className="stat-icon stat-blue"><ListChecks size={17} /></span><span className="stat-label">Actions</span><strong>{activeActions.length}</strong></button>
      <button onClick={() => onNavigate('commitments')}><span className="stat-icon stat-amber"><RotateIcon /></span><span className="stat-label">Responsibilities</span><strong>{activeResponsibilities.length}</strong></button>
      <button onClick={() => onNavigate('closure')}><span className="stat-icon stat-neutral"><CheckCircle2 size={17} /></span><span className="stat-label">Closed this week</span><strong>{closures.filter((item) => Date.now() - new Date(item.completedAt).getTime() < 7 * 86_400_000).length}</strong></button>
    </div>

    <div className="dashboard-columns">
      <section className="dashboard-panel priorities-panel">
        <div className="panel-heading"><div><span className="section-index">01</span><h2>Today’s priorities</h2></div><span className="panel-cap">UP TO 3</span></div>
        {focus.length ? <div className="priority-list">{focus.map((item, index) => <div className="priority-row" key={item.id}><button className="completion-button" aria-label={`Complete ${item.title}`} onClick={() => onComplete(item)}><Circle size={20} /></button><div className="priority-content"><div className="priority-title-line"><strong>{item.title}</strong><span className={`priority-pill priority-${item.priority.toLowerCase()}`}>{item.priority}</span></div><div className="commitment-meta"><span>{item.category}</span><i /> <span className={item.deadline ? '' : 'unconfirmed'}>{item.deadline ? `Due ${formatDate(item.deadline)}` : 'Unconfirmed'}</span><i /> <span>{formatEffort(item.estimatedMinutes)}</span></div></div><span className={`priority-rank rank-${index + 1}`}>0{index + 1}</span></div>)}</div> : <EmptyState icon={CheckCircle2} title="Nothing competing for attention" detail="Add a commitment when it is real. Your list can stay short." action={<button className="text-button" onClick={onCreate}><Plus size={15} />Create a commitment</button>} />}
        <button className="panel-link" onClick={() => onNavigate('commitments')}>View all commitments <ChevronRight size={15} /></button>
      </section>

      <section className="dashboard-panel deadlines-panel">
        <div className="panel-heading"><div><span className="section-index">02</span><h2>Next 7 days</h2></div><span className="date-range">{formatDate(new Date().toISOString().slice(0, 10))} — {formatDate(daysFromToday(7))}</span></div>
        {upcoming.length ? <div className="deadline-list">{upcoming.map((item, index) => <div className="deadline-row" key={item.id}><span className={`deadline-date ${index === 0 ? 'deadline-date-soon' : ''}`}><b>{new Date(`${item.deadline}T12:00:00`).getDate()}</b><small>{new Intl.DateTimeFormat('en-US', { month: 'short' }).format(new Date(`${item.deadline}T12:00:00`)).toUpperCase()}</small></span><div><strong>{item.title}</strong><span>{item.category}</span></div><span className={`priority-pill priority-${item.priority.toLowerCase()}`}>{item.priority}</span></div>)}</div> : <EmptyState icon={CalendarDays} title="No deadlines in the next week" detail="Dates you add will appear here, in order." />}
        <button className="panel-link" onClick={() => onNavigate('commitments')}>Open commitment list <ChevronRight size={15} /></button>
      </section>
    </div>

    <div className="dashboard-lower">
      <section className="dashboard-panel active-panel"><div className="panel-heading"><div><span className="section-index">03</span><h2>In progress</h2></div><button className="quiet-icon" aria-label="View projects" onClick={() => onNavigate('projects')}><ChevronRight size={17} /></button></div>{active.length ? <div className="active-summary"><div className="active-total"><strong>{active.length}</strong><span>commitments<br />being held</span></div><div className="active-breakdown"><div><span>Projects</span><strong>{activeProjects.length}</strong></div><div><span>Actions</span><strong>{activeActions.length}</strong></div><div><span>Ongoing</span><strong>{activeResponsibilities.length}</strong></div></div></div> : <div className="quiet-empty"><span className="empty-ornament"><span /><span /><span /></span><p>No active commitments yet.</p><button className="text-button" onClick={onCreate}><Plus size={15} />Create new</button></div>}</section>
      <section className="dashboard-panel closed-panel"><div className="panel-heading"><div><span className="section-index">04</span><h2>Recently completed</h2></div><button className="quiet-icon" aria-label="View closure log" onClick={() => onNavigate('closure')}><ChevronRight size={17} /></button></div>{closures.length ? <div className="recent-closures">{closures.slice(0, 3).map((closure) => <div key={closure.id} className="recent-closure"><span className="closure-check"><Check size={13} /></span><div><strong>{closure.title}</strong><span>{closure.category}</span></div><time>{new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(closure.completedAt))}</time></div>)}</div> : <div className="quiet-empty compact-empty"><span className="closure-illustration"><CheckCircle2 size={26} /></span><p>Completed work will collect here.</p><button className="panel-link" onClick={() => onNavigate('closure')}>Open closure log <ChevronRight size={14} /></button></div>}</section>
    </div>
    <div className="dashboard-footnote"><span className="footnote-mark">S</span><span>{active.length > 8 ? 'Your list is full. Consider what can be paused before adding more.' : 'An idea is not an obligation merely because it has been recorded.'}</span><button onClick={() => onNavigate('weekly')}>Weekly review <ChevronRight size={14} /></button></div>
  </section>
}

function RotateIcon() {
  return <Clock3 size={17} />
}

function EmptyState({ icon: Icon, title, detail, action }: { icon: LucideIcon; title: string; detail: string; action?: React.ReactNode }) {
  return <div className="empty-state"><span className="empty-icon"><Icon size={19} /></span><div><strong>{title}</strong><p>{detail}</p>{action}</div></div>
}

function CommitmentRow({ item, onComplete, onReview, onEdit, onArchive, onDelete }: { item: Commitment; onComplete: (item: Commitment) => void; onReview: (item: Commitment) => void; onEdit: (item: Commitment) => void; onArchive: (item: Commitment) => void; onDelete: (item: Commitment) => void }) {
  return <article className={`commitment-row commitment-${item.status}`}>
    <button className="completion-button list-complete" aria-label={item.type === 'responsibility' ? `Log review for ${item.title}` : `Complete ${item.title}`} onClick={() => item.type === 'responsibility' ? onReview(item) : onComplete(item)}>{item.type === 'responsibility' ? <Clock3 size={17} /> : <Circle size={19} />}</button>
    <div className="commitment-row-main"><div className="commitment-row-title"><strong>{item.title}</strong><span className="type-tag">{item.type === 'responsibility' ? 'Ongoing' : item.type}</span>{item.status === 'backlog' && <span className="backlog-tag">Backlog</span>}</div><div className="commitment-meta"><span>{item.category}</span><i /><span className={item.deadline ? '' : 'unconfirmed'}>{item.type === 'responsibility' ? `${item.frequency} · review ${formatDate(item.nextReview)}` : item.deadline ? `Due ${formatDate(item.deadline)}` : 'Unconfirmed'}</span><i /><span>{formatEffort(item.estimatedMinutes)}</span></div></div>
    <span className={`priority-pill priority-${item.priority.toLowerCase()}`}>{item.priority} · {priorityLabels[item.priority]}</span>
    <div className="row-actions"><button className="icon-button" aria-label={`Edit ${item.title}`} title="Edit" onClick={() => onEdit(item)}><Pencil size={15} /></button><button className="icon-button" aria-label={item.status === 'archived' ? `Restore ${item.title}` : `Archive ${item.title}`} title={item.status === 'archived' ? 'Restore' : 'Archive'} onClick={() => onArchive(item)}><Archive size={15} /></button><button className="icon-button danger-icon" aria-label={`Delete ${item.title}`} title="Delete" onClick={() => onDelete(item)}><Trash2 size={15} /></button></div>
  </article>
}

function Backlog({ items, onActivate, onEdit, onArchive, onDelete }: { items: Commitment[]; onActivate: (item: Commitment) => void; onEdit: (item: Commitment) => void; onArchive: (item: Commitment) => void; onDelete: (item: Commitment) => void }) {
  return <section className="backlog-section"><div className="status-divider"><span>Backlog · not active</span><b>{items.length}</b></div><div className="commitment-list">{items.map((item) => <article className="commitment-row backlog-row" key={item.id}><span className="backlog-mark"><Archive size={16} /></span><div className="commitment-row-main"><div className="commitment-row-title"><strong>{item.title}</strong><span className="type-tag">{item.type}</span></div><div className="commitment-meta"><span>{item.category}</span><i /><span>{item.deadline ? `Due ${formatDate(item.deadline)}` : 'Unconfirmed'}</span></div></div><button className="text-button activate-button" onClick={() => onActivate(item)}>Activate <ChevronRight size={14} /></button><div className="row-actions"><button className="icon-button" aria-label={`Edit ${item.title}`} onClick={() => onEdit(item)}><Pencil size={15} /></button><button className="icon-button" aria-label={`Archive ${item.title}`} onClick={() => onArchive(item)}><Archive size={15} /></button><button className="icon-button danger-icon" aria-label={`Delete ${item.title}`} onClick={() => onDelete(item)}><Trash2 size={15} /></button></div></article>)}</div></section>
}

function PageActions({ item, onEdit, onArchive }: { item: Commitment; onEdit: (item: Commitment) => void; onArchive: (item: Commitment) => void }) {
  return <div className="row-actions project-actions"><button className="icon-button" aria-label={`Edit ${item.title}`} onClick={() => onEdit(item)}><Pencil size={15} /></button><button className="icon-button" aria-label="Archive project" onClick={() => onArchive(item)}><Archive size={15} /></button></div>
}

function ProjectsView({ items, expanded, inputs, onToggleExpanded, onToggleMilestone, onMilestoneInput, onUpdateMilestone, onAddMilestone, onComplete, onEdit, onArchive, onActivate, onDelete, onCreate }: {
  items: Commitment[]; expanded: string[]; inputs: Record<string, MilestoneDraft>; onToggleExpanded: (id: string) => void; onToggleMilestone: (commitmentId: string, milestoneId: string) => void; onMilestoneInput: (id: string, value: Partial<MilestoneDraft>) => void; onUpdateMilestone: (commitmentId: string, milestoneId: string, updates: Partial<Milestone>) => void; onAddMilestone: (item: Commitment) => void; onComplete: (item: Commitment) => void; onEdit: (item: Commitment) => void; onArchive: (item: Commitment) => void; onActivate: (item: Commitment) => void; onDelete: (item: Commitment) => void; onCreate: () => void
}) {
  const projects = items.filter((item) => item.status === 'active')
  const backlog = items.filter((item) => item.status === 'backlog')
  return <section className="page-section"><PageHeading eyebrow="MULTI-STEP WORK" title="Projects" detail="Milestones show movement. The final deliverable defines done." action={<button className="create-button" onClick={onCreate}><Plus size={17} />New project</button>} />
    <div className="project-capacity-line"><span className="capacity-dots"><i className={projects.some((item) => item.major && !item.required) ? 'occupied' : ''} /><i className={projects.filter((item) => item.major && !item.required).length > 1 ? 'occupied' : ''} /></span><span>{projects.filter((item) => item.major && !item.required).length} major discretionary {projects.filter((item) => item.major && !item.required).length === 1 ? 'project' : 'projects'} active</span><small>Keep deep-work capacity intentional</small></div>
    {projects.length ? <div className="project-stack">{projects.map((item) => {
      const completeCount = item.milestones.filter((milestone) => milestone.done).length
      const progress = item.milestones.length ? Math.round((completeCount / item.milestones.length) * 100) : 0
      const isExpanded = expanded.includes(item.id)
      return <article className="project-card" key={item.id}>
        <div className="project-card-head"><button className="project-expand" aria-label={`${isExpanded ? 'Collapse' : 'Expand'} milestones for ${item.title}`} onClick={() => onToggleExpanded(item.id)}>{isExpanded ? <ChevronDown size={17} /> : <ChevronRight size={17} />}</button><div className="project-card-title"><div className="project-title-line"><h2>{item.title}</h2><span className={`priority-pill priority-${item.priority.toLowerCase()}`}>{item.priority}</span>{item.required && <span className="required-tag">Required</span>}</div><div className="commitment-meta"><span>{item.category}</span><i /><span className={item.deadline ? '' : 'unconfirmed'}>{item.deadline ? `Due ${formatDate(item.deadline)}` : 'Unconfirmed'}</span><i /><span>{formatEffort(item.estimatedMinutes)}</span></div></div><PageActions item={item} onEdit={onEdit} onArchive={onArchive} /></div>
        <div className="deliverable-line"><span>FINAL DELIVERABLE</span><strong>{item.finalDeliverable || 'Not defined yet'}</strong></div>
        <div className="project-progress"><div className="progress-label"><span>Milestone progress</span><strong>{completeCount}<i> / </i>{item.milestones.length}</strong><b>{progress}%</b></div><div className="progress-track"><span style={{ width: `${progress}%` }} /></div><small>Milestones track progress, not project completion.</small></div>
        {isExpanded && <div className="milestone-panel"><div className="milestone-heading"><span>Milestones</span><small>{completeCount} of {item.milestones.length} complete</small></div>{item.milestones.length ? <div className="milestone-list">{item.milestones.map((milestone, index) => <div className={`milestone-item ${milestone.done ? 'milestone-done' : ''}`} key={milestone.id}><input type="checkbox" checked={milestone.done} aria-label={`Mark ${milestone.title} complete`} onChange={() => onToggleMilestone(item.id, milestone.id)} /><span className="milestone-index">{String(index + 1).padStart(2, '0')}</span><span className="milestone-name">{milestone.title}</span><input className="milestone-edit-input" type="date" value={milestone.dueDate} aria-label={`Due date for ${milestone.title}`} onChange={(event) => onUpdateMilestone(item.id, milestone.id, { dueDate: event.target.value })} /><input className="milestone-edit-input milestone-effort-input" type="number" min="1" placeholder="Min" value={milestone.estimatedMinutes ?? ''} aria-label={`Estimated minutes for ${milestone.title}`} onChange={(event) => onUpdateMilestone(item.id, milestone.id, { estimatedMinutes: event.target.value ? Number(event.target.value) : null })} /></div>)}</div> : <p className="no-milestones">Break the final deliverable into steps you can finish.</p>}
          <div className="add-milestone"><input className="milestone-title-input" value={inputs[item.id]?.title ?? ''} onChange={(event) => onMilestoneInput(item.id, { title: event.target.value })} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); onAddMilestone(item) } }} placeholder="New milestone" aria-label="New milestone title" /><input className="milestone-edit-input" type="date" value={inputs[item.id]?.dueDate ?? ''} onChange={(event) => onMilestoneInput(item.id, { dueDate: event.target.value })} aria-label="New milestone due date" /><input className="milestone-edit-input milestone-effort-input" type="number" min="1" placeholder="Min" value={inputs[item.id]?.estimatedMinutes ?? ''} onChange={(event) => onMilestoneInput(item.id, { estimatedMinutes: event.target.value })} aria-label="New milestone estimated minutes" /><button className="text-button" onClick={() => onAddMilestone(item)}><Plus size={15} />Add</button></div>
        </div>}
        <div className="project-card-footer"><button className="milestone-toggle" onClick={() => onToggleExpanded(item.id)}>{isExpanded ? 'Hide milestones' : `View milestones · ${item.milestones.length}`} <ChevronDown size={14} className={isExpanded ? 'rotated' : ''} /></button><button className="finish-project-button" onClick={() => onComplete(item)}><CheckCircle2 size={15} />Confirm deliverable complete</button></div>
      </article>
    })}</div> : <EmptyState icon={FolderKanban} title="No active projects" detail="Projects belong here when they have a defined final deliverable and room in your capacity." action={<button className="text-button" onClick={onCreate}><Plus size={15} />Create a project</button>} />}
    {backlog.length > 0 && <Backlog items={backlog} onActivate={onActivate} onEdit={onEdit} onArchive={onArchive} onDelete={onDelete} />}
  </section>
}

function ClosureView({ closures, onReflection }: { closures: Closure[]; onReflection: (closure: Closure) => void }) {
  const [filter, setFilter] = useState('all')
  const visible = filter === 'all' ? closures : closures.filter((item) => item.type === filter)
  return <section className="page-section"><PageHeading eyebrow="OBJECTIVE RECORD" title="Closure log" detail="A factual record of what you followed through on. This is evidence, not a measure of worth." />
    <div className="closure-summary"><div><span className="summary-icon"><CheckCircle2 size={20} /></span><strong>{closures.length}</strong><span>commitments closed</span></div><p>Finished work deserves to be seen. No streaks, no score, no judgment.</p><div className="closure-filter"><label htmlFor="closure-filter">Show</label><select id="closure-filter" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All closures</option><option value="action">Actions</option><option value="project">Projects</option><option value="responsibility">Reviews</option></select></div></div>
    {visible.length ? <div className="closure-timeline">{visible.map((item) => <article className="closure-entry" key={item.id}><div className="timeline-date"><strong>{new Intl.DateTimeFormat('en-US', { day: '2-digit' }).format(new Date(item.completedAt))}</strong><span>{new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' }).format(new Date(item.completedAt))}</span></div><span className="timeline-marker"><Check size={13} /></span><div className="closure-entry-body"><div className="closure-entry-heading"><h2>{item.title}</h2><span className="type-tag">{item.type === 'responsibility' ? 'Review' : item.type}</span></div><div className="closure-result"><span>RESULT</span><p>{item.finalDeliverable || 'Completed'}</p></div><div className="commitment-meta"><span>{item.category}</span><i /><span>Estimated {formatEffort(item.estimatedMinutes)}</span></div>{item.reflection && <p className="reflection-note">“{item.reflection}”</p>}<button className="text-button reflection-button" onClick={() => onReflection(item)}>{item.reflection ? 'Edit reflection' : 'Add reflection'} <ChevronRight size={14} /></button></div></article>)}</div> : <EmptyState icon={CheckCircle2} title="Your record starts with the next finish" detail="Completing an action or confirming a project deliverable adds an entry here." />}
  </section>
}

function WeeklyReview({ active, closures, onNavigate }: { active: Commitment[]; closures: Closure[]; onNavigate: (view: View) => void }) {
  const weekStart = new Date()
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7))
  weekStart.setHours(0, 0, 0, 0)
  const completedThisWeek = closures.filter((item) => new Date(item.completedAt) >= weekStart)
  const undated = active.filter((item) => !item.deadline && item.type !== 'responsibility')
  const overdue = active.filter((item) => item.deadline && item.deadline < new Date().toISOString().slice(0, 10))
  const projects = active.filter((item) => item.type === 'project')
  return <section className="page-section"><PageHeading eyebrow="A MOMENT TO RESET" title="Weekly review" detail="Notice what moved, what needs a decision, and what can wait. No scorekeeping." />
    <div className="review-date-band"><CalendarDays size={18} /><span>Week of</span><strong>{new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric' }).format(weekStart)}</strong><span className="review-separator" /><span>{completedThisWeek.length} closures recorded</span></div>
    <div className="review-grid"><section className="review-card review-positive"><span className="review-number">01</span><CheckCircle2 size={21} /><h2>What did you finish?</h2><strong className="review-count">{completedThisWeek.length}</strong><p>{completedThisWeek.length ? 'Commitments closed this week. Your follow-through is visible.' : 'No closures recorded this week. This is a prompt to notice, not a verdict.'}</p><button className="panel-link" onClick={() => onNavigate('closure')}>Review closure log <ChevronRight size={14} /></button></section><section className="review-card"><span className="review-number">02</span><CircleAlert size={21} /><h2>What needs a decision?</h2><div className="review-issues"><button onClick={() => onNavigate('commitments')}><span>Overdue commitments</span><strong>{overdue.length}</strong></button><button onClick={() => onNavigate('commitments')}><span>Deadlines unconfirmed</span><strong>{undated.length}</strong></button></div><p>Clarify, renegotiate, or make space. A missed date is information, not failure.</p></section><section className="review-card"><span className="review-number">03</span><FolderKanban size={21} /><h2>What are you carrying?</h2><strong className="review-count">{projects.length}</strong><p>{projects.length > 1 ? 'Check whether every active project still has protected time.' : 'Keep the active project list aligned with the time you actually have.'}</p><button className="panel-link" onClick={() => onNavigate('projects')}>Review projects <ChevronRight size={14} /></button></section></div>
    <div className="review-prompt"><span className="prompt-mark">?</span><div><span className="eyebrow">ONE QUESTION FOR THE WEEK</span><h2>What can wait without consequence?</h2><p>Move an idea to backlog, archive a commitment, or protect time for rest and people.</p></div><button className="secondary-button" onClick={() => onNavigate('commitments')}>Review list <ChevronRight size={15} /></button></div>
  </section>
}

export default App