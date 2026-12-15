import { useEffect, type ReactNode } from 'react'
import { Navigate, createHashRouter, createBrowserRouter } from 'react-router-dom'

import { AppLayout } from '@/layouts/AppLayout'
import AgentDetailPage from '@/pages/AgentDetail'
import AgentsPage from '@/pages/Agents'
import ApiSettingsPage from '@/pages/ApiSettings'
import ChatPage from '@/pages/Chat'
import DashboardPage from '@/pages/Dashboard'
import LoginPage from '@/pages/Login'
import McpPage from '@/pages/Mcp'
import MemoryPage from '@/pages/Memory'
import ModelsPage from '@/pages/Models'
import SettingsPage from '@/pages/Settings'
import SkillsPage from '@/pages/Skills'
import TasksPage from '@/pages/Tasks'
import WorkspacePage from '@/pages/Workspace'
import { useAuthStore } from '@/stores/auth'

function RequireAuth({ children }: { children: ReactNode }) {
  const { token, user, restore } = useAuthStore()

  useEffect(() => {
    if (token && !user) void restore()
  }, [token, user, restore])

  if (!token) return <Navigate to="/login" replace />
  return <>{children}</>
}

const createRouter = import.meta.env.MODE === 'preview' ? createHashRouter : createBrowserRouter
export const router = createRouter([
  { path: '/login', element: <LoginPage /> },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <Navigate to="/chat" replace /> },
      { path: 'dashboard', element: <DashboardPage /> },
      { path: 'chat', element: <ChatPage /> },
      { path: 'agents', element: <AgentsPage /> },
      { path: 'agents/:id', element: <AgentDetailPage /> },
      { path: 'tasks', element: <TasksPage /> },
      { path: 'workspace', element: <WorkspacePage /> },
      { path: 'skills', element: <SkillsPage /> },
      { path: 'mcp', element: <McpPage /> },
      { path: 'memory', element: <MemoryPage /> },
      { path: 'models', element: <ModelsPage /> },
      { path: 'settings/api', element: <ApiSettingsPage /> },
      { path: 'settings', element: <SettingsPage /> },
    ],
  },
  { path: '*', element: <Navigate to="/chat" replace /> },
])
