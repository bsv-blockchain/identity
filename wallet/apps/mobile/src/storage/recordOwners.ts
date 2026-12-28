// These tables predate encrypted storage. Optional newer tables may
// still be added by migrations, but a missing core table means lost history.
export function hasWalletSchema(names: Set<string>) {
  return ['users', 'settings', 'key_value_store', 'certificates', 'certificate_fields', 'transactions', 'outputs',
    'output_baskets', 'proven_txs', 'proven_tx_reqs'].every(name => names.has(name));
}

// Older files may lack foreign key declarations. Check every user-scoped
// table directly, including tables introduced after this version shipped.
export async function recordsHaveOwner(db: {
  getAllAsync<T>(sql: string): Promise<T[]>;
  getFirstAsync<T>(sql: string): Promise<T | null>;
}) {
  const tables = await db.getAllAsync<{ name: string }>(
    `SELECT m.name FROM sqlite_master m JOIN pragma_table_info(m.name) p
     WHERE m.type='table' AND m.name <> 'users' AND p.name='userId' COLLATE NOCASE`
  );
  for (const { name } of tables) {
    const table = '"' + name.replaceAll('"', '""') + '"';
    if (await db.getFirstAsync(`SELECT 1 FROM ${table} AS r
      WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.userId = r.userId) LIMIT 1`)) return false;
  }
  return true;
}
