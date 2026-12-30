import { hasWalletSchema, recordsHaveOwner } from '../recordOwners'
/*
 * Vendored from bsv-blockchain/bsv-wallet (Apache-2.0),
 * packages/expo-wallet-toolbox/core/storage/StorageExpoSQLite.ts at 02abb71de (master, 2026-11-21).
 * See ./README.md for what was left out and why.
 */
import * as SQLite from 'expo-sqlite'
import type { SQLiteDatabase } from 'expo-sqlite'
import { createTables } from './schema/createTables'
import {
  PROVEN_HEIGHTS_SQL,
  PROVEN_HEIGHT_SQL,
  buildFindSql,
  columnsExcluding,
  rangeReadSql,
  spendingReferencesSql,
  splitOutpoint
} from './methods/findSql'
import { scrubHistoryJson } from './methods/historyNotes'
import { BYTE_COLUMNS, bytesForColumn, sqlBindValue } from './sqlUpdateValue'
import { storageErrorFromSqlite } from './errors'
import { devLog } from './log'
import { StorageProvider } from '@bsv/wallet-toolbox-mobile'
import type {
  AdminStatsResult,
  StorageProviderOptions,
  TableCertificate,
  TableCertificateField,
  TableCertificateX,
  TableCommission,
  TableMonitorEvent,
  TableOutput,
  TableOutputBasket,
  TableOutputTag,
  TableOutputTagMap,
  TableProvenTx,
  TableProvenTxReq,
  TableSettings,
  TableSyncState,
  TableTransaction,
  TableTxLabel,
  TableTxLabelMap,
  TableUser
} from '@bsv/wallet-toolbox-mobile'
import type { ListActionsResult, ListOutputsResult, Validation } from '@bsv/sdk'
import { listActionsSql } from './methods/listActionsSql'
import { listOutputsSql } from './methods/listOutputsSql'
import { findUnprovenTxidsWithoutReq } from './methods/unprovenWithoutReqSql'
import {
  REVIEW_FAILED_TXS_SQL,
  REVIEW_INVALID_REQ_TXS_SQL,
  REVIEW_OUTPUTS_SQL,
  REVIEW_REQ_STATUSES_SQL,
  collectFailedTransactionIds,
  failInvalidReqTxs,
  outputReviewAction,
  type ReviewFailedTx,
  type ReviewOutput
} from './methods/reviewStatusSql'
import type {
  AuthId,
  FindCertificateFieldsArgs,
  FindCertificatesArgs,
  FindCommissionsArgs,
  FindMonitorEventsArgs,
  FindOutputBasketsArgs,
  FindOutputsArgs,
  FindOutputTagsArgs,
  FindOutputTagMapsArgs,
  FindProvenTxReqsArgs,
  FindProvenTxsArgs,
  FindSyncStatesArgs,
  FindTransactionsArgs,
  FindTxLabelsArgs,
  FindTxLabelMapsArgs,
  FindUsersArgs,
  FindForUserSincePagedArgs,
  ProcessSyncChunkResult,
  ProvenOrRawTx,
  PurgeParams,
  PurgeResults,
  RequestSyncChunkArgs,
  SyncChunk,
  TrxToken
} from './toolboxTypes'

export interface StorageExpoSQLiteOptions extends StorageProviderOptions {
  databaseName?: string
  identityKey?: string
  /**
   * Assert: the SQLCipher key (32 bytes, hex), applied as the first statement on every
   * connection, the transaction connections included. Absent: a plain database.
   */
  encryptionKeyHex?: string
}

/** Per-connection wait before a lock contention becomes "database is locked". */
export const BUSY_TIMEOUT_MS = 5000

/**
 * The lowest SQLITE_MAX_VARIABLE_NUMBER a shipped SQLite still enforces. Any
 * IN (...) list built from caller data is split at this size so a large page
 * can never turn into "too many SQL variables".
 */
const SQLITE_MAX_BOUND_VARIABLES = 999

/**
 * The token `transaction()` hands its scope. Carrying the connection on the
 * token is what lets `getDB(trx)` route a statement to the transaction without
 * touching `this.db`.
 */
interface SqliteTrxToken {
  _inTrx: true
  db: SQLiteDatabase
}

/**
 * SQLite storage provider for BSV wallet using expo-sqlite.
 * Extends StorageProvider to inherit business logic (createAction, internalizeAction, etc.)
 * while implementing only the abstract CRUD methods.
 */
export class StorageExpoSQLite extends StorageProvider {
  dbName: string
  db?: SQLiteDatabase
  private readonly keyStatement: string | null

  constructor(options: StorageExpoSQLiteOptions) {
    super(options)
    const keySuffix = (options.identityKey || 'default').slice(-8)
    this.dbName = options.databaseName || `wallet-${keySuffix}-${this.chain}net.db`
    const k = options.encryptionKeyHex
    if (k !== undefined && !/^[0-9a-f]{64}$/.test(k)) throw new Error('encryptionKeyHex must be 32 bytes of lowercase hex')
    this.keyStatement = k === undefined ? null : `PRAGMA key = "x'${k}'"`
  }

  // ============================================================================
  // Infrastructure methods
  // ============================================================================

  async migrate(storageName: string, storageIdentityKey: string, verifyOwner = true, requireRegistered = false): Promise<string> {
    this.db = await this.openDatabase()
    if (this.keyStatement !== null) {
      // SQLCipher: the key before anything else. A build without SQLCipher ignores the key and
      // would write the wallet in the clear (unreadable once a SQLCipher build opens it), so
      // refuse. Then one read, so a wrong key fails here.
      await this.db.execAsync(this.keyStatement)
      if ((await this.db.getFirstAsync('PRAGMA cipher_version')) === null) {
        throw new Error('This build has no SQLCipher; refusing to open the wallet database unencrypted.')
      }
      await this.db.getFirstAsync('SELECT count(*) AS n FROM sqlite_master')
    }
    // Validate before WAL mode, CREATE TABLE or any other schema changes.
    // The only database allowed to have no settings is a pristine file.
    if (verifyOwner) {
      const tables = await this.db.getAllAsync<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT GLOB 'sqlite_*'"
      )
      if (tables.length || requireRegistered) {
        const names = new Set(tables.map(t => t.name))
        const owners = names.has('settings') ? await this.db.getAllAsync<{ storageIdentityKey: string; chain: string }>(
          'SELECT storageIdentityKey, chain FROM settings LIMIT 2'
        ) : []
        if (owners.length !== 1 || owners[0]?.storageIdentityKey !== storageIdentityKey || owners[0]?.chain !== this.chain ||
            !hasWalletSchema(names) || await this.db.getFirstAsync('PRAGMA foreign_key_check') ||
            !await recordsHaveOwner(this.db) ||
            await this.db.getFirstAsync('SELECT 1 FROM users LIMIT 1 OFFSET 1') ||
            await this.db.getFirstAsync('SELECT 1 FROM users WHERE identityKey IS NOT ? LIMIT 1', [storageIdentityKey])) throw new Error('The saved database belongs to another wallet or network.')
        // An empty, initialized schema may be opened before its first
        // provider registration. Never invent an owner for existing records.
        if (!await this.db.getFirstAsync('SELECT 1 FROM users LIMIT 1')) {
          if (requireRegistered) throw new Error('The saved wallet owner is missing.')
          for (const name of names) {
            if (name === 'settings' || name === 'users') continue
            if (await this.db.getFirstAsync('SELECT 1 FROM "' + name.replaceAll('"', '""') + '" LIMIT 1')) {
              throw new Error('The saved wallet records have no owner.')
            }
          }
        }
      }
    }
    // Two connections share this file whenever a transaction is open (see
    // `transaction()`), and expo-sqlite sets no busy handler, so without these
    // any overlap fails instantly with "database is locked". WAL lets readers
    // proceed while the transaction connection writes; the busy timeout turns a
    // writer-writer overlap into a short wait. WAL persists in the file, the
    // timeout is per connection.
    await this.db.execAsync(`PRAGMA journal_mode = WAL`)
    await this.db.execAsync(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`)
    await createTables(this.db)

    // Check/insert settings
    const existing = (await this.db.getFirstAsync('SELECT * FROM settings WHERE storageIdentityKey = ?', [
      storageIdentityKey
    ])) as any
    if (!existing) {
      const now = new Date().toISOString()
      await this.db.runAsync(
        `INSERT INTO settings (storageIdentityKey, storageName, chain, dbtype, maxOutputScript, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [storageIdentityKey, storageName, this.chain, 'SQLite', 1024, now, now]
      )
    }

    this._settings = await this.readSettings()
    this.whenLastAccess = new Date()
    return '1'
  }

  /** Seam for tests, which inject a fake connection instead of a native one. */
  protected async openDatabase(): Promise<SQLiteDatabase> {
    return await SQLite.openDatabaseAsync(this.dbName)
  }

  async readSettings(trx?: TrxToken): Promise<TableSettings> {
    const db = this.getDB(trx)
    const row = (await db.getFirstAsync('SELECT * FROM settings LIMIT 1')) as any
    if (!row) throw new Error('Settings not found. Call migrate() first.')
    return this.validateEntity({ ...row })
  }

  async destroy(): Promise<void> {
    if (this.db) {
      await this.db.closeAsync()
    }
    this.db = undefined
    this._settings = undefined
  }

  // ============================================================================
  // Key-value store (for app-level state like SSE lastEventId)
  // ============================================================================

  async hasDidActions(): Promise<boolean> {
    return !!await this.getDB().getFirstAsync(
      `SELECT 1 FROM transactions WHERE description LIKE 'Create did:bsv identifier%'
       OR description LIKE 'Publish did:bsv document%' LIMIT 1`
    )
  }

  // A missing progress record cannot turn positive wallet history into
  // a blank wallet. Only a single complete pair can be reconstructed.
  async didHistory() {
    const rows = await this.getDB().getAllAsync<{ description: string; status: string; txid: string | null }>(
      `SELECT description, status, txid FROM transactions WHERE status <> 'failed' AND
       (description LIKE 'Create did:bsv identifier%' OR description LIKE 'Publish did:bsv document%') LIMIT 3`
    )
    if (!rows.length) return null
    const issuance = rows.find(row => row.description.startsWith('Create did:bsv identifier'))
    const document = rows.find(row => row.description.startsWith('Publish did:bsv document'))
    if (rows.length === 2 && issuance?.txid && document?.txid &&
        rows.every(row => ['unproven', 'completed'].includes(row.status))) {
      const first = await this.getRawTxOfKnownValidTransaction(issuance.txid)
      const second = await this.getRawTxOfKnownValidTransaction(document.txid)
      if (first && second) return { issuanceTxid: issuance.txid, documentTxid: document.txid, first, second }
    }
    throw Object.assign(new Error('Unresolved digital ID activity'), { name: 'DidHistoryPending' })
  }

  async didAction(field: 'description' | 'reference', value: string) {
    const rows = await this.getDB().getAllAsync<{ txid: string | null; status: string }>(
      `SELECT txid, status FROM transactions WHERE ${field} = ? AND status <> 'failed' LIMIT 2`, [value]
    )
    if (!rows.length) return null
    if (rows.length === 1 && rows[0]?.txid && ['nosend', 'sending', 'unproven', 'completed'].includes(rows[0].status) &&
        /^[0-9a-f]{64}$/.test(rows[0].txid)) return rows[0].txid
    throw Object.assign(new Error('Unresolved wallet action'), { name: 'DidHistoryPending' })
  }

  async recoverDocument(field: 'description' | 'reference', value: string) {
    const rows = await this.getDB().getAllAsync<{ reference: string; status: string; description: string; txid: string | null }>(
      `SELECT reference, status, description, txid FROM transactions WHERE ${field} = ? AND status <> 'failed' LIMIT 2`, [value]
    )
    if (!rows.length) return null
    const row = rows[0]
    const pending = new Error('Unresolved wallet document')
    pending.name = 'DidHistoryPending'
    if (rows.length !== 1 || !row?.reference || !row.description?.startsWith('Publish did:bsv document')) throw pending
    if (row.status === 'unsigned' && !row.txid) return { status: 'unsigned' as const, reference: row.reference }
    const txid = await this.didAction('reference', row.reference)
    if (!txid) throw pending
    const rawTx = await this.getRawTxOfKnownValidTransaction(txid)
    if (!rawTx) throw pending
    return { status: 'signed' as const, txid, rawTx: Array.from(rawTx) }
  }

  async getKeyValue(key: string, trx?: TrxToken): Promise<string | undefined> {
    const db = this.getDB(trx)
    const row = (await db.getFirstAsync('SELECT value FROM key_value_store WHERE key = ?', [key])) as {
      value: string
    } | null
    if (!row && key.startsWith('assert.issuance.v1.') &&
        await db.getFirstAsync('SELECT 1 FROM key_value_store WHERE key = ?', ['guard.' + key])) {
      return '{"pending":true}'
    }
    return row?.value
  }

  async removedCertificates(trx?: TrxToken) {
    const prefix = 'assert.removed.v1.'
    const rows = await this.getDB(trx).getAllAsync<{ serialNumber: string }>(
      `SELECT substr(key, ?) AS serialNumber FROM key_value_store WHERE key GLOB 'assert.removed.v1.*'
       UNION SELECT serialNumber FROM certificates WHERE isDeleted = 1`, [prefix.length + 1]
    )
    return rows.map(row => row.serialNumber)
  }

  async issuanceReceipts(trx?: TrxToken) {
    return this.getDB(trx).getAllAsync<{ key: string; value: string }>(
      `SELECT key, value FROM key_value_store WHERE key GLOB 'assert.issuance.v1.*'
       UNION ALL SELECT substr(g.key, 7), '{"pending":true}' FROM key_value_store g
       WHERE g.key GLOB 'guard.assert.issuance.v1.*' AND NOT EXISTS
       (SELECT 1 FROM key_value_store r WHERE r.key = substr(g.key, 7))`
    )
  }

  async setKeyValue(key: string, value: string, trx?: TrxToken): Promise<void> {
    // Keep an independent reference, never a copy of the request. If the
    // receipt disappears a retry must pause instead of issuing a second card.
    if (key.startsWith('assert.issuance.v1.')) {
      if (!trx) return this.transaction(token => this.setKeyValue(key, value, token))
      await this.setKeyValue('guard.' + key, '1', trx)
    }
    const db = this.getDB(trx)
    await db.runAsync(
      `INSERT INTO key_value_store (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [key, value, new Date().toISOString()]
    )
  }

  /**
   * Every wallet write funnels through here, which makes it the one place the
   * failure classifier needs to live. (bsv-wallet also gates on free disk space
   * here; this copy leaves that out.)
   */
  async transaction<T>(scope: (trx: TrxToken) => Promise<T>, trx?: TrxToken): Promise<T> {
    // If already inside a transaction, reuse it — no nested BEGIN.
    if (trx) return await scope(trx)

    const db = this.getDB()

    // withExclusiveTransactionAsync opens a dedicated connection for the
    // transaction and CLOSES it when the scope ends. That connection must be
    // reachable only through the token: an earlier version swapped `this.db`
    // to it for the scope's duration, so any concurrent caller without a token
    // (a monitor task, a balance refresh, a raw `sqliteDb` user) prepared
    // statements on a connection that was then closed under it — a native
    // SIGSEGV in exsqlite3_reset on Android. Everything without a token now
    // stays on the main connection, and WAL + busy_timeout (see `migrate`)
    // handle the two connections overlapping.
    //
    // Transactions are also serialised here. Two exclusive connections at once
    // would each BEGIN deferred, and in WAL the second one's first write fails
    // with SQLITE_BUSY_SNAPSHOT — which no busy handler can wait out.
    const unlock = await this.acquireTransactionLock()
    let result!: T
    try {
      await db.withExclusiveTransactionAsync(async txn => {
        // Fresh connection: it needs the SQLCipher key (first, before it reads a page) and
        // its own busy timeout.
        if (this.keyStatement !== null) await txn.execAsync(this.keyStatement)
        await txn.execAsync(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`)
        const token: SqliteTrxToken = { _inTrx: true, db: txn as unknown as SQLiteDatabase }
        result = await scope(token as unknown as TrxToken)
      })
    } catch (e) {
      // Rethrow a recognisable storage failure as a typed one so the UI can say
      // something true about it. Anything unrecognised passes through untouched:
      // guessing would turn a schema bug into a "free up space" prompt.
      const classified = storageErrorFromSqlite(e)
      throw classified ?? e
    } finally {
      unlock()
    }
    return result
  }

  /**
   * How long a transaction may wait for the previous one before failing. A
   * wait this long means a scope is stuck (most likely a nested `transaction()`
   * call that forgot to pass its token); failing beats hanging the wallet.
   */
  transactionLockTimeoutMs = 30_000
  private transactionLock: Promise<void> = Promise.resolve()

  private async acquireTransactionLock(): Promise<() => void> {
    let release!: () => void
    const held = new Promise<void>(r => (release = r))
    const previous = this.transactionLock
    this.transactionLock = previous.then(() => held)
    let timer: ReturnType<typeof setTimeout> | undefined
    const timedOut = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`transaction lock wait exceeded ${this.transactionLockTimeoutMs}ms`)),
        this.transactionLockTimeoutMs
      )
    })
    try {
      await Promise.race([previous, timedOut])
    } catch (e) {
      // Give the slot back so the chain is not left waiting on a promise that
      // no scope will ever resolve.
      release()
      throw e
    } finally {
      if (timer) clearTimeout(timer)
    }
    return release
  }

  /**
   * Fold the write-ahead log back into the main file. In WAL mode (see
   * `migrate`) recent commits live in `<name>.db-wal` until a checkpoint, so
   * anything that copies the `.db` file as bytes — the iOS export — must call
   * this first or ship a snapshot missing the newest transactions.
   */
  async checkpointWal(): Promise<void> {
    await this.getDB().execAsync('PRAGMA wal_checkpoint(TRUNCATE)')
  }

  async dropAllData(): Promise<void> {
    throw new Error('dropAllData is not supported: this database contains critical wallet data')
  }

  // ============================================================================
  // Validation helpers (matching StorageIdb patterns)
  // ============================================================================

  verifyReadyForDatabaseAccess(_trx?: TrxToken): string {
    if (!this._settings) {
      throw new Error('Settings not loaded. Call migrate() first.')
    }
    return this._settings.dbtype as string
  }

  /**
   * The connection a statement must run on. Inside a `transaction()` scope
   * that is the token's own connection; everywhere else it is the shared main
   * connection. The token is the ONLY route to the transaction connection —
   * see `transaction()` for why `this.db` is never swapped.
   */
  private getDB(trx?: TrxToken): SQLiteDatabase {
    const bound = (trx as SqliteTrxToken | undefined)?.db
    if (bound) {
      this.whenLastAccess = new Date()
      return bound
    }
    if (!this.db) throw new Error('Database not initialized. Call migrate() first.')
    this.whenLastAccess = new Date()
    return this.db
  }

  validateEntity(entity: any, dateFields?: string[], booleanFields?: string[]): any {
    entity.created_at = this.validateDate(entity.created_at)
    entity.updated_at = this.validateDate(entity.updated_at)
    if (dateFields) {
      for (const df of dateFields) {
        if (entity[df]) entity[df] = this.validateDate(entity[df])
      }
    }
    if (booleanFields) {
      for (const df of booleanFields) {
        if (entity[df] !== undefined) entity[df] = !!entity[df]
      }
    }
    for (const key of Object.keys(entity)) {
      const val = entity[key]
      if (val === null) {
        entity[key] = undefined
      } else if (val instanceof Uint8Array) {
        entity[key] = Array.from(val)
      }
    }
    return entity
  }

  validateEntities(entities: any[], dateFields?: string[], booleanFields?: string[]): any[] {
    for (let i = 0; i < entities.length; i++) {
      entities[i] = this.validateEntity(entities[i], dateFields, booleanFields)
    }
    return entities
  }

  validatePartialForUpdate(update: any, dateFields?: string[], booleanFields?: string[]): any {
    this.verifyReadyForDatabaseAccess()
    const v = { ...update } as any
    if (v.created_at) v.created_at = this.validateEntityDate(v.created_at)
    if (v.updated_at) v.updated_at = this.validateEntityDate(v.updated_at)
    if (!v.created_at) delete v.created_at
    if (!v.updated_at) v.updated_at = this.validateEntityDate(new Date())
    if (dateFields) {
      for (const df of dateFields) {
        if (v[df]) v[df] = this.validateOptionalEntityDate(v[df])
      }
    }
    if (booleanFields) {
      for (const df of booleanFields) {
        if (update[df] !== undefined) v[df] = !!update[df] ? 1 : 0
      }
    }
    for (const key of Object.keys(v)) {
      const val = v[key]
      if (BYTE_COLUMNS.has(key)) {
        v[key] = bytesForColumn(key, val)
      } else if (Array.isArray(val) && (val.length === 0 || Number.isInteger(val[0]))) {
        v[key] = Uint8Array.from(val)
      } else if (val === null) {
        v[key] = undefined
      } else if (typeof val === 'boolean') {
        // SQLite: always convert booleans to 0/1
        v[key] = val ? 1 : 0
      }
    }
    this.isDirty = true
    return v
  }

  async validateEntityForInsert(
    entity: any,
    trx?: TrxToken,
    dateFields?: string[],
    booleanFields?: string[]
  ): Promise<any> {
    this.verifyReadyForDatabaseAccess(trx)
    const v = { ...entity } as any
    v.created_at = this.validateOptionalEntityDate(v.created_at, true)
    v.updated_at = this.validateOptionalEntityDate(v.updated_at, true)
    if (!v.created_at) delete v.created_at
    if (!v.updated_at) delete v.updated_at
    if (dateFields) {
      for (const df of dateFields) {
        if (v[df]) v[df] = this.validateOptionalEntityDate(v[df])
      }
    }
    if (booleanFields) {
      for (const df of booleanFields) {
        if (entity[df] !== undefined) v[df] = !!entity[df] ? 1 : 0
      }
    }
    for (const key of Object.keys(v)) {
      const val = v[key]
      if (BYTE_COLUMNS.has(key)) {
        v[key] = bytesForColumn(key, val)
      } else if (Array.isArray(val) && (val.length === 0 || Number.isInteger(val[0]))) {
        v[key] = Uint8Array.from(val)
      } else if (val === null) {
        v[key] = undefined
      } else if (typeof val === 'boolean') {
        // SQLite: always convert booleans to 0/1
        v[key] = val ? 1 : 0
      }
    }
    this.isDirty = true
    return v
  }

  // ============================================================================
  // Generic SQL helpers
  // ============================================================================

  private buildWhere(partial: Record<string, any>, extras?: string[]): { sql: string; params: any[] } {
    const conditions: string[] = []
    const params: any[] = []
    for (const [key, value] of Object.entries(partial)) {
      if (value !== undefined) {
        conditions.push(`"${key}" = ?`)
        // Convert booleans to 0/1 for SQLite, Dates to strings
        const v =
          typeof value === 'boolean'
            ? value
              ? 1
              : 0
            : value instanceof Date
              ? this.validateDateForWhere(value)
              : value
        params.push(v)
      }
    }
    if (extras) {
      for (const e of extras) conditions.push(e)
    }
    const sql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
    return { sql, params }
  }

  /**
   * @param columns explicit projection. Omit for `SELECT *`. Passing the
   * non-blob columns is what makes `noRawTx`/`noScript` actually cheap: without
   * it every BLOB is read off disk and `Array.from`-expanded by validateEntity
   * before being discarded. See storage/methods/findSql.ts.
   */
  private async sqlFind<T>(
    table: string,
    args: {
      partial: Record<string, any>
      since?: Date
      paged?: { limit?: number; offset?: number }
      orderDescending?: boolean
      trx?: TrxToken
    },
    pkCol: string,
    extraClauses?: { conditions: string[]; params: any[] },
    columns?: string[]
  ): Promise<T[]> {
    const db = this.getDB(args.trx)
    const { sql: whereSql, params } = this.buildWhere(args.partial)

    // Params must be pushed in the same order buildFindSql emits their
    // placeholders: where, then since, then the extra conditions.
    if (args.since) params.push(this.validateDateForWhere(args.since))
    if (extraClauses) params.push(...extraClauses.params)

    const query = buildFindSql({
      table,
      whereSql,
      hasSince: args.since !== undefined,
      extraConditions: extraClauses?.conditions,
      pkCol,
      orderDescending: args.orderDescending,
      limit: args.paged?.limit,
      offset: args.paged?.offset,
      columns
    })
    return (await db.getAllAsync(query, params)) as T[]
  }

  private async sqlCount(
    table: string,
    args: { partial: Record<string, any>; since?: Date; trx?: TrxToken },
    extraClauses?: { conditions: string[]; params: any[] }
  ): Promise<number> {
    const db = this.getDB(args.trx)
    const { sql: whereSql, params } = this.buildWhere(args.partial)
    let query = `SELECT COUNT(*) as count FROM "${table}" ${whereSql}`

    if (args.since) {
      query += `${whereSql ? ' AND' : ' WHERE'} updated_at >= ?`
      params.push(this.validateDateForWhere(args.since))
    }
    if (extraClauses) {
      for (const c of extraClauses.conditions) {
        query += `${whereSql || args.since ? ' AND' : ' WHERE'} ${c}`
      }
      params.push(...extraClauses.params)
    }
    const result = (await db.getFirstAsync(query, params)) as any
    return result?.count || 0
  }

  /**
   * The same shape as sqlCount, for a SUM over one column — so a total can be
   * computed by SQLite instead of by marshalling every row into JS to add it up.
   * `column` is never caller-supplied; it names a schema column literally.
   */
  private async sqlSum(
    table: string,
    column: string,
    args: { partial: Record<string, any>; since?: Date; trx?: TrxToken },
    extraClauses?: { conditions: string[]; params: any[] }
  ): Promise<{ count: number; total: number }> {
    const db = this.getDB(args.trx)
    const { sql: whereSql, params } = this.buildWhere(args.partial)
    let query = `SELECT COUNT(*) as count, COALESCE(SUM("${column}"), 0) as total FROM "${table}" ${whereSql}`

    if (args.since) {
      query += `${whereSql ? ' AND' : ' WHERE'} updated_at >= ?`
      params.push(this.validateDateForWhere(args.since))
    }
    if (extraClauses) {
      for (const c of extraClauses.conditions) {
        query += `${whereSql || args.since ? ' AND' : ' WHERE'} ${c}`
      }
      params.push(...extraClauses.params)
    }
    const result = (await db.getFirstAsync(query, params)) as any
    return { count: result?.count || 0, total: result?.total || 0 }
  }

  /**
   * Column names of a table, cached for the life of this connection.
   *
   * Read from the database rather than hardcoded so that a column added by a
   * later migration cannot silently disappear from reads that project columns
   * explicitly (see findOutputs' noScript path).
   */
  private tableColumnsCache = new Map<string, string[]>()
  private async tableColumns(table: string): Promise<string[]> {
    const cached = this.tableColumnsCache.get(table)
    if (cached) return cached
    const rows = (await this.getDB().getAllAsync(`PRAGMA table_info("${table}")`, [])) as { name: string }[]
    const names = rows.map(r => r.name)
    this.tableColumnsCache.set(table, names)
    return names
  }

  private async sqlInsert(table: string, entity: Record<string, any>, pkCol: string, trx?: TrxToken): Promise<number> {
    const db = this.getDB(trx)
    const cols: string[] = []
    const placeholders: string[] = []
    const vals: any[] = []
    for (const [key, value] of Object.entries(entity)) {
      if (value !== undefined) {
        cols.push(`"${key}"`)
        placeholders.push('?')
        vals.push(value)
      }
    }
    const sql = `INSERT INTO "${table}" (${cols.join(', ')}) VALUES (${placeholders.join(', ')})`
    try {
      const result = await db.runAsync(sql, vals)
      return result.lastInsertRowId
    } catch (e: any) {
      console.error(`[StorageExpoSQLite] INSERT into ${table} failed:`, e.message, '\nSQL:', sql, '\nCols:', cols)
      throw e
    }
  }

  private async sqlUpdate(
    table: string,
    ids: number | number[],
    update: Record<string, any>,
    pkCol: string,
    trx?: TrxToken
  ): Promise<number> {
    const db = this.getDB(trx)
    const setClauses: string[] = []
    const vals: any[] = []
    for (const [key, value] of Object.entries(update)) {
      if (key === pkCol) continue
      const bind = sqlBindValue(table, key, value)
      if (bind.omit) continue
      setClauses.push(`"${key}" = ?`)
      vals.push(bind.value instanceof Date ? this.validateDateForWhere(bind.value) : bind.value)
    }
    if (setClauses.length === 0) return 0
    const idArr = Array.isArray(ids) ? ids : [ids]
    const placeholders = idArr.map(() => '?').join(', ')
    vals.push(...idArr)
    const result = await db.runAsync(
      `UPDATE "${table}" SET ${setClauses.join(', ')} WHERE "${pkCol}" IN (${placeholders})`,
      vals
    )
    return result.changes
  }

  private async sqlUpdateComposite(
    table: string,
    keyMap: Record<string, any>,
    update: Record<string, any>,
    trx?: TrxToken
  ): Promise<number> {
    const db = this.getDB(trx)
    const setClauses: string[] = []
    const vals: any[] = []
    for (const [key, value] of Object.entries(update)) {
      if (key in keyMap) continue
      const bind = sqlBindValue(table, key, value)
      if (bind.omit) continue
      setClauses.push(`"${key}" = ?`)
      vals.push(bind.value)
    }
    if (setClauses.length === 0) return 0
    const whereClauses: string[] = []
    for (const [key, value] of Object.entries(keyMap)) {
      whereClauses.push(`"${key}" = ?`)
      vals.push(value)
    }
    const result = await db.runAsync(
      `UPDATE "${table}" SET ${setClauses.join(', ')} WHERE ${whereClauses.join(' AND ')}`,
      vals
    )
    return result.changes
  }

  // ============================================================================
  // INSERT methods (15)
  // ============================================================================

  async insertUser(user: TableUser, trx?: TrxToken): Promise<number> {
    const e = await this.validateEntityForInsert(user, trx)
    if (e.userId === 0) delete e.userId
    const id = await this.sqlInsert('users', e, 'userId', trx)
    user.userId = id
    return id
  }

  async insertProvenTx(tx: TableProvenTx, trx?: TrxToken): Promise<number> {
    const e = await this.validateEntityForInsert(tx, trx)
    if (e.provenTxId === 0) delete e.provenTxId
    const id = await this.sqlInsert('proven_txs', e, 'provenTxId', trx)
    tx.provenTxId = id
    return id
  }

  async insertProvenTxReq(tx: TableProvenTxReq, trx?: TrxToken): Promise<number> {
    const e = await this.validateEntityForInsert(tx, trx)
    if (e.provenTxReqId === 0) delete e.provenTxReqId
    // See methods/historyNotes.ts: provider error notes carry the full EF/rawTx
    // hex and reach this column untruncated.
    e.history = scrubHistoryJson(e.history)
    const id = await this.sqlInsert('proven_tx_reqs', e, 'provenTxReqId', trx)
    tx.provenTxReqId = id
    return id
  }

  async insertCertificate(certificate: TableCertificate, trx?: TrxToken): Promise<number> {
    const e = await this.validateEntityForInsert(certificate, trx, undefined, ['isDeleted'])
    const fields = (e as any).fields
    if (e.fields) delete (e as any).fields
    if (e.certificateId === 0) delete (e as any).certificateId
    const id = await this.sqlInsert('certificates', e, 'certificateId', trx)
    certificate.certificateId = id
    if (fields) {
      for (const field of fields) {
        field.certificateId = id
        field.userId = certificate.userId
        await this.insertCertificateField(field, trx)
      }
    }
    return id
  }

  async insertCertificateField(certificateField: TableCertificateField, trx?: TrxToken): Promise<void> {
    const e = await this.validateEntityForInsert(certificateField, trx)
    await this.sqlInsert('certificate_fields', e, 'certificateId', trx)
  }

  async insertCommission(commission: TableCommission, trx?: TrxToken): Promise<number> {
    const e = await this.validateEntityForInsert(commission, trx)
    if (e.commissionId === 0) delete (e as any).commissionId
    const id = await this.sqlInsert('commissions', e, 'commissionId', trx)
    commission.commissionId = id
    return id
  }

  async insertMonitorEvent(event: TableMonitorEvent, trx?: TrxToken): Promise<number> {
    const e = await this.validateEntityForInsert(event, trx)
    if (e.id === 0) delete (e as any).id
    const id = await this.sqlInsert('monitor_events', e, 'id', trx)
    event.id = id
    return id
  }

  async insertOutput(output: TableOutput, trx?: TrxToken): Promise<number> {
    const e = await this.validateEntityForInsert(output, trx)
    if (e.outputId === 0) delete (e as any).outputId
    const id = await this.sqlInsert('outputs', e, 'outputId', trx)
    output.outputId = id
    return id
  }

  async insertOutputBasket(basket: TableOutputBasket, trx?: TrxToken): Promise<number> {
    const e = await this.validateEntityForInsert(basket, trx, undefined, ['isDeleted'])
    if (e.basketId === 0) delete (e as any).basketId
    const id = await this.sqlInsert('output_baskets', e, 'basketId', trx)
    basket.basketId = id
    return id
  }

  async insertOutputTag(tag: TableOutputTag, trx?: TrxToken): Promise<number> {
    const e = await this.validateEntityForInsert(tag, trx, undefined, ['isDeleted'])
    if (e.outputTagId === 0) delete (e as any).outputTagId
    const id = await this.sqlInsert('output_tags', e, 'outputTagId', trx)
    tag.outputTagId = id
    return id
  }

  async insertOutputTagMap(tagMap: TableOutputTagMap, trx?: TrxToken): Promise<void> {
    const e = await this.validateEntityForInsert(tagMap, trx, undefined, ['isDeleted'])
    await this.sqlInsert('output_tags_map', e, 'outputTagId', trx)
  }

  async insertSyncState(syncState: TableSyncState, trx?: TrxToken): Promise<number> {
    const e = await this.validateEntityForInsert(syncState, trx, ['when'], ['init'])
    if (e.syncStateId === 0) delete (e as any).syncStateId
    const id = await this.sqlInsert('sync_states', e, 'syncStateId', trx)
    syncState.syncStateId = id
    return id
  }

  async insertTransaction(tx: TableTransaction, trx?: TrxToken): Promise<number> {
    const e = await this.validateEntityForInsert(tx, trx)
    if (e.transactionId === 0) delete (e as any).transactionId
    const id = await this.sqlInsert('transactions', e, 'transactionId', trx)
    tx.transactionId = id
    return id
  }

  async insertTxLabel(label: TableTxLabel, trx?: TrxToken): Promise<number> {
    const e = await this.validateEntityForInsert(label, trx, undefined, ['isDeleted'])
    if (e.txLabelId === 0) delete (e as any).txLabelId
    const id = await this.sqlInsert('tx_labels', e, 'txLabelId', trx)
    label.txLabelId = id
    return id
  }

  async insertTxLabelMap(labelMap: TableTxLabelMap, trx?: TrxToken): Promise<void> {
    const e = await this.validateEntityForInsert(labelMap, trx, undefined, ['isDeleted'])
    await this.sqlInsert('tx_labels_map', e, 'txLabelId', trx)
  }

  // ============================================================================
  // UPDATE methods (15)
  // ============================================================================

  async updateUser(id: number, update: Partial<TableUser>, trx?: TrxToken): Promise<number> {
    const u = this.validatePartialForUpdate(update)
    return await this.sqlUpdate('users', id, u as any, 'userId', trx)
  }

  async updateProvenTx(id: number, update: Partial<TableProvenTx>, trx?: TrxToken): Promise<number> {
    const u = this.validatePartialForUpdate(update) as any
    return await this.sqlUpdate('proven_txs', id, u, 'provenTxId', trx)
  }

  /**
   * The single write path for proven_tx_reqs, and therefore the backstop for the
   * history column: every note the toolbox's own broadcast providers produce
   * arrives here, and they capture whole Extended Format payloads as hex.
   */
  async updateProvenTxReq(id: number | number[], update: Partial<TableProvenTxReq>, trx?: TrxToken): Promise<number> {
    const u = this.validatePartialForUpdate(update) as any
    if ('history' in u) u.history = scrubHistoryJson(u.history)
    return await this.sqlUpdate('proven_tx_reqs', id, u, 'provenTxReqId', trx)
  }

  async updateCertificate(id: number, update: Partial<TableCertificate>, trx?: TrxToken): Promise<number> {
    if (update.isDeleted) {
      if (!trx) return this.transaction(token => this.updateCertificate(id, update, token))
      const [row] = await this.findCertificates({ partial: { certificateId: id }, trx })
      // A later cleanup of the soft-deleted row must not turn a deliberate
      // removal into an apparently missing credential during file repair.
      if (row) await this.setKeyValue('assert.removed.v1.' + row.serialNumber, '1', trx)
    }
    const u = this.validatePartialForUpdate(update, undefined, ['isDeleted'])
    return await this.sqlUpdate('certificates', id, u as any, 'certificateId', trx)
  }

  async updateCertificateField(
    certificateId: number,
    fieldName: string,
    update: Partial<TableCertificateField>,
    trx?: TrxToken
  ): Promise<number> {
    const u = this.validatePartialForUpdate(update)
    return await this.sqlUpdateComposite('certificate_fields', { certificateId, fieldName }, u as any, trx)
  }

  async updateCommission(id: number, update: Partial<TableCommission>, trx?: TrxToken): Promise<number> {
    const u = this.validatePartialForUpdate(update)
    return await this.sqlUpdate('commissions', id, u as any, 'commissionId', trx)
  }

  async updateMonitorEvent(id: number, update: Partial<TableMonitorEvent>, trx?: TrxToken): Promise<number> {
    const u = this.validatePartialForUpdate(update)
    return await this.sqlUpdate('monitor_events', id, u as any, 'id', trx)
  }

  async updateOutput(id: number, update: Partial<TableOutput>, trx?: TrxToken): Promise<number> {
    const u = this.validatePartialForUpdate(update) as any
    return await this.sqlUpdate('outputs', id, u, 'outputId', trx)
  }

  async updateOutputBasket(id: number, update: Partial<TableOutputBasket>, trx?: TrxToken): Promise<number> {
    const u = this.validatePartialForUpdate(update, undefined, ['isDeleted'])
    return await this.sqlUpdate('output_baskets', id, u as any, 'basketId', trx)
  }

  async updateOutputTag(id: number, update: Partial<TableOutputTag>, trx?: TrxToken): Promise<number> {
    const u = this.validatePartialForUpdate(update, undefined, ['isDeleted'])
    return await this.sqlUpdate('output_tags', id, u as any, 'outputTagId', trx)
  }

  async updateOutputTagMap(
    outputId: number,
    tagId: number,
    update: Partial<TableOutputTagMap>,
    trx?: TrxToken
  ): Promise<number> {
    const u = this.validatePartialForUpdate(update, undefined, ['isDeleted'])
    return await this.sqlUpdateComposite('output_tags_map', { outputTagId: tagId, outputId }, u as any, trx)
  }

  async updateSyncState(id: number, update: Partial<TableSyncState>, trx?: TrxToken): Promise<number> {
    const u = this.validatePartialForUpdate(update, ['when'], ['init'])
    return await this.sqlUpdate('sync_states', id, u as any, 'syncStateId', trx)
  }

  async updateTransaction(id: number | number[], update: Partial<TableTransaction>, trx?: TrxToken): Promise<number> {
    const u = this.validatePartialForUpdate(update) as any
    return await this.sqlUpdate('transactions', id, u, 'transactionId', trx)
  }

  async updateTxLabel(id: number, update: Partial<TableTxLabel>, trx?: TrxToken): Promise<number> {
    const u = this.validatePartialForUpdate(update, undefined, ['isDeleted'])
    return await this.sqlUpdate('tx_labels', id, u as any, 'txLabelId', trx)
  }

  async updateTxLabelMap(
    transactionId: number,
    txLabelId: number,
    update: Partial<TableTxLabelMap>,
    trx?: TrxToken
  ): Promise<number> {
    const u = this.validatePartialForUpdate(update, undefined, ['isDeleted'])
    return await this.sqlUpdateComposite('tx_labels_map', { txLabelId, transactionId }, u as any, trx)
  }

  // ============================================================================
  // FIND methods (StorageReader: 11, StorageReaderWriter: 4 = 15)
  // ============================================================================

  async findUsers(args: FindUsersArgs): Promise<TableUser[]> {
    const rows = await this.sqlFind<any>('users', args, 'userId')
    return this.validateEntities(rows)
  }

  async findCertificateFields(args: FindCertificateFieldsArgs): Promise<TableCertificateField[]> {
    const rows = await this.sqlFind<any>('certificate_fields', args, 'certificateId')
    return this.validateEntities(rows)
  }

  async findCertificates(args: FindCertificatesArgs): Promise<TableCertificateX[]> {
    // Handle extra filters: certifiers, types
    const partial = { ...args.partial } as any
    // Remove certifiers/types from partial - we handle them as extra clauses
    const extraConditions: string[] = []
    const extraParams: any[] = []
    if (args.certifiers && args.certifiers.length > 0) {
      extraConditions.push(`certifier IN (${args.certifiers.map(() => '?').join(',')})`)
      extraParams.push(...args.certifiers)
    }
    if (args.types && args.types.length > 0) {
      extraConditions.push(`type IN (${args.types.map(() => '?').join(',')})`)
      extraParams.push(...args.types)
    }
    const rows = await this.sqlFind<any>(
      'certificates',
      { ...args, partial },
      'certificateId',
      extraConditions.length > 0 ? { conditions: extraConditions, params: extraParams } : undefined
    )
    const results = this.validateEntities(rows, undefined, ['isDeleted'])
    if (args.includeFields) {
      for (const c of results) {
        const fields = await this.findCertificateFields({ partial: { certificateId: c.certificateId }, trx: args.trx })
        ;(c as any).fields = fields
      }
    }
    return results as TableCertificateX[]
  }

  async findCommissions(args: FindCommissionsArgs): Promise<TableCommission[]> {
    if ((args.partial as any).lockingScript) {
      throw new Error('Commissions may not be found by lockingScript value.')
    }
    const rows = await this.sqlFind<any>('commissions', args, 'commissionId')
    return this.validateEntities(rows)
  }

  async findMonitorEvents(args: FindMonitorEventsArgs): Promise<TableMonitorEvent[]> {
    const rows = await this.sqlFind<any>('monitor_events', args, 'id')
    return this.validateEntities(rows)
  }

  async findOutputBaskets(args: FindOutputBasketsArgs): Promise<TableOutputBasket[]> {
    const rows = await this.sqlFind<any>('output_baskets', args, 'basketId')
    return this.validateEntities(rows, undefined, ['isDeleted'])
  }

  /** The txStatus and tag filters shared by every outputs query — one
   * definition so a find, a count and a sum can never drift apart. */
  private outputExtraClauses(
    args: FindOutputsArgs,
    tagIds?: number[],
    isQueryModeAll?: boolean
  ): { conditions: string[]; params: any[] } | undefined {
    const extraConditions: string[] = []
    const extraParams: any[] = []

    // Handle txStatus filter via subquery
    if (args.txStatus && args.txStatus.length > 0) {
      const placeholders = args.txStatus.map(() => '?').join(',')
      extraConditions.push(
        `transactionId IN (SELECT transactionId FROM transactions WHERE status IN (${placeholders}))`
      )
      extraParams.push(...args.txStatus)
    }

    // Handle tagIds filter
    if (tagIds && tagIds.length > 0) {
      const tagPlaceholders = tagIds.map(() => '?').join(',')
      if (isQueryModeAll) {
        // Must have ALL tags
        extraConditions.push(`outputId IN (
          SELECT outputId FROM output_tags_map
          WHERE outputTagId IN (${tagPlaceholders}) AND isDeleted = 0
          GROUP BY outputId HAVING COUNT(DISTINCT outputTagId) = ${tagIds.length}
        )`)
      } else {
        // Must have ANY tag
        extraConditions.push(`outputId IN (
          SELECT outputId FROM output_tags_map
          WHERE outputTagId IN (${tagPlaceholders}) AND isDeleted = 0
        )`)
      }
      extraParams.push(...tagIds)
    }

    return extraConditions.length > 0 ? { conditions: extraConditions, params: extraParams } : undefined
  }

  async findOutputs(args: FindOutputsArgs, tagIds?: number[], isQueryModeAll?: boolean): Promise<TableOutput[]> {
    if ((args.partial as any).lockingScript) {
      throw new Error('Outputs may not be found by lockingScript value.')
    }
    const partial = { ...args.partial } as any

    // `noScript` callers throw the script away the moment it arrives, so do not
    // fetch it at all: `SELECT *` would copy every matching output's
    // lockingScript out of SQLite and across the bridge into JS — on the JS
    // thread — only to be discarded below, which adds up across a page of them.
    const columns = args.noScript ? (await this.tableColumns('outputs')).filter(c => c !== 'lockingScript') : undefined

    const rows = await this.sqlFind<any>(
      'outputs',
      { ...args, partial },
      'outputId',
      this.outputExtraClauses(args, tagIds, isQueryModeAll),
      // noScript callers get a projection that never reads the column. The
      // post-hoc `o.lockingScript = undefined` below stays as the contract for
      // any future caller that reaches here without the projection.
      columns
    )

    const results = this.validateEntities(rows, undefined, ['spendable', 'change'])

    for (const o of results) {
      if (!args.noScript) {
        await this.validateOutputScript(o, args.trx)
      } else {
        o.lockingScript = undefined
      }
    }
    return results
  }

  /**
   * Count and total the satoshis of the outputs a findOutputs with these same
   * args would return, without materialising a single row.
   *
   * This is the wallet balance: summing it in SQLite rather than pulling every
   * output into JS is the difference between one number crossing the bridge and
   * a few hundred full rows crossing it.
   */
  async sumOutputSatoshis(
    args: FindOutputsArgs,
    tagIds?: number[],
    isQueryModeAll?: boolean
  ): Promise<{ count: number; total: number }> {
    return await this.sqlSum('outputs', 'satoshis', args as any, this.outputExtraClauses(args, tagIds, isQueryModeAll))
  }

  async findOutputTags(args: FindOutputTagsArgs): Promise<TableOutputTag[]> {
    const rows = await this.sqlFind<any>('output_tags', args, 'outputTagId')
    return this.validateEntities(rows, undefined, ['isDeleted'])
  }

  async findSyncStates(args: FindSyncStatesArgs): Promise<TableSyncState[]> {
    if ((args.partial as any).syncMap) {
      throw new Error('SyncStates may not be found by syncMap value.')
    }
    const rows = await this.sqlFind<any>('sync_states', args, 'syncStateId')
    return this.validateEntities(rows, ['when'], ['init'])
  }

  async findTransactions(
    args: FindTransactionsArgs,
    labelIds?: number[],
    isQueryModeAll?: boolean
  ): Promise<TableTransaction[]> {
    if ((args.partial as any).rawTx) throw new Error('Transactions may not be found by rawTx value.')
    if ((args.partial as any).inputBEEF) throw new Error('Transactions may not be found by inputBEEF value.')

    const extraConditions: string[] = []
    const extraParams: any[] = []

    // Status filter (array of statuses)
    if (args.status && args.status.length > 0) {
      extraConditions.push(`status IN (${args.status.map(() => '?').join(',')})`)
      extraParams.push(...args.status)
      // Remove status from partial if also in status array
      if ((args.partial as any).status) delete (args.partial as any).status
    }

    // Date range
    if (args.from) {
      extraConditions.push('created_at >= ?')
      extraParams.push(this.validateDateForWhere(args.from))
    }
    if (args.to) {
      extraConditions.push('created_at < ?')
      extraParams.push(this.validateDateForWhere(args.to))
    }

    // Label filtering
    if (labelIds && labelIds.length > 0) {
      const labelPlaceholders = labelIds.map(() => '?').join(',')
      if (isQueryModeAll) {
        extraConditions.push(`transactionId IN (
          SELECT transactionId FROM tx_labels_map
          WHERE txLabelId IN (${labelPlaceholders}) AND isDeleted = 0
          GROUP BY transactionId HAVING COUNT(DISTINCT txLabelId) = ${labelIds.length}
        )`)
      } else {
        extraConditions.push(`transactionId IN (
          SELECT transactionId FROM tx_labels_map
          WHERE txLabelId IN (${labelPlaceholders}) AND isDeleted = 0
        )`)
      }
      extraParams.push(...labelIds)
    }

    const rows = await this.sqlFind<any>(
      'transactions',
      args,
      'transactionId',
      extraConditions.length > 0 ? { conditions: extraConditions, params: extraParams } : undefined,
      // NEW-01: noSendExpiryReclaimRawTx is the other large blob TABLE_COLUMNS
      // now lists for this table — exclude it too, or noRawTx stops being cheap.
      args.noRawTx ? columnsExcluding('transactions', ['rawTx', 'inputBEEF', 'noSendExpiryReclaimRawTx']) : undefined
    )

    const results = this.validateEntities(rows, undefined, ['isOutgoing'])

    for (const t of results) {
      if (!args.noRawTx) {
        await this.validateRawTransaction(t, args.trx)
      } else {
        t.rawTx = undefined
        t.inputBEEF = undefined
      }
    }
    return results
  }

  async findTxLabels(args: FindTxLabelsArgs): Promise<TableTxLabel[]> {
    const rows = await this.sqlFind<any>('tx_labels', args, 'txLabelId')
    return this.validateEntities(rows, undefined, ['isDeleted'])
  }

  // StorageReaderWriter find methods
  async findOutputTagMaps(args: FindOutputTagMapsArgs): Promise<TableOutputTagMap[]> {
    const extraConditions: string[] = []
    const extraParams: any[] = []
    if (args.tagIds && args.tagIds.length > 0) {
      extraConditions.push(`outputTagId IN (${args.tagIds.map(() => '?').join(',')})`)
      extraParams.push(...args.tagIds)
    }
    const rows = await this.sqlFind<any>(
      'output_tags_map',
      args,
      'outputTagId',
      extraConditions.length > 0 ? { conditions: extraConditions, params: extraParams } : undefined
    )
    return this.validateEntities(rows, undefined, ['isDeleted'])
  }

  async findProvenTxReqs(args: FindProvenTxReqsArgs): Promise<TableProvenTxReq[]> {
    if ((args.partial as any).rawTx) throw new Error('ProvenTxReqs may not be found by rawTx value.')
    if ((args.partial as any).inputBEEF) throw new Error('ProvenTxReqs may not be found by inputBEEF value.')
    const extraConditions: string[] = []
    const extraParams: any[] = []
    if (args.status && args.status.length > 0) {
      extraConditions.push(`status IN (${args.status.map(() => '?').join(',')})`)
      extraParams.push(...args.status)
      if ((args.partial as any).status) delete (args.partial as any).status
    }
    if (args.txids && args.txids.length > 0) {
      extraConditions.push(`txid IN (${args.txids.map(() => '?').join(',')})`)
      extraParams.push(...args.txids)
    }
    const rows = await this.sqlFind<any>(
      'proven_tx_reqs',
      args,
      'provenTxReqId',
      extraConditions.length > 0 ? { conditions: extraConditions, params: extraParams } : undefined
    )
    const reqs = this.validateEntities(rows, undefined, ['notified', 'wasBroadcast'])
    return reqs
  }

  async findProvenTxs(args: FindProvenTxsArgs): Promise<TableProvenTx[]> {
    if ((args.partial as any).rawTx) throw new Error('ProvenTxs may not be found by rawTx value.')
    if ((args.partial as any).merklePath) throw new Error('ProvenTxs may not be found by merklePath value.')
    const rows = await this.sqlFind<any>('proven_txs', args, 'provenTxId')
    const proven = this.validateEntities(rows)
    return proven
  }

  async findTxLabelMaps(args: FindTxLabelMapsArgs): Promise<TableTxLabelMap[]> {
    const extraConditions: string[] = []
    const extraParams: any[] = []
    if (args.labelIds && args.labelIds.length > 0) {
      extraConditions.push(`txLabelId IN (${args.labelIds.map(() => '?').join(',')})`)
      extraParams.push(...args.labelIds)
    }
    const rows = await this.sqlFind<any>(
      'tx_labels_map',
      args,
      'txLabelId',
      extraConditions.length > 0 ? { conditions: extraConditions, params: extraParams } : undefined
    )
    return this.validateEntities(rows, undefined, ['isDeleted'])
  }

  // ============================================================================
  // COUNT methods (StorageReader: 11, StorageReaderWriter: 4 = 15)
  // ============================================================================

  async countUsers(args: FindUsersArgs): Promise<number> {
    return this.sqlCount('users', args)
  }
  async countCertificateFields(args: FindCertificateFieldsArgs): Promise<number> {
    return this.sqlCount('certificate_fields', args)
  }

  async countCertificates(args: FindCertificatesArgs): Promise<number> {
    const extraConditions: string[] = []
    const extraParams: any[] = []
    if (args.certifiers && args.certifiers.length > 0) {
      extraConditions.push(`certifier IN (${args.certifiers.map(() => '?').join(',')})`)
      extraParams.push(...args.certifiers)
    }
    if (args.types && args.types.length > 0) {
      extraConditions.push(`type IN (${args.types.map(() => '?').join(',')})`)
      extraParams.push(...args.types)
    }
    return this.sqlCount(
      'certificates',
      args,
      extraConditions.length > 0 ? { conditions: extraConditions, params: extraParams } : undefined
    )
  }

  async countCommissions(args: FindCommissionsArgs): Promise<number> {
    return this.sqlCount('commissions', args)
  }
  async countMonitorEvents(args: FindMonitorEventsArgs): Promise<number> {
    return this.sqlCount('monitor_events', args)
  }
  async countOutputBaskets(args: FindOutputBasketsArgs): Promise<number> {
    return this.sqlCount('output_baskets', args)
  }

  async countOutputs(args: FindOutputsArgs, tagIds?: number[], isQueryModeAll?: boolean): Promise<number> {
    return this.sqlCount('outputs', args, this.outputExtraClauses(args, tagIds, isQueryModeAll))
  }

  async countOutputTags(args: FindOutputTagsArgs): Promise<number> {
    return this.sqlCount('output_tags', args)
  }
  async countSyncStates(args: FindSyncStatesArgs): Promise<number> {
    return this.sqlCount('sync_states', args)
  }

  async countTransactions(args: FindTransactionsArgs, labelIds?: number[], isQueryModeAll?: boolean): Promise<number> {
    const extraConditions: string[] = []
    const extraParams: any[] = []
    if (args.status && args.status.length > 0) {
      extraConditions.push(`status IN (${args.status.map(() => '?').join(',')})`)
      extraParams.push(...args.status)
      if ((args.partial as any).status) delete (args.partial as any).status
    }
    if (args.from) {
      extraConditions.push('created_at >= ?')
      extraParams.push(this.validateDateForWhere(args.from))
    }
    if (args.to) {
      extraConditions.push('created_at < ?')
      extraParams.push(this.validateDateForWhere(args.to))
    }
    if (labelIds && labelIds.length > 0) {
      const labelPlaceholders = labelIds.map(() => '?').join(',')
      if (isQueryModeAll) {
        extraConditions.push(`transactionId IN (
          SELECT transactionId FROM tx_labels_map WHERE txLabelId IN (${labelPlaceholders}) AND isDeleted = 0
          GROUP BY transactionId HAVING COUNT(DISTINCT txLabelId) = ${labelIds.length}
        )`)
      } else {
        extraConditions.push(`transactionId IN (
          SELECT transactionId FROM tx_labels_map WHERE txLabelId IN (${labelPlaceholders}) AND isDeleted = 0
        )`)
      }
      extraParams.push(...labelIds)
    }
    return this.sqlCount(
      'transactions',
      args,
      extraConditions.length > 0 ? { conditions: extraConditions, params: extraParams } : undefined
    )
  }

  async countTxLabels(args: FindTxLabelsArgs): Promise<number> {
    return this.sqlCount('tx_labels', args)
  }

  // StorageReaderWriter count methods
  async countOutputTagMaps(args: FindOutputTagMapsArgs): Promise<number> {
    const extraConditions: string[] = []
    const extraParams: any[] = []
    if (args.tagIds && args.tagIds.length > 0) {
      extraConditions.push(`outputTagId IN (${args.tagIds.map(() => '?').join(',')})`)
      extraParams.push(...args.tagIds)
    }
    return this.sqlCount(
      'output_tags_map',
      args,
      extraConditions.length > 0 ? { conditions: extraConditions, params: extraParams } : undefined
    )
  }

  async countProvenTxReqs(args: FindProvenTxReqsArgs): Promise<number> {
    const extraConditions: string[] = []
    const extraParams: any[] = []
    if (args.status && args.status.length > 0) {
      extraConditions.push(`status IN (${args.status.map(() => '?').join(',')})`)
      extraParams.push(...args.status)
    }
    if (args.txids && args.txids.length > 0) {
      extraConditions.push(`txid IN (${args.txids.map(() => '?').join(',')})`)
      extraParams.push(...args.txids)
    }
    return this.sqlCount(
      'proven_tx_reqs',
      args,
      extraConditions.length > 0 ? { conditions: extraConditions, params: extraParams } : undefined
    )
  }

  async countProvenTxs(args: FindProvenTxsArgs): Promise<number> {
    return this.sqlCount('proven_txs', args)
  }

  async countTxLabelMaps(args: FindTxLabelMapsArgs): Promise<number> {
    const extraConditions: string[] = []
    const extraParams: any[] = []
    if (args.labelIds && args.labelIds.length > 0) {
      extraConditions.push(`txLabelId IN (${args.labelIds.map(() => '?').join(',')})`)
      extraParams.push(...args.labelIds)
    }
    return this.sqlCount(
      'tx_labels_map',
      args,
      extraConditions.length > 0 ? { conditions: extraConditions, params: extraParams } : undefined
    )
  }

  // ============================================================================
  // getForUser methods (4)
  // ============================================================================

  /**
   * Own SQL rather than a call through findProvenTxs, so this and
   * getProvenTxReqsForUser below can join straight on userId. Both are what
   * getSyncChunk reads to build a backup chunk.
   */
  async getProvenTxsForUser(args: FindForUserSincePagedArgs): Promise<TableProvenTx[]> {
    const db = this.getDB(args.trx)
    let query = `SELECT pt.* FROM proven_txs pt
      WHERE EXISTS (SELECT 1 FROM transactions t WHERE t.provenTxId = pt.provenTxId AND t.userId = ?)`
    const params: any[] = [args.userId]
    if (args.since) {
      query += ' AND pt.updated_at >= ?'
      params.push(this.validateDateForWhere(args.since))
    }
    query += ' ORDER BY pt.provenTxId ASC'
    if (args.paged?.limit) {
      query += ` LIMIT ${args.paged.limit}`
      if (args.paged.offset) query += ` OFFSET ${args.paged.offset}`
    }
    const rows = (await db.getAllAsync(query, params)) as any[]
    return this.validateEntities(rows)
  }

  async getProvenTxReqsForUser(args: FindForUserSincePagedArgs): Promise<TableProvenTxReq[]> {
    const db = this.getDB(args.trx)
    let query = `SELECT ptr.* FROM proven_tx_reqs ptr
      WHERE EXISTS (SELECT 1 FROM transactions t WHERE t.txid = ptr.txid AND t.userId = ?)`
    const params: any[] = [args.userId]
    if (args.since) {
      query += ' AND ptr.updated_at >= ?'
      params.push(this.validateDateForWhere(args.since))
    }
    query += ' ORDER BY ptr.provenTxReqId ASC'
    if (args.paged?.limit) {
      query += ` LIMIT ${args.paged.limit}`
      if (args.paged.offset) query += ` OFFSET ${args.paged.offset}`
    }
    const rows = (await db.getAllAsync(query, params)) as any[]
    return this.validateEntities(rows, undefined, ['notified', 'wasBroadcast'])
  }

  async getTxLabelMapsForUser(args: FindForUserSincePagedArgs): Promise<TableTxLabelMap[]> {
    const db = this.getDB(args.trx)
    let query = `SELECT tlm.* FROM tx_labels_map tlm
      WHERE EXISTS (SELECT 1 FROM tx_labels tl WHERE tl.txLabelId = tlm.txLabelId AND tl.userId = ?)`
    const params: any[] = [args.userId]
    if (args.since) {
      query += ' AND tlm.updated_at >= ?'
      params.push(this.validateDateForWhere(args.since))
    }
    query += ' ORDER BY tlm.txLabelId ASC'
    if (args.paged?.limit) {
      query += ` LIMIT ${args.paged.limit}`
      if (args.paged.offset) query += ` OFFSET ${args.paged.offset}`
    }
    const rows = (await db.getAllAsync(query, params)) as any[]
    return this.validateEntities(rows, undefined, ['isDeleted'])
  }

  async getOutputTagMapsForUser(args: FindForUserSincePagedArgs): Promise<TableOutputTagMap[]> {
    const db = this.getDB(args.trx)
    let query = `SELECT otm.* FROM output_tags_map otm
      WHERE EXISTS (SELECT 1 FROM output_tags ot WHERE ot.outputTagId = otm.outputTagId AND ot.userId = ?)`
    const params: any[] = [args.userId]
    if (args.since) {
      query += ' AND otm.updated_at >= ?'
      params.push(this.validateDateForWhere(args.since))
    }
    query += ' ORDER BY otm.outputTagId ASC'
    if (args.paged?.limit) {
      query += ` LIMIT ${args.paged.limit}`
      if (args.paged.offset) query += ` OFFSET ${args.paged.offset}`
    }
    const rows = (await db.getAllAsync(query, params)) as any[]
    return this.validateEntities(rows, undefined, ['isDeleted'])
  }

  // ============================================================================
  // StorageProvider abstract methods
  // ============================================================================

  // Auth delegations
  async findCertificatesAuth(auth: AuthId, args: FindCertificatesArgs): Promise<TableCertificateX[]> {
    if (!auth.userId || (args.partial.userId && args.partial.userId !== auth.userId))
      throw new Error('WERR_UNAUTHORIZED')
    args.partial.userId = auth.userId
    return await this.findCertificates(args)
  }

  async findOutputBasketsAuth(auth: AuthId, args: FindOutputBasketsArgs): Promise<TableOutputBasket[]> {
    if (!auth.userId || (args.partial.userId && args.partial.userId !== auth.userId))
      throw new Error('WERR_UNAUTHORIZED')
    args.partial.userId = auth.userId
    return await this.findOutputBaskets(args)
  }

  async findOutputsAuth(auth: AuthId, args: FindOutputsArgs): Promise<TableOutput[]> {
    if (!auth.userId || (args.partial.userId && args.partial.userId !== auth.userId))
      throw new Error('WERR_UNAUTHORIZED')
    args.partial.userId = auth.userId
    return await this.findOutputs(args)
  }

  async insertCertificateAuth(auth: AuthId, certificate: TableCertificateX): Promise<number> {
    if (!auth.userId || (certificate.userId && certificate.userId !== auth.userId)) throw new Error('WERR_UNAUTHORIZED')
    certificate.userId = auth.userId
    return await this.insertCertificate(certificate)
  }

  // Data retrieval
  /**
   * Every identity-deriving and BEEF-assembling consumer in the toolbox reaches
   * bytes through here, including three that bypass the find* hooks entirely.
   */
  async getProvenOrRawTx(txid: string, trx?: TrxToken): Promise<ProvenOrRawTx> {
    const r: ProvenOrRawTx = { proven: undefined, rawTx: undefined, inputBEEF: undefined }
    const provenResults = await this.findProvenTxs({ partial: { txid }, trx })
    r.proven = provenResults.length === 1 ? provenResults[0] : undefined
    if (!r.proven) {
      const reqResults = await this.findProvenTxReqs({ partial: { txid }, trx })
      const req: any = reqResults.length === 1 ? reqResults[0] : undefined
      if (req && ['unsent', 'unmined', 'unconfirmed', 'sending', 'nosend', 'completed'].includes(req.status)) {
        r.rawTx = req.rawTx
        r.inputBEEF = req.inputBEEF
      }
    }
    return r
  }

  /**
   * txid -> height for every proven transaction.
   *
   * The CSV export used findProvenTxs({ partial: {} }) for this: an unbounded
   * SELECT * that reads and Array.from-expands every rawTx and merklePath in the
   * wallet to build a map of two small columns. On a wallet with vault history
   * that is hundreds of megabytes of transient heap.
   */
  /**
   * The transactions reserving the given outpoints, by `reference`.
   *
   * Answers in one indexed query (outputs.spentBy is indexed) what the vault's
   * reservation heal previously answered by paging up to 5,000 actions with
   * includeInputs — where listActionsSql loads each action's full rawTx and runs
   * Transaction.fromBinary on it just to read a sequence number.
   *
   * `reference`, not `txid`: the reservation being healed belongs to an attempt
   * that died before signing, so it has no txid. abortAction takes a reference.
   */
  async findSpendingReferences(outpoints: string[]): Promise<{ reference: string; status: string }[]> {
    if (outpoints.length === 0) return []
    if (!this.isAvailable()) await this.makeAvailable()
    const pairs = outpoints.map(splitOutpoint).filter((p): p is { txid: string; vout: number } => p !== null)
    if (pairs.length === 0) return []
    const params = pairs.flatMap(p => [p.txid, p.vout])
    const rows = (await this.getDB().getAllAsync(spendingReferencesSql(pairs.length), params)) as {
      reference?: string
      status?: string
    }[]
    return rows
      .filter(r => typeof r.reference === 'string' && typeof r.status === 'string')
      .map(r => ({ reference: r.reference as string, status: r.status as string }))
  }

  /**
   * Transactions no monitor task will ever prove: `unproven` with neither a
   * proven_tx_req nor a proven_tx. See methods/unprovenWithoutReqSql.ts.
   */
  async findUnprovenTxidsWithoutReq(): Promise<string[]> {
    return await findUnprovenTxidsWithoutReq(this.getDB())
  }

  async getProvenTxHeights(): Promise<Map<string, number>> {
    if (!this.isAvailable()) await this.makeAvailable()
    const rows = (await this.getDB().getAllAsync(PROVEN_HEIGHTS_SQL)) as { txid?: string; height?: number }[]
    const map = new Map<string, number>()
    for (const r of rows) {
      if (r.txid && typeof r.height === 'number') map.set(r.txid, r.height)
    }
    return map
  }

  /** The block height of a proven transaction, or null while it is unproven. */
  async getProvenTxHeight(txid: string): Promise<number | null> {
    if (!this.isAvailable()) await this.makeAvailable()
    const row = (await this.getDB().getFirstAsync(PROVEN_HEIGHT_SQL, [txid])) as { height?: number } | null
    return typeof row?.height === 'number' ? row.height : null
  }

  async getRawTxOfKnownValidTransaction(
    txid?: string,
    offset?: number,
    length?: number,
    trx?: TrxToken
  ): Promise<number[] | undefined> {
    if (!txid) return undefined
    if (!this.isAvailable()) await this.makeAvailable()

    // Range reads are served in SQL. The caller here is almost always
    // validateOutputScript re-slicing one output's locking script out of its
    // source transaction — doing the slice in SQL means a large rawTx never
    // has to be loaded whole and Array.from-ed into JS just to keep a few
    // hundred bytes of it.
    //
    // Table order and the status filter mirror getProvenOrRawTx exactly (see
    // rangeReadSql), so a range read can never see a row the full read refuses.
    if (offset !== undefined && length !== undefined && Number.isInteger(offset) && Number.isInteger(length)) {
      const db = this.getDB(trx)
      // substr is 1-indexed over bytes; a JS offset of n starts at n + 1.
      const args = [offset + 1, length, txid]
      type RangeRow = { chunk?: Uint8Array } | null
      let row = (await db.getFirstAsync(rangeReadSql('proven_txs'), args)) as RangeRow
      if (!row) {
        row = (await db.getFirstAsync(rangeReadSql('proven_tx_reqs'), args)) as RangeRow
      }
      if (!row?.chunk) return undefined
      return Array.from(row.chunk)
    }

    const r = await this.getProvenOrRawTx(txid, trx)
    return r.proven ? r.proven.rawTx : r.rawTx
  }

  async getLabelsForTransactionId(transactionId?: number, trx?: TrxToken): Promise<TableTxLabel[]> {
    if (!transactionId) return []
    // Resolve the associations in one read instead of one bridge round trip
    // for the maps followed by another for every label.
    const rows = await this.getDB(trx).getAllAsync(
      `SELECT l.* FROM tx_labels_map m JOIN tx_labels l ON l.txLabelId = m.txLabelId
       WHERE m.transactionId = ? AND m.isDeleted = 0 AND l.isDeleted = 0
       ORDER BY m.txLabelId ASC`,
      [transactionId]
    )
    return this.validateEntities(rows, undefined, ['isDeleted'])
  }

  /**
   * The payer's identity key for each of a page of transactions, keyed by
   * transactionId. The key is recorded per output, not per transaction, so this
   * reads the whole page's outputs in one round trip and keeps the lowest-vout
   * non-empty key per transaction; transactions with no keyed output are absent
   * from the map. The sentinel key the address sweep writes is deliberately NOT
   * filtered here: what counts as a real counterparty is a presentation
   * decision that belongs to the caller.
   */
  async getSenderIdentityKeysForTransactionIds(transactionIds: number[], trx?: TrxToken): Promise<Map<number, string>> {
    const keys = new Map<number, string>()
    if (transactionIds.length === 0) return keys
    const db = this.getDB(trx)
    type Row = { transactionId: number; senderIdentityKey: string }
    for (let i = 0; i < transactionIds.length; i += SQLITE_MAX_BOUND_VARIABLES) {
      const chunk = transactionIds.slice(i, i + SQLITE_MAX_BOUND_VARIABLES)
      const rows = (await db.getAllAsync(
        `SELECT transactionId, senderIdentityKey FROM outputs
         WHERE transactionId IN (${chunk.map(() => '?').join(',')})
           AND senderIdentityKey IS NOT NULL AND senderIdentityKey != ''
         ORDER BY transactionId, vout`,
        chunk
      )) as Row[]
      for (const row of rows) {
        if (!keys.has(row.transactionId)) keys.set(row.transactionId, row.senderIdentityKey)
      }
    }
    return keys
  }

  async getTagsForOutputId(outputId: number, trx?: TrxToken): Promise<TableOutputTag[]> {
    const rows = await this.getDB(trx).getAllAsync(
      `SELECT t.* FROM output_tags_map m JOIN output_tags t ON t.outputTagId = m.outputTagId
       WHERE m.outputId = ? AND m.isDeleted = 0 AND t.isDeleted = 0
       ORDER BY m.outputTagId ASC`,
      [outputId]
    )
    return this.validateEntities(rows, undefined, ['isDeleted'])
  }

  // The toolbox normally chooses from the entire default basket. During ID
  // creation restrict both its funding planner and its legacy allocator.
  private setupInput?: (output: TableOutput) => boolean

  async withSetupFunding<T>(allows: (output: TableOutput) => boolean, work: () => Promise<T>): Promise<T> {
    if (this.setupInput) throw new Error('ID setup is already in progress.')
    this.setupInput = allows
    try {
      return await work()
    } finally {
      this.setupInput = undefined
    }
  }

  override async findAvailableManagedChangeInputs(userId: number, basketId: number, excludeSending: boolean, trx?: TrxToken) {
    const outputs = await super.findAvailableManagedChangeInputs(userId, basketId, excludeSending, trx)
    return this.setupInput ? outputs.filter(this.setupInput) : outputs
  }

  // Change input allocation
  async allocateChangeInput(
    userId: number,
    basketId: number,
    targetSatoshis: number,
    exactSatoshis: number | undefined,
    excludeSending: boolean,
    transactionId: number
  ): Promise<TableOutput | undefined> {
    const txStatus: string[] = ['completed', 'unproven']
    if (!excludeSending) txStatus.push('sending')
    const outputs = await this.findOutputs({
      partial: { userId, basketId, spendable: true as any },
      txStatus: txStatus as any
    })
    devLog(
      `[StorageExpoSQLite] allocateChangeInput: userId=${userId} basketId=${basketId} target=${targetSatoshis} found ${outputs.length} spendable outputs, satoshis: [${outputs.map(o => o.satoshis).join(',')}]`
    )
    let output: TableOutput | undefined
    let scores: { output: TableOutput; score: number }[] = []
    for (const o of outputs) {
      if (this.setupInput && !this.setupInput(o)) continue
      if (exactSatoshis && o.satoshis === exactSatoshis) {
        output = o
        break
      }
      scores.push({ output: o, score: o.satoshis - targetSatoshis })
    }
    if (!output) {
      scores = scores.sort((a, b) => a.score - b.score)
      const found = scores.find(s => s.score >= 0)
      if (found) {
        output = found.output
      } else if (scores.length > 0) {
        output = scores[scores.length - 1].output
      }
    }
    if (output) {
      await this.updateOutput(output.outputId, { spendable: false, spentBy: transactionId } as any)
    }
    return output
  }

  async countChangeInputs(userId: number, basketId: number, excludeSending: boolean): Promise<number> {
    if (this.setupInput) return (await this.findAvailableManagedChangeInputs(userId, basketId, excludeSending)).length
    const txStatus: string[] = ['completed', 'unproven']
    if (!excludeSending) txStatus.push('sending')
    return await this.countOutputs({
      partial: { userId, basketId, spendable: true as any },
      txStatus: txStatus as any
    })
  }

  // listActions and listOutputs — delegate to SQL-native implementations
  async listActions(auth: AuthId, vargs: Validation.ValidListActionsArgs): Promise<ListActionsResult> {
    if (!auth.userId) throw new Error('WERR_UNAUTHORIZED')
    return await listActionsSql(this, auth, vargs)
  }

  async listOutputs(auth: AuthId, vargs: Validation.ValidListOutputsArgs): Promise<ListOutputsResult> {
    if (!auth.userId) throw new Error('WERR_UNAUTHORIZED')
    return await listOutputsSql(this, auth, vargs)
  }

  async reviewStatus(args: { agedLimit: Date; trx?: TrxToken }): Promise<{ log: string }> {
    return await this.transaction(async trx => {
      const db = this.getDB(trx)
      // Upstream skips txids held by its offline queue; this copy has no queue (README).
      const skipTxids = new Set<string>()
      let log = ''

      const invalid = (await db.getAllAsync(REVIEW_INVALID_REQ_TXS_SQL, [])) as {
        transactionId: number
        txid: string | null
        status: string
      }[]
      const statusById = new Map(invalid.map(tx => [tx.transactionId, tx.status]))
      await failInvalidReqTxs({
        rows: invalid,
        skipTxids,
        fail: async transactionId => {
          await this.updateTransactionStatus('failed', transactionId, undefined, undefined, trx)
          log += `transaction ${transactionId} updated to status of 'failed' was ${statusById.get(transactionId)}\n`
        }
      })

      const failedTxs = (await db.getAllAsync(REVIEW_FAILED_TXS_SQL, [])) as ReviewFailedTx[]
      const reqStatusesByTxid = new Map<string, string[]>()
      for (const tx of failedTxs) {
        if (tx.txid == null || tx.txid === '' || reqStatusesByTxid.has(tx.txid)) continue
        const reqs = (await db.getAllAsync(REVIEW_REQ_STATUSES_SQL, [tx.txid])) as { status: string }[]
        reqStatusesByTxid.set(
          tx.txid,
          reqs.map(row => row.status)
        )
      }
      const { failedTransactionIds, safeFailedTransactionIds } = collectFailedTransactionIds(
        failedTxs,
        reqStatusesByTxid,
        skipTxids
      )

      const outputs = (await db.getAllAsync(REVIEW_OUTPUTS_SQL, [])) as ReviewOutput[]
      for (const output of outputs) {
        const action = outputReviewAction(output, failedTransactionIds, safeFailedTransactionIds)
        if (action === 'restore') {
          await this.updateOutput(output.outputId, { spendable: true, spentBy: undefined }, trx)
          log += `output ${output.outputId} updated to spendable because spentBy is failed\n`
        } else if (action === 'unspend') {
          await this.updateOutput(output.outputId, { spendable: false, spentBy: undefined }, trx)
          log += `output ${output.outputId} updated to not spendable because transaction is failed\n`
        }
      }

      return { log }
    }, args.trx)
  }

  async purgeData(_params: PurgeParams, _trx?: TrxToken): Promise<PurgeResults> {
    return { count: 0, log: '' }
  }

  async adminStats(_adminIdentityKey: string): Promise<AdminStatsResult> {
    throw new Error('Method intentionally not implemented for personal storage.')
  }

  /**
   * Backup defense for pre-scrub rows.
   *
   * Rows written before the write-time scrub landed (2026-08-19) can carry the
   * full EF/rawTx hex in provider error notes. getProvenTxReqsForUser is a
   * SELECT *, so without this a single pre-scrub row would carry that hex
   * straight into a backup chunk.
   */
  async getSyncChunk(args: RequestSyncChunkArgs): Promise<SyncChunk> {
    const chunk = await super.getSyncChunk(args)
    for (const req of chunk.provenTxReqs ?? []) {
      req.history = scrubHistoryJson(req.history) as typeof req.history
    }
    return chunk
  }

  // processSyncChunk — delegate to inherited implementation if available, stub otherwise
  async processSyncChunk(args: RequestSyncChunkArgs, chunk: SyncChunk): Promise<ProcessSyncChunkResult> {
    // The base StorageProvider class provides the implementation via super
    return await super.processSyncChunk(args, chunk)
  }

  // Helper: validate raw transaction (fill from proven if missing)
  private async validateRawTransaction(t: TableTransaction, trx?: TrxToken): Promise<void> {
    if (t.rawTx || !t.txid) return
    const rawTx = await this.getRawTxOfKnownValidTransaction(t.txid, undefined, undefined, trx)
    if (rawTx) t.rawTx = rawTx
  }
}
