import type {
  MemberRole,
  MessageResponse,
  Project,
  ProjectMember,
} from '../types/api'
import { API } from './client'

export interface ProjectListParams {
  limit?: number
  offset?: number
  search?: string
}

export async function listProjects(params?: ProjectListParams): Promise<Project[]> {
  const res = await API.get<Project[]>('/projects/', { params })
  return res.data
}

export async function createProject(
  title: string,
  description = '',
): Promise<Project> {
  const res = await API.post<Project>('/projects/', null, {
    params: { title, description },
  })
  return res.data
}

export async function updateProject(
  projectId: number,
  title: string,
  description = '',
): Promise<Project> {
  const res = await API.put<Project>(`/projects/${projectId}`, null, {
    params: { title, description },
  })
  return res.data
}

export async function deleteProject(projectId: number): Promise<MessageResponse> {
  const res = await API.delete<MessageResponse>(`/projects/${projectId}`)
  return res.data
}

export async function listProjectMembers(
  projectId: number,
): Promise<ProjectMember[]> {
  const res = await API.get<ProjectMember[]>(`/projects/${projectId}/members`)
  return res.data
}

export async function inviteProjectMember(
  projectId: number,
  email: string,
  role: 'member' | 'viewer' = 'member',
): Promise<ProjectMember> {
  const res = await API.post<ProjectMember>(`/projects/${projectId}/members`, {
    email,
    role,
  })
  return res.data
}

export async function updateProjectMemberRole(
  projectId: number,
  userId: number,
  role: MemberRole,
): Promise<ProjectMember> {
  const res = await API.patch<ProjectMember>(
    `/projects/${projectId}/members/${userId}`,
    { role },
  )
  return res.data
}

export async function removeProjectMember(
  projectId: number,
  userId: number,
): Promise<MessageResponse> {
  const res = await API.delete<MessageResponse>(
    `/projects/${projectId}/members/${userId}`,
  )
  return res.data
}
