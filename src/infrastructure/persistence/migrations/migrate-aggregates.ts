import type { LegacyJobReader } from './legacy-sheet-mapper.js'
import { BusinessError } from '../../../domain/errors.js'
import { JobApplicationFactory } from '../../../domain/job-applications/factories/job-application-factory.js'
import type { IJobApplicationRepository } from '../../../domain/job-applications/repositories/ijob-application-repository.js'
import type { IChangeProposalRepository } from '../../../domain/change-proposals/repositories/ichange-proposal-repository.js'
import {
  buildMigration,
  migrationFingerprint,
  type MigrationJournal,
  type MigrationPlan,
} from './migration-plan.js'

interface MigrationDestination {
  validate(plan: MigrationPlan): Promise<void>
  initialize(): Promise<void>
}

class MigrateAggregates {
  constructor(
    private readonly _legacySource: LegacyJobReader,
    private readonly _applicationRepository: IJobApplicationRepository,
    private readonly _changeProposalRepository: IChangeProposalRepository,
    private readonly _migrationJournal: MigrationJournal,
    private readonly _migrationDestination: MigrationDestination,
    private readonly _trackingScope: string,
    private readonly _destinationTitle: string,
    private readonly _spreadsheetId: string,
  ) {}

  async preview(): Promise<MigrationPlan> {
    this.ensureNoPending()

    const source = await this._legacySource.read()

    const origins = [source.opportunitiesTitle, source.applicationsTitle]

    if (origins.includes(this._destinationTitle)) {
      throw new BusinessError(
        'A aba de origem deve ser diferente da aba de destino.',
      )
    }

    this._migrationJournal.ensureNoLegacy(this._spreadsheetId, origins)

    const current = buildMigration(source, this._trackingScope)

    const plan = this._migrationJournal.load(this._trackingScope) ?? current

    if (
      plan.fingerprint !== migrationFingerprint(source) ||
      JSON.stringify(plan) !== JSON.stringify(current)
    ) {
      throw new BusinessError(
        'A origem mudou desde a preparação da migração. Nenhum dado será sobrescrito.',
      )
    }

    await this._migrationDestination.validate(plan)

    return plan
  }

  async execute(): Promise<MigrationPlan> {
    const plan = await this.preview()

    // Persist the mapping before the first external write, including tab creation.
    this._migrationJournal.save(plan)
    await this._migrationDestination.initialize()

    for (const entry of plan.entries) {
      await this.saveMissing(entry.application)
    }

    await this.verifyComplete(plan)
    this._migrationJournal.complete(plan.scope)

    return plan
  }

  private async saveMissing(
    expected: MigrationPlan['entries'][number]['application'],
  ): Promise<void> {
    const current = await this._applicationRepository.findById(expected.id)

    if (current) {
      if (JSON.stringify(current.snapshot) !== JSON.stringify(expected)) {
        throw new BusinessError('O destino mudou durante a migração.')
      }

      return
    }

    await this._applicationRepository.save(
      JobApplicationFactory.rehydrate(expected),
    )
  }

  private ensureNoPending(): void {
    if (this._changeProposalRepository.pending()) {
      throw new BusinessError('Resolva a proposta pendente antes de migrar.')
    }
  }

  private async verifyComplete(plan: MigrationPlan): Promise<void> {
    await this._migrationDestination.validate(plan)

    const applications = await this._applicationRepository.list()

    if (applications.length !== plan.entries.length) {
      throw new BusinessError(
        'Migração incompleta. Confira os dados antes de retomar.',
      )
    }

    for (const entry of plan.entries) {
      const current = applications.find(
        (value) => value.id === entry.application.id,
      )

      if (
        JSON.stringify(current?.snapshot) !== JSON.stringify(entry.application)
      ) {
        throw new BusinessError('Migração não verificada integralmente.')
      }
    }
  }
}

export { MigrateAggregates }

export type { MigrationDestination }
