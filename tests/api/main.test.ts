import { afterEach, describe, expect, it, vi } from 'vitest'

const bot = vi.hoisted(() => ({ start: vi.fn<() => Promise<void>>() }))

vi.mock('../../src/api/bot.js', () => ({
  Bot: class {
    start = bot.start
  },
}))

const previousExitCode = process.exitCode

afterEach(() => {
  process.exitCode = previousExitCode
  vi.restoreAllMocks()
  vi.resetModules()
})

describe('entrada main', () => {
  it('inicia o Bot uma vez', async () => {
    bot.start.mockResolvedValueOnce()

    await import('../../src/api/main.js')

    expect(bot.start).toHaveBeenCalledTimes(1)
  })

  it('sinaliza falha de inicialização ao processo', async () => {
    bot.start.mockRejectedValueOnce(new Error('Falha ao iniciar.'))

    const report = vi.spyOn(console, 'error').mockImplementation(() => {})

    await import('../../src/api/main.js')

    expect(process.exitCode).toBe(1)
    expect(report).toHaveBeenCalledWith('Falha ao iniciar.')
  })
})
