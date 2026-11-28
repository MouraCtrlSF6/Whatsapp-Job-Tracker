import { loadConfiguration } from './bootstrap/config.js'
import { acquireProcessLock } from './bootstrap/process-lock.js'
import {
  ConsoleLogger,
  RandomCodes,
  SystemClock,
} from './bootstrap/system-services.js'
import { GoogleSheetsApi } from './adapters/google/google-sheets-api.js'
import { SheetsJobRepository } from './adapters/google/sheets-job-repository.js'
import { SafeLinkReader } from './adapters/links/safe-link-reader.js'
import { SearchFallbackLinkReader } from './adapters/links/search-fallback-link-reader.js'
import {
  WebSearchLinkReader,
  searchResponsesClient,
} from './adapters/openai/web-search-link-reader.js'
import { OpenAIAgent, responsesClient } from './adapters/openai/openai-agent.js'
import { SqliteState } from './adapters/sqlite/sqlite-state.js'
import { TextPresenter } from './adapters/presentation/text-presenter.js'
import { BaileysClient } from './adapters/whatsapp/baileys-client.js'
import { PrepareChange } from './application/prepare-change.js'
import { ConfirmChange } from './application/confirm-change.js'
import { ReconcileChange } from './application/reconcile-change.js'
import { ResolvePending } from './application/resolve-pending.js'
import { QueryJobs } from './application/query-jobs.js'
import { DispatchTools } from './application/dispatch-tools.js'
import { Conversation } from './application/conversation.js'
import { JobCommands } from './application/job-commands.js'
import { ProcessMessage } from './application/process-message.js'
import type { ConversationInput } from './application/ports.js'

type Configuration = ReturnType<typeof loadConfiguration>

function composeConversation(
  config: Configuration,
  state: SqliteState,
  jobs: SheetsJobRepository,
): ConversationInput {
  const clock = new SystemClock()

  const directLinks = new SafeLinkReader()

  const links = config.linkWebSearchEnabled
    ? new SearchFallbackLinkReader({
      direct: directLinks,
      search: new WebSearchLinkReader({
        client: searchResponsesClient(config.apiKey),
        model: config.model,
        clock,
        report: (metrics) => console.info(JSON.stringify(metrics)),
      }),
      clock,
    })
    : directLinks

  const prepare = new PrepareChange({
    jobs,
    proposals: state,
    clock,
    codes: new RandomCodes(),
  })

  const reconcile = new ReconcileChange({
    jobs,
    proposals: state,
  })

  return new Conversation({
    commands: new JobCommands({
      jobs,
      prepare,
    }),
    state,
    clock,
    reconcile,
    confirm: new ConfirmChange({
      jobs,
      proposals: state,
      clock,
      reconcile,
    }),
    resolve: new ResolvePending({
      proposals: state,
      reconcile,
    }),
    tools: new DispatchTools({
      prepare,
      query: new QueryJobs(jobs),
      links,
    }),
    agent: new OpenAIAgent({
      client: responsesClient(config.apiKey),
      model: config.model,
    }),
  })
}

function registerShutdown(
  whatsapp: BaileysClient,
  processor: ProcessMessage,
  close: () => void,
): void {
  let stopping = false

  const stop = async () => {
    if (stopping) {
      return
    }

    stopping = true
    console.info('Finalizando os pedidos em andamento.')
    await whatsapp.pause()
    await processor.drain()
    await whatsapp.stop()
    close()
  }

  const handleSignal = () => {
    void stop().catch(() => {
      console.error(
        'Falha ao encerrar; verifique a instância antes de reiniciar.',
      )
      process.exitCode = 1
    })
  }

  process.once('SIGINT', handleSignal)
  process.once('SIGTERM', handleSignal)
}

async function main(): Promise<void> {
  const config = loadConfiguration()

  const unlock = acquireProcessLock(config.databasePath)

  let state: SqliteState | undefined

  try {
    state = new SqliteState(config.databasePath)

    const jobs = new SheetsJobRepository(
      new GoogleSheetsApi(config.spreadsheetId, config.googleKeyFile),
      config.sheetName,
    )

    await jobs.read()

    const conversation = composeConversation(
      config,
      state,
      jobs,
    )

    const whatsapp: BaileysClient = new BaileysClient({
      authDirectory: config.authDirectory,
      authorizedPhones: config.authorizedPhones,
      mode: config.whatsappMode,
      groupJid: config.whatsappGroupId,
      receive: (message): Promise<void> => processor.enqueue(message),
      report: (event) => console.info(event),
    })

    const processor: ProcessMessage = new ProcessMessage({
      history: state,
      ledger: state,
      conversation,
      presenter: new TextPresenter(),
      sender: whatsapp,
      log: new ConsoleLogger(),
    })

    registerShutdown(
      whatsapp,
      processor,
      () => {
        state!.close()
        unlock()
      },
    )

    await whatsapp.start()
    console.info('Bot iniciado. Use apenas uma instância por banco e sessão.')
  } catch {
    state?.close()
    unlock()

    throw new Error(
      'Falha ao iniciar. Confira credenciais, acesso ao Sheets, cabeçalhos e configuração.',
    )
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Falha ao iniciar.')
  process.exitCode = 1
})
