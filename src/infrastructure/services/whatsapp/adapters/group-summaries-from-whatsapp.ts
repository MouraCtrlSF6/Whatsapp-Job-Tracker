import type { GroupMetadata } from 'baileys'

interface GroupSummary {
  id: string
  name: string
}

function groupSummariesFromWhatsApp(
  groups: Record<string, GroupMetadata>,
): GroupSummary[] {
  return Object.values(groups).map((group) => ({
    id: group.id,
    name: group.subject,
  }))
}

export { groupSummariesFromWhatsApp }

export type { GroupSummary }
