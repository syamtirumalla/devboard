import { ArrowRight, CheckCircle2, Clock } from 'lucide-react'

import type { Project } from '../types/api'

interface ProjectCardProps {
  project: Project
  onOpen: (projectId: number) => void
}

export default function ProjectCard({ project, onOpen }: ProjectCardProps) {
  const total = project.task_count ?? 0
  const done = project.done_task_count ?? 0
  const percent = total > 0 ? Math.round((done / total) * 100) : 0
  const members = project.members ?? []

  return (
    <article className="group flex flex-col rounded-card border border-border bg-surface p-5 shadow-card motion-safe:transition-[border-color,transform] motion-safe:hover:-translate-y-0.5 hover:border-accent/50">
      <button
        type="button"
        onClick={() => onOpen(project.id)}
        className="flex flex-1 flex-col text-left focus-visible:ring-0"
      >
        <div className="mb-3 flex items-start justify-between gap-2">
          <h3 className="text-base font-semibold text-fg group-hover:text-accent">
            {project.title}
          </h3>
          {project.overdue_task_count > 0 && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-red-500/10 px-2 py-0.5 text-[11px] font-medium text-red-600 dark:text-red-400">
              <Clock className="h-3 w-3" />
              {project.overdue_task_count} overdue
            </span>
          )}
        </div>

        <p className="mb-5 line-clamp-2 flex-1 text-sm text-muted">
          {project.description || 'No description provided'}
        </p>

        {/* Progress Bar */}
        <div className="mb-4 w-full">
          <div className="mb-1.5 flex items-center justify-between text-xs text-muted">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              {done}/{total} done
            </span>
            <span className="font-medium text-fg">{percent}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-subtle">
            <div
              className={`h-full rounded-full bg-accent motion-safe:transition-[width] ${
                percent === 0
                  ? 'w-0'
                  : percent <= 25
                    ? 'w-1/4'
                    : percent <= 50
                      ? 'w-1/2'
                      : percent <= 75
                        ? 'w-3/4'
                        : 'w-full'
              }`}
            />
          </div>
        </div>

        <div className="flex w-full items-center justify-between border-t border-border pt-3">
          <div className="flex -space-x-1.5">
            {members.slice(0, 4).map((member) => (
              <span
                key={member.user_id}
                title={`${member.username} (${member.role})`}
                className="flex h-6 w-6 items-center justify-center rounded-full border border-surface bg-accent-soft text-[10px] font-semibold text-accent"
              >
                {member.username.slice(0, 2).toUpperCase()}
              </span>
            ))}
            {members.length > 4 && (
              <span className="flex h-6 w-6 items-center justify-center rounded-full border border-surface bg-subtle text-[10px] font-medium text-muted">
                +{members.length - 4}
              </span>
            )}
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-accent">
            Open board
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </div>
      </button>
    </article>
  )
}
