import { useDraggable } from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import { Calendar, GripVertical, Trash2 } from 'lucide-react'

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
  onSelect: (task: Task) => void
}

export default function TaskCard({
  task,
  currentColumn,
  onMove,
  onDelete,
  onSelect,
}: TaskCardProps) {
  const overdue = isOverdue(task.due_date, task.status)
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: `task-${task.id}`,
      data: { task },
    })

  const dragClass = isDragging ? 'opacity-60 ring-2 ring-accent' : ''
  const movedTransform = CSS.Translate.toString(transform)

  return (
    <div
      ref={setNodeRef}
      data-transform={movedTransform ?? undefined}
      className={`rounded-card border bg-surface p-3.5 shadow-card motion-safe:transition-colors ${
        overdue
          ? 'border-red-500/40 bg-red-500/[0.04]'
          : 'border-border hover:border-accent/40'
      } ${dragClass}`}
    >
      <div className="mb-2 flex items-start gap-2">
        <button
          type="button"
          aria-label={`Drag ${task.title}`}
          {...attributes}
          {...listeners}
          className="mt-0.5 cursor-grab rounded p-0.5 text-muted hover:bg-subtle hover:text-fg active:cursor-grabbing"
        >
          <GripVertical className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => onSelect(task)}
          className="min-w-0 flex-1 text-left text-sm font-medium text-fg hover:text-accent"
        >
          {task.title}
        </button>
      </div>

      {task.description && (
        <p className="mb-2.5 line-clamp-2 pl-6 text-xs text-muted">
          {task.description}
        </p>
      )}

      {task.due_date && (
        <div className="mb-3 pl-6">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
              overdue
                ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                : 'bg-subtle text-muted'
            }`}
          >
            <Calendar className="h-3 w-3" />
            {overdue ? `Overdue · ${formatShortDate(task.due_date)}` : formatShortDate(task.due_date)}
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5 pl-6">
        {COLUMNS.filter((c) => c !== currentColumn).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onMove(task, c)}
            className="rounded-full border border-border bg-subtle px-2.5 py-0.5 text-[11px] font-medium text-muted hover:border-accent/40 hover:bg-accent-soft hover:text-accent"
          >
            → {LABELS[c]}
          </button>
        ))}
        <button
          type="button"
          onClick={() => onDelete(task.id)}
          aria-label={`Delete ${task.title}`}
          className="ml-auto inline-flex items-center gap-1 rounded-full border border-red-500/20 bg-red-500/10 px-2.5 py-0.5 text-[11px] font-medium text-red-600 hover:bg-red-500/20 dark:text-red-400"
        >
          <Trash2 className="h-3 w-3" />
          Delete
        </button>
      </div>
    </div>
  )
}
