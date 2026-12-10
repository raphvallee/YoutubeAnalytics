/**
 * The slice of the expo-sqlite database API the storage layer uses. Kept as an
 * interface so the schema, prefs and commit-protocol logic run in Jest against
 * an in-memory fake (`__tests__/fakes.ts`); `SQLiteDatabase` satisfies it.
 */

export type SqlValue = string | number | null;

export interface SqlDb {
	execAsync(sql: string): Promise<void>;
	runAsync(sql: string, params: SqlValue[]): Promise<unknown>;
	getFirstAsync<T>(sql: string, params: SqlValue[]): Promise<T | null>;
	getAllAsync<T>(sql: string, params: SqlValue[]): Promise<T[]>;
	/** All statements inside run on `tx`, commit together or not at all. */
	withExclusiveTransactionAsync(
		task: (tx: SqlDb) => Promise<void>,
	): Promise<void>;
}
