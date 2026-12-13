/**
 * Test helpers: a real SQLite (Node's built-in `node:sqlite`, Node 22.5+)
 * behind the storage layer's `SqlDb` interface, and an in-memory `PackFiles`.
 * The schema and commit-protocol SQL therefore run for real in Jest.
 */

import { sha1 } from "@noble/hashes/legacy.js";
import { bytesToHex } from "@noble/hashes/utils.js";

import type { PackFiles } from "@/storage/packFiles";
import type { SqlDb, SqlValue } from "@/storage/sql";

interface NodeStatement {
	run(...params: SqlValue[]): unknown;
	get(...params: SqlValue[]): unknown;
	all(...params: SqlValue[]): unknown[];
}
interface NodeDatabase {
	exec(sql: string): void;
	prepare(sql: string): NodeStatement;
	close(): void;
}

declare const require: (id: string) => unknown;

export function memoryDb(): SqlDb & { failNextCommit(): void } {
	const { DatabaseSync } = require("node:sqlite") as {
		DatabaseSync: new (path: string) => NodeDatabase;
	};
	const raw = new DatabaseSync(":memory:");
	let failNext = false;
	const plain = (row: unknown) =>
		row === undefined ? null : { ...(row as Record<string, unknown>) };
	const db: SqlDb & { failNextCommit(): void } = {
		execAsync: async (sql) => raw.exec(sql),
		runAsync: async (sql, params) => raw.prepare(sql).run(...params),
		getFirstAsync: async <T>(sql: string, params: SqlValue[]) =>
			plain(raw.prepare(sql).get(...params)) as T | null,
		getAllAsync: async <T>(sql: string, params: SqlValue[]) =>
			raw
				.prepare(sql)
				.all(...params)
				.map(plain) as T[],
		async withExclusiveTransactionAsync(task) {
			raw.exec("BEGIN IMMEDIATE");
			try {
				await task(db);
				if (failNext) {
					failNext = false;
					throw new Error("simulated crash before COMMIT");
				}
				raw.exec("COMMIT");
			} catch (err) {
				raw.exec("ROLLBACK");
				throw err;
			}
		},
		failNextCommit() {
			failNext = true;
		},
	};
	return db;
}

export function memoryFiles(): PackFiles & {
	store: Map<string, Uint8Array>;
} {
	const store = new Map<string, Uint8Array>();
	const get = (name: string) => {
		const bytes = store.get(name);
		if (!bytes) throw new Error(`no such file: ${name}`);
		return bytes;
	};
	return {
		store,
		exists: (name) => store.has(name),
		read: async (name) => get(name).slice(),
		write: async (name, bytes) => {
			store.set(name, bytes.slice());
		},
		move: (from, to) => {
			store.set(to, get(from));
			store.delete(from);
		},
		copy: async (from, to) => {
			store.set(to, get(from).slice());
		},
		delete: (name) => {
			store.delete(name);
		},
		sha1: async (name) => {
			const bytes = store.get(name);
			return bytes ? bytesToHex(sha1(bytes)) : null;
		},
		totalBytes: () => [...store.values()].reduce((n, b) => n + b.byteLength, 0),
	};
}
