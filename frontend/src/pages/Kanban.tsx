import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

import {
  createTask,
  deleteTask,
  listTasks,
  updateTask,
} from '../api/tasks'
import { connectProjectSocket } from '../api/ws'
import KanbanColumn from '../components/KanbanColumn'
import Sidebar from '../components/Sidebar'
import { ErrorState, LoadingState } from '../components/StateFeedback'
import WakingServerBanner from '../components/WakingServerBanner'
import { queryKeys } from '../lib/queryKeys'
import type { Task, TaskStatus } from '../types/api'

const COLUMNS: TaskStatus[] = ['todo', 'in_progress', 'done']

export default function Kanban() {
  const { projectId = '' } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [newTask, setNewTask] = useState('')
  const [newDueDate, setNewDueDate] = useState('')

  const tasksQueryKey = queryKeys.tasks(projectId)

  const tasksQuery = useQuery({
    queryKey: tasksQueryKey,
    queryFn: () => listTasks(projectId),
    enabled: Boolean(projectId),
  })

  useEffect(() => {
    if (!projectId) return undefined
    const disconnect = connectProjectSocket(projectId, {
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
      void queryClient.invalidateQueries({ queryKey: tasksQueryKey })
      void queryClient.invalidateQueries({ queryKey: queryKeys.activity })
      void queryClient.invalidateQueries({ queryKey: queryKeys.heatmap })
    },
  })

  const moveMutation = useMutation({
    mutationFn: (vars: { task: Task; nextStatus: TaskStatus }) =>
      updateTask({
        projectId,
        taskId: vars.task.id,
        title: vars.task.title,
        description: vars.task.description ?? '',
        status: vars.nextStatus,
        due_date: vars.task.due_date,
      }),
    onMutate: async (vars) => {
      await queryClient.cancelQueries({ queryKey: tasksQueryKey })
      const previous = queryClient.getQueryData<Task[]>(tasksQueryKey)
      queryClient.setQueryData<Task[]>(tasksQueryKey, (old) =>
        old
          ? old.map((t) =>
              t.id === vars.task.id ? { ...t, status: vars.nextStatus } : t,
            )
          : old,
      )
      return { previous }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(tasksQueryKey, context.previous)
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: tasksQueryKey })
      void queryClient.invalidateQueries({ queryKey: queryKeys.activity })
      void queryClient.invalidateQueries({ queryKey: queryKeys.heatmap })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (taskId: number) => deleteTask(projectId, taskId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: tasksQueryKey })
      void queryClient.invalidateQueries({ queryKey: queryKeys.activity })
      void queryClient.invalidateQueries({ queryKey: queryKeys.heatmap })
    },
  })

  const handleCreateTask = () => {
    if (!newTask.trim()) return
    createMutation.mutate()
  }

  const tasks = tasksQuery.data ?? []

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-br from-[#0f0c29] via-[#302b63] to-[#24243e] font-sans">
      <WakingServerBanner />
      <div className="flex flex-1">
        <Sidebar
          items={[
            {
              label: 'Back to projects',
              icon: '←',
              onClick: () => navigate('/dashboard'),
            },
            { label: 'Board', icon: '🗃️', active: true },
          ]}
        />

        <main className="flex-1 p-8">
          <div className="mb-7 flex max-w-[700px] gap-3 rounded-2xl border border-white/10 bg-white/5 px-6 py-5 backdrop-blur-xl">
            <input
              placeholder="Add a new task..."
              value={newTask}
              onChange={(e) => setNewTask(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCreateTask()}
              className="flex-1 rounded-[10px] border border-white/15 bg-white/[0.08] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#667eea]"
            />
            <input
              type="date"
              aria-label="Due date"
              value={newDueDate}
              onChange={(e) => setNewDueDate(e.target.value)}
              className="rounded-[10px] border border-white/15 bg-white/[0.08] px-3.5 py-2.5 text-sm text-white outline-none [color-scheme:dark]"
            />
            <button
              type="button"
              onClick={handleCreateTask}
              disabled={createMutation.isPending}
              className="whitespace-nowrap rounded-[10px] bg-gradient-to-br from-[#667eea] to-[#764ba2] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              Add Task
            </button>
          </div>

          {tasksQuery.isLoading ? (
            <LoadingState message="Loading tasks..." />
          ) : tasksQuery.isError ? (
            <ErrorState
              message="Failed to load tasks for this board."
              onRetry={() => void tasksQuery.refetch()}
            />
          ) : (
            <div className="grid grid-cols-3 gap-5">
              {COLUMNS.map((col) => (
                <KanbanColumn
                  key={col}
                  status={col}
                  tasks={tasks.filter((t) => t.status === col)}
                  onMove={(task, nextStatus) =>
                    moveMutation.mutate({ task, nextStatus })
                  }
                  onDelete={(taskId) => deleteMutation.mutate(taskId)}
                />
              ))}
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
