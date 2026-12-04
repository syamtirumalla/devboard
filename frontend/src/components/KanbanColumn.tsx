import { useDroppable } from '@dnd-kit/core'

import type { Task, TaskStatus } from '../types/api'
import TaskCard from './TaskCard'

const LABELS: Record<TaskStatus, string> = {
  todo: 'To Do',
  in_progress: 'In Progress',
  done: 'Done',
}

const DOT_CLASSES: Record<TaskStatus, string> = {
  todo: 'bg-slate-400',
  in_progress: 'bg-amber-500',
  done: 'bg-emerald-500',
}

interface KanbanColumnProps {
  status: TaskStatus
  tasks: Task[]
  onMove: (task: Task, nextStatus: TaskStatus) => void
  onDelete: (taskId: number) => void
  onSelect: (task: Task) => void
}

export default function KanbanColumn({
  status,
  tasks,
  onMove,
  onDelete,
  onSelect,
}: KanbanColumnProps) {
  const { isOver, setNodeRef } = useDroppable({
    id: status,
  })

  return (
    <section
      ref={setNodeRef}
      aria-label={LABELS[status]}
      className={`flex min-h-[280px] flex-col rounded-card border p-4 motion-safe:transition-colors ${
        isOver
          ? 'border-accent bg-accent-soft/40'
          : 'border-border bg-subtle/40'
      }`}
    >
      <div className="mb-3.5 flex items-center gap-2">
        <span className={`h-2 w-2 rounded-full ${DOT_CLASSES[status]}`} />
        <h2 className="text-xs font-semibold uppercase tracking-wider text-fg">
          {LABELS[status]}
        </h2>
        <span className="ml-auto rounded-full border border-border bg-surface px-2 py-0.5 text-xs font-medium text-muted">
          {tasks.length}
        </span>
      </div>

      <div className="flex flex-1 flex-col gap-2.5">
        {tasks.map((task) => (
          <TaskCard
            key={task.id}
            task={task}
            currentColumn={status}
            onMove={onMove}
            onDelete={onDelete}
            onSelect={onSelect}
          />
        ))}
        {tasks.length === 0 && (
          <div className="flex flex-1 items-center justify-center rounded-control border border-dashed border-border py-8 text-xs text-muted">
            Drop tasks here
          </div>
        )}
      </div>
    </section>
  )
}
