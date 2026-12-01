import { ICountJobsHandler } from './icount-jobs-handler.js'
import type { IListJobsHandler } from '../list-jobs/ilist-jobs-handler.js'

class CountJobsHandler extends ICountJobsHandler {
  constructor(private readonly _listJobsHandler: IListJobsHandler) {
    super()
  }

  async handle(status = ''): Promise<number> {
    return (await this._listJobsHandler.handle(status)).length
  }
}

export { CountJobsHandler }
