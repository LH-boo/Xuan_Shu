export interface User {
  id: number
  username: string
  email: string
  role: string
  status: number
  created_at: string
}

export interface Conversation {
  pinned?: boolean
  id: number
  title: string
  model_id: number | null
  agent_id: number | null
  created_at: string
  updated_at: string
}

export interface ChatMessage {
  id: number
  role: 'user' | 'assistant' | 'system' | string
  content: string
  token_usage?: Record<string, unknown> | null
  execution?: string[]
  created_at: string
}

export interface ModelInfo {
  id: number
  provider_id: number
  model_name: string
  display_name: string
  model_type: string
  context_length: number
  default_temperature: number
  enabled: boolean
}

export interface Skill {
  keywords?: string
  id: number
  name: string
  description: string
  content: string
  enabled: boolean
  created_at: string
  updated_at: string
}

export interface Agent {
  id: number
  name: string
  description: string
  system_prompt: string
  model_id: number | null
  enabled: boolean
  tool_ids: number[]
  skill_ids: number[]
  skill_limit?: number | null
  created_at: string
  updated_at: string
}

export interface Provider {
  id: number
  name: string
  base_url: string
  protocol: string
  api_key_masked: string
  enabled: boolean
  created_at: string
  models: ModelInfo[]
}

export interface Task {
  id: number
  agent_id: number
  title: string
  input: string
  status: 'pending' | 'running' | 'completed' | 'failed' | string
  result: string
  error: string
  created_at: string
  started_at: string | null
  finished_at: string | null
}

export interface TaskEvent {
  id: number
  type: string
  message: string
  payload?: Record<string, unknown> | null
  created_at: string
}

export interface McpTool {
  id: number
  name: string
  description: string
  input_schema: Record<string, unknown> | null
  enabled: boolean
}

export interface McpServer {
  id: number
  name: string
  transport: 'http' | 'stdio' | string
  url: string
  command: string
  args: string[]
  enabled: boolean
  status: string
  last_error: string
  created_at: string
  updated_at: string
  tools: McpTool[]
}

export interface McpCallResult {
  ok: boolean
  duration_ms: number
  result: Record<string, unknown> | null
  error: string
}

export interface McpCallLog {
  id: number
  server_id: number
  tool_name: string
  arguments: Record<string, unknown> | null
  status: string
  error: string
  duration_ms: number
  created_at: string
}

export interface MemoryEntry {
  id: number
  title: string
  content: string
  tags: string[]
  created_at: string
  updated_at: string
}

export interface WorkspaceEntry {
  name: string
  path: string
  type: 'dir' | 'file'
  size: number
}

export interface WorkspaceTree {
  path: string
  entries: WorkspaceEntry[]
}

export interface WorkspaceFile {
  path: string
  size: number
  content: string
}
