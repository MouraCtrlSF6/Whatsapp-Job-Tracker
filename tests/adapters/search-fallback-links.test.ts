import { describe, expect, it, vi } from 'vitest'

import { SearchFallbackLinkReader } from '../../src/adapters/links/search-fallback-link-reader.js'

import { SafeLinkReader } from '../../src/adapters/links/safe-link-reader.js'

import {
  LinkReadError,
  LinkReadFailure,
} from '../../src/adapters/links/link-read-error.js'

import { BusinessError } from '../../src/domain/errors.js'

import { LinkReadMethod } from '../../src/application/enums.js'

const link = 'https://example.org/jobs/42?source=test'

const dns = async () => [
  {
    address: '93.184.216.34',
    family: 4,
  },
]

function setup() {
  let now = 0

  const direct = {
    read: vi.fn(async () => {
      throw new LinkReadError(LinkReadFailure.Blocked, 'HTTP 403')
    }),
  }

  const search = {
    read: vi.fn(async (url: string) => ({
      url,
      text: 'Vaga recuperada',
      method: LinkReadMethod.WebSearch,
      sources: [url],
    })),
  }

  const reader = new SearchFallbackLinkReader({
    direct,
    search,
    clock: { now: () => now },
  })

  return {
    direct,
    search,
    reader,
    advance: (milliseconds: number) => {
      now += milliseconds
    },
  }
}

describe('leitura direta com alternativa de busca', () => {
  it('não busca quando o HTML é lido, mesmo que tenha pouco conteúdo', async () => {
    const search = { read: vi.fn() }

    const direct = new SafeLinkReader({
      resolve: dns,
      fetch: async () => ({
        status: 200,
        body: '<body>Carregando...</body>',
        contentType: 'text/html',
      }),
    })

    const reader = new SearchFallbackLinkReader({
      direct,
      search,
      clock: { now: () => 0 },
    })

    expect(await reader.read(link)).toMatchObject({
      method: LinkReadMethod.Direct,
    })
    expect(search.read).not.toHaveBeenCalled()
  })

  it.each([403, 429, 500, 502, 503, 599])(
    'tenta busca após HTTP %s',
    async (status) => {
      const { reader, search, direct } = setup()

      const actual = new SafeLinkReader({
        resolve: dns,
        fetch: async () => ({
          status,
          body: '',
          contentType: 'text/plain',
        }),
      })

      direct.read.mockImplementation(() => actual.read(link) as Promise<never>)
      expect(await reader.read(link)).toMatchObject({
        method: LinkReadMethod.WebSearch,
      })
      expect(search.read).toHaveBeenCalledOnce()
    },
  )

  it.each([401, 404, 410])('não busca após HTTP %s', async (status) => {
    const { reader, search, direct } = setup()

    const actual = new SafeLinkReader({
      resolve: dns,
      fetch: async () => ({
        status,
        body: '',
        contentType: 'text/html',
      }),
    })

    direct.read.mockImplementation(() => actual.read(link) as Promise<never>)
    await expect(reader.read(link)).rejects.toThrow(`HTTP ${status}`)
    expect(search.read).not.toHaveBeenCalled()
  })

  it.each(['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EHOSTUNREACH'])(
    'busca após falha de conexão %s',
    async (code) => {
      const { reader, search, direct } = setup()

      const actual = new SafeLinkReader({
        resolve: dns,
        fetch: async () => {
          throw Object.assign(new Error('secret'), { code })
        },
      })

      direct.read.mockImplementation(() => actual.read(link) as Promise<never>)
      await reader.read(link)
      expect(search.read).toHaveBeenCalledOnce()
    },
  )

  it.each([
    'CERT_HAS_EXPIRED',
    'DEPTH_ZERO_SELF_SIGNED_CERT',
    'ERR_TLS_CERT_ALTNAME_INVALID',
  ])('não busca após erro de certificado %s', async (code) => {
    const { reader, search, direct } = setup()

    const actual = new SafeLinkReader({
      resolve: dns,
      fetch: async () => {
        throw Object.assign(new Error('secret'), { code })
      },
    })

    direct.read.mockImplementation(() => actual.read(link) as Promise<never>)
    await expect(reader.read(link)).rejects.toThrow('certificado')
    expect(search.read).not.toHaveBeenCalled()
  })

  it.each([
    LinkReadFailure.Security,
    LinkReadFailure.InvalidUrl,
    LinkReadFailure.TooLarge,
    LinkReadFailure.UnsupportedFormat,
    LinkReadFailure.Redirects,
  ])('não busca após falha inelegível %s', async (reason) => {
    const { reader, search, direct } = setup()

    direct.read.mockRejectedValue(new LinkReadError(reason, 'bloqueado'))
    await expect(reader.read(link)).rejects.toThrow('bloqueado')
    expect(search.read).not.toHaveBeenCalled()
  })

  it('não busca URLs privadas ou redirecionamentos para redes privadas', async () => {
    const search = { read: vi.fn() }

    const fetcher = vi.fn(async () => ({
      status: 302,
      location: 'http://169.254.169.254/',
      body: '',
      contentType: '',
    }))

    const reader = new SearchFallbackLinkReader({
      direct: new SafeLinkReader({
        resolve: dns,
        fetch: fetcher,
      }),
      search,
      clock: { now: () => 0 },
    })

    for (const url of ['http://127.0.0.1/', 'http://localhost/', link]) {
      await expect(reader.read(url)).rejects.toThrow()
    }

    expect(search.read).not.toHaveBeenCalled()
    expect(fetcher).toHaveBeenCalledOnce()
  })

  it('reutiliza sucesso por 15 minutos e normaliza somente fragmentos', async () => {
    const { reader, search, advance } = setup()

    await reader.read(`${link}#a`)
    await reader.read(`${link}#b`)
    advance(15 * 60000 - 1)
    await reader.read(link)
    expect(search.read).toHaveBeenCalledTimes(1)
    advance(1)
    await reader.read(link)
    expect(search.read).toHaveBeenCalledTimes(2)
    await reader.read(`${link}&another=true`)
    expect(search.read).toHaveBeenCalledTimes(3)
  })

  it('reutiliza falhas por 5 minutos sem expor erro externo', async () => {
    const { reader, search, advance } = setup()

    search.read.mockRejectedValue(new Error('private key and content'))
    await expect(reader.read(link)).rejects.toThrow('busca está indisponível')
    advance(5 * 60000 - 1)
    await expect(reader.read(link)).rejects.toThrow(BusinessError)
    expect(search.read).toHaveBeenCalledTimes(1)
    advance(1)
    await expect(reader.read(link)).rejects.toThrow('Envie os dados')
    expect(search.read).toHaveBeenCalledTimes(2)
  })

  it('mantém uma tentativa por URL por mensagem mesmo após expirar o cache', async () => {
    const { reader, search, advance } = setup()

    const scoped = reader.forMessage()

    await scoped.read(link)
    advance(16 * 60000)
    await scoped.read(link)
    expect(search.read).toHaveBeenCalledTimes(1)
    await reader.forMessage().read(link)
    expect(search.read).toHaveBeenCalledTimes(2)
  })

  it('deduplica tentativas simultâneas e protege o cache contra mutação do chamador', async () => {
    const { reader, search } = setup()

    const pages = await Promise.all([reader.read(link), reader.read(link)])

    expect(search.read).toHaveBeenCalledOnce()
    pages[0]!.text = 'alterado'
    expect((await reader.read(link)).text).toBe('Vaga recuperada')
  })

  it('limita a 100 entradas e remove a menos usada', async () => {
    const { reader, search } = setup()

    for (let index = 0; index < 100; index++) {
      await reader.read(`https://example.org/${index}`)
    }

    await reader.read('https://example.org/0')
    await reader.read('https://example.org/100')
    await reader.read('https://example.org/0')
    expect(search.read).toHaveBeenCalledTimes(101)
    await reader.read('https://example.org/1')
    expect(search.read).toHaveBeenCalledTimes(102)
  })

  it('revalida segurança antes de retornar um resultado em cache', async () => {
    const { reader, direct, search } = setup()

    await reader.read(link)
    direct.read.mockRejectedValue(
      new LinkReadError(LinkReadFailure.Security, 'privado'),
    )
    await expect(reader.read(link)).rejects.toThrow('privado')
    expect(search.read).toHaveBeenCalledTimes(1)
  })
})
