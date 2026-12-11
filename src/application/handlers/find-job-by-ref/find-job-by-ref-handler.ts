import { BusinessError } from '../../../domain/errors.js'
import { TrackedJobRecordDto } from '../../dtos/tracked-job-record-dto.js'
import type { IReadJobsHandler } from '../read-jobs/iread-jobs-handler.js'
import { IFindJobByRefHandler } from './ifind-job-by-ref-handler.js'

class FindJobByRefHandler extends IFindJobByRefHandler {
  constructor(private readonly _readJobsHandler: IReadJobsHandler) {
    super()
  }

  async handle(ref: string): Promise<TrackedJobRecordDto | undefined> {
    const matches = (await this._readJobsHandler.handle()).records.filter(
      (record) => record.ref === ref,
    )

    if (matches.length !== 1) {
      throw new BusinessError(
        'A seleção é ambígua ou a vaga mudou. Consulte novamente.',
      )
    }

    return matches[0]
  }
}

export { FindJobByRefHandler }
