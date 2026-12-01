import { DEFAULT_CONNECTION_CONFIG, type WAVersion } from 'baileys'

const VERSION_URL =
  'https://raw.githubusercontent.com/WhiskeySockets/Baileys/master/src/Defaults/index.ts'

function parseVersion(source: string): WAVersion {
  const match = source.match(
    /const version\s*=\s*\[\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\]/,
  )

  if (!match) {
    throw new Error('Referência de versão incompatível.')
  }

  const version: WAVersion = [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
  ]

  if (!version.every((part) => Number.isSafeInteger(part) && part > 0)) {
    throw new Error('Versão de cliente inválida.')
  }

  return version
}

async function resolveWhatsAppVersion(
  report: (message: string) => void,
): Promise<WAVersion> {
  try {
    const response = await fetch(VERSION_URL, {
      signal: AbortSignal.timeout(10000),
    })

    if (!response.ok) {
      throw new Error('Referência de versão indisponível.')
    }

    // Read the version tuple only; never execute code from the remote source.
    const version = parseVersion(await response.text())

    report(
      `Versão do cliente WhatsApp: ${version.join('.')} (referência Baileys).`,
    )

    return version
  } catch {
    report(
      'Não foi possível consultar a revisão do WhatsApp. Usando a versão incluída no Baileys.',
    )

    return [...DEFAULT_CONNECTION_CONFIG.version]
  }
}

export { resolveWhatsAppVersion }
