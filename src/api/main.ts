import { Bot } from './bot.js'

const bot = new Bot()

bot.start().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Falha ao iniciar.')
  process.exitCode = 1
})
