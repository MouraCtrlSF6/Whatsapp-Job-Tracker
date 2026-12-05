import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import {
  RegistrationStore,
  type RegistrationFlow,
  type RegistrationDelivery,
} from '../../../application/contracts/registration-store.js'
import type { SentMessageKey } from '../../../application/dtos/registration-metadata.js'

class SqliteRegistrationStore extends RegistrationStore {
  private readonly _database: DatabaseSync

  constructor(path: string) {
    super()

    if (path !== ':memory:') {
      mkdirSync(dirname(path), { recursive: true })
    }

    this._database = new DatabaseSync(path)
    this._database.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS registration_flows (
        id TEXT PRIMARY KEY, proposal_id TEXT, expires_at INTEGER NOT NULL,
        active INTEGER NOT NULL DEFAULT 0
      );
      CREATE UNIQUE INDEX IF NOT EXISTS registration_active
        ON registration_flows(active) WHERE active = 1;
      CREATE TABLE IF NOT EXISTS registration_deliveries (
        id TEXT PRIMARY KEY, flow_id TEXT NOT NULL, final INTEGER NOT NULL,
        attempted INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS registration_messages (
        destination TEXT NOT NULL, message_id TEXT NOT NULL, flow_id TEXT NOT NULL,
        message_key TEXT NOT NULL, protected INTEGER NOT NULL,
        PRIMARY KEY(destination, message_id)
      );
    `)
  }

  active(): RegistrationFlow | undefined {
    const row = this._database
      .prepare(
        'SELECT id, proposal_id AS proposalId, expires_at AS expiresAt FROM registration_flows WHERE active = 1',
      )
      .get() as unknown as RegistrationFlow | undefined

    return row
  }

  activate(flow: RegistrationFlow): void {
    this.transaction(() => {
      this.abandon()
      this._database
        .prepare(
          `
        INSERT INTO registration_flows(id, proposal_id, expires_at, active)
        VALUES (?, ?, ?, 1)
        ON CONFLICT(id) DO UPDATE SET proposal_id = excluded.proposal_id,
          expires_at = excluded.expires_at, active = 1
      `,
        )
        .run(
          flow.id,
          flow.proposalId ?? null,
          flow.expiresAt
        )
    })
  }

  abandon(): void {
    this._database.exec(
      'UPDATE registration_flows SET active = 0 WHERE active = 1',
    )
  }

  prepareDelivery(id: string, delivery: RegistrationDelivery): void {
    this._database
      .prepare(
        'INSERT OR IGNORE INTO registration_deliveries(id, flow_id, final) VALUES (?, ?, ?)',
      )
      .run(
        id,
        delivery.flowId,
        Number(delivery.final)
      )
  }

  delivery(id: string): RegistrationDelivery | undefined {
    const row = this._database
      .prepare(
        'SELECT flow_id AS flowId, final FROM registration_deliveries WHERE id = ?',
      )
      .get(id)

    return row
      ? {
        flowId: String(row.flowId),
        final: !!row.final,
      }
      : undefined
  }

  record(id: string, key: SentMessageKey): void {
    const delivery = this.delivery(id)

    if (!delivery || !this.validKey(key)) {
      return
    }

    this._database
      .prepare(
        `
      INSERT INTO registration_messages(destination, message_id, flow_id, message_key, protected)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(destination, message_id) DO UPDATE SET
        protected = MAX(registration_messages.protected, excluded.protected)
    `,
      )
      .run(
        key.remoteJid,
        key.id,
        delivery.flowId,
        JSON.stringify(key),
        Number(delivery.final),
      )
  }

  claimCleanup(id: string): SentMessageKey[] {
    return this.transaction(() => {
      const claimed = this._database
        .prepare(
          'UPDATE registration_deliveries SET attempted = 1 WHERE id = ? AND final = 1 AND attempted = 0 RETURNING flow_id',
        )
        .get(id)

      if (!claimed) {
        return []
      }

      const rows = this._database
        .prepare(
          'SELECT message_key FROM registration_messages WHERE flow_id = ? AND protected = 0',
        )
        .all(claimed.flow_id!)

      return rows.map(
        (row) => JSON.parse(String(row.message_key)) as SentMessageKey,
      )
    })
  }

  close(): void {
    this._database.close()
  }

  private validKey(key: SentMessageKey): boolean {
    return (
      typeof key.id === 'string' &&
      key.id.length > 0 &&
      typeof key.remoteJid === 'string' &&
      key.remoteJid.length > 0 &&
      key.fromMe === true
    )
  }

  private transaction<T>(operation: () => T): T {
    this._database.exec('BEGIN IMMEDIATE')

    try {
      const result = operation()

      this._database.exec('COMMIT')

      return result
    } catch (error) {
      this._database.exec('ROLLBACK')

      throw error
    }
  }
}

export { SqliteRegistrationStore }
