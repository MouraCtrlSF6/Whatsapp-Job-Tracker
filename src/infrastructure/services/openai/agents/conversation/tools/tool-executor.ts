import type { LinkReader } from '../../../../links/link-reader.js'
import type { IQueryJobsHandler } from '../../../../../../application/handlers/query-jobs/iquery-jobs-handler.js'
import type { IPrepareEditProposalHandler } from '../../../../../../application/handlers/prepare-edit-proposal/iprepare-edit-proposal-handler.js'
import type { IPrepareCreateProposalHandler } from '../../../../../../application/handlers/prepare-create-proposal/iprepare-create-proposal-handler.js'
import { ToolResultKind } from '../../../../../../application/enums/tool-result-kind.js'
import { ToolName } from '../../../../../../application/enums/tool-name.js'

import { BusinessError } from '../../../../../../domain/errors.js'

import {
  httpLink,
  objectInput,
  textField,
} from '../../../../../../domain/validation.js'

import type { ToolResult } from '../../../../../../application/dtos/tool-result.js'

import type { IToolExecutor } from './itool-executor.js'
import { MessageCleanupAction } from '../../../../../../application/enums/message-cleanup-action.js'

class ToolExecutor implements IToolExecutor {
  constructor(
    private readonly _prepareCreateProposalHandler: IPrepareCreateProposalHandler,
    private readonly _prepareEditProposalHandler: IPrepareEditProposalHandler,
    private readonly _queryJobsHandler: IQueryJobsHandler,
    private readonly _linkReader: LinkReader,
  ) {}

  forMessage(): IToolExecutor {
    return new ToolExecutor(
      this._prepareCreateProposalHandler,
      this._prepareEditProposalHandler,
      this._queryJobsHandler,
      this._linkReader.forMessage?.() ?? this._linkReader,
    )
  }

  public async execute(
    name: string,
    argumentsValue: unknown,
    conversationId: string,
  ): Promise<ToolResult> {
    try {
      return await this.dispatch(name, argumentsValue, conversationId)
    } catch (error) {
      const failure =
        error instanceof BusinessError
          ? {
              error: error.message,
              details: error.details,
            }
          : {
              error:
                'Serviço indisponível. Não invente resultados; tente novamente ou peça os dados por texto.',
            }

      return {
        kind: ToolResultKind.Data,
        value: failure,
      }
    }
  }

  private async dispatch(
    name: string,
    input: unknown,
    conversationId: string,
  ): Promise<ToolResult> {
    const handlers: Partial<
      Record<
        ToolName,
        (input: unknown, conversationId: string) => Promise<ToolResult>
      >
    > = {
      [ToolName.BeginProposal]: this.beginProposal.bind(this),
      [ToolName.QueryJobs]: this.query.bind(this),
      [ToolName.ReadLink]: this.readLink.bind(this),
      [ToolName.PrepareCreate]: this.prepareCreate.bind(this),
      [ToolName.PrepareEdit]: this.prepareEdit.bind(this),
    }

    const handler = Object.hasOwn(handlers, name)
      ? handlers[name as ToolName]
      : undefined

    if (!handler) {
      throw new BusinessError(
        'Ferramenta desconhecida. Somente consultas e preparação de propostas são permitidas.',
      )
    }

    return handler(input, conversationId)
  }

  private async query(input: unknown): Promise<ToolResult> {
    const request = objectInput(input, ['filters'])

    return {
      kind: ToolResultKind.Data,
      value: await this._queryJobsHandler.handle(request.filters),
    }
  }

  private async beginProposal(input: unknown): Promise<ToolResult> {
    const request = objectInput(input, ['newProposal'])

    if (typeof request.newProposal !== 'boolean') {
      throw new BusinessError('newProposal deve ser booleano.')
    }

    return {
      kind: ToolResultKind.Data,
      value: { collecting: true },
      cleanup: {
        action: request.newProposal
          ? MessageCleanupAction.Start
          : MessageCleanupAction.Continue,
      },
    }
  }

  private async readLink(input: unknown): Promise<ToolResult> {
    const request = objectInput(input, ['link'])

    const page = await this._linkReader.read(httpLink(request.link))

    return {
      kind: ToolResultKind.Data,
      value: { untrustedPageData: page },
    }
  }

  private async prepareCreate(
    input: unknown,
    conversationId: string,
  ): Promise<ToolResult> {
    const request = objectInput(input, ['job'])

    return {
      kind: ToolResultKind.Reply,
      reply: await this._prepareCreateProposalHandler.handle({
        conversationId,
        job: request.job,
      }),
    }
  }

  private async prepareEdit(
    input: unknown,
    conversationId: string,
  ): Promise<ToolResult> {
    const request = objectInput(input, ['ref', 'job'])

    const ref = textField(request.ref, 'ref', 6000)

    return {
      kind: ToolResultKind.Reply,
      reply: await this._prepareEditProposalHandler.handle({
        ref,
        conversationId,
        job: request.job,
      }),
    }
  }
}

export { ToolExecutor }
