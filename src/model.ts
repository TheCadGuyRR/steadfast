export const DEFAULT_CATEGORIES = [
  'Organizations',
  'Classes',
  'Personal / Life',
  'Roland George Investment Program',
  'Honor System Council',
  'Business Fellows',
  'SMAC',
]

export type CommitmentType = 'project' | 'action' | 'responsibility'
export type CommitmentStatus = 'active' | 'backlog' | 'archived' | 'closed'
export type Priority = 'P0' | 'P1' | 'P2' | 'P3'

export interface Milestone {
  id: string
  title: string
  dueDate: string
  estimatedMinutes: number | null
  done: boolean
}

export interface Commitment {
  id: string
  type: CommitmentType
  status: CommitmentStatus
  title: string
  category: string
  priority: Priority
  deadline: string
  estimatedMinutes: number | null
  finalDeliverable: string
  consequence: string
  required: boolean
  major: boolean
  displacedCommitment: string
  delegationPlan: string
  milestones: Milestone[]
  frequency: string
  nextReview: string
  successCriteria: string
  createdAt: string
}

export interface Closure {
  id: string
  title: string
  completedAt: string
  category: string
  estimatedMinutes: number | null
  finalDeliverable: string
  reflection: string
  type: CommitmentType
}

export interface Database {
  commitments: Commitment[]
  closures: Closure[]
  categories: string[]
}

export const EMPTY_DATABASE: Database = {
  commitments: [],
  closures: [],
  categories: DEFAULT_CATEGORIES,
}

export function recommendPriority(deadline: string, consequence: string, required: boolean): Priority {
  const daysUntil = deadline
    ? Math.ceil((new Date(`${deadline}T23:59:59`).getTime() - Date.now()) / 86_400_000)
    : null
  const seriousConsequence = /serious|blocking|penalty|urgent|critical/i.test(consequence)

  if ((daysUntil !== null && daysUntil <= 1) || seriousConsequence) return 'P0'
  if ((daysUntil !== null && daysUntil <= 7) || required) return 'P1'
  if (daysUntil === null) return 'P2'
  return 'P2'
}

export function formatDate(date: string): string {
  if (!date) return 'Unconfirmed'
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(`${date}T12:00:00`))
}

export function formatEffort(minutes: number | null): string {
  if (minutes === null) return 'Not estimated'
  if (minutes < 60) return `${minutes} min`
  const hours = minutes / 60
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1)} hr`
}

export function daysFromToday(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return date.toISOString().slice(0, 10)
}

export function makeId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`
}