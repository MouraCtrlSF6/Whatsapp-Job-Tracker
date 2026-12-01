import { config as loadDotenv } from 'dotenv'

import { resolve } from 'node:path'

import { WhatsAppService } from '../infrastructure/services/whatsapp/whatsapp-service.js'

import { acquireProcessLock } from './process-lock.js'

async function main(): Promise<void> {
  loadDotenv({ quiet: true })

  const unlock = acquireProcessLock(
    resolve(process.env.DATABASE_PATH || './data/bot.sqlite'),
  )

  try {
    const groups = await WhatsAppService.listGroups(
      resolve(process.env.WHATSAPP_AUTH_DIR || './data/whatsapp'),
    )

    for (const group of groups) {
      console.info(JSON.stringify(group))
    }

    console.info(
      'Copie o id desejado para WHATSAPP_GROUP_ID. Nenhuma mensagem foi enviada.',
    )
  } finally {
    unlock()
  }
}

main().catch(() => {
  console.error(
    'Não foi possível listar grupos. Pare o bot, confira a sessão já vinculada e tente novamente.',
  )
  process.exitCode = 1
})
