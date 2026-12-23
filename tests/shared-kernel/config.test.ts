import { ToolResultKind } from '../../src/application/enums/tool-result-kind.js'
import { describe, expect, it } from 'vitest'
import { readConfig } from '../../src/shared-kernel/config.js'

const environment = {
  OPENAI_API_KEY: 'private-key',
  OPENAI_MODEL: 'configured-model',
  AUTHORIZED_PHONE: '5511999999999',
  GOOGLE_APPLICATION_CREDENTIALS: './secrets/google.json',
  GOOGLE_SPREADSHEET_ID: 'sheet-id',
}

describe('configuração de ambiente', () => {
  it('exige configuração válida sem revelar os valores dos segredos', () => {
    const invalid = {
      ...environment,
      OPENAI_MODEL: '',
      AUTHORIZED_PHONE: '+5511',
    }

    expect(() => readConfig(invalid)).toThrow('OPENAI_MODEL')
    expect(() => readConfig(invalid)).not.toThrow('private-key')
    expect(() =>
      readConfig({
        ...environment,
        OPENAI_API_KEY: 'replace-me',
      }),
    ).toThrow('OPENAI_API_KEY')
  })

  it('resolve caminhos e usa defaults para persistência', () => {
    expect(readConfig(environment)).toMatchObject({
      model: 'configured-model',
      spreadsheetId: 'sheet-id',
      applicationsSheetName: 'CandidaturasV2',
      authorizedPhones: ['5511999999999'],
      whatsappMode: 'self',
      linkWebSearchEnabled: false,
      memcachedHost: 'localhost',
      memcachedPort: 11211,
      memcachedTimeoutMs: 3000,
      cacheEnvironment: 'development',
    })
    expect(readConfig(environment).databasePath).toContain(ToolResultKind.Data)
  })

  it('configura endereço, porta, timeout e ambiente do cache', () => {
    expect(
      readConfig({
        ...environment,
        MEMCACHED_HOST: 'cache.example',
        MEMCACHED_PORT: '12345',
        MEMCACHED_TIMEOUT_MS: '500',
        CACHE_ENVIRONMENT: 'integration-test',
      }),
    ).toMatchObject({
      memcachedHost: 'cache.example',
      memcachedPort: 12345,
      memcachedTimeoutMs: 500,
      cacheEnvironment: 'integration-test',
    })
  })

  it.each([
    ['MEMCACHED_HOST', 'http://cache:11211'],
    ['MEMCACHED_HOST', '::1'],
    ['MEMCACHED_PORT', '0'],
    ['MEMCACHED_PORT', '65536'],
    ['MEMCACHED_TIMEOUT_MS', '1.5'],
    ['MEMCACHED_TIMEOUT_MS', '2147483648'],
    ['CACHE_ENVIRONMENT', 'with spaces'],
  ])('rejeita configuração inválida de %s', (name, value) => {
    expect(() => readConfig({ ...environment, [name]: value })).toThrow(name)
  })

  it('exige true ou false explícitos para habilitar busca paga', () => {
    expect(
      readConfig({
        ...environment,
        LINK_WEB_SEARCH_ENABLED: 'true',
      }).linkWebSearchEnabled,
    ).toBe(true)
    expect(
      readConfig({
        ...environment,
        LINK_WEB_SEARCH_ENABLED: 'false',
      }).linkWebSearchEnabled,
    ).toBe(false)

    for (const value of ['', '1', 'yes', 'FALSE']) {
      expect(() =>
        readConfig({
          ...environment,
          LINK_WEB_SEARCH_ENABLED: value,
        }),
      ).toThrow('LINK_WEB_SEARCH_ENABLED')
    }
  })

  it('normaliza uma lista de telefones e rejeita qualquer item inválido', () => {
    expect(
      readConfig({
        ...environment,
        AUTHORIZED_PHONE: '5511999999999, 5511888888888,5511999999999',
      }).authorizedPhones,
    ).toEqual(['5511999999999', '5511888888888'])

    for (const phones of [
      '',
      '5511999999999,',
      ',5511999999999',
      '5511999999999,+5511888888888',
      '5511999999999;5511888888888',
    ]) {
      expect(() =>
        readConfig({
          ...environment,
          AUTHORIZED_PHONE: phones,
        }),
      ).toThrow('AUTHORIZED_PHONE')
    }
  })

  it('valida o modo e exige um ID de grupo válido apenas no modo grupo', () => {
    expect(() =>
      readConfig({
        ...environment,
        WHATSAPP_MODE: 'invalid',
      }),
    ).toThrow('WHATSAPP_MODE')

    for (const id of [
      '',
      'nome-do-grupo',
      'https://chat.whatsapp.com/convite',
      '5511999999999@s.whatsapp.net',
    ]) {
      expect(() =>
        readConfig({
          ...environment,
          WHATSAPP_MODE: 'group',
          WHATSAPP_GROUP_ID: id,
        }),
      ).toThrow('WHATSAPP_GROUP_ID')
    }

    for (const id of [
      '120363123456789@g.us',
      '5511999999999-1234567890@g.us',
    ]) {
      expect(
        readConfig({
          ...environment,
          WHATSAPP_MODE: 'group',
          WHATSAPP_GROUP_ID: id,
        }).whatsappGroupId,
      ).toBe(id)
    }

    expect(
      readConfig({
        ...environment,
        WHATSAPP_MODE: 'private',
      }).whatsappMode,
    ).toBe('private')
  })
})
