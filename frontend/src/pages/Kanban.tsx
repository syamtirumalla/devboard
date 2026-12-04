import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import * as Tabs from '@radix-ui/react-tabs'
import * as Tooltip from '@radix-ui/react-tooltip'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Wifi, WifiOff } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { toast } from 'sonner'

import { listProjects } from '../api/projects'
import {
  createTask,
  deleteTask,
  listTasks,
  updateTask,
} from '../api/tasks'
import { connectProjectSocket, type SocketStatus } from '../api/ws'
import AppShell from '../components/AppShell'
import KanbanColumn from '../components/KanbanColumn'
import MembersDialog from '../components/MembersDialog'
import { KanbanSkeleton } from '../components/Skeleton'
import { ErrorState } from '../components/StateFeedback'
import TaskDetailDrawer from '../components/TaskDetailDrawer'
import { isDueThisWeek, isOverdue } from '../lib/date'
import { queryKeys } from '../lib/queryKeys'
import type { Task, TaskStatus } from '../types/api'

const COLUMNS: TaskStatus[] = ['todo', 'in_progress', 'done']
type DueFilter = 'all' | 'overdue' | 'week'

export default function Kanban() {
  const { projectId = '' } = useParams()
  const queryClient = useQueryClient()
  const [newTask, setNewTask] = useState('')
  const [newDueDate, setNewDueDate] = useState('')
  const [search, setSearch] = useState('')
  const [dueFilter, setDueFilter] = useState<DueFilter>('all')
  const [socketStatus, setSocketStatus] = useState<SocketStatus>('connecting')
  const [selectedTask, setSelectedTask] = useState<Task | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  const tasksQueryKey = useMemo(() => queryKeys.tasks(projectId), [projectId])

  const projectsQuery = useQuery({
    queryKey: queryKeys.projects,
    queryFn: () => listProjects(),
  })

  const tasksQuery = useQuery({
    queryKey: tasksQueryKey,
    queryFn: () => listTasks(projectId),
    enabled: Boolean(projectId),
  })

  useEffect(() => {
    if (!projectId) return undefined
    const disconnect = connectProjectSocket(projectId, {
      onStatusChange: setSocketStatus,
      onMessage: (event) => {
        queryClient.setQueryData<Task[]>(tasksQueryKey, (prev) => {
          if (!prev) return prev
          if (event.type === 'task_created') {
            return prev.some((t) => t.id === event.task.id)
              ? prev
              : [...prev, event.task]
          }
          if (event.type === 'task_updated') {
            return prev.map((t) => (t.id === event.task.id ? event.task : t))
          }
          if (event.type === 'task_deleted') {
            return prev.filter((t) => t.id !== event.task_id)
          }
          return prev
        })
        void queryClient.invalidateQueries({ queryKey: queryKeys.activity })
        void queryClient.invalidateQueries({ queryKey: queryKeys.heatmap })
        void queryClient.invalidateQueries({ queryKey: queryKeys.projects })
      },
      onReconnect: () => {
        void queryClient.invalidateQueries({ queryKey: tasksQueryKey })
      },
    })
    return disconnect
  }, [projectId, queryClient, tasksQueryKey])

  const createMutation = useMutation({
    mutationFn: () =>
      createTask({
        projectId,
        title: newTask.trim(),
        due_date: newDueDate || undefined,
      }),
    onSuccess: () => {
      setNewTask('')
      setNewDueDate('')
      toast.success('Task added')
      void queryClient.invalidateQueries({ queryKey: tasksQueryKey })
      void queryClient.invalidateQueries({ queryKey: queryKeys.activity })
      void queryClient.invalidateQueries({ queryKey: queryKeys.heatmap })
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects })
    },
    onError: () => {
      toast.error('Failed to add task')
    },
  })

  const updateMutation = useMutation({
    mutationFn: (vars: {
      taskId: number
      title: string
      description?: string
      status: TaskStatus
      due_date?: string | null
    }) =>
      updateTask({
        projectId,
        taskId: vars.taskId,
        title: vars.title,
        description: vars.description ?? '',
        status: vars.status,
        due_date: vars.due_date,
      }),
    onMutate: async (vars) => {
      await queryClient.cancelQueries({ queryKey: tasksQueryKey })
      const previous = queryClient.getQueryData<Task[]>(tasksQueryKey)
      queryClient.setQueryData<Task[]>(tasksQueryKey, (old) =>
        old
          ? old.map((t) =>
              t.id === vars.taskId
                ? {
                    ...t,
                    title: vars.title,
                    description: vars.description ?? t.description,
                    status: vars.status,
                    due_date:
                      vars.due_date !== undefined ? vars.due_date : t.due_date,
                  }
                : t,
            )
          : old,
      )
      return { previous }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(tasksQueryKey, context.previous)
      }
      toast.error('Failed to update task')
    },
    onSuccess: () => {
      setDrawerOpen(false)
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: tasksQueryKey })
      void queryClient.invalidateQueries({ queryKey: queryKeys.activity })
      void queryClient.invalidateQueries({ queryKey: queryKeys.heatmap })
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (taskId: number) => deleteTask(projectId, taskId),
    onSuccess: () => {
      toast.success('Task deleted')
      void queryClient.invalidateQueries({ queryKey: tasksQueryKey })
      void queryClient.invalidateQueries({ queryKey: queryKeys.activity })
      void queryClient.invalidateQueries({ queryKey: queryKeys.heatmap })
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects })
    },
    onError: () => {
      toast.error('Failed to delete task')
    },
  })

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTask.trim()) return
    createMutation.mutate()
  }

  const handleMove = (task: Task, nextStatus: TaskStatus) => {
    if (task.status === nextStatus) return
    updateMutation.mutate({
      taskId: task.id,
      title: task.title,
      description: task.description ?? '',
      status: nextStatus,
      due_date: task.due_date,
    })
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over) return
    const nextStatus = String(over.id) as TaskStatus
    if (!COLUMNS.includes(nextStatus)) return
    const task = active.data.current?.task as Task | undefined
    if (task && task.status !== nextStatus) {
      handleMove(task, nextStatus)
    }
  }

  const currentProject = projectsQuery.data?.find(
    (p) => String(p.id) === String(projectId),
  )

  const tasks = tasksQuery.data ?? []
  const filteredTasks = tasks.filter((task) => {
    const q = search.trim().toLowerCase()
    if (
      q &&
      !task.title.toLowerCase().includes(q) &&
      !(task.description ?? '').toLowerCase().includes(q)
    ) {
      return false
    }
    if (dueFilter === 'overdue') return isOverdue(task.due_date, task.status)
    if (dueFilter === 'week') return isDueThisWeek(task.due_date, task.status)
    return true
  })

  return (
    <AppShell
      title={currentProject?.title ?? 'Board'}
      breadcrumbs={[
        { label: 'DevBoard', to: '/dashboard' },
        { label: 'Projects', to: '/dashboard' },
        { label: currentProject?.title ?? `Board #${projectId}` },
      ]}
      searchValue={search}
      onSearchChange={setSearch}
      searchPlaceholder="Search tasks..."
      rightActions={
        <div className="flex items-center gap-2">
          <Tooltip.Provider delayDuration={150}>
            <Tooltip.Root>
              <Tooltip.Trigger asChild>
                <span
                  aria-label={`WebSocket status: ${socketStatus}`}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                    socketStatus === 'connected'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : socketStatus === 'reconnecting' || socketStatus === 'connecting'
                        ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                        : 'border-border bg-subtle text-muted'
                  }`}
                >
                  {socketStatus === 'connected' ? (
                    <Wifi className="h-3 w-3" />
                  ) : (
                    <WifiOff className="h-3 w-3" />
                  )}
                  <span className="hidden sm:inline">
                    {socketStatus === 'connected'
                      ? 'Live'
                      : socketStatus === 'reconnecting'
                        ? 'Reconnecting'
                        : 'Offline'}
                  </span>
                </span>
              </Tooltip.Trigger>
              <Tooltip.Portal>
                <Tooltip.Content
                  sideOffset={5}
                  className="z-50 rounded-control border border-border bg-elevated px-2.5 py-1 text-xs text-fg shadow-overlay"
                >
                  Real-time updates: {socketStatus}
                </Tooltip.Content>
              </Tooltip.Portal>
            </Tooltip.Root>
          </Tooltip.Provider>
          <MembersDialog projectId={projectId} />
        </div>
      }
    >
      <div className="space-y-6">
        {/* Toolbar: New Task + Filter Tabs */}
        <div className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4 shadow-card lg:flex-row lg:items-center lg:justify-between">
          <form
            onSubmit={handleCreateTask}
            className="flex flex-1 flex-wrap gap-2"
          >
            <input
              placeholder="Add a new task..."
              value={newTask}
              onChange={(e) => setNewTask(e.target.value)}
              className="min-w-[180px] flex-1 rounded-control border border-border bg-canvas px-3 py-2 text-sm text-fg placeholder:text-muted"
            />
            <input
              type="date"
              aria-label="Due date"
              value={newDueDate}
              onChange={(e) => setNewDueDate(e.target.value)}
              className="rounded-control border border-border bg-canvas px-3 py-2 text-sm text-fg"
            />
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-control bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:bg-accent-hover disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span>Add Task</span>
            </button>
          </form>

          <Tabs.Root
            value={dueFilter}
            onValueChange={(v) => setDueFilter(v as DueFilter)}
          >
            <Tabs.List
              aria-label="Task due date filters"
              className="inline-flex rounded-control border border-border bg-canvas p-0.5"
            >
              {[
                { id: 'all', label: 'All' },
                { id: 'overdue', label: 'Overdue' },
                { id: 'week', label: 'Due this week' },
              ].map((tab) => (
                <Tabs.Trigger
                  key={tab.id}
                  value={tab.id}
                  className="rounded-[6px] px-3 py-1 text-xs font-medium text-muted data-[state=active]:bg-accent data-[state=active]:text-accent-fg"
                >
                  {tab.label}
                </Tabs.Trigger>
              ))}
            </Tabs.List>
          </Tabs.Root>
        </div>

        {tasksQuery.isLoading ? (
          <KanbanSkeleton />
        ) : tasksQuery.isError ? (
          <ErrorState
            message="Failed to load tasks for this board."
            onRetry={() => void tasksQuery.refetch()}
          />
        ) : (
          <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
            <div className="grid gap-4 md:grid-cols-3">
              {COLUMNS.map((col) => (
                <KanbanColumn
                  key={col}
                  status={col}
                  tasks={filteredTasks.filter((t) => t.status === col)}
                  onMove={handleMove}
                  onDelete={(taskId) => deleteMutation.mutate(taskId)}
                  onSelect={(task) => {
                    setSelectedTask(task)
                    setDrawerOpen(true)
                  }}
                />
              ))}
            </div>
          </DndContext>
        )}
      </div>

      <TaskDetailDrawer
        key={selectedTask?.id ?? 'none'}
        task={selectedTask}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        isSaving={updateMutation.isPending}
        onSave={(updates) => updateMutation.mutate(updates)}
        onDelete={(taskId) => deleteMutation.mutate(taskId)}
      />
    </AppShell>
  )
}
