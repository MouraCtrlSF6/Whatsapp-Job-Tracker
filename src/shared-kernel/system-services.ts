import type { IdGenerator } from './contracts/id-generator.js'
import type { IRandomCodeGenerator } from './contracts/irandom-code-generator.js'
import type { OperationalLogger } from './contracts/operational-logger.js'
import { randomBytes, randomUUID } from 'node:crypto'

class RandomCodeGenerator implements IRandomCodeGenerator {
  next(): string {
    return randomBytes(3).toString('hex').toUpperCase()
  }
}

class UuidIds implements IdGenerator {
  next(): string {
    return randomUUID()
  }
}

class ConsoleLogger implements OperationalLogger {
  error(event: string): void {
    console.error(
      `Falha operacional: ${event}. Nenhum conteúdo pessoal é registrado no terminal.`,
    )
  }
}

export { RandomCodeGenerator, ConsoleLogger, UuidIds }
