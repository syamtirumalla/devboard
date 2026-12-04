import * as Dialog from '@radix-ui/react-dialog'
import { Trash2, X } from 'lucide-react'
import { useState } from 'react'

import { toDateInputValue } from '../lib/date'
import type { Task, TaskStatus } from '../types/api'

interface TaskDetailDrawerProps {
  task: Task | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSave: (updates: {
    taskId: number
    title: string
    description: string
    status: TaskStatus
    due_date: string | null
  }) => void
  onDelete: (taskId: number) => void
  isSaving?: boolean
}

const STATUS_OPTIONS: Array<{ value: TaskStatus; label: string }> = [
  { value: 'todo', label: 'To Do' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'done', label: 'Done' },
]

export default function TaskDetailDrawer({
  task,
  open,
  onOpenChange,
  onSave,
  onDelete,
  isSaving = false,
}: TaskDetailDrawerProps) {
  const [title, setTitle] = useState(task?.title ?? '')
  const [description, setDescription] = useState(task?.description ?? '')
  const [status, setStatus] = useState<TaskStatus>(
    (task?.status as TaskStatus) || 'todo',
  )
  const [dueDate, setDueDate] = useState(toDateInputValue(task?.due_date ?? null))
  const [confirmOpen, setConfirmOpen] = useState(false)

  if (!task) return null

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    onSave({
      taskId: task.id,
      title: title.trim(),
      description: description.trim(),
      status,
      due_date: dueDate ? dueDate : null,
    })
  }

  return (
    <>
      <Dialog.Root open={open} onOpenChange={onOpenChange}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs" />
          <Dialog.Content className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-border bg-surface p-6 shadow-overlay">
            <div className="mb-5 flex items-center justify-between border-b border-border pb-4">
              <Dialog.Title className="text-lg font-semibold text-fg">
                Task Details
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close task drawer"
                  className="rounded-control p-1.5 text-muted hover:bg-subtle hover:text-fg"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-1 flex-col gap-4">
              <div>
                <label
                  htmlFor="drawer-task-title"
                  className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted"
                >
                  Title
                </label>
                <input
                  id="drawer-task-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  className="w-full rounded-control border border-border bg-canvas px-3 py-2 text-sm text-fg"
                />
              </div>

              <div>
                <label
                  htmlFor="drawer-task-desc"
                  className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted"
                >
                  Description
                </label>
                <textarea
                  id="drawer-task-desc"
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Add context or acceptance criteria..."
                  className="w-full rounded-control border border-border bg-canvas px-3 py-2 text-sm text-fg placeholder:text-muted"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="drawer-task-status"
                    className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted"
                  >
                    Status
                  </label>
                  <select
                    id="drawer-task-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as TaskStatus)}
                    className="w-full rounded-control border border-border bg-canvas px-3 py-2 text-sm text-fg"
                  >
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="drawer-task-due"
                    className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted"
                  >
                    Due date
                  </label>
                  <input
                    id="drawer-task-due"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full rounded-control border border-border bg-canvas px-3 py-2 text-sm text-fg"
                  />
                </div>
              </div>

              <div className="mt-auto flex items-center justify-between border-t border-border pt-4">
                <button
                  type="button"
                  onClick={() => setConfirmOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-control border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-500/20 dark:text-red-400"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete
                </button>

                <div className="flex gap-2">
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
                    disabled={isSaving || !title.trim()}
                    className="rounded-control bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:bg-accent-hover disabled:opacity-50"
                  >
                    {isSaving ? 'Saving...' : 'Save changes'}
                  </button>
                </div>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Delete Confirmation Dialog */}
      <Dialog.Root open={confirmOpen} onOpenChange={setConfirmOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-card border border-border bg-surface p-6 shadow-overlay">
            <Dialog.Title className="mb-2 text-base font-semibold text-fg">
              Delete task?
            </Dialog.Title>
            <Dialog.Description className="mb-5 text-sm text-muted">
              &ldquo;{task.title}&rdquo; will be permanently removed from this board.
            </Dialog.Description>
            <div className="flex justify-end gap-2">
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="rounded-control border border-border px-3.5 py-2 text-sm font-medium text-fg hover:bg-subtle"
                >
                  Cancel
                </button>
              </Dialog.Close>
              <button
                type="button"
                onClick={() => {
                  setConfirmOpen(false)
                  onOpenChange(false)
                  onDelete(task.id)
                }}
                className="rounded-control bg-red-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-red-700"
              >
                Delete task
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}
