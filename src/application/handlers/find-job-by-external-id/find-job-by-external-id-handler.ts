import { BusinessError } from '../../../domain/errors.js'
import { TrackedJobRecordDto } from '../../dtos/tracked-job-record-dto.js'
import { IFindJobByExternalIdHandler } from './ifind-job-by-external-id-handler.js'
import type { IReadJobsHandler } from '../read-jobs/iread-jobs-handler.js'

class FindJobByExternalIdHandler extends IFindJobByExternalIdHandler {
  constructor(private readonly _readJobsHandler: IReadJobsHandler) {
    super()
  }

  async handle(externalId: string): Promise<TrackedJobRecordDto> {
    const identifier = externalId.trim()

    if (!identifier) {
      throw new BusinessError(
        'Informe o ID da vaga. Exemplo: !tracker verificar ID.',
      )
    }

    const matches = (await this._readJobsHandler.handle()).records.filter(
      (record) => record.job.id === identifier,
    )

    return this.requireSingle(matches)
  }

  private requireSingle(
    records: readonly TrackedJobRecordDto[],
  ): TrackedJobRecordDto {
    if (records.length === 0) {
      throw new BusinessError('Nenhuma vaga encontrada com esse ID.')
    }

    if (records.length > 1) {
      throw new BusinessError(
        'Mais de uma vaga possui esse ID. Use a conversa para selecionar a empresa e a vaga antes de editar.',
      )
    }

    return records[0]!
  }
}

export { FindJobByExternalIdHandler }
