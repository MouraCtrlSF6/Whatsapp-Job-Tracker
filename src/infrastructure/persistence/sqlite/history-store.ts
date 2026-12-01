import type { TurnDto } from '../../../application/dtos/turn-dto.js'

interface HistoryStore {
  history(): TurnDto[]
  remember(user: string, assistant: string): void
}

export type { HistoryStore }
