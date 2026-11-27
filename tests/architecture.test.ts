import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const sourceRoot = resolve('src')

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sourceFiles(join(directory, entry.name))
      : entry.name.endsWith('.ts')
        ? [join(directory, entry.name)]
        : [])
}

function dependencies(path: string): string[] {
  const source = ts.createSourceFile(
    path,
    readFileSync(path, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  )

  return source.statements.flatMap((statement) =>
    ts.isImportDeclaration(statement) &&
    ts.isStringLiteral(statement.moduleSpecifier)
      ? [statement.moduleSpecifier.text]
      : [])
}

describe('regra de dependências da arquitetura', () => {
  it('mantém entidades e casos de uso independentes de SDKs, ambiente e adaptadores', () => {
    const files = [
      ...sourceFiles(join(sourceRoot, 'domain')),
      ...sourceFiles(join(sourceRoot, 'application')),
    ]

    for (const file of files) {
      for (const dependency of dependencies(file)) {
        expect(dependency, `${file}: ${dependency}`).toMatch(/^\./)
        expect(dependency).not.toMatch(
          /(^|\/)(adapters|bootstrap|main(?:\.js)?)(\/|$)/,
        )

        if (file.includes(`${join('src', 'domain')}`)) {
          expect(dependency).not.toContain('application')
        }
      }

      expect(readFileSync(file, 'utf8')).not.toMatch(
        /\bprocess\.(env|exit)|\bDate\.now\(|\bMath\.random\(/,
      )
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
            resolve(dirname(file), dependency.replace(/\.js$/, '.ts'))),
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
        expect(dependency).not.toBe(join(sourceRoot, 'main.ts'))
        visit(dependency)
      }

      active.delete(file)
      visited.add(file)
    }

    files.forEach(visit)
  })
})
