import { readdir, readFile, writeFile } from 'node:fs/promises'

import { resolve } from 'node:path'

import { fileURLToPath } from 'node:url'

import * as prettier from 'prettier'

const excludedDirectories = new Set([
  '.git',
  '.agents',
  'node_modules',
  'data',
  'secrets',
  'dist',
  'coverage',
])

async function filesIn(directory) {
  const entries = await readdir(directory, { withFileTypes: true })

  const paths = await Promise.all(
    entries.map(async (entry) => {
      const path = resolve(directory, entry.name)

      if (!entry.isDirectory()) {
        return [path]
      }

      if (excludedDirectories.has(entry.name)) {
        return []
      }

      return filesIn(path)
    }),
  )

  return paths.flat()
}

async function formatSource(path, input) {
  const configuration = await prettier.resolveConfig(path)

  return prettier.format(input, {
    ...configuration,
    filepath: path,
  })
}

async function main() {
  const write = process.argv.includes('--write')

  let changed = 0

  for (const path of await filesIn(process.cwd())) {
    const info = await prettier.getFileInfo(path, {
      ignorePath: '.prettierignore',
    })

    if (info.ignored || !info.inferredParser) {
      continue
    }

    const original = await readFile(path, 'utf8')

    const formatted = await formatSource(path, original)

    if (formatted === original) {
      continue
    }

    changed++
    console.info(path)

    if (write) {
      await writeFile(path, formatted)
    }
  }

  console.info(
    write
      ? `Formatação aplicada em ${changed} arquivo(s).`
      : `Arquivos fora do padrão: ${changed}.`,
  )

  if (!write && changed) {
    process.exitCode = 1
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await main()
}

export { formatSource }
