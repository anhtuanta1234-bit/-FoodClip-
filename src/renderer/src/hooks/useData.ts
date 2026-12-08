import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import type {
  AccountCreateInput,
  AppSettings,
  BrowserSessionInfo,
  CreateProjectInput,
  CreateScenesInput,
  ExcelRowProjectInput,
  SkillSaveInput,
  ScenePatch,
  UpdateProjectMetaInput
} from '@shared/types'
import { api, unwrap } from '../lib/bridge'

export const qk = {
  appInfo: ['app-info'] as const,
  onboarding: ['onboarding'] as const,
  projects: ['projects'] as const,
  project: (id: string) => ['project', id] as const,
  status: ['system-status'] as const,
  settings: ['settings'] as const,
  skills: ['skills'] as const,
  accounts: ['accounts'] as const,
  sessions: ['browser-sessions'] as const,
  attention: ['attention'] as const,
  queue: ['queue'] as const
}

export function useAppInfo() {
  return useQuery({
    queryKey: qk.appInfo,
    queryFn: async () => unwrap(await api.app.info()),
    staleTime: 10_000
  })
}

export function useOnboarding() {
  return useQuery({
    queryKey: qk.onboarding,
    queryFn: async () => unwrap(await api.onboarding.get()),
    staleTime: 3000
  })
}

export function useProjects() {
  return useQuery({
    queryKey: qk.projects,
    queryFn: async () => unwrap(await api.projects.list())
  })
}

export function useProject(id: string | null) {
  return useQuery({
    queryKey: id ? qk.project(id) : ['project', 'none'],
    queryFn: async () => unwrap(await api.projects.open(id as string)),
    enabled: Boolean(id)
  })
}

export function useSystemStatus(enabled = true) {
  return useQuery({
    queryKey: qk.status,
    queryFn: async () => unwrap(await api.system.status()),
    enabled,
    refetchInterval: 30_000
  })
}

export function useSettings(enabled = true) {
  return useQuery({
    queryKey: qk.settings,
    queryFn: async () => unwrap(await api.settings.getAll()),
    enabled
  })
}

export function useSkills() {
  return useQuery({
    queryKey: qk.skills,
    queryFn: async () => unwrap(await api.skills.list())
  })
}

export function useAccounts() {
  return useQuery({
    queryKey: qk.accounts,
    queryFn: async () => unwrap(await api.accounts.list())
  })
}

export function useAttention() {
  return useQuery({
    queryKey: qk.attention,
    queryFn: async () => unwrap(await api.attention.list())
  })
}

export function useBrowserSessions(enabled = true) {
  const client = useQueryClient()
  useEffect(() => {
    const unsubscribe = api.browser.onChange((sessions: BrowserSessionInfo[]) => {
      client.setQueryData(qk.sessions, sessions)
    })
    return unsubscribe
  }, [client])
  return useQuery({
    queryKey: qk.sessions,
    queryFn: async () => unwrap(await api.browser.sessions()),
    enabled,
    refetchInterval: enabled ? 5000 : false
  })
}

export function useQueueState() {
  return useQuery({
    queryKey: qk.queue,
    queryFn: async () => unwrap(await api.queue.summary()),
    refetchInterval: 15_000
  })
}

export function useCreateProject() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (input: CreateProjectInput) => unwrap(await api.projects.create(input)),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: qk.projects })
    }
  })
}

export function useDeleteProject() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => unwrap(await api.projects.remove(id)),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: qk.projects })
    }
  })
}

export function useRenameProject() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) =>
      unwrap(await api.projects.rename(id, name)),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: qk.projects })
    }
  })
}

export function useDuplicateProject() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => unwrap(await api.projects.duplicate(id)),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: qk.projects })
    }
  })
}

export function useSaveSettings() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (patch: Partial<AppSettings>) => unwrap(await api.settings.set(patch)),
    onSuccess: (data) => {
      client.setQueryData(qk.settings, data)
      void client.invalidateQueries({ queryKey: qk.status })
    }
  })
}

export function useCreateSkill() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (input: { name: string; group?: string }) => unwrap(await api.skills.create(input)),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: qk.skills })
    }
  })
}

export function useSaveSkill() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (input: SkillSaveInput) => unwrap(await api.skills.save(input)),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: qk.skills })
    }
  })
}

export function useCreateAccount() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (input: AccountCreateInput) => unwrap(await api.accounts.create(input)),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: qk.accounts })
      void client.invalidateQueries({ queryKey: qk.status })
    }
  })
}

export function useUpdateProjectMeta() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: UpdateProjectMetaInput }) =>
      unwrap(await api.projects.update(id, input)),
    onSuccess: (_data, vars) => {
      void client.invalidateQueries({ queryKey: qk.projects })
      void client.invalidateQueries({ queryKey: qk.project(vars.id) })
    }
  })
}

export function useSetOrderLocked() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, locked }: { id: string; locked: boolean }) => unwrap(await api.projects.setOrderLocked(id, locked)),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: qk.projects })
    }
  })
}

export function useMarkReviewLater() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, fromStep }: { id: string; fromStep: number }) =>
      unwrap(await api.projects.markReviewLater(id, fromStep)),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: qk.projects })
    }
  })
}

export function useCreateScenes() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ projectId, input }: { projectId: string; input: CreateScenesInput }) =>
      unwrap(await api.scenes.create(projectId, input)),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: qk.projects })
    }
  })
}

export function useUpdateScene() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: ScenePatch }) => unwrap(await api.scenes.update(id, patch)),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: qk.projects })
    }
  })
}

export function useDeleteScenes() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ projectId, sceneIds }: { projectId: string; sceneIds: string[] }) =>
      unwrap(await api.scenes.remove(projectId, sceneIds)),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: qk.projects })
    }
  })
}

export function useReorderScenes() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ projectId, orderedIds }: { projectId: string; orderedIds: string[] }) =>
      unwrap(await api.scenes.reorder(projectId, orderedIds)),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: qk.projects })
    }
  })
}

export function useAppendExcelRow() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (project: ExcelRowProjectInput) => unwrap(await api.excel.append(project)),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: qk.projects })
    }
  })
}

export function useUpdateExcelStatus() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (projectId: string) => unwrap(await api.excel.updateStatus(projectId)),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: qk.projects })
    }
  })
}

export function useRemoveAccount() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => unwrap(await api.accounts.remove(id)),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: qk.accounts })
      void client.invalidateQueries({ queryKey: qk.status })
    }
  })
}
