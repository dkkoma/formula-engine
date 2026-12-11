import type { CalendarAdapter, Context } from "./calendar";
import { type ColumnDef, type ColumnId, compilePlan, type Plan } from "./compiler";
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
	compute(rows: Row[], options?: ComputeOptions): ComputeResult;
}

export function createEngine(options: EngineOptions): Engine {
	const calendar = options.calendar ?? defaultCalendar();
	const { timeZone } = options;
	if (typeof timeZone !== "string" || !calendar.isValidTimeZone(timeZone)) {
		throw new TypeError(`timeZone「${String(timeZone)}」は IANA のタイムゾーン名として使えません`);
	}
	const ctx: Context = { timeZone, calendar };
	let plan = compilePlan(checkColumns(options.columns), ctx);

	return {
		get errors() {
			return plan.errors;
		},
		setColumns(columns) {
			plan = compilePlan(checkColumns(columns), ctx);
			return plan.errors;
		},
		compute(rows) {
			return run(plan, rows);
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
