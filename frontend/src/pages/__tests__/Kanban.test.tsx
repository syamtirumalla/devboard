import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import * as authApi from '../../api/auth'
import * as projectsApi from '../../api/projects'
import * as tasksApi from '../../api/tasks'
import * as wsApi from '../../api/ws'
import type { Task } from '../../types/api'
import Kanban from '../Kanban'

function renderKanban() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/kanban/1']}>
        <Routes>
          <Route path="/kanban/:projectId" element={<Kanban />} />
          <Route path="/dashboard" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const seedTasks: Task[] = [
  {
    id: 10,
    title: 'Setup CI',
    description: null,
    status: 'todo',
    due_date: null,
    project_id: 1,
    created_at: '2026-12-01T10:00:00Z',
  },
  {
    id: 11,
    title: 'Build Kanban',
    description: null,
    status: 'in_progress',
    due_date: null,
    project_id: 1,
    created_at: '2026-12-01T11:00:00Z',
  },
]

describe('Kanban page', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.spyOn(wsApi, 'connectProjectSocket').mockImplementation(() => () => {})
    vi.spyOn(authApi, 'getCurrentUser').mockResolvedValue({
      id: 1,
      username: 'alice',
      email: 'alice@example.com',
      created_at: '2026-12-01T10:00:00Z',
    })
    vi.spyOn(projectsApi, 'listProjects').mockResolvedValue([
      {
        id: 1,
        title: 'DevBoard Core',
        description: 'Main board',
        owner_id: 1,
        created_at: '2026-12-01T10:00:00Z',
        task_count: 2,
        done_task_count: 0,
        in_progress_task_count: 1,
        overdue_task_count: 0,
        members: [{ user_id: 1, username: 'alice', role: 'owner' }],
      },
    ])
  })

  it('renders tasks across columns and supports create, move, and delete', async () => {
    const user = userEvent.setup()
    let store = [...seedTasks]

    vi.spyOn(tasksApi, 'listTasks').mockImplementation(async () => [...store])
    const createSpy = vi
      .spyOn(tasksApi, 'createTask')
      .mockImplementation(async (input) => {
        const created: Task = {
          id: 12,
          title: input.title,
          description: '',
          status: 'todo',
          due_date: null,
          project_id: 1,
          created_at: '2026-12-04T10:00:00Z',
        }
        store = [...store, created]
        return created
      })
    const updateSpy = vi
      .spyOn(tasksApi, 'updateTask')
      .mockImplementation(async (input) => {
        store = store.map((t) =>
          t.id === input.taskId ? { ...t, status: input.status } : t,
        )
        return store.find((t) => t.id === input.taskId)!
      })
    const deleteSpy = vi
      .spyOn(tasksApi, 'deleteTask')
      .mockImplementation(async (_projectId, taskId) => {
        store = store.filter((t) => t.id !== taskId)
        return { message: 'Task deleted' }
      })

    renderKanban()

    await waitFor(() => {
      expect(screen.getByText('Setup CI')).toBeInTheDocument()
      expect(screen.getByText('Build Kanban')).toBeInTheDocument()
    })

    // Create task
    await user.type(screen.getByPlaceholderText('Add a new task...'), 'Ship v1')
    await user.click(screen.getByRole('button', { name: /add task/i }))
    await waitFor(() => {
      expect(screen.getByText('Ship v1')).toBeInTheDocument()
    })
    expect(createSpy).toHaveBeenCalled()

    // Move Setup CI to Done
    const doneButtons = screen.getAllByRole('button', { name: /→ Done/i })
    await user.click(doneButtons[0])
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        expect.objectContaining({ taskId: 10, status: 'done' }),
      )
    })

    // Delete Setup CI
    await user.click(screen.getByRole('button', { name: 'Delete Setup CI' }))
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('1', 10)
      expect(screen.queryByText('Setup CI')).not.toBeInTheDocument()
    })
  })

  it('renders error state when loading tasks fails', async () => {
    vi.spyOn(tasksApi, 'listTasks').mockRejectedValue(new Error('Network error'))

    renderKanban()

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Failed to load tasks for this board.',
      )
    })
  })
})
