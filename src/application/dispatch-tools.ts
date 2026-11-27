import { ToolResultKind, ToolName } from './enums.js'

import { BusinessError } from '../domain/errors.js'

import { httpLink, objectInput, textField } from '../domain/validation.js'

import type { ToolResult } from './models.js'

import type {
  ChangePreparation,
  JobQuery,
  LinkReader,
  ToolExecutor,
} from './ports.js'

class DispatchTools implements ToolExecutor {
  constructor(
    private dependencies: {
      prepare: ChangePreparation
      query: JobQuery
      links: LinkReader
    },
  ) {}

  forMessage(): ToolExecutor {
    return new DispatchTools({
      ...this.dependencies,
      links: this.dependencies.links.forMessage?.() ?? this.dependencies.links,
    })
  }

  async execute(name: string, argumentsValue: unknown): Promise<ToolResult> {
    try {
      return await this.dispatch(name, argumentsValue)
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

  private async dispatch(name: string, input: unknown): Promise<ToolResult> {
    switch (name) {
      case ToolName.QueryJobs:
        return this.query(input)
      case ToolName.ReadLink:
        return this.readLink(input)
      case ToolName.PrepareCreate:
        return this.prepareCreate(input)
      case ToolName.PrepareEdit:
        return this.prepareEdit(input)
      default:
        throw new BusinessError(
          'Ferramenta desconhecida. Somente consultas e preparação de propostas são permitidas.',
        )
    }
  }

  private async query(input: unknown): Promise<ToolResult> {
    const request = objectInput(input, ['filters'])

    return {
      kind: ToolResultKind.Data,
      value: await this.dependencies.query.execute(request.filters),
    }
  }

  private async readLink(input: unknown): Promise<ToolResult> {
    const request = objectInput(input, ['link'])

    const page = await this.dependencies.links.read(httpLink(request.link))

    return {
      kind: ToolResultKind.Data,
      value: { untrustedPageData: page },
    }
  }

  private async prepareCreate(input: unknown): Promise<ToolResult> {
    const request = objectInput(input, ['job'])

    return {
      kind: ToolResultKind.Reply,
      reply: await this.dependencies.prepare.create(request.job),
    }
  }

  private async prepareEdit(input: unknown): Promise<ToolResult> {
    const request = objectInput(input, ['ref', 'job'])

    const ref = textField(
      request.ref,
      'ref',
      6000,
    )

    return {
      kind: ToolResultKind.Reply,
      reply: await this.dependencies.prepare.edit({
        ref,
        job: request.job,
      }),
    }
  }
}

export { DispatchTools }
