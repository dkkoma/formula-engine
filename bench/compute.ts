// 50,000行 × 計算式の列30個の compute の時間を測る（SPEC §11）。
// ビルドした dist を使う: pnpm bench（pnpm build の後に実行する）。
import { performance } from "node:perf_hooks";
import { Temporal } from "temporal-polyfill";
import { type ColumnDef, createEngine, type Row, temporalCalendar, type Value } from "../dist/index.js";

const ROWS = 50_000;
const WARMUP = 5;
const RUNS = 15;

// 同じ行の参照の連鎖、IF と比較、&、PREV の累計を混ぜる。定義の順番は計算の順番と逆にしておく。
const formulas: [string, string][] = [
	["f01", "{#a} * 1.1"],
	["f02", "{#a} + {#b} - {#c}"],
	["f03", "({#a} - {#b}) / ({#c} + 1)"],
	["f04", "{#b} ^ 2"],
	["f05", "IF({#a} > {#b}, {#a}, {#b})"],
	["f06", 'IF({#c} = 0, "zero", "nonzero")'],
	["f07", '{#s} & "-" & {#a}'],
	["f08", "PREV(1, 0) + {#a}"],
	["f09", "{#f01} + {#f02}"],
	["f10", "{#f09} * 2"],
	["f11", "{#f10} - {#f03}"],
	["f12", "IF(AND({#f05} > 10, {#flag}), {#f11}, -{#f11})"],
	["f13", '{#f07} & "/" & {#f06}'],
	["f14", "PREV(1, 0) + {#f02}"],
	["f15", "{#f14} / ({#f08} + 1)"],
	["f16", "IFERROR({#a} / {#c}, 0)"],
	["f17", "{#f16} + {#f15}"],
	["f18", "OR({#a} < 10, {#b} > 90)"],
	["f19", "IF({#f18}, {#f17}, 0)"],
	["f20", "{#d} * {#d} + {#a} * {#b}"],
	["f21", "{#f20} - {#f19}"],
	["f22", "{#f21} * 1.08"],
	["f23", 'IF({#f22} >= 1000, "high", IF({#f22} >= 500, "mid", "low"))'],
	["f24", '{#f23} & ":" & {#f22}'],
	["f25", 'SWITCH({#f23}, "high", 3, "mid", 2, 1)'],
	["f26", "{#f25} * {#f01}"],
	["f27", "NOT({#f18})"],
	["f28", "IF({#f27}, {#f26}, {#f21})"],
	["f29", "{#f28} + {#f12} + {#f04}"],
	["f30", "PREV(1, 0) + {#f29}"],
];

const columns: ColumnDef[] = [
	...formulas.map(([id, formula]) => ({ id, formula })).reverse(),
	...["a", "b", "c", "d", "s", "flag"].map((id) => ({ id })),
];

let seed = 1;
const random = () => {
	seed = (seed * 1103515245 + 12345) % 2 ** 31;
	return seed / 2 ** 31;
};
const rows: Row[] = Array.from({ length: ROWS }, () => ({
	a: Math.floor(random() * 100),
	b: Math.round(random() * 10000) / 100,
	c: random() < 0.1 ? null : Math.floor(random() * 10),
	d: random() * 50,
	s: `item${Math.floor(random() * 1000)}`,
	flag: random() < 0.5,
}));

const engine = createEngine({ timeZone: "Asia/Tokyo", columns, calendar: temporalCalendar(Temporal) });
if (Object.keys(engine.errors).length > 0) throw new Error(`登録時のエラー: ${JSON.stringify(engine.errors)}`);

// 計算した値をすべて読み、結果が使われたことと、エラーの数を確かめる。
function check(result: Record<string, Value[]>): { cells: number; errors: number; last: Value | undefined } {
	let cells = 0;
	let errors = 0;
	for (const values of Object.values(result)) {
		for (const v of values) {
			cells++;
			if (v.type === "error") errors++;
		}
	}
	return { cells, errors, last: result.f30?.at(-1) };
}

for (let i = 0; i < WARMUP; i++) check(engine.compute(rows));

const times: number[] = [];
let summary = check(engine.compute(rows));
for (let i = 0; i < RUNS; i++) {
	const start = performance.now();
	const result = engine.compute(rows);
	times.push(performance.now() - start);
	summary = check(result);
}

// PREV の累計が、入力から直接求めた合計と一致することを確かめる。
const sumA = rows.reduce((sum, row) => sum + Number(row.a), 0);
const f08 = engine.compute(rows).f08?.at(-1);
if (f08?.type !== "number" || f08.value !== sumA) throw new Error(`f08 の累計が合わない: ${JSON.stringify(f08)} != ${sumA}`);

times.sort((x, y) => x - y);
const ms = (t: number) => `${t.toFixed(1)} ms`;
console.log(`node ${process.version}, ${ROWS} rows x ${formulas.length} formula columns, ${RUNS} runs after ${WARMUP} warm-up runs`);
console.log(`median ${ms(times[Math.floor(RUNS / 2)]!)}, min ${ms(times[0]!)}, max ${ms(times[RUNS - 1]!)}`);
console.log(`cells ${summary.cells}, error cells ${summary.errors}, last f30 ${JSON.stringify(summary.last)}`);
