import type { TurnRole } from '../enums/turn-role.js'

class TurnDto {
  constructor(
    public readonly role: TurnRole,
    public readonly content: string,
  ) {}
}

export { TurnDto }
