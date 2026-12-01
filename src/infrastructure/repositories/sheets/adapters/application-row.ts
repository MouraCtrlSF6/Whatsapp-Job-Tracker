import { ApplicationStatus } from '../../../../domain/job-applications/application-status.js'
import { JobApplicationFactory } from '../../../../domain/job-applications/factories/job-application-factory.js'
import type { JobApplication } from '../../../../domain/job-applications/job-application.js'
import {
  Consultancy,
  JobRegion,
} from '../../../../domain/job-applications/opportunity-values.js'
import { APPLICATION_HEADERS } from './application-headers.js'
import {
  normalizeApplicationCells,
  regionCell,
  statusCell,
} from './application-cell.js'

function applicationFromRow(input: readonly string[]): JobApplication {
  const cells = normalizeApplicationCells(input)

  return JobApplicationFactory.rehydrate({
    id: cells[0]!,
    status: cells[6] as ApplicationStatus,
    opportunity: {
      externalId: cells[1]!,
      title: cells[2]!,
      region: cells[3] as JobRegion,
      company: cells[4]!,
      consultancy: cells[5] as Consultancy,
      link: cells[7]!,
    },
  })
}

function applicationToRow(application: JobApplication): string[] {
  const value = application.snapshot

  const opportunity = value.opportunity

  return [
    value.id,
    opportunity.externalId,
    opportunity.title,
    regionCell(opportunity.region),
    opportunity.company,
    opportunity.consultancy.toLocaleUpperCase('pt-BR'),
    statusCell(value.status),
    opportunity.link,
  ]
}

export { APPLICATION_HEADERS, applicationFromRow, applicationToRow }
