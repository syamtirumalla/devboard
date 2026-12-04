import { formatShortDate, isOverdue } from '../lib/date'
import type { Task, TaskStatus } from '../types/api'

const COLUMNS: TaskStatus[] = ['todo', 'in_progress', 'done']
const LABELS: Record<TaskStatus, string> = {
  todo: 'To Do',
  in_progress: 'In Progress',
  done: 'Done',
}

interface TaskCardProps {
  task: Task
  currentColumn: TaskStatus
  onMove: (task: Task, nextStatus: TaskStatus) => void
  onDelete: (taskId: number) => void
}

export default function TaskCard({
  task,
  currentColumn,
  onMove,
  onDelete,
}: TaskCardProps) {
  const overdue = isOverdue(task.due_date, task.status)

  return (
    <div
      className={
        overdue
          ? 'rounded-[14px] border border-red-500/30 bg-red-500/[0.08] px-4 py-3.5'
          : 'rounded-[14px] border border-white/10 bg-white/[0.06] px-4 py-3.5'
      }
    >
      <p className="mb-2 text-sm font-medium leading-snug text-white">{task.title}</p>
      {task.due_date && (
        <div
          className={`mb-3 flex items-center gap-1 text-[11px] ${
            overdue ? 'text-red-300' : 'text-white/40'
          }`}
        >
          <span>{overdue ? '⚠️ Overdue:' : '📅'}</span>
          <span>{formatShortDate(task.due_date)}</span>
        </div>
      )}
      <div className="flex flex-wrap gap-1.5">
        {COLUMNS.filter((c) => c !== currentColumn).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onMove(task, c)}
            className="rounded-full border border-[#667eea]/30 bg-[#667eea]/15 px-2.5 py-1 text-[11px] font-medium text-[#a5b4fc] hover:bg-[#667eea]/25"
          >
            → {LABELS[c]}
          </button>
        ))}
        <button
          type="button"
          onClick={() => onDelete(task.id)}
          className="rounded-full border border-red-500/20 bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-300 hover:bg-red-500/20"
        >
          Delete
        </button>
      </div>
    </div>
  )
}
