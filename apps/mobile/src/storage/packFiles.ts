/**
 * The file side of the pack store (docs/MOBILE.md §2.4):
 *
 *   <documents>/packs/streams.pack        current dataset rows
 *   <documents>/packs/streams.pack.tmp    a commit in flight
 *   <documents>/packs/streams.prev.pack   the previous generation (fallback)
 *   <documents>/packs/snap-<id>.pack      one file per snapshot
 *
 * `PackFiles` is the interface the commit protocol works against; the
 * expo-file-system implementation is in `packFilesNative.ts`, Jest uses an
 * in-memory fake.
 */

export const STREAMS = "streams.pack";
export const STREAMS_TMP = "streams.pack.tmp";
export const STREAMS_PREV = "streams.prev.pack";
export const snapshotPack = (id: string) => `snap-${id}.pack`;

export interface PackFiles {
	exists(name: string): boolean;
	read(name: string): Promise<Uint8Array>;
	/** Create or overwrite `name` with `bytes`. */
	write(name: string, bytes: Uint8Array): Promise<void>;
	/** Rename, replacing `to` when it exists. */
	move(from: string, to: string): void;
	copy(from: string, to: string): Promise<void>;
	delete(name: string): void;
	/** Lowercase hex SHA-1 of the file, or null when it does not exist. */
	sha1(name: string): Promise<string | null>;
	/** Total bytes of every pack file (the storage card). */
	totalBytes(): number;
}
