import { create } from 'zustand'

import { api } from '@/api/client'
import type { User } from '@/types'

const TOKEN_KEY = 'xuanshu.token'

interface AuthState {
  user: User | null
  token: string | null
  loading: boolean
  error: string | null
  login: (username: string, password: string) => Promise<void>
  register: (username: string, email: string, password: string) => Promise<void>
  restore: () => Promise<void>
  setUser: (user: User) => void
  logout: () => void
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: import.meta.env.MODE === 'preview' ? null : localStorage.getItem(TOKEN_KEY),
  loading: false,
  error: null,

  login: async (username, password) => {
    set({ loading: true, error: null })
    try {
      const data = await api.post<{ access_token: string }>('/auth/login', { username, password })
      localStorage.setItem(TOKEN_KEY, data.access_token)
      const user = await api.get<User>('/users/me')
      set({ token: data.access_token, user, loading: false })
    } catch (error) {
      set({ loading: false, error: (error as Error).message })
      throw error
    }
  },

  register: async (username, email, password) => {
    set({ loading: true, error: null })
    try {
      await api.post<User>('/auth/register', { username, email, password })
      set({ loading: false })
    } catch (error) {
      set({ loading: false, error: (error as Error).message })
      throw error
    }
  },

  restore: async () => {
    const token = localStorage.getItem(TOKEN_KEY)
    if (!token) return
    set({ loading: true })
    try {
      const user = await api.get<User>('/users/me')
      set({ user, token, loading: false })
    } catch {
      localStorage.removeItem(TOKEN_KEY)
      set({ user: null, token: null, loading: false })
    }
  },

  setUser: (user) => set({ user }),

  logout: () => {
    if (import.meta.env.MODE !== 'preview') localStorage.removeItem(TOKEN_KEY)
    set({ user: null, token: null })
  },
}))
