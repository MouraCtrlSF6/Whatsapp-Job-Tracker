import type { IConversationHandler } from './handlers/conversation/iconversation-handler.js'

import type { ToolResult } from './dtos/tool-result.js'

interface ToolExecutor {
  forMessage?(): ToolExecutor
  execute(name: string, argumentsValue: unknown): Promise<ToolResult>
}

export type { IConversationHandler, ToolExecutor }

export type { TrackedJobSnapshotDto } from './dtos/tracked-job-snapshot-dto.js'
