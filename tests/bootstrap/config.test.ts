import { ToolResultKind } from '../../src/application/enums.js'
import { describe, expect, it } from 'vitest'
import { readConfig } from '../../src/bootstrap/config.js'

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
      })).toThrow('OPENAI_API_KEY')
  })

  it('resolve caminhos e usa defaults para persistência', () => {
    expect(readConfig(environment)).toMatchObject({
      model: 'configured-model',
      spreadsheetId: 'sheet-id',
      sheetName: undefined,
      linkWebSearchEnabled: false,
    })
    expect(readConfig(environment).databasePath).toContain(ToolResultKind.Data)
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
        })).toThrow('LINK_WEB_SEARCH_ENABLED')
    }
  })
})
