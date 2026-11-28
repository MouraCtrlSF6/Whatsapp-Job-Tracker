import {
  ApplicationStatus,
  Consultancy,
  JobField,
  JobRegion,
} from '../../domain/job.js'

import { displayJobValue as sheetValue } from '../presentation/job-value.js'

interface CellFormat {
  bold: boolean
  foreground?: string
  background?: string
}

interface ColumnFormat {
  column: number
  format: CellFormat
}

const STATUS_COLORS: Record<ApplicationStatus, [string, string]> = {
  [ApplicationStatus.NotApplicable]: ['#efefef', '#9900ff'],
  [ApplicationStatus.Pending]: ['#000000', '#ffffff'],
  [ApplicationStatus.Applied]: ['#000000', '#ffe599'],
  [ApplicationStatus.Rejected]: ['#efefef', '#cc0000'],
  [ApplicationStatus.Offered]: ['#000000', '#00ff00'],
}

function domainValue(field: JobField, value: string): string {
  if (field === JobField.Region) {
    return (
      Object.values(JobRegion).find(
        (region) => value === sheetValue(field, region),
      ) ?? value
    )
  }

  const choices =
    field === JobField.Status
      ? Object.values(ApplicationStatus)
      : field === JobField.Consultancy
        ? Object.values(Consultancy)
        : []

  return (
    choices.find(
      (choice) =>
        value === sheetValue(field, choice) ||
        value === choice.toLocaleUpperCase('pt-BR'),
    ) ?? value
  )
}

function cellFormat(field: JobField, value: string): CellFormat | undefined {
  if (field === JobField.Consultancy) {
    return { bold: true }
  }

  if (field !== JobField.Status) {
    return undefined
  }

  const [foreground, background] = STATUS_COLORS[value as ApplicationStatus]

  return {
    bold: true,
    foreground,
    background,
  }
}

export { sheetValue, domainValue, cellFormat }

export type { CellFormat, ColumnFormat }
