import { BusinessError } from '../../../domain/errors.js'
import { TrackedJobRecordDto } from '../../dtos/tracked-job-record-dto.js'
import type { IReadJobsHandler } from '../read-jobs/iread-jobs-handler.js'
import { IFindJobByInternalIdHandler } from './ifind-job-by-internal-id-handler.js'

class FindJobByInternalIdHandler extends IFindJobByInternalIdHandler {
  constructor(private readonly _readJobsHandler: IReadJobsHandler) {
    super()
  }

  async handle(internalId: string): Promise<TrackedJobRecordDto | undefined> {
    const identifier = internalId.trim()

    if (!identifier) {
      throw new BusinessError(
        'Informe o ID da vaga. Exemplo: !tracker verificar ID.',
      )
    }

    const matches = (await this._readJobsHandler.handle()).records.filter(
      (record) => record.applicationId === identifier,
    )

    if (matches.length > 1) {
      throw new BusinessError(
        'Mais de uma vaga possui esse ID. Use a conversa para selecionar a empresa e a vaga antes de editar.',
      )
    }

    return matches[0]
  }
}

export { FindJobByInternalIdHandler }
