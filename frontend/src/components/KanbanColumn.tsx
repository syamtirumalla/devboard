import type { Task, TaskStatus } from '../types/api'
import TaskCard from './TaskCard'

const LABELS: Record<TaskStatus, string> = {
  todo: 'To Do',
  in_progress: 'In Progress',
  done: 'Done',
}

const DOT_CLASSES: Record<TaskStatus, string> = {
  todo: 'bg-red-500',
  in_progress: 'bg-amber-400',
  done: 'bg-green-500',
}

interface KanbanColumnProps {
  status: TaskStatus
  tasks: Task[]
  onMove: (task: Task, nextStatus: TaskStatus) => void
  onDelete: (taskId: number) => void
}

export default function KanbanColumn({
  status,
  tasks,
  onMove,
  onDelete,
}: KanbanColumnProps) {
  return (
    <section className="rounded-[20px] border border-white/[0.08] bg-white/[0.03] p-5">
      <div className="mb-4 flex items-center gap-2">
        <div className={`h-2 w-2 rounded-full ${DOT_CLASSES[status]}`} />
        <h2 className="text-[13px] font-semibold uppercase tracking-wider text-white/70">
          {LABELS[status]}
        </h2>
        <span className="ml-auto rounded-full bg-white/10 px-2 py-0.5 text-xs text-white/50">
          {tasks.length}
        </span>
      </div>

      <div className="flex flex-col gap-2.5">
        {tasks.map((task) => (
          <TaskCard
            key={task.id}
            task={task}
            currentColumn={status}
            onMove={onMove}
            onDelete={onDelete}
          />
        ))}
        {tasks.length === 0 && (
          <div className="py-7 text-center text-[13px] text-white/20">No tasks</div>
        )}
      </div>
    </section>
  )
}
