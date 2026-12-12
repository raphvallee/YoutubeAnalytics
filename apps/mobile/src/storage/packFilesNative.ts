/**
 * `PackFiles` on expo-file-system (the `File` / `Directory` API). Reads and
 * hashes are native: the bytes of a pack never become JS objects on the RN
 * runtime, they are handed to the worker as one ArrayBuffer.
 */

import { Directory, File, Paths } from "expo-file-system";

import type { PackFiles } from "./packFiles";

export function nativePackFiles(
	dir: Directory = new Directory(Paths.document, "packs"),
): PackFiles {
	const ensureDir = () => {
		if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
	};
	const file = (name: string) => new File(dir, name);
	return {
		exists: (name) => file(name).exists,
		read: (name) => file(name).bytes(),
		write: async (name, bytes) => {
			ensureDir();
			const f = file(name);
			f.create({ overwrite: true });
			await f.write(bytes);
		},
		move: (from, to) => {
			const target = file(to);
			if (target.exists) target.delete();
			file(from).moveSync(target);
		},
		copy: async (from, to) => {
			const target = file(to);
			if (target.exists) target.delete();
			await file(from).copy(target);
		},
		delete: (name) => {
			const f = file(name);
			if (f.exists) f.delete();
		},
		sha1: async (name) => {
			const f = file(name);
			if (!f.exists) return null;
			return (await f.digest("SHA-1")).toLowerCase();
		},
		totalBytes: () => {
			if (!dir.exists) return 0;
			let total = 0;
			for (const entry of dir.list()) {
				if (entry instanceof File) total += entry.size;
			}
			return total;
		},
	};
}
