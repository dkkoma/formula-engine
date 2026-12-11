import { Temporal } from "temporal-polyfill";
import { expect } from "vitest";
import type { ColumnDef } from "./compiler";
import { type CellInput, createEngine, type EngineOptions } from "./engine";
import { temporalCalendar } from "./temporal-calendar";
import type { Value } from "./values";

export const calendar = temporalCalendar(Temporal);

export function engineWith(columns: ColumnDef[], options: Partial<EngineOptions> = {}) {
	return createEngine({ timeZone: "Asia/Tokyo", calendar, columns, ...options });
}

// 入力の列 a、b、c（と cells のキーの列）と、formula を持つ列 out のエンジンで1行を計算し、out の値を返す。
export function evaluate(formula: string, cells: Record<string, CellInput> = {}): Value {
	const inputs = new Set(["a", "b", "c", ...Object.keys(cells)]);
	const engine = engineWith([...[...inputs].map((id) => ({ id })), { id: "out", formula }]);
	const values = engine.compute([cells]).out;
	if (values?.length !== 1) throw new Error(`out の結果がない: ${JSON.stringify(engine.errors)}`);
	return values[0]!;
}

export const n = (value: number): Value => ({ type: "number", value });
export const s = (value: string): Value => ({ type: "string", value });
export const b = (value: boolean): Value => ({ type: "boolean", value });
export const blank: Value = { type: "blank" };
export const at = (us: number): Value => ({ type: "instant", us });
export const err = (code: string) => expect.objectContaining({ type: "error", code });
