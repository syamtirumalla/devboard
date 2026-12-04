export const queryKeys = {
  currentUser: ['auth', 'me'] as const,
  projects: ['projects'] as const,
  project: (projectId: number | string) => ['project', String(projectId)] as const,
  projectMembers: (projectId: number | string) =>
    ['project-members', String(projectId)] as const,
  tasks: (projectId: number | string) => ['tasks', String(projectId)] as const,
  activity: ['activity'] as const,
  heatmap: ['heatmap'] as const,
}
