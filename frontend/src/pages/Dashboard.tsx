import * as Dialog from '@radix-ui/react-dialog'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Layers,
  Plus,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { listActivity } from '../api/activity'
import { createProject, listProjects } from '../api/projects'
import ActivityFeed from '../components/ActivityFeed'
import AppShell from '../components/AppShell'
import EmptyState from '../components/EmptyState'
import ProjectCard from '../components/ProjectCard'
import { DashboardSkeleton } from '../components/Skeleton'
import { ErrorState } from '../components/StateFeedback'
import { isToday } from '../lib/date'
import { queryKeys } from '../lib/queryKeys'

export default function Dashboard() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')

  const projectsQuery = useQuery({
    queryKey: queryKeys.projects,
    queryFn: () => listProjects(),
  })

  const activityQuery = useQuery({
    queryKey: queryKeys.activity,
    queryFn: () => listActivity(),
  })

  const createProjectMutation = useMutation({
    mutationFn: (vars: { title: string; description: string }) =>
      createProject(vars.title, vars.description),
    onSuccess: () => {
      setTitle('')
      setDescription('')
      setCreateOpen(false)
      toast.success('Project created')
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects })
    },
    onError: () => {
      toast.error('Failed to create project')
    },
  })

  const handleCreateProject = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    createProjectMutation.mutate({
      title: title.trim(),
      description: description.trim(),
    })
  }

  const projects = projectsQuery.data ?? []
  const activities = activityQuery.data ?? []

  const filteredProjects = projects.filter((p) => {
    const q = search.trim().toLowerCase()
    if (!q) return true
    return (
      p.title.toLowerCase().includes(q) ||
      (p.description ?? '').toLowerCase().includes(q)
    )
  })

  const doneToday = activities.filter(
    (a) => a.action === 'moved to done' && isToday(a.created_at),
  ).length
  const totalInProgress = projects.reduce(
    (acc, p) => acc + (p.in_progress_task_count ?? 0),
    0,
  )
  const totalOverdue = projects.reduce(
    (acc, p) => acc + (p.overdue_task_count ?? 0),
    0,
  )
  const totalTasks = projects.reduce((acc, p) => acc + (p.task_count ?? 0), 0)

  const statCards = [
    {
      label: 'Done today',
      value: doneToday,
      icon: CheckCircle2,
      tone: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      label: 'In progress',
      value: totalInProgress,
      icon: Clock,
      tone: 'text-amber-600 dark:text-amber-400',
    },
    {
      label: 'Overdue',
      value: totalOverdue,
      icon: AlertTriangle,
      tone: 'text-red-600 dark:text-red-400',
    },
    {
      label: 'Total tasks',
      value: totalTasks,
      icon: Layers,
      tone: 'text-accent',
    },
  ]

  return (
    <AppShell
      title="Projects"
      breadcrumbs={[{ label: 'DevBoard', to: '/dashboard' }, { label: 'Projects' }]}
      searchValue={search}
      onSearchChange={setSearch}
      searchPlaceholder="Filter projects..."
      rightActions={
        <Dialog.Root open={createOpen} onOpenChange={setCreateOpen}>
          <Dialog.Trigger asChild>
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-control bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg hover:bg-accent-hover"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New project</span>
            </button>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs" />
            <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-card border border-border bg-surface p-6 shadow-overlay">
              <div className="mb-4 flex items-center justify-between">
                <Dialog.Title className="text-lg font-semibold text-fg">
                  New project
                </Dialog.Title>
                <Dialog.Close asChild>
                  <button
                    type="button"
                    aria-label="Close dialog"
                    className="rounded-control p-1 text-muted hover:bg-subtle hover:text-fg"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </Dialog.Close>
              </div>
              <form onSubmit={handleCreateProject} className="space-y-4">
                <div>
                  <label
                    htmlFor="new-project-title"
                    className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted"
                  >
                    Project title
                  </label>
                  <input
                    id="new-project-title"
                    required
                    placeholder="e.g. API Hardening"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full rounded-control border border-border bg-canvas px-3 py-2 text-sm text-fg placeholder:text-muted"
                  />
                </div>
                <div>
                  <label
                    htmlFor="new-project-desc"
                    className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted"
                  >
                    Description
                  </label>
                  <textarea
                    id="new-project-desc"
                    rows={3}
                    placeholder="Optional short summary..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full rounded-control border border-border bg-canvas px-3 py-2 text-sm text-fg placeholder:text-muted"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Dialog.Close asChild>
                    <button
                      type="button"
                      className="rounded-control border border-border px-4 py-2 text-sm font-medium text-fg hover:bg-subtle"
                    >
                      Cancel
                    </button>
                  </Dialog.Close>
                  <button
                    type="submit"
                    disabled={createProjectMutation.isPending || !title.trim()}
                    className="rounded-control bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:bg-accent-hover disabled:opacity-50"
                  >
                    {createProjectMutation.isPending ? 'Creating...' : 'Create project'}
                  </button>
                </div>
              </form>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      }
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-fg">
              Workspace Overview
            </h1>
            <p className="text-sm text-muted">
              {projects.length} project{projects.length !== 1 ? 's' : ''} in your
              workspace
            </p>
          </div>
        </div>

        {projectsQuery.isLoading ? (
          <DashboardSkeleton />
        ) : projectsQuery.isError ? (
          <ErrorState
            message="Failed to load projects."
            onRetry={() => void projectsQuery.refetch()}
          />
        ) : (
          <>
            {/* Stat cards */}
            <section
              aria-label="Workspace statistics"
              className="grid grid-cols-2 gap-4 lg:grid-cols-4"
            >
              {statCards.map((stat) => {
                const Icon = stat.icon
                return (
                  <div
                    key={stat.label}
                    className="rounded-card border border-border bg-surface p-5 shadow-card"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-medium text-muted">
                        {stat.label}
                      </span>
                      <Icon className={`h-4 w-4 ${stat.tone}`} />
                    </div>
                    <p className="text-2xl font-bold tracking-tight text-fg">
                      {stat.value}
                    </p>
                  </div>
                )
              })}
            </section>

            {/* Projects grid */}
            {filteredProjects.length === 0 ? (
              <EmptyState
                title={
                  search
                    ? 'No matching projects'
                    : 'Create your first project'
                }
                description={
                  search
                    ? 'Try adjusting your search query.'
                    : 'Organize tasks on a Kanban board and invite your teammates.'
                }
                actionLabel={search ? undefined : 'New project'}
                onAction={search ? undefined : () => setCreateOpen(true)}
              />
            ) : (
              <section
                aria-label="Projects"
                className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
              >
                {filteredProjects.map((project) => (
                  <ProjectCard
                    key={project.id}
                    project={project}
                    onOpen={(id) => navigate(`/kanban/${id}`)}
                  />
                ))}
              </section>
            )}
          </>
        )}

        {/* Recent activity */}
        {!activityQuery.isLoading && !activityQuery.isError && (
          <ActivityFeed activities={activities.slice(0, 10)} />
        )}
      </div>
    </AppShell>
  )
}
