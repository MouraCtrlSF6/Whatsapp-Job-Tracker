import { config as loadDotenv } from 'dotenv'

import { resolve } from 'node:path'

import { z } from 'zod'

import { WhatsAppMode } from '../adapters/whatsapp/whatsapp-settings.js'

const environmentSchema = z.object({
  OPENAI_API_KEY: z
    .string()
    .min(1)
    .refine((value) => value !== 'replace-me'),
  OPENAI_MODEL: z
    .string()
    .min(1)
    .refine((value) => value !== 'replace-with-model-id'),
  LINK_WEB_SEARCH_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  AUTHORIZED_PHONE: z
    .string()
    .transform((value) => value.split(',').map((phone) => phone.trim()))
    .pipe(z.array(z.string().regex(/^[1-9]\d{7,14}$/)).min(1))
    .transform((phones) => [...new Set(phones)]),
  WHATSAPP_MODE: z.enum(WhatsAppMode).default(WhatsAppMode.Self),
  WHATSAPP_GROUP_ID: z.string().trim().default(''),
  GOOGLE_APPLICATION_CREDENTIALS: z.string().min(1),
  GOOGLE_SPREADSHEET_ID: z.string().regex(/^[\w-]+$/),
  GOOGLE_SHEET_NAME: z.string().optional(),
  DATABASE_PATH: z.string().default('./data/bot.sqlite'),
  WHATSAPP_AUTH_DIR: z.string().default('./data/whatsapp'),
})

function readConfig(environment: NodeJS.ProcessEnv = process.env) {
  const parsed = environmentSchema.safeParse(environment)

  if (!parsed.success) {
    throw new Error(
      `Configuração inválida: ${parsed.error.issues.map((issue) => issue.path.join('.')).join(', ')}. Consulte .env.example.`,
    )
  }

  const value = parsed.data

  if (
    value.WHATSAPP_MODE === WhatsAppMode.Group &&
    !/^\d+(?:-\d+)?@g\.us$/.test(value.WHATSAPP_GROUP_ID)
  ) {
    throw new Error(
      'Configuração inválida: WHATSAPP_GROUP_ID. Consulte .env.example.',
    )
  }

  return {
    apiKey: value.OPENAI_API_KEY,
    model: value.OPENAI_MODEL,
    linkWebSearchEnabled: value.LINK_WEB_SEARCH_ENABLED,
    authorizedPhones: value.AUTHORIZED_PHONE,
    whatsappMode: value.WHATSAPP_MODE,
    whatsappGroupId: value.WHATSAPP_GROUP_ID || undefined,
    googleKeyFile: resolve(value.GOOGLE_APPLICATION_CREDENTIALS),
    spreadsheetId: value.GOOGLE_SPREADSHEET_ID,
    sheetName: value.GOOGLE_SHEET_NAME || undefined,
    databasePath: resolve(value.DATABASE_PATH),
    authDirectory: resolve(value.WHATSAPP_AUTH_DIR),
  }
}

function loadConfiguration() {
  loadDotenv({ quiet: true })

  return readConfig()
}

export { readConfig, loadConfiguration }
