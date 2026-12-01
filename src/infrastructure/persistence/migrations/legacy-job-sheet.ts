import type { ISpreadsheetsService } from '../../services/spreadsheets/ispreadsheets-service.js'
import { BusinessError } from '../../../domain/errors.js'
import {
  OPPORTUNITY_HEADERS,
  LEGACY_APPLICATION_HEADERS,
  quoteSheet,
  tableRows,
  legacyOpportunity,
  legacyApplication,
  type LegacyJobReader,
  type LegacyJobSnapshot,
} from './legacy-sheet-mapper.js'

class LegacyJobSheet implements LegacyJobReader {
  constructor(
    private readonly _service: ISpreadsheetsService,
    private readonly _opportunitiesTitle: string,
    private readonly _applicationsTitle: string,
  ) {}

  async read(): Promise<LegacyJobSnapshot> {
    if (this._opportunitiesTitle === this._applicationsTitle) {
      throw new BusinessError('As duas origens devem ser diferentes.')
    }

    const opportunities = tableRows(
      await this._service.values(quoteSheet(this._opportunitiesTitle)),
      OPPORTUNITY_HEADERS,
    ).map(legacyOpportunity)

    const applications = tableRows(
      await this._service.values(quoteSheet(this._applicationsTitle)),
      LEGACY_APPLICATION_HEADERS,
    ).map(legacyApplication)

    return {
      opportunitiesTitle: this._opportunitiesTitle,
      applicationsTitle: this._applicationsTitle,
      opportunities,
      applications,
    }
  }
}

export { LegacyJobSheet }
