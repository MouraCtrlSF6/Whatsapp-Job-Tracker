import { TurnRole } from '../../../application/enums/turn-role.js'

import { DatabaseSync } from 'node:sqlite'

import { mkdirSync } from 'node:fs'

import { dirname } from 'node:path'

import type { ProcessedMessageDto } from '../../../application/dtos/processed-message-dto.js'
import type { TurnDto } from '../../../application/dtos/turn-dto.js'

import type { HistoryStore } from './history-store.js'
import type { MessageLedger } from './message-ledger.js'

class SqliteState implements HistoryStore, MessageLedger {
  private readonly _database: DatabaseSync

  constructor(path: string) {
    if (path !== ':memory:') {
      mkdirSync(dirname(path), { recursive: true })
    }

    this._database = new DatabaseSync(path)
    this.initializeSchema()
    this.removeCompletedMessages()
  }

  claim(id: string): ReturnType<MessageLedger['claim']> {
    const inserted = this._database
      .prepare(
        "INSERT OR IGNORE INTO messages(id, state, created_at) VALUES (?, 'processing', ?)",
      )
      .run(id, Date.now())

    if (Number(inserted.changes) === 1) {
      return { fresh: true }
    }

    const previous = this._database
      .prepare('SELECT state, reply FROM messages WHERE id = ?')
      .get(id) as unknown as ProcessedMessageDto

    return {
      fresh: false,
      previous,
    }
  }

  complete(id: string, reply: string): void {
    this._database
      .prepare("UPDATE messages SET state = 'done', reply = ? WHERE id = ?")
      .run(reply, id)
  }

  history(): TurnDto[] {
    return this._database
      .prepare(
        'SELECT role, content FROM (SELECT * FROM history ORDER BY id DESC LIMIT 20) ORDER BY id',
      )
      .all() as unknown as TurnDto[]
  }

  remember(user: string, assistant: string): void {
    this._database.exec('BEGIN IMMEDIATE')

    try {
      const insert = this._database.prepare(
        'INSERT INTO history(role, content) VALUES (?, ?)',
      )

      insert.run(TurnRole.User, user.slice(0, 8000))
      insert.run(TurnRole.Assistant, assistant.slice(0, 12000))
      this._database.exec(
        'DELETE FROM history WHERE id NOT IN (SELECT id FROM history ORDER BY id DESC LIMIT 20)',
      )
      this._database.exec('COMMIT')
    } catch (error) {
      this._database.exec('ROLLBACK')

      throw error
    }
  }

  private initializeSchema(): void {
    this._database.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, state TEXT NOT NULL, reply TEXT, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY, role TEXT NOT NULL, content TEXT NOT NULL);
      PRAGMA user_version = 1;
    `)
  }

  private removeCompletedMessages(): void {
    this._database
      .prepare("DELETE FROM messages WHERE created_at < ? AND state = 'done'")
      .run(Date.now() - 30 * 86400000)
  }

  close(): void {
    this._database.close()
  }
}

export { SqliteState }
