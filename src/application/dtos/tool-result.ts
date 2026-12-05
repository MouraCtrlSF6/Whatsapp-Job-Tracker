import { ToolResultKind } from '../enums/tool-result-kind.js'
import type { BotReply } from './bot-reply.js'
import type { RegistrationMetadata } from './registration-metadata.js'

type ToolResult =
  | {
    kind: ToolResultKind.Data
    value: unknown
    registration?: RegistrationMetadata
  }
  | {
    kind: ToolResultKind.Reply
    reply: BotReply
  }

export type { ToolResult }
