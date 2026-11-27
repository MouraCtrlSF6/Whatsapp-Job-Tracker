import { config as loadDotenv } from 'dotenv'

import { resolve } from 'node:path'

import { z } from 'zod'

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
  AUTHORIZED_PHONE: z.string().regex(/^[1-9]\d{7,14}$/),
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

  return {
    apiKey: value.OPENAI_API_KEY,
    model: value.OPENAI_MODEL,
    linkWebSearchEnabled: value.LINK_WEB_SEARCH_ENABLED,
    authorizedPhone: value.AUTHORIZED_PHONE,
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
