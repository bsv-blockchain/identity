/** A value bound to a `?` in the SQL. From bsv-wallet's methods/offlineActions.ts, which is not vendored. */
export type BindValue = string | number | null

/**
 * The part of expo-sqlite's SQLiteDatabase the read helpers use. `params` is required: expo-sqlite's
 * array-form overload takes it as required, so an optional one would not be assignable from it.
 */
export type QueryDb = {
  getAllAsync(sql: string, params: BindValue[]): Promise<unknown[]>
}
