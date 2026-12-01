import { describe, expect, it, vi } from 'vitest'
import { SpreadsheetsService } from '../../../../src/infrastructure/services/spreadsheets/spreadsheets-service.js'

const provider = vi.hoisted(() => ({
  construct: vi.fn(),
  values: vi.fn(async () => [['00042']]),
  update: vi.fn(async () => {}),
}))

vi.mock('../../../../src/shared-kernel/config.js', () => ({
  loadConfiguration: () => ({ spreadsheetId: 'configured-id' }),
}))

vi.mock(
  '../../../../src/infrastructure/services/spreadsheets/google-sheets/google-sheets-service.js',
  () => ({
    GoogleSheetsService: class {
      constructor(id: string) {
        provider.construct(id)
      }

      values = provider.values

      update = provider.update
    },
  }),
)

describe('SpreadsheetsService', () => {
  it('seleciona o provedor com a configuração e propaga falhas sem repetir escritas', async () => {
    const service = new SpreadsheetsService()

    expect(provider.construct).toHaveBeenCalledWith('configured-id')
    expect(await service.values("'Dados'!A:A")).toEqual([['00042']])

    provider.update.mockRejectedValueOnce(new Error('resultado incerto'))

    await expect(
      service.update([
        {
          range: "'Dados'!A2",
          values: [['00042']],
        },
      ]),
    ).rejects.toThrow('resultado incerto')
    expect(provider.update).toHaveBeenCalledTimes(1)
  })
})
