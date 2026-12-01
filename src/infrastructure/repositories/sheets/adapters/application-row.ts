import { ApplicationStatus } from '../../../../domain/job-applications/application-status.js'
import { JobApplicationFactory } from '../../../../domain/job-applications/factories/job-application-factory.js'
import type { JobApplication } from '../../../../domain/job-applications/job-application.js'
import {
  Consultancy,
  JobRegion,
} from '../../../../domain/job-applications/opportunity-values.js'

const APPLICATION_HEADERS = [
  'APPLICATION_ID',
  'EXTERNAL_ID',
  'TITLE',
  'REGION',
  'COMPANY',
  'CONSULTANCY',
  'STATUS',
  'LINK',
] as const

function applicationFromRow(cells: readonly string[]): JobApplication {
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
    opportunity.region,
    opportunity.company,
    opportunity.consultancy,
    value.status,
    opportunity.link,
  ]
}

export { APPLICATION_HEADERS, applicationFromRow, applicationToRow }
