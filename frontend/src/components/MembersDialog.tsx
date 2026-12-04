import * as Dialog from '@radix-ui/react-dialog'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Trash2, UserPlus, Users, X } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { getCurrentUser } from '../api/auth'
import {
  inviteProjectMember,
  listProjectMembers,
  removeProjectMember,
  updateProjectMemberRole,
} from '../api/projects'
import { queryKeys } from '../lib/queryKeys'
import type { MemberRole } from '../types/api'

interface MembersDialogProps {
  projectId: string
}

export default function MembersDialog({ projectId }: MembersDialogProps) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'member' | 'viewer'>('member')

  const currentUserQuery = useQuery({
    queryKey: queryKeys.currentUser,
    queryFn: getCurrentUser,
    enabled: open,
  })

  const membersQuery = useQuery({
    queryKey: queryKeys.projectMembers(projectId),
    queryFn: () => listProjectMembers(Number(projectId)),
    enabled: open && Boolean(projectId),
  })

  const isDemoUser = currentUserQuery.data?.email === 'demo@devboard.app'

  const inviteMutation = useMutation({
    mutationFn: () =>
      inviteProjectMember(Number(projectId), email.trim(), role),
    onSuccess: () => {
      setEmail('')
      toast.success('Member invited')
      void queryClient.invalidateQueries({
        queryKey: queryKeys.projectMembers(projectId),
      })
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects })
    },
    onError: () => {
      toast.error('Could not invite user (check email or owner permissions)')
    },
  })

  const roleMutation = useMutation({
    mutationFn: (vars: { userId: number; role: MemberRole }) =>
      updateProjectMemberRole(Number(projectId), vars.userId, vars.role),
    onSuccess: () => {
      toast.success('Member role updated')
      void queryClient.invalidateQueries({
        queryKey: queryKeys.projectMembers(projectId),
      })
    },
    onError: () => {
      toast.error('Only project owners can update roles')
    },
  })

  const removeMutation = useMutation({
    mutationFn: (userId: number) =>
      removeProjectMember(Number(projectId), userId),
    onSuccess: () => {
      toast.success('Member removed')
      void queryClient.invalidateQueries({
        queryKey: queryKeys.projectMembers(projectId),
      })
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects })
    },
    onError: () => {
      toast.error('Could not remove member')
    },
  })

  const members = membersQuery.data ?? []

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-3 py-1.5 text-xs font-medium text-fg hover:bg-subtle"
        >
          <Users className="h-3.5 w-3.5 text-muted" />
          <span>Members</span>
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-card border border-border bg-surface p-6 shadow-overlay">
          <div className="mb-4 flex items-center justify-between">
            <Dialog.Title className="text-lg font-semibold text-fg">
              Project Members
            </Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close members dialog"
                className="rounded-control p-1 text-muted hover:bg-subtle hover:text-fg"
              >
                <X className="h-4 w-4" />
              </button>
            </Dialog.Close>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!email.trim()) return
              inviteMutation.mutate()
            }}
            className="mb-5 flex flex-wrap gap-2"
          >
            <input
              type="email"
              placeholder="Invite by email..."
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-w-[180px] flex-1 rounded-control border border-border bg-canvas px-3 py-2 text-sm text-fg placeholder:text-muted"
            />
            <select
              aria-label="Invite role"
              value={role}
              onChange={(e) => setRole(e.target.value as 'member' | 'viewer')}
              className="rounded-control border border-border bg-canvas px-3 py-2 text-sm text-fg"
            >
              <option value="member">Member</option>
              <option value="viewer">Viewer</option>
            </select>
            <button
              type="submit"
              disabled={inviteMutation.isPending || !email.trim()}
              className="inline-flex items-center gap-1.5 rounded-control bg-accent px-3.5 py-2 text-sm font-medium text-accent-fg hover:bg-accent-hover disabled:opacity-50"
            >
              <UserPlus className="h-4 w-4" />
              Invite
            </button>
          </form>

          {isDemoUser && (
            <p className="mb-4 rounded-control border border-border bg-subtle px-3 py-2 text-xs text-muted">
              Demo account: role changes and member removal are disabled.
            </p>
          )}

          <ul className="max-h-64 divide-y divide-border overflow-y-auto">
            {members.map((m) => (
              <li
                key={m.id}
                className="flex items-center justify-between gap-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-fg">
                    {m.username}
                  </p>
                  <p className="truncate text-xs text-muted">{m.email}</p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    aria-label={`Role for ${m.username}`}
                    value={m.role}
                    disabled={isDemoUser || roleMutation.isPending}
                    onChange={(e) =>
                      roleMutation.mutate({
                        userId: m.user_id,
                        role: e.target.value as MemberRole,
                      })
                    }
                    className="rounded-control border border-border bg-canvas px-2 py-1 text-xs text-fg disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <option value="owner">Owner</option>
                    <option value="member">Member</option>
                    <option value="viewer">Viewer</option>
                  </select>
                  <button
                    type="button"
                    aria-label={`Remove ${m.username}`}
                    disabled={isDemoUser || removeMutation.isPending}
                    onClick={() => removeMutation.mutate(m.user_id)}
                    className="rounded-control p-1.5 text-muted hover:bg-subtle hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
