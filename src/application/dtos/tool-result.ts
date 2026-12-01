import { ToolResultKind } from '../enums/tool-result-kind.js'
import type { BotReply } from './bot-reply.js'

type ToolResult =
  | {
    kind: ToolResultKind.Data
    value: unknown
  }
  | {
    kind: ToolResultKind.Reply
    reply: BotReply
  }

export type { ToolResult }
