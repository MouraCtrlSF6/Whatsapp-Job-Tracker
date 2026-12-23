import { TextPresenter } from '../../application/adapters/presentation/text-presenter.js'
import { ToolExecutor } from '../../infrastructure/services/openai/agents/conversation/tools/tool-executor.js'
import type { IToolExecutor } from '../../infrastructure/services/openai/agents/conversation/tools/itool-executor.js'
import type { IConversationAgent } from '../../infrastructure/services/openai/agents/conversation/iconversation-agent.js'
import { CancelProposalHandler } from '../../application/handlers/cancel-proposal/cancel-proposal-handler.js'
import { ICancelProposalHandler } from '../../application/handlers/cancel-proposal/icancel-proposal-handler.js'
import { ConfirmProposalHandler } from '../../application/handlers/confirm-proposal/confirm-proposal-handler.js'
import { IConfirmProposalHandler } from '../../application/handlers/confirm-proposal/iconfirm-proposal-handler.js'
import { JobCommands } from '../../application/handlers/conversation/commands/job-commands.js'
import { ConversationHandler } from '../../application/handlers/conversation/conversation-handler.js'
import { IConversationHandler } from '../../application/handlers/conversation/iconversation-handler.js'
import { CountJobsHandler } from '../../application/handlers/count-jobs/count-jobs-handler.js'
import { ICountJobsHandler } from '../../application/handlers/count-jobs/icount-jobs-handler.js'
import { DismissProposalHandler } from '../../application/handlers/dismiss-proposal/dismiss-proposal-handler.js'
import { IDismissProposalHandler } from '../../application/handlers/dismiss-proposal/idismiss-proposal-handler.js'
import { FindJobByExternalIdHandler } from '../../application/handlers/find-job-by-external-id/find-job-by-external-id-handler.js'
import { IFindJobByExternalIdHandler } from '../../application/handlers/find-job-by-external-id/ifind-job-by-external-id-handler.js'
import { FindJobByInternalIdHandler } from '../../application/handlers/find-job-by-internal-id-handler/find-job-by-internal-id-handler.js'
import { IFindJobByInternalIdHandler } from '../../application/handlers/find-job-by-internal-id-handler/ifind-job-by-internal-id-handler.js'
import { FindJobByRefHandler } from '../../application/handlers/find-job-by-ref/find-job-by-ref-handler.js'
import { IFindJobByRefHandler } from '../../application/handlers/find-job-by-ref/ifind-job-by-ref-handler.js'
import { GetPendingProposalHandler } from '../../application/handlers/get-pending-proposal/get-pending-proposal-handler.js'
import { IGetPendingProposalHandler } from '../../application/handlers/get-pending-proposal/iget-pending-proposal-handler.js'
import { IListJobsHandler } from '../../application/handlers/list-jobs/ilist-jobs-handler.js'
import { ListJobsHandler } from '../../application/handlers/list-jobs/list-jobs-handler.js'
import { IPrepareCreateProposalHandler } from '../../application/handlers/prepare-create-proposal/iprepare-create-proposal-handler.js'
import { PrepareCreateProposalHandler } from '../../application/handlers/prepare-create-proposal/prepare-create-proposal-handler.js'
import { IPrepareEditProposalHandler } from '../../application/handlers/prepare-edit-proposal/iprepare-edit-proposal-handler.js'
import { PrepareEditProposalHandler } from '../../application/handlers/prepare-edit-proposal/prepare-edit-proposal-handler.js'
import { IQueryJobsHandler } from '../../application/handlers/query-jobs/iquery-jobs-handler.js'
import { QueryJobsHandler } from '../../application/handlers/query-jobs/query-jobs-handler.js'
import { IReadJobsHandler } from '../../application/handlers/read-jobs/iread-jobs-handler.js'
import { ReadJobsHandler } from '../../application/handlers/read-jobs/read-jobs-handler.js'
import { IReconcileProposalHandler } from '../../application/handlers/reconcile-proposal/ireconcile-proposal-handler.js'
import { ReconcileProposalHandler } from '../../application/handlers/reconcile-proposal/reconcile-proposal-handler.js'
import { IMessageProcessor } from '../../application/service/message-processor/imessage-processor.js'
import { ProcessMessageService } from '../../application/service/message-processor/process-message-service.js'
import { MessageCleanupService } from '../../application/service/message-cleanup-service/message-cleanup-service.js'
import type { IMessageCleanupService } from '../../application/service/message-cleanup-service/imessage-cleanup-service.js'
import { SqliteMessageCleanupStore } from '../../infrastructure/persistence/sqlite/sqlite-message-cleanup-store.js'
import { SqliteState } from '../../infrastructure/persistence/sqlite/sqlite-state.js'
import { SheetsJobApplicationRepository } from '../../infrastructure/repositories/sheets/sheets-job-application-repository.js'
import { SqliteChangeProposalRepository } from '../../infrastructure/repositories/sqlite/sqlite-change-proposal-repository.js'
import { ICacheService } from '../../infrastructure/services/cache/icache-service.js'
import { MemcachedService } from '../../infrastructure/services/cache/memcached-service.js'
import type { LinkReader } from '../../infrastructure/services/links/link-reader.js'
import { LinksService } from '../../infrastructure/services/links/links-service.js'
import { SafeLinkReader } from '../../infrastructure/services/links/safe-link-reader.js'
import { OpenAIAgent } from '../../infrastructure/services/openai/agents/conversation/conversation-agent.js'
import { WebSearchLinkReader } from '../../infrastructure/services/openai/web-search-link-reader.js'
import { SpreadsheetsService } from '../../infrastructure/services/spreadsheets/spreadsheets-service.js'
import { IWhatsAppService } from '../../infrastructure/services/whatsapp/iwhatsapp-service.js'
import { WhatsAppService } from '../../infrastructure/services/whatsapp/whatsapp-service.js'
import { loadConfiguration } from '../../shared-kernel/config.js'
import {
  ConsoleLogger,
  RandomCodeGenerator,
  SystemClock,
  UuidIds,
} from '../../shared-kernel/system-services.js'

type Configuration = ReturnType<typeof loadConfiguration>

type Contract<T> = abstract new (...args: never[]) => T

class DependencyInjection {
  private readonly _factories = new Map<Contract<unknown>, () => unknown>()

  private readonly _instances = new Map<Contract<unknown>, unknown>()

  private readonly _resolving = new Set<Contract<unknown>>()

  private readonly _disposers: Array<() => void> = []

  private _disposed = false

  constructor(private readonly _configuration: Configuration) {
    this.registerHandlers()
    this._factories.set(
      IMessageProcessor,
      this.createMessageProcessor.bind(this),
    )
    this._factories.set(IWhatsAppService, this.createWhatsAppService.bind(this))
    this._factories.set(ICacheService, this.createCacheService.bind(this))
  }

  getInstance<T>(contract: Contract<T>): T {
    this.ensureActive()

    const factory = this._factories.get(contract)

    if (!factory) {
      throw new Error('Contrato não registrado: ' + contract.name)
    }

    return this.resolve(contract, factory) as T
  }

  dispose(): void {
    if (this._disposed) {
      return
    }

    this._disposed = true

    const results = this._disposers
      .reverse()
      .map((close) => this.closeResource(close))

    this._disposers.length = 0
    this._instances.clear()

    if (results.includes(false)) {
      throw new Error('Falha ao encerrar recursos de persistência.')
    }
  }

  private closeResource(close: () => void): boolean {
    try {
      close()

      return true
    } catch {
      return false
    }
  }

  private ensureActive(): void {
    if (this._disposed) {
      throw new Error('O container de dependências foi encerrado.')
    }
  }

  private resolve<T>(contract: Contract<T>, factory: () => unknown): unknown {
    if (this._instances.has(contract)) {
      return this._instances.get(contract)
    }

    if (this._resolving.has(contract)) {
      throw new Error('Dependência circular: ' + contract.name)
    }

    return this.construct(contract, factory)
  }

  private construct<T>(contract: Contract<T>, factory: () => unknown): unknown {
    this._resolving.add(contract)

    try {
      const instance = factory()

      this._instances.set(contract, instance)

      return instance
    } finally {
      this._resolving.delete(contract)
    }
  }

  private shared<T>(implementation: Contract<T>, factory: () => T): T {
    return this.resolve(implementation, factory) as T
  }

  private get trackingScope(): string {
    return (
      this._configuration.spreadsheetId +
      '/' +
      this._configuration.applicationsSheetName
    )
  }

  private clock(): SystemClock {
    return this.shared(SystemClock, () => new SystemClock())
  }

  private confirmationCodeGenerator(): RandomCodeGenerator {
    return this.shared(RandomCodeGenerator, () => new RandomCodeGenerator())
  }

  private aggregateIdGenerator(): UuidIds {
    return this.shared(UuidIds, () => new UuidIds())
  }

  private spreadsheetsService(): SpreadsheetsService {
    return this.shared(SpreadsheetsService, () => new SpreadsheetsService())
  }

  private applicationRepository(): SheetsJobApplicationRepository {
    return this.shared(
      SheetsJobApplicationRepository,
      () =>
        new SheetsJobApplicationRepository(
          this.spreadsheetsService(),
          this._configuration.applicationsSheetName,
        ),
    )
  }

  private messageHistory(): SqliteState {
    return this.shared(SqliteState, () => {
      const history = new SqliteState(this._configuration.databasePath)

      this._disposers.push(() => history.close())

      return history
    })
  }

  private changeProposalRepository(): SqliteChangeProposalRepository {
    return this.shared(SqliteChangeProposalRepository, () => {
      const repository = new SqliteChangeProposalRepository(
        this._configuration.databasePath,
      )

      this._disposers.push(() => repository.close())

      return repository
    })
  }

  private messageCleanup(): IMessageCleanupService {
    return this.shared(MessageCleanupService, () => {
      const store = new SqliteMessageCleanupStore(
        this._configuration.databasePath,
      )

      this._disposers.push(() => store.close())

      return new MessageCleanupService(
        store,
        this.clock(),
        this.aggregateIdGenerator(),
        new ConsoleLogger(),
      )
    })
  }

  private linkReader(): LinkReader {
    return this.shared(LinksService, () => {
      const direct = new SafeLinkReader()

      return new LinksService(direct, this.searchReader(), this.clock())
    })
  }

  private searchReader(): LinkReader | undefined {
    if (!this._configuration.linkWebSearchEnabled) {
      return undefined
    }

    return new WebSearchLinkReader(
      this._configuration.apiKey,
      this._configuration.model,
      this.clock(),
      (metrics) => console.info(JSON.stringify(metrics)),
    )
  }

  private conversationAgent(): IConversationAgent {
    return this.shared(
      OpenAIAgent,
      () =>
        new OpenAIAgent(
          this._configuration.apiKey,
          this._configuration.model,
          this.toolExecutor(),
        ),
    )
  }

  private jobCommands(): JobCommands {
    return this.shared(
      JobCommands,
      () =>
        new JobCommands(
          this.getInstance(IFindJobByInternalIdHandler),
          this.getInstance(IFindJobByExternalIdHandler),
          this.getInstance(IListJobsHandler),
          this.getInstance(ICountJobsHandler),
          this.getInstance(IPrepareEditProposalHandler),
        ),
    )
  }

  private toolExecutor(): IToolExecutor {
    return this.shared(
      ToolExecutor,
      () =>
        new ToolExecutor(
          this.getInstance(IPrepareCreateProposalHandler),
          this.getInstance(IPrepareEditProposalHandler),
          this.getInstance(IQueryJobsHandler),
          this.linkReader(),
        ),
    )
  }

  private createWhatsAppService(): IWhatsAppService {
    return new WhatsAppService({
      authDirectory: this._configuration.authDirectory,
      authorizedPhones: this._configuration.authorizedPhones,
      mode: this._configuration.whatsappMode,
      groupJid: this._configuration.whatsappGroupId,
      receive: (message) =>
        this.getInstance(IMessageProcessor).enqueue(message),
      report: (event) => console.info(event),
    })
  }

  private createCacheService(): ICacheService {
    const cache = new MemcachedService(
      this._configuration.memcachedHost,
      this._configuration.memcachedPort,
      this._configuration.memcachedTimeoutMs,
    )

    this._disposers.push(() => cache.close())
    return cache
  }

  private createMessageProcessor(): IMessageProcessor {
    return new ProcessMessageService(
      this.messageHistory(),
      this.messageHistory(),
      this.getInstance(IConversationHandler),
      new TextPresenter(),
      this.getInstance(IWhatsAppService),
      new ConsoleLogger(),
      this.messageCleanup(),
    )
  }

  private registerHandlers(): void {
    this._factories.set(
      ICancelProposalHandler,
      this.createCancelProposalHandler.bind(this),
    )
    this._factories.set(
      IConfirmProposalHandler,
      this.createConfirmProposalHandler.bind(this),
    )
    this._factories.set(
      IConversationHandler,
      this.createConversationHandler.bind(this),
    )
    this._factories.set(
      ICountJobsHandler,
      this.createCountJobsHandler.bind(this),
    )
    this._factories.set(
      IDismissProposalHandler,
      this.createDismissProposalHandler.bind(this),
    )
    this._factories.set(
      IFindJobByExternalIdHandler,
      this.createFindJobByExternalIdHandler.bind(this),
    )
    this._factories.set(
      IFindJobByInternalIdHandler,
      this.createFindJobByInternalIdHandler.bind(this),
    )
    this._factories.set(
      IFindJobByRefHandler,
      this.createFindJobByRefHandler.bind(this),
    )
    this._factories.set(
      IGetPendingProposalHandler,
      this.createGetPendingProposalHandler.bind(this),
    )
    this._factories.set(IListJobsHandler, this.createListJobsHandler.bind(this))
    this._factories.set(
      IPrepareCreateProposalHandler,
      this.createPrepareCreateProposalHandler.bind(this),
    )
    this._factories.set(
      IPrepareEditProposalHandler,
      this.createPrepareEditProposalHandler.bind(this),
    )
    this._factories.set(
      IQueryJobsHandler,
      this.createQueryJobsHandler.bind(this),
    )
    this._factories.set(IReadJobsHandler, this.createReadJobsHandler.bind(this))
    this._factories.set(
      IReconcileProposalHandler,
      this.createReconcileProposalHandler.bind(this),
    )
  }

  private createCancelProposalHandler(): ICancelProposalHandler {
    return new CancelProposalHandler(
      this.changeProposalRepository(),
      this.getInstance(IReconcileProposalHandler),
    )
  }

  private createConfirmProposalHandler(): IConfirmProposalHandler {
    return new ConfirmProposalHandler(
      this.applicationRepository(),
      this.changeProposalRepository(),
      this.clock(),
      this.trackingScope,
      this.getInstance(IReconcileProposalHandler),
    )
  }

  private createConversationHandler(): IConversationHandler {
    return new ConversationHandler(
      this.jobCommands(),
      this.getInstance(IConfirmProposalHandler),
      this.getInstance(IReconcileProposalHandler),
      this.getInstance(ICancelProposalHandler),
      this.getInstance(IDismissProposalHandler),
      this.getInstance(IGetPendingProposalHandler),
      this.conversationAgent(),
      this.messageHistory(),
    )
  }

  private createCountJobsHandler(): ICountJobsHandler {
    return new CountJobsHandler(this.getInstance(IListJobsHandler))
  }

  private createDismissProposalHandler(): IDismissProposalHandler {
    return new DismissProposalHandler(this.changeProposalRepository())
  }

  private createFindJobByExternalIdHandler(): IFindJobByExternalIdHandler {
    return new FindJobByExternalIdHandler(this.getInstance(IReadJobsHandler))
  }

  private createFindJobByInternalIdHandler(): IFindJobByInternalIdHandler {
    return new FindJobByInternalIdHandler(this.getInstance(IReadJobsHandler))
  }

  private createFindJobByRefHandler(): IFindJobByRefHandler {
    return new FindJobByRefHandler(this.getInstance(IReadJobsHandler))
  }

  private createGetPendingProposalHandler(): IGetPendingProposalHandler {
    return new GetPendingProposalHandler(
      this.changeProposalRepository(),
      this.clock(),
    )
  }

  private createListJobsHandler(): IListJobsHandler {
    return new ListJobsHandler(this.getInstance(IReadJobsHandler))
  }

  private createPrepareCreateProposalHandler(): IPrepareCreateProposalHandler {
    return new PrepareCreateProposalHandler(
      this.applicationRepository(),
      this.changeProposalRepository(),
      this.clock(),
      this.confirmationCodeGenerator(),
      this.aggregateIdGenerator(),
      this.trackingScope,
      this.getInstance(IReadJobsHandler),
    )
  }

  private createPrepareEditProposalHandler(): IPrepareEditProposalHandler {
    return new PrepareEditProposalHandler(
      this.applicationRepository(),
      this.changeProposalRepository(),
      this.clock(),
      this.confirmationCodeGenerator(),
      this.aggregateIdGenerator(),
      this.trackingScope,
      this.getInstance(IReadJobsHandler),
      this.getInstance(IFindJobByRefHandler),
    )
  }

  private createQueryJobsHandler(): IQueryJobsHandler {
    return new QueryJobsHandler(this.getInstance(IReadJobsHandler))
  }

  private createReadJobsHandler(): IReadJobsHandler {
    return new ReadJobsHandler(this.applicationRepository(), this.trackingScope)
  }

  private createReconcileProposalHandler(): IReconcileProposalHandler {
    return new ReconcileProposalHandler(
      this.applicationRepository(),
      this.changeProposalRepository(),
      this.trackingScope,
    )
  }
}

export { DependencyInjection }
