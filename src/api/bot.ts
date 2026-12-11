import { IReadJobsHandler } from '../application/handlers/read-jobs/iread-jobs-handler.js'
import { IMessageProcessor } from '../application/service/message-processor/imessage-processor.js'
import { BusinessError } from '../domain/errors.js'
import { IWhatsAppService } from '../infrastructure/services/whatsapp/iwhatsapp-service.js'
import { loadConfiguration } from '../shared-kernel/config.js'
import { acquireProcessLock } from '../shared-kernel/process-lock.js'
import { DependencyInjection } from './configuration/dependency-injection.js'

class Bot {
  private _dependencyInjection?: DependencyInjection

  private _processor?: IMessageProcessor

  private _whatsapp?: IWhatsAppService

  private _releaseProcessLock?: () => void

  private _stopping = false

  private readonly _handleSignal = () => {
    void this.stop().catch(() => {
      console.error(
        'Falha ao encerrar; verifique a instância antes de reiniciar.',
      )
      process.exitCode = 1
    })
  }

  async start(): Promise<void> {
    this.ensureCanStart()

    const configuration = loadConfiguration()

    this._releaseProcessLock = acquireProcessLock(configuration.databasePath)

    try {
      this._dependencyInjection = new DependencyInjection(configuration)
      await this.startRuntime()
    } catch (error) {
      this.releaseResources()

      if (error instanceof BusinessError) {
        throw error
      }

      throw new Error(
        'Falha ao iniciar. Confira credenciais, acesso ao Sheets, cabeçalhos e configuração.',
        { cause: error },
      )
    }
  }

  async stop(): Promise<void> {
    if (this._stopping) {
      return
    }

    this._stopping = true
    console.info('Finalizando os pedidos em andamento.')
    await this._whatsapp?.pause()
    await this._processor?.drain()

    try {
      await this._whatsapp?.stop()
    } finally {
      this.releaseResources()
    }
  }

  private ensureCanStart(): void {
    if (this._dependencyInjection || this._stopping) {
      throw new Error('Esta instância do bot já foi iniciada ou encerrada.')
    }
  }

  private async startRuntime(): Promise<void> {
    const dependencyInjection = this._dependencyInjection!

    await dependencyInjection.getInstance(IReadJobsHandler).handle()
    this._processor = dependencyInjection.getInstance(IMessageProcessor)
    this._whatsapp = dependencyInjection.getInstance(IWhatsAppService)
    this.registerShutdown()
    await this.startWhatsApp()
    console.info('Bot iniciado. Use apenas uma instância por banco e sessão.')
  }

  private async startWhatsApp(): Promise<void> {
    try {
      await this._whatsapp!.start()
    } catch (error) {
      await this._whatsapp!.stop()

      throw error
    }
  }

  private registerShutdown(): void {
    process.once('SIGINT', this._handleSignal)
    process.once('SIGTERM', this._handleSignal)
  }

  private releaseResources(): void {
    process.removeListener('SIGINT', this._handleSignal)
    process.removeListener('SIGTERM', this._handleSignal)

    const releaseProcessLock = this._releaseProcessLock

    this._releaseProcessLock = undefined

    try {
      this._dependencyInjection?.dispose()
    } finally {
      releaseProcessLock?.()
    }
  }
}

export { Bot }
