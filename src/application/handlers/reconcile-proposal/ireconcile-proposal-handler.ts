import type { IHandler } from '../ihandler.js'
import type { BotReply } from '../../dtos/bot-reply.js'

abstract class IReconcileProposalHandler implements IHandler<void, BotReply> {
  abstract handle(): Promise<BotReply>
}

export { IReconcileProposalHandler }
