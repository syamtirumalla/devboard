export type MemberRole = 'owner' | 'member' | 'viewer'

export type TaskStatus = 'todo' | 'in_progress' | 'done'

export interface UserResponse {
  id: number
  username: string
  email: string
  created_at: string
}

export interface TokenResponse {
  access_token: string
  refresh_token: string
  token_type: string
}

export interface MessageResponse {
  message: string
}

export interface HealthResponse {
  status: string
  database: string
}

export interface ProjectMemberSummary {
  user_id: number
  username: string
  role: MemberRole
}

export interface Project {
  id: number
  title: string
  description: string | null
  owner_id: number
  created_at: string
  task_count: number
  done_task_count: number
  in_progress_task_count: number
  overdue_task_count: number
  members: ProjectMemberSummary[]
}

export interface ProjectMember {
  id: number
  project_id: number
  user_id: number
  username: string
  email: string
  role: MemberRole
  created_at: string
}

export interface Task {
  id: number
  title: string
  description: string | null
  status: TaskStatus | string
  due_date: string | null
  project_id: number
  created_at: string
}

export interface Activity {
  id: number
  action: string
  task_title: string
  project_id: number
  user_id: number | null
  created_at: string
}

export interface HeatmapDay {
  date: string
  count: number
}

export interface HeatmapResponse {
  days: HeatmapDay[]
  total: number
}

export type TaskSocketEvent =
  | {
      type: 'task_created'
      project_id: number
      task: Task
    }
  | {
      type: 'task_updated'
      project_id: number
      task: Task
    }
  | {
      type: 'task_deleted'
      project_id: number
      task_id: number
    }
