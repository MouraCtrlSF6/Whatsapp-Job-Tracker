import { TurnRole } from '../../application/enums.js'

import { DatabaseSync } from 'node:sqlite'

import { mkdirSync } from 'node:fs'

import { dirname } from 'node:path'

import type {
  ProcessedMessage,
  Proposal,
  Turn,
} from '../../application/models.js'

import type {
  HistoryStore,
  MessageLedger,
  ProposalStore,
} from '../../application/ports.js'

class SqliteState implements HistoryStore, MessageLedger, ProposalStore {
  private database: DatabaseSync

  constructor(path: string) {
    if (path !== ':memory:') {
      mkdirSync(dirname(path), { recursive: true })
    }

    this.database = new DatabaseSync(path)
    this.database.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, state TEXT NOT NULL, reply TEXT, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY, role TEXT NOT NULL, content TEXT NOT NULL);
      PRAGMA user_version = 1;
    `)
    this.database
      .prepare("DELETE FROM messages WHERE created_at < ? AND state = 'done'")
      .run(Date.now() - 30 * 86400000)
  }

  pending(): Proposal | undefined {
    const row = this.database
      .prepare("SELECT value FROM settings WHERE key = 'pending'")
      .get() as
      | {
        value: string
      }
      | undefined

    return row ? (JSON.parse(row.value) as Proposal) : undefined
  }

  save(proposal: Proposal): void {
    this.database
      .prepare(
        "INSERT INTO settings(key, value) VALUES ('pending', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      )
      .run(JSON.stringify(proposal))
  }

  clear(): void {
    this.database.prepare("DELETE FROM settings WHERE key = 'pending'").run()
  }

  claim(id: string): ReturnType<MessageLedger['claim']> {
    const inserted = this.database
      .prepare(
        "INSERT OR IGNORE INTO messages(id, state, created_at) VALUES (?, 'processing', ?)",
      )
      .run(id, Date.now())

    if (Number(inserted.changes) === 1) {
      return { fresh: true }
    }

    const previous = this.database
      .prepare('SELECT state, reply FROM messages WHERE id = ?')
      .get(id) as unknown as ProcessedMessage

    return {
      fresh: false,
      previous,
    }
  }

  complete(id: string, reply: string): void {
    this.database
      .prepare("UPDATE messages SET state = 'done', reply = ? WHERE id = ?")
      .run(reply, id)
  }

  history(): Turn[] {
    return this.database
      .prepare(
        'SELECT role, content FROM (SELECT * FROM history ORDER BY id DESC LIMIT 20) ORDER BY id',
      )
      .all() as unknown as Turn[]
  }

  remember(user: string, assistant: string): void {
    this.database.exec('BEGIN IMMEDIATE')

    try {
      const insert = this.database.prepare(
        'INSERT INTO history(role, content) VALUES (?, ?)',
      )

      insert.run(TurnRole.User, user.slice(0, 8000))
      insert.run(TurnRole.Assistant, assistant.slice(0, 12000))
      this.database.exec(
        'DELETE FROM history WHERE id NOT IN (SELECT id FROM history ORDER BY id DESC LIMIT 20)',
      )
      this.database.exec('COMMIT')
    } catch (error) {
      this.database.exec('ROLLBACK')

      throw error
    }
  }

  close(): void {
    this.database.close()
  }
}

export { SqliteState }
