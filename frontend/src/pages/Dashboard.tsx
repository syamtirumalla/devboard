import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { listActivity } from '../api/activity'
import { createProject, listProjects } from '../api/projects'
import ActivityFeed from '../components/ActivityFeed'
import ProjectCard from '../components/ProjectCard'
import Sidebar from '../components/Sidebar'
import { EmptyState, ErrorState, LoadingState } from '../components/StateFeedback'
import WakingServerBanner from '../components/WakingServerBanner'
import { queryKeys } from '../lib/queryKeys'

export default function Dashboard() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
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
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects })
    },
  })

  const handleCreateProject = () => {
    if (!title.trim()) return
    createProjectMutation.mutate({
      title: title.trim(),
      description: description.trim(),
    })
  }

  const projects = projectsQuery.data ?? []
  const activities = activityQuery.data ?? []

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-br from-[#0f0c29] via-[#302b63] to-[#24243e] font-sans">
      <WakingServerBanner />
      <div className="flex flex-1">
        <Sidebar
          items={[
            { label: 'Projects', icon: '🗂️', active: true },
            {
              label: 'Activity',
              icon: '📊',
              onClick: () => navigate('/activity'),
            },
          ]}
        />

        <main className="flex-1 overflow-y-auto px-8 py-10">
          <div className="mx-auto max-w-[900px]">
            <div className="mb-8">
              <h1 className="mb-2 text-[32px] font-bold tracking-tight text-white">
                My Projects
              </h1>
              <p className="text-[15px] text-white/40">
                {projects.length} project{projects.length !== 1 ? 's' : ''} total
              </p>
            </div>

            <div className="mb-8 rounded-[20px] border border-white/10 bg-white/5 p-7 backdrop-blur-xl">
              <h2 className="mb-4 text-[15px] font-semibold uppercase tracking-wider text-white/80">
                New Project
              </h2>
              <div className="flex gap-3">
                <input
                  placeholder="Project name"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleCreateProject()}
                  className="flex-1 rounded-xl border border-white/15 bg-white/[0.08] px-4 py-3 text-sm text-white outline-none focus:border-[#667eea]"
                />
                <input
                  placeholder="Description (optional)"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleCreateProject()}
                  className="flex-1 rounded-xl border border-white/15 bg-white/[0.08] px-4 py-3 text-sm text-white outline-none focus:border-[#667eea]"
                />
                <button
                  type="button"
                  onClick={handleCreateProject}
                  disabled={createProjectMutation.isPending}
                  className="whitespace-nowrap rounded-xl bg-gradient-to-br from-[#667eea] to-[#764ba2] px-6 py-3 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {createProjectMutation.isPending ? 'Creating...' : '+ Create'}
                </button>
              </div>
            </div>

            {projectsQuery.isLoading ? (
              <LoadingState message="Loading projects..." />
            ) : projectsQuery.isError ? (
              <ErrorState
                message="Failed to load projects."
                onRetry={() => void projectsQuery.refetch()}
              />
            ) : projects.length === 0 ? (
              <EmptyState icon="📭" message="No projects yet. Create one above!" />
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
                {projects.map((project, index) => (
                  <ProjectCard
                    key={project.id}
                    project={project}
                    index={index}
                    onOpen={(id) => navigate(`/kanban/${id}`)}
                  />
                ))}
              </div>
            )}

            <div className="mt-8">
              {activityQuery.isLoading ? (
                <LoadingState message="Loading recent activity..." />
              ) : activityQuery.isError ? (
                <ErrorState
                  message="Failed to load recent activity."
                  onRetry={() => void activityQuery.refetch()}
                />
              ) : (
                <ActivityFeed activities={activities} />
              )}
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}
