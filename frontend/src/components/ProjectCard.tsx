import type { Project } from '../types/api'

const GRADIENTS = [
  'from-[#667eea] to-[#764ba2]',
  'from-[#f093fb] to-[#f5576c]',
  'from-[#4facfe] to-[#00f2fe]',
  'from-[#43e97b] to-[#38f9d7]',
]

interface ProjectCardProps {
  project: Project
  index: number
  onOpen: (projectId: number) => void
}

export default function ProjectCard({ project, index, onOpen }: ProjectCardProps) {
  const gradient = GRADIENTS[index % GRADIENTS.length]

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(project.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen(project.id)
        }
      }}
      className="cursor-pointer rounded-[20px] border border-white/10 bg-white/5 p-6 backdrop-blur-xl transition-all hover:-translate-y-0.5 hover:border-[#667eea]/50 hover:bg-white/[0.08]"
    >
      <div
        className={`mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br ${gradient} text-lg`}
      >
        🗂️
      </div>
      <h3 className="mb-1.5 text-base font-semibold text-white">{project.title}</h3>
      <p className="mb-4 text-[13px] text-white/40">
        {project.description || 'No description'}
      </p>
      <div className="text-[13px] font-medium text-[#667eea]/80">Open board →</div>
    </div>
  )
}
