import type { CalendarAdapter, Context } from "./calendar";
import { type ColumnDef, type ColumnId, compilePlan, type Plan, ROW_OFFSET_SIGNATURES } from "./compiler";
import { copySignature, customFunction } from "./functions/custom";
import { BUILTINS } from "./functions/index";
import type { Builtin, CustomFunction, Signature } from "./functions/types";
import { type TemporalLike, temporalCalendar } from "./temporal-calendar";
import { BLANK, type ErrorValue, fromInput, type Value } from "./values";

export type CellInput = Value | number | string | boolean | null | undefined;
export type Row = Record<ColumnId, CellInput>;
export type ComputeResult = Record<ColumnId, Value[]>;
export type ComputeOptions = Record<string, never>;

export type EngineOptions = { timeZone: string; columns: ColumnDef[]; calendar?: CalendarAdapter };

export interface Engine {
	readonly errors: Record<ColumnId, ErrorValue>;
	setColumns(columns: ColumnDef[]): Record<ColumnId, ErrorValue>;
	registerFunction(name: string, impl: CustomFunction, signature: Signature): Record<ColumnId, ErrorValue>;
	compute(rows: Row[], options?: ComputeOptions): ComputeResult;
	signatures(): Record<string, Signature>;
}

const FUNCTION_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function createEngine(options: EngineOptions): Engine {
	const calendar = options.calendar ?? defaultCalendar();
	const { timeZone } = options;
	if (typeof timeZone !== "string" || !calendar.isValidTimeZone(timeZone)) {
		throw new TypeError(`timeZone「${String(timeZone)}」は IANA のタイムゾーン名として使えません`);
	}
	const ctx: Context = { timeZone, calendar };
	const custom = new Map<string, Builtin>();
	const functions = () => new Map([...Object.entries(BUILTINS), ...custom]);
	let columns = checkColumns(options.columns);
	let plan = compilePlan(columns, functions(), ctx);

	return {
		get errors() {
			return plan.errors;
		},
		setColumns(next) {
			columns = checkColumns(next);
			plan = compilePlan(columns, functions(), ctx);
			return plan.errors;
		},
		registerFunction(name, impl, signature) {
			if (typeof name !== "string" || !FUNCTION_NAME.test(name)) {
				throw new TypeError(`関数名「${String(name)}」は [A-Za-z_][A-Za-z0-9_]* の形にしてください`);
			}
			const upper = name.toUpperCase();
			if (Object.hasOwn(BUILTINS, upper) || Object.hasOwn(ROW_OFFSET_SIGNATURES, upper)) {
				throw new TypeError(`${upper} は組み込み関数と同じ名前です`);
			}
			if (typeof impl !== "function") throw new TypeError("impl には関数を渡してください");
			custom.set(upper, customFunction(impl, signature));
			plan = compilePlan(columns, functions(), ctx);
			return plan.errors;
		},
		compute(rows) {
			return run(plan, rows);
		},
		signatures() {
			const signatures = [
				...[...functions()].map(([name, entry]) => [name, entry.signature] as const),
				...Object.entries(ROW_OFFSET_SIGNATURES),
			];
			return Object.fromEntries(signatures.map(([name, signature]) => [name, copySignature(signature)]));
		},
	};
}

function isTemporal(x: unknown): x is TemporalLike {
	return typeof x === "object" && x !== null && "Instant" in x;
}

function defaultCalendar(): CalendarAdapter {
	const T: unknown = Reflect.get(globalThis, "Temporal");
	if (!isTemporal(T)) throw new TypeError("実行環境に Temporal がないので、calendar を渡してください");
	return temporalCalendar(T);
}

function checkColumns(columns: readonly ColumnDef[]): ColumnDef[] {
	const ids = new Set<ColumnId>();
	for (const { id } of columns) {
		if (ids.has(id)) throw new TypeError(`列ID「${id}」が重複しています`);
		ids.add(id);
	}
	return columns.map((column) => ({ ...column }));
}

function run(plan: Plan, rows: readonly Row[]): ComputeResult {
	const n = rows.length;
	const data: Value[][] = new Array(plan.slotCount);
	for (const { id, slot } of plan.inputs) {
		const values = new Array<Value>(n);
		rows.forEach((row, r) => {
			values[r] = fromInput(Object.hasOwn(row, id) ? row[id] : undefined);
		});
		data[slot] = values;
	}
	for (const step of plan.steps) {
		const values = new Array<Value>(n);
		data[step.slot] = values;
		if (step.kind === "error") values.fill(step.error);
		else if (step.direction === "next") for (let r = n - 1; r >= 0; r--) values[r] = step.node(data, r);
		else for (let r = 0; r < n; r++) values[r] = step.node(data, r);
	}
	return Object.fromEntries(plan.outputs.map(({ id, slot }) => [id, data[slot]!]));
}

export function toRows(result: ComputeResult): Record<ColumnId, Value>[] {
	const columns = Object.entries(result);
	const length = columns[0]?.[1].length ?? 0;
	return Array.from({ length }, (_, r) => Object.fromEntries(columns.map(([id, values]) => [id, values[r] ?? BLANK])));
}
