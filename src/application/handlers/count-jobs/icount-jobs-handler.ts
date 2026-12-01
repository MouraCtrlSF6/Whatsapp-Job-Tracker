import type { IHandler } from '../ihandler.js'

abstract class ICountJobsHandler implements IHandler<
  string | undefined,
  number
> {
  abstract handle(status?: string): Promise<number>
}

export { ICountJobsHandler }
