import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve, relative, sep } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const sourceRoot = resolve('src')

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sourceFiles(join(directory, entry.name))
      : entry.name.endsWith('.ts')
        ? [join(directory, entry.name)]
        : [],
  )
}

function imports(path: string) {
  const source = ts.createSourceFile(
    path,
    readFileSync(path, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  )

  return source.statements.flatMap((statement) =>
    ts.isImportDeclaration(statement) &&
    ts.isStringLiteral(statement.moduleSpecifier)
      ? [
          {
            path: statement.moduleSpecifier.text,
            typeOnly: statement.importClause?.isTypeOnly === true,
            names:
              statement.importClause?.namedBindings &&
              ts.isNamedImports(statement.importClause.namedBindings)
                ? statement.importClause.namedBindings.elements.map(
                    (element) => (element.propertyName ?? element.name).text,
                  )
                : [],
          },
        ]
      : [],
  )
}

function dependencies(path: string): string[] {
  return imports(path).map((dependency) => dependency.path)
}

const systemTimeFiles = [
  'domain/change-proposals/value-objects/proposal-expiration.ts',
  'application/service/message-cleanup-service/message-cleanup-service.ts',
]

const pureSharedKernelFolders = ['contracts', 'constants', 'enums']

const infrastructureContracts: Record<string, Record<string, string>> = {
  'application/handlers/conversation/conversation-handler.ts': {
    'infrastructure/persistence/sqlite/history-store.js': 'HistoryStore',
    'infrastructure/services/openai/agents/conversation/iconversation-agent.js':
      'IConversationAgent',
  },
  'application/service/message-processor/process-message-service.ts': {
    'infrastructure/persistence/sqlite/history-store.js': 'HistoryStore',
    'infrastructure/persistence/sqlite/message-ledger.js': 'MessageLedger',
    'infrastructure/services/whatsapp/message-sender.js': 'MessageSender',
  },
}

function isInfrastructureContract(
  file: string,
  dependency: ReturnType<typeof imports>[number],
): boolean {
  if (!dependency.typeOnly || dependency.names.length !== 1) {
    return false
  }

  const consumer = relative(sourceRoot, file).split(sep).join('/')

  const target = relative(sourceRoot, resolve(dirname(file), dependency.path))
    .split(sep)
    .join('/')

  const expectedName = infrastructureContracts[consumer]?.[target]

  return expectedName !== undefined && dependency.names[0] === expectedName
}

describe('regra de dependências da arquitetura', () => {
  it('mantém entidades e casos de uso independentes de SDKs, ambiente e adaptadores', () => {
    const files = [
      ...sourceFiles(join(sourceRoot, 'domain')),
      ...sourceFiles(join(sourceRoot, 'application')),
      ...pureSharedKernelFolders.flatMap((folder) =>
        sourceFiles(join(sourceRoot, 'shared-kernel', folder)),
      ),
    ]

    for (const file of files) {
      for (const imported of imports(file)) {
        const dependency = imported.path

        expect(dependency, `${file}: ${dependency}`).toMatch(/^\./)

        if (isInfrastructureContract(file, imported)) {
          continue
        }

        const target = resolve(dirname(file), dependency)

        const sharedKernel = join(sourceRoot, 'shared-kernel')

        if (target.startsWith(sharedKernel + sep)) {
          const folder = relative(sharedKernel, target).split(sep)[0]

          expect(pureSharedKernelFolders).toContain(folder)
        }

        for (const externalLayer of [
          'adapters',
          'infrastructure',
          'bootstrap',
          'api',
        ]) {
          expect(target, `${file}: ${dependency}`).not.toMatch(
            new RegExp(`[\\\\/]src[\\\\/]${externalLayer}[\\\\/]`),
          )
        }

        expect(target).not.toBe(join(sourceRoot, 'api', 'main.js'))

        if (
          file.includes(`${join('src', 'domain')}`) ||
          file.startsWith(sharedKernel + sep)
        ) {
          expect(dependency).not.toMatch(/(^|\/)application(\/|$)/)
        }
      }

      const source = readFileSync(file, 'utf8')

      expect(source).not.toMatch(/\bprocess\.(env|exit)|\bMath\.random\(/)

      if (
        !systemTimeFiles.includes(
          relative(sourceRoot, file).split(sep).join('/'),
        )
      ) {
        expect(source).not.toMatch(/\bDate\.now\(/)
      }
    }
  })

  it('não possui ciclos entre módulos e ninguém depende da composição main', () => {
    const files = sourceFiles(sourceRoot)

    const graph = new Map(
      files.map((file) => [
        file,
        dependencies(file)
          .filter((dependency) => dependency.startsWith('.'))
          .map((dependency) =>
            resolve(dirname(file), dependency.replace(/\.js$/, '.ts')),
          ),
      ]),
    )

    const visited = new Set<string>()

    const active = new Set<string>()

    function visit(file: string): void {
      expect(active.has(file), `Ciclo em ${file}`).toBe(false)

      if (visited.has(file)) {
        return
      }

      active.add(file)

      for (const dependency of graph.get(file) ?? []) {
        expect(dependency).not.toBe(join(sourceRoot, 'api', 'main.ts'))
        visit(dependency)
      }

      active.delete(file)
      visited.add(file)
    }

    files.forEach(visit)
  })
})
