/**
 * Main-thread client for the ingestion worker.
 * One worker per request, terminated on completion.
 */

import type { FileVerdict } from "@musalytics/core/ingestion/detect";
import type { IngestProgress } from "@musalytics/core/ingestion/progressText";

import type { CommitOptions, IngestSummary } from "@/db/db";
import type { LibraryExport } from "@/db/library";

import type {
	ExpandedFile,
	IngestRequest,
	IngestResponse,
} from "./ingestion.worker";

export type { ExpandedFile, IngestProgress, LibraryExport };

export interface IngestResult {
	summary: IngestSummary;
	verdicts: FileVerdict[];
}

function newWorker(): Worker {
	return new Worker(new URL("./ingestion.worker.ts", import.meta.url), {
		type: "module",
	});
}

function onMessage<T>(
	worker: Worker,
	resolve: (value: T) => void,
	reject: (err: Error) => void,
	handlers: { onProgress?: (p: IngestProgress) => void },
	select: (msg: IngestResponse) => T | null,
) {
	return (event: MessageEvent<IngestResponse>) => {
		const msg = event.data;
		if (msg.type === "progress") {
			handlers.onProgress?.(msg);
			return;
		}
		if (msg.type === "error") {
			worker.terminate();
			reject(new Error(msg.message));
			return;
		}
		const value = select(msg);
		if (value !== null) {
			worker.terminate();
			resolve(value);
		}
	};
}

/**
 * Decide what each file is, without importing anything.
 * Runs against the head of each file, so it is safe to call on a large drop.
 */
export function classifyFiles(
	files: File[],
	handlers: { onProgress?: (p: IngestProgress) => void } = {},
): Promise<FileVerdict[]> {
	return new Promise((resolve, reject) => {
		const worker = newWorker();
		worker.onmessage = onMessage(worker, resolve, reject, handlers, (msg) =>
			msg.type === "verdicts" ? msg.verdicts : null,
		);
		worker.onerror = (event) => {
			worker.terminate();
			reject(new Error(event.message || "Worker crashed"));
		};
		const request: IngestRequest = { type: "classify", files };
		worker.postMessage(request);
	});
}

/** True when a picked file might be a zip, so it is worth opening. */
export function maybeZip(file: File): boolean {
	return /\.zip$/i.test(file.name) || /zip/i.test(file.type);
}

/**
 * Expand Takeout `.zip` files into the history and playlist files inside
 * them (docs/MOBILE.md §2.5), in the worker. Other files, and Musalytics
 * library files, come back as themselves.
 */
export function expandFiles(files: File[]): Promise<ExpandedFile[]> {
	if (!files.some(maybeZip)) {
		return Promise.resolve(
			files.map((file) => ({ source: file.name, zip: false, files: [file] })),
		);
	}
	return new Promise((resolve, reject) => {
		const worker = newWorker();
		worker.onmessage = onMessage(worker, resolve, reject, {}, (msg) =>
			msg.type === "expanded" ? msg.groups : null,
		);
		worker.onerror = (event) => {
			worker.terminate();
			reject(new Error(event.message || "Worker crashed"));
		};
		const request: IngestRequest = { type: "expand", files };
		worker.postMessage(request);
	});
}

/** Parse, normalize and commit the given files in one transaction. */
export function ingestFiles(
	files: File[],
	options: CommitOptions,
	handlers: { onProgress?: (p: IngestProgress) => void } = {},
): Promise<IngestResult> {
	return new Promise((resolve, reject) => {
		const worker = newWorker();
		worker.onmessage = onMessage(worker, resolve, reject, handlers, (msg) =>
			msg.type === "done"
				? { summary: msg.summary, verdicts: msg.verdicts }
				: null,
		);
		worker.onerror = (event) => {
			worker.terminate();
			reject(new Error(event.message || "Worker crashed"));
		};
		const request: IngestRequest = { type: "ingest", files, options };
		worker.postMessage(request);
	});
}

/**
 * Build the library export file (docs/MOBILE.md §6.9) in the worker, which
 * reads IndexedDB itself, and hand back its bytes and suggested name.
 */
export function exportLibraryFile(
	createdAt = Date.now(),
): Promise<LibraryExport> {
	return new Promise((resolve, reject) => {
		const worker = newWorker();
		worker.onmessage = onMessage(worker, resolve, reject, {}, (msg) =>
			msg.type === "exported" ? msg.file : null,
		);
		worker.onerror = (event) => {
			worker.terminate();
			reject(new Error(event.message || "Worker crashed"));
		};
		const request: IngestRequest = { type: "exportLibrary", createdAt };
		worker.postMessage(request);
	});
}
