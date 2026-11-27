import { enumField, httpLink, objectInput, textField } from './validation.js'

enum JobRegion {
  Brazil = 'Brasil',
  NorthAmerica = 'América do Norte',
  Emea = 'EMEA',
}

enum ApplicationStatus {
  NotApplicable = 'Não se aplica',
  Pending = 'Pendente',
  Applied = 'Aplicado',
  Rejected = 'Negativa',
  Offered = 'Positiva',
}

enum Consultancy {
  Yes = 'Sim',
  No = 'Não',
}

const REGIONS = Object.values(JobRegion)

const STATUSES = Object.values(ApplicationStatus)

const CONSULTANCY = Object.values(Consultancy)

enum JobField {
  Id = 'id',
  Title = 'title',
  Region = 'region',
  Company = 'company',
  Consultancy = 'consultancy',
  Status = 'status',
  Link = 'link',
}

const JOB_FIELDS = Object.values(JobField)

interface Job {
  readonly id: string
  readonly title: string
  readonly region: JobRegion
  readonly company: string
  readonly consultancy: Consultancy
  readonly status: ApplicationStatus
  readonly link: string
}

type JobFilters = Partial<Job>

function createJob(input: unknown): Job {
  const value = objectInput(input, JOB_FIELDS)

  return {
    id: textField(
      value.id,
      'id',
      200,
      true,
    ),
    title: textField(
      value.title,
      'title',
      500,
    ),
    region: enumField(
      value.region,
      'region',
      REGIONS,
    ),
    company: textField(
      value.company,
      'company',
      300,
    ),
    consultancy: enumField(
      value.consultancy,
      'consultancy',
      CONSULTANCY,
    ),
    status: enumField(
      value.status ?? ApplicationStatus.Pending,
      'status',
      STATUSES,
    ),
    link: httpLink(value.link),
  }
}

function jobSignature(job: Job): string {
  return JSON.stringify(JOB_FIELDS.map((key) => job[key]))
}

function normalizedText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
}

function canonicalLink(link: string): string {
  const url = new URL(link)

  url.hash = ''

  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_.+|fbclid|gclid)$/i.test(key)) {
      url.searchParams.delete(key)
    }
  }

  url.pathname = url.pathname.replace(/\/+$/, '') || '/'
  url.searchParams.sort()

  return url.toString()
}

function duplicateJobs(jobs: Job[], candidate: Job): Job[] {
  return jobs.filter(
    (job) =>
      canonicalLink(job.link) === canonicalLink(candidate.link) ||
      (candidate.id !== '' &&
        candidate.id === job.id &&
        normalizedText(candidate.company) === normalizedText(job.company)),
  )
}

function filterJobs(jobs: Job[], filters: JobFilters): Job[] {
  return jobs.filter((job) =>
    Object.entries(filters).every(([key, value]) =>
      matchesField(
        job,
        key as JobField,
        value,
      )))
}

function matchesField(job: Job, field: JobField, value: string): boolean {
  if (field === JobField.Link) {
    return canonicalLink(job.link) === canonicalLink(value)
  }

  if (field === JobField.Company || field === JobField.Title) {
    return normalizedText(job[field]).includes(normalizedText(value))
  }

  return normalizedText(job[field]) === normalizedText(value)
}

function parseFilters(input: unknown): JobFilters {
  const value = objectInput(input, JOB_FIELDS)

  const filters: Record<string, string> = {}

  for (const [key, field] of Object.entries(value)) {
    if (field === null || field === undefined) {
      continue
    }

    filters[key] = textField(
      field,
      key,
      key === 'link' ? 2048 : 500,
    )
  }

  if (filters.region) {
    enumField(
      filters.region,
      'region',
      REGIONS,
    )
  }

  if (filters.status) {
    enumField(
      filters.status,
      'status',
      STATUSES,
    )
  }

  if (filters.consultancy) {
    enumField(
      filters.consultancy,
      'consultancy',
      CONSULTANCY,
    )
  }

  if (filters.link) {
    httpLink(filters.link)
  }

  return filters as JobFilters
}

export {
  JobRegion,
  ApplicationStatus,
  Consultancy,
  REGIONS,
  STATUSES,
  CONSULTANCY,
  JobField,
  JOB_FIELDS,
  createJob,
  jobSignature,
  normalizedText,
  canonicalLink,
  duplicateJobs,
  filterJobs,
  matchesField,
  parseFilters,
}

export type { Job, JobFilters }
