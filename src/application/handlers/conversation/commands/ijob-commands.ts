import { ApplicationStatus } from '../../../../domain/job-applications/application-status.js'
import type { BotReply } from '../../../dtos/bot-reply.js'

interface IJobCommands {
  verify(id: string): Promise<BotReply>
  list(status: string): Promise<BotReply>
  count(status: string): Promise<BotReply>
  setStatus(
    id: string,
    status: ApplicationStatus,
    conversationId: string,
  ): Promise<BotReply>
}

export { IJobCommands }
