import { BusinessError } from '../domain/errors.js'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadConfiguration } from './config.js'
import { acquireProcessLock } from './process-lock.js'
import {
  runAggregateMigration,
  type MigrationSources,
} from '../infrastructure/persistence/migrations/run-migration.js'

interface MigrationArguments {
  readonly sources: MigrationSources
  readonly execute: boolean
}
function parseMigrationArguments(args: readonly string[]): MigrationArguments {
  const values = new Map<string, string>()

  const flags = new Set<string>()

  for (let index = 0; index < args.length; index++) {
    const argument = args[index]!

    if (argument === '--execute' || argument === '--backup-confirmed') {
      if (flags.has(argument)) {
        throw new BusinessError('Opção repetida: ' + argument)
      }

      flags.add(argument)
      continue
    }

    recordSource(
      values,
      argument,
      args[++index]
    )
  }

  return validatedArguments(values, flags)
}

function recordSource(
  values: Map<string, string>,
  argument: string,
  value: string | undefined,
): void {
  if (!['--source-opportunities', '--source-applications'].includes(argument)) {
    throw new BusinessError('Opção de migração desconhecida.')
  }

  if (!value?.trim() || value.startsWith('--') || values.has(argument)) {
    throw new BusinessError('Informe uma única origem por opção.')
  }

  values.set(argument, value)
}

function validatedArguments(
  values: ReadonlyMap<string, string>,
  flags: ReadonlySet<string>,
): MigrationArguments {
  const opportunities = values.get('--source-opportunities')

  const applications = values.get('--source-applications')

  if (!opportunities || !applications || opportunities === applications) {
    throw new BusinessError(
      'Informe explicitamente duas abas de origem diferentes.',
    )
  }

  if (flags.has('--execute') && !flags.has('--backup-confirmed')) {
    throw new BusinessError(
      'Faça backup das duas abas e do SQLite parado; confirme com --backup-confirmed antes de executar.',
    )
  }

  return {
    sources: {
      opportunities,
      applications,
    },
    execute: flags.has('--execute'),
  }
}

async function migrate(): Promise<void> {
  const args = parseMigrationArguments(process.argv.slice(2))

  const configuration = loadConfiguration()

  const releaseProcessLock = acquireProcessLock(configuration.databasePath)

  try {
    const migratedRecords = await runAggregateMigration(
      configuration,
      args.sources,
      args.execute,
    )

    console.info(
      (args.execute ? 'Migração verificada' : 'Simulação concluída') +
        ': ' +
        migratedRecords +
        ' candidaturas. As duas abas de origem foram preservadas.',
    )
  } finally {
    releaseProcessLock()
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  migrate().catch((error: unknown) => {
    console.error(
      error instanceof BusinessError
        ? error.message
        : 'Migração não concluída. Confira acesso ao Sheets, cabeçalhos e configuração.',
    )
    console.error(
      'Não apague o banco: ele preserva o mapeamento para conferir e retomar a execução.',
    )
    process.exitCode = 1
  })
}

export { parseMigrationArguments }
