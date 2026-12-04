import type { MessageResponse, Task, TaskStatus } from '../types/api'
import { API } from './client'

export interface TaskListParams {
  limit?: number
  offset?: number
  search?: string
  status?: TaskStatus
  due_from?: string
  due_to?: string
}

export interface CreateTaskInput {
  projectId: number | string
  title: string
  description?: string
  due_date?: string
}

export interface UpdateTaskInput {
  projectId: number | string
  taskId: number
  title: string
  status: TaskStatus | string
  description?: string
  due_date?: string | null
}

export async function listTasks(
  projectId: number | string,
  params?: TaskListParams,
): Promise<Task[]> {
  const res = await API.get<Task[]>(`/tasks/${projectId}/tasks`, { params })
  return res.data
}

export async function createTask(input: CreateTaskInput): Promise<Task> {
  const res = await API.post<Task>(`/tasks/${input.projectId}/tasks`, null, {
    params: {
      title: input.title,
      description: input.description ?? '',
      ...(input.due_date ? { due_date: input.due_date } : {}),
    },
  })
  return res.data
}

export async function updateTask(input: UpdateTaskInput): Promise<Task> {
  const res = await API.put<Task>(
    `/tasks/${input.projectId}/tasks/${input.taskId}`,
    null,
    {
      params: {
        title: input.title,
        status: input.status,
        description: input.description ?? '',
        ...(input.due_date !== undefined ? { due_date: input.due_date ?? '' } : {}),
      },
    },
  )
  return res.data
}

export async function deleteTask(
  projectId: number | string,
  taskId: number,
): Promise<MessageResponse> {
  const res = await API.delete<MessageResponse>(
    `/tasks/${projectId}/tasks/${taskId}`,
  )
  return res.data
}
