import { randomBytes } from 'node:crypto'

import type {
  Clock,
  CodeGenerator,
  OperationalLogger,
} from '../application/ports.js'

class SystemClock implements Clock {
  now(): number {
    return Date.now()
  }
}

class RandomCodes implements CodeGenerator {
  next(): string {
    return randomBytes(3).toString('hex').toUpperCase()
  }
}

class ConsoleLogger implements OperationalLogger {
  error(event: string): void {
    console.error(
      `Falha operacional: ${event}. Nenhum conteúdo pessoal é registrado no terminal.`,
    )
  }
}

export { SystemClock, RandomCodes, ConsoleLogger }
