/**
 * Spikes A, B, D (docs/MOBILE.md §7 M0) and the M3 engine checkpoint. Dev
 * builds only.
 *
 * - A, compute: music and video dashboards on the worker runtime over a 120k
 *   synthetic dataset, cold and warm, with a JS-thread long-task monitor.
 * - B, storage: pack load (native read, copy into the worker, decode there)
 *   against a SQLite read of the same rows plus the copy; and whether the
 *   worker runtime can reach expo-sqlite at all.
 * - D, ingestion memory: a ~100MB synthetic export streamed in 4MB FileHandle
 *   chunks through the core splitter on the worker (peak memory is read with
 *   `adb shell dumpsys meminfo` while it runs).
 * - M3: the real startup path (storage open, pack validate, load) with
 *   timings.
 */

import { musicDashboard } from "@musalytics/core/analytics/dashboard";
import { decodePack } from "@musalytics/core/codec/datasetPack";
import {
	DATASET_SCHEMA_VERSION,
	type StreamRecord,
} from "@musalytics/core/model/types";
import { encodeUtf8 } from "@musalytics/core/text/utf8";
import { File, FileMode, Paths } from "expo-file-system";
import { Redirect } from "expo-router";
import * as SQLite from "expo-sqlite";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { createWorkletRuntime, runOnRuntimeAsync } from "react-native-worklets";

import { AppText } from "@/components/AppText";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Screen } from "@/components/Screen";
import { analytics } from "@/engine/client";
import { startLongTaskMonitor } from "@/engine/longTasks";
import { callEngine, runtimeCreateMs } from "@/engine/runtime";
import type { EncodedPack } from "@/engine/worker/engineCore";
import { useDatasetStore } from "@/state/dataset";
import { space } from "@/theme";

const ROWS = 120_000;
const SEED = 42;
const ALL_TIME = {
	from: 1_577_836_800_000,
	to: 1_577_836_800_000 + 6 * 365 * 86_400_000,
};

const spikePack = () => new File(Paths.document, "spike", "streams-120k.pack");
const spikeExport = () =>
	new File(Paths.document, "spike", "export-100mb.json");

const ms = (n: number) => `${Math.round(n)}ms`;

/** Run `task` under the long-task monitor and report wall time + stalls. */
async function measured<T>(
	task: () => Promise<T>,
): Promise<{ value: T; wall: number; worst: number; long: number }> {
	const stop = startLongTaskMonitor();
	const t0 = performance.now();
	const value = await task();
	const wall = performance.now() - t0;
	const lt = stop();
	return { value, wall, worst: lt.worst, long: lt.count };
}

function rowsToSql(records: StreamRecord[]): unknown[][] {
	return records.map((r) => [
		r.id,
		r.ts,
		r.kind,
		r.videoId,
		r.title,
		r.rawTitle,
		r.artist,
		r.artistKey,
		r.artistConfidence,
		r.channel,
		r.channelId,
		r.adDriven ? 1 : 0,
	]);
}

export default function EngineSpike() {
	const [log, setLog] = useState<{ id: number; text: string }[]>([]);
	const [busy, setBusy] = useState(false);
	const say = (line: string) => {
		console.log(`[spike] ${line}`);
		setLog((l) => [...l, { id: l.length, text: line }]);
	};

	const run = (name: string, task: () => Promise<void>) => async () => {
		if (busy) return;
		setBusy(true);
		say(`--- ${name}`);
		try {
			await task();
		} catch (err) {
			say(`ERROR ${err instanceof Error ? err.message : String(err)}`);
		} finally {
			setBusy(false);
		}
	};

	const synth = run("synth 120k + write pack", async () => {
		const r = await measured(() =>
			callEngine<EncodedPack & { genMs: number }>({
				op: "synth",
				rows: ROWS,
				seed: SEED,
			}),
		);
		const file = spikePack();
		file.parentDirectory.create({ intermediates: true, idempotent: true });
		const t0 = performance.now();
		await file.write(new Uint8Array(r.value.bytes));
		say(
			`gen ${ms(r.value.genMs)}, encode ${ms(r.value.ms)}, ${(r.value.bytes.byteLength / 1048576).toFixed(1)}MB, write ${ms(performance.now() - t0)}; JS worst ${ms(r.worst)}, long ${r.long}`,
		);
	});

	const loadPack = run("B: pack load", async () => {
		const r = await measured(async () => {
			const t0 = performance.now();
			const bytes = await spikePack().bytes();
			const read = performance.now() - t0;
			const t1 = performance.now();
			const res = await callEngine<{ rowCount: number; ms: number }>({
				op: "loadPack",
				bytes: bytes.buffer as ArrayBuffer,
				generation: 1,
			});
			return { read, call: performance.now() - t1, ...res };
		});
		say(
			`pack: read ${ms(r.value.read)}, copy+decode ${ms(r.value.call)} (decode ${ms(r.value.ms)}), total ${ms(r.wall)}, rows ${r.value.rowCount}; JS worst ${ms(r.worst)}, long ${r.long}`,
		);
	});

	const dashboards = run("A: dashboards", async () => {
		for (const pass of ["cold", "warm"]) {
			for (const request of [
				{ name: "musicDashboard" as const, range: ALL_TIME },
				{
					name: "videoDashboard" as const,
					range: ALL_TIME,
					bucket: "month" as const,
				},
			]) {
				const r = await measured(() =>
					callEngine<{ ms: number }>({
						op: "query",
						generation: 1,
						request,
					}),
				);
				say(
					`${pass} ${request.name}: worker ${ms(r.value.ms)}, round trip ${ms(r.wall)}; JS worst ${ms(r.worst)}, long ${r.long}`,
				);
			}
		}
	});

	const sqlite = run("B: SQLite read + copy", async () => {
		const db = await SQLite.openDatabaseAsync("spike.db");
		await db.execAsync(
			"PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS streams (id TEXT PRIMARY KEY, ts REAL, kind TEXT, videoId TEXT, title TEXT, rawTitle TEXT, artist TEXT, artistKey TEXT, artistConfidence TEXT, channel TEXT, channelId TEXT, adDriven INTEGER);",
		);
		const count = await db.getFirstAsync<{ n: number }>(
			"SELECT count(*) AS n FROM streams",
		);
		if ((count?.n ?? 0) < ROWS) {
			// One-off setup, not measured: decode the pack here and insert.
			const records = decodePack(await spikePack().bytes());
			const rows = rowsToSql(records);
			const t0 = performance.now();
			await db.withExclusiveTransactionAsync(async (tx) => {
				await tx.execAsync("DELETE FROM streams");
				const stmt = await tx.prepareAsync(
					"INSERT INTO streams VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
				);
				for (const row of rows)
					await stmt.executeAsync(row as SQLite.SQLiteBindValue[]);
				await stmt.finalizeAsync();
			});
			say(
				`setup: inserted ${rows.length} rows in ${ms(performance.now() - t0)}`,
			);
		}
		const r = await measured(async () => {
			const t0 = performance.now();
			const raw = await db.getAllAsync<Record<string, unknown>>(
				"SELECT * FROM streams ORDER BY ts",
			);
			const read = performance.now() - t0;
			const t1 = performance.now();
			const rows = raw.map(
				(x) =>
					({ ...x, adDriven: x.adDriven === 1 }) as unknown as StreamRecord,
			);
			const map = performance.now() - t1;
			const t2 = performance.now();
			await callEngine({ op: "loadRows", rows, generation: 1 });
			return { read, map, copy: performance.now() - t2, n: rows.length };
		});
		say(
			`sqlite: read ${ms(r.value.read)}, map ${ms(r.value.map)}, copy into worker ${ms(r.value.copy)}, total ${ms(r.wall)}, rows ${r.value.n}; JS worst ${ms(r.worst)}, long ${r.long}`,
		);
		await db.closeAsync();
	});

	const sqliteProbe = run("B: SQLite from worker?", async () => {
		const rt = createWorkletRuntime({ name: "spike-probe" });
		const result = await runOnRuntimeAsync(rt, () => {
			"worklet";
			const g = globalThis as Record<string, unknown>;
			const expo = g.expo as { modules?: Record<string, unknown> } | undefined;
			return {
				expoGlobal: typeof expo,
				sqliteModule: typeof expo?.modules?.ExpoSQLite,
				nativeModuleProxy: typeof g.nativeModuleProxy,
				turbo: typeof g.__turboModuleProxy,
			};
		});
		say(`worker globals: ${JSON.stringify(result)}`);
	});

	const ingest = run("D: 100MB streaming ingest", async () => {
		const file = spikeExport();
		if (!file.exists || file.size < 90 * 1048576) {
			file.parentDirectory.create({ intermediates: true, idempotent: true });
			file.create({ overwrite: true });
			const h = file.open(FileMode.ReadWrite);
			const per = 4000;
			let written = 0;
			for (let start = 0; written < 100 * 1048576; start += per) {
				if (start > 0) await h.writeBytes(encodeUtf8(",\n"));
				const chunk = await callEngine<ArrayBuffer>({
					op: "synthExport",
					start,
					count: per,
					seed: SEED,
				});
				await h.writeBytes(new Uint8Array(chunk));
				written += chunk.byteLength;
			}
			await h.writeBytes(encodeUtf8("\n]\n"));
			h.close();
			say(`generated ${(file.size / 1048576).toFixed(1)}MB export`);
		}
		const r = await measured(async () => {
			await callEngine({ op: "ingestBegin" });
			const h = file.open(FileMode.ReadOnly);
			const CHUNK = 4 * 1048576;
			let chunks = 0;
			for (;;) {
				const bytes = await h.readBytes(CHUNK);
				if (bytes.byteLength === 0) break;
				await callEngine({
					op: "ingestChunk",
					bytes: bytes.buffer as ArrayBuffer,
				});
				chunks += 1;
			}
			h.close();
			const end = await callEngine<{
				rows: number;
				elements: number;
				bytes: number;
			}>({
				op: "ingestEnd",
			});
			return { chunks, ...end };
		});
		say(
			`ingest: ${(r.value.bytes / 1048576).toFixed(1)}MB in ${r.value.chunks} chunks, ${r.value.elements} elements, ${r.value.rows} rows, ${ms(r.wall)}; JS worst ${ms(r.worst)}, long ${r.long}`,
		);
	});

	const profile = run("profile musicDashboard parts (worker)", async () => {
		const m = useDatasetStore.getState().meta;
		if (!m) throw new Error("No library");
		const idle = await measured(
			() => new Promise((res) => setTimeout(res, 3000)),
		);
		say(`idle 3s: JS worst ${ms(idle.worst)}, long ${idle.long}`);
		const r = await callEngine<Record<string, number>>({
			op: "profile",
			range: { from: m.minTs, to: m.maxTs },
		});
		say(
			Object.entries(r)
				.map(([k, v]) => `${k} ${v}`)
				.join(", "),
		);
	});

	const onJsThread = run("reference: musicDashboard on JS thread", async () => {
		const records = decodePack(await spikePack().bytes());
		const t0 = performance.now();
		musicDashboard(records, ALL_TIME);
		say(
			`JS thread musicDashboard: ${ms(performance.now() - t0)} (what the worker saves)`,
		);
	});

	const lastLoad = useDatasetStore((st) => st.lastLoad);
	const status = useDatasetStore((st) => st.status);
	const meta = useDatasetStore((st) => st.meta);

	const commitSynth = run(
		"M3: commit synthetic 120k as the library",
		async () => {
			const t0 = performance.now();
			const pack = await callEngine<EncodedPack>({
				op: "synth",
				rows: ROWS,
				seed: SEED,
			});
			const t1 = performance.now();
			await useDatasetStore.getState().commitPending(
				pack,
				{
					key: "dataset",
					schemaVersion: DATASET_SCHEMA_VERSION,
					importedAt: Date.now(),
					fileCount: 0,
					rowCount: pack.rowCount,
					musicCount: pack.musicCount,
					youtubeCount: pack.youtubeCount,
					droppedCount: 0,
					duplicateCount: 0,
					unattributedMusic: 0,
					minTs: pack.minTs ?? 0,
					maxTs: pack.maxTs ?? 0,
					prefixesSeen: [],
				},
				[],
			);
			say(
				`synth+encode ${ms(t1 - t0)}, commit (tmp write + tx + rename + adopt) ${ms(performance.now() - t1)}, sha1 ${pack.sha1.slice(0, 10)}`,
			);
		},
	);

	const coldLoad = run("M3: startup load path", async () => {
		await useDatasetStore.getState().load();
		const l = useDatasetStore.getState().lastLoad;
		say(
			l
				? `load: open ${ms(l.openMs)}, validate ${ms(l.validateMs)}, read ${ms(l.readMs)}, engine ${ms(l.engineMs)} (handoff ${ms(l.handoffMs)}), total ${ms(l.totalMs)}; JS worst ${ms(l.worstStallMs)}, long ${l.longTasks}; ${l.recovery}`
				: `load failed: ${useDatasetStore.getState().error}`,
		);
	});

	const clientRun = run("M3: dashboards through the client", async () => {
		const m = useDatasetStore.getState().meta;
		if (!m) throw new Error("No library");
		const range = { from: m.minTs, to: m.maxTs };
		for (const pass of ["first", "cached"]) {
			const r = await measured(() =>
				Promise.all([
					analytics.runAnalytics({ name: "musicDashboard", range }),
					analytics.runAnalytics({
						name: "videoDashboard",
						range,
						bucket: "month",
					}),
				]),
			);
			say(
				`${pass}: music+video ${ms(r.wall)}; JS worst ${ms(r.worst)}, long ${r.long}; cache ${analytics.cacheSize()}`,
			);
		}
	});

	// Release-build benchmarks: EXPO_PUBLIC_ENGINE_BENCH=1 at build time.
	if (!__DEV__ && process.env.EXPO_PUBLIC_ENGINE_BENCH !== "1") {
		return <Redirect href="/music" />;
	}
	return (
		<Screen testID="engine-spike">
			<Card
				title="Library engine (M3)"
				subtitle={`${status}${meta ? `, ${meta.rowCount} rows` : ""}${busy ? ", running" : ""}`}
			>
				<View style={styles.buttons}>
					<Button label="Commit synthetic 120k" onPress={commitSynth} />
					<Button label="Startup load" onPress={coldLoad} variant="secondary" />
					<Button
						label="Client dashboards"
						onPress={clientRun}
						variant="secondary"
					/>
				</View>
				{lastLoad ? (
					<AppText variant="caption" tone="muted">
						{`Last load ${ms(lastLoad.totalMs)} (engine ${ms(lastLoad.engineMs)}), worst JS stall ${ms(lastLoad.worstStallMs)}; runtime create ${runtimeCreateMs === null ? "-" : ms(runtimeCreateMs)}`}
					</AppText>
				) : null}
			</Card>
			<Card title="Engine spikes" subtitle={busy ? "running" : "idle"}>
				<View style={styles.buttons}>
					<Button label="Synth 120k" onPress={synth} />
					<Button label="B pack load" onPress={loadPack} variant="secondary" />
					<Button
						label="A dashboards"
						onPress={dashboards}
						variant="secondary"
					/>
					<Button label="B SQLite" onPress={sqlite} variant="secondary" />
					<Button
						label="B worker SQLite?"
						onPress={sqliteProbe}
						variant="secondary"
					/>
					<Button label="D ingest 100MB" onPress={ingest} variant="secondary" />
					<Button label="Profile" onPress={profile} variant="secondary" />
					<Button
						label="JS-thread reference"
						onPress={onJsThread}
						variant="secondary"
					/>
				</View>
			</Card>
			<Card title="Log">
				{log.map((line) => (
					<AppText key={line.id} variant="caption">
						{line.text}
					</AppText>
				))}
			</Card>
		</Screen>
	);
}

const styles = StyleSheet.create({
	buttons: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
});
