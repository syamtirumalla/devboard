export const queryKeys = {
  projects: ['projects'] as const,
  tasks: (projectId: number | string) => ['tasks', String(projectId)] as const,
  activity: ['activity'] as const,
  heatmap: ['heatmap'] as const,
}
