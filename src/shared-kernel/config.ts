import { config as loadDotenv } from 'dotenv'

import { resolve } from 'node:path'

import { z } from 'zod'

import { WhatsAppMode } from '../infrastructure/services/whatsapp/whatsapp-settings.js'

const POSITIVE_INTEGER = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.int().positive())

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
  GOOGLE_SPREADSHEET_ID: z.string().regex(/^[\w-]+$/),
  GOOGLE_APPLICATIONS_SHEET_NAME: z
    .string()
    .trim()
    .min(1)
    .default('CandidaturasV2'),
  DATABASE_PATH: z.string().default('./data/bot.sqlite'),
  WHATSAPP_AUTH_DIR: z.string().default('./data/whatsapp'),
  MEMCACHED_HOST: z.union([z.hostname(), z.ipv4()]).default('localhost'),
  MEMCACHED_PORT: POSITIVE_INTEGER.pipe(z.int().max(65_535)).default(11_211),
  MEMCACHED_TIMEOUT_MS: POSITIVE_INTEGER.pipe(
    z.int().max(2_147_483_647),
  ).default(3_000),
  CACHE_ENVIRONMENT: z
    .string()
    .regex(/^[a-zA-Z0-9_-]{1,32}$/)
    .default('development'),
})

type Environment = z.infer<typeof environmentSchema>

function parseEnvironment(environment: NodeJS.ProcessEnv): Environment {
  const parsed = environmentSchema.safeParse(environment)

  if (!parsed.success) {
    throw new Error(
      `Configuração inválida: ${parsed.error.issues.map((issue) => issue.path.join('.')).join(', ')}. Consulte .env.example.`,
    )
  }

  return parsed.data
}

function validateConfiguration(value: Environment): void {
  if (
    value.WHATSAPP_MODE === WhatsAppMode.Group &&
    !/^\d+(?:-\d+)?@g\.us$/.test(value.WHATSAPP_GROUP_ID)
  ) {
    throw new Error(
      'Configuração inválida: WHATSAPP_GROUP_ID. Consulte .env.example.',
    )
  }
}

function configuredValues(value: Environment) {
  return {
    apiKey: value.OPENAI_API_KEY,
    model: value.OPENAI_MODEL,
    linkWebSearchEnabled: value.LINK_WEB_SEARCH_ENABLED,
    authorizedPhones: value.AUTHORIZED_PHONE,
    whatsappMode: value.WHATSAPP_MODE,
    whatsappGroupId: value.WHATSAPP_GROUP_ID || undefined,
    spreadsheetId: value.GOOGLE_SPREADSHEET_ID,
    applicationsSheetName: value.GOOGLE_APPLICATIONS_SHEET_NAME,
    databasePath: resolve(value.DATABASE_PATH),
    authDirectory: resolve(value.WHATSAPP_AUTH_DIR),
    memcachedHost: value.MEMCACHED_HOST,
    memcachedPort: value.MEMCACHED_PORT,
    memcachedTimeoutMs: value.MEMCACHED_TIMEOUT_MS,
    cacheEnvironment: value.CACHE_ENVIRONMENT,
  }
}

function readConfig(environment: NodeJS.ProcessEnv = process.env) {
  const value = parseEnvironment(environment)

  validateConfiguration(value)

  return configuredValues(value)
}

function loadConfiguration() {
  loadDotenv({ quiet: true })

  return readConfig()
}

export { readConfig, loadConfiguration }
