import { ToolResultKind } from '../enums/tool-result-kind.js'
import type { BotReply } from './bot-reply.js'
import type { MessageCleanupMetadata } from './message-cleanup-metadata.js'

type ToolResult =
  | {
      kind: ToolResultKind.Data
      value: unknown
      cleanup?: MessageCleanupMetadata
    }
  | {
      kind: ToolResultKind.Reply
      reply: BotReply
    }

export type { ToolResult }
