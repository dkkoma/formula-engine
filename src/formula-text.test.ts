import { describe, expect, it } from "vitest";
import type { ColumnDef } from "./compiler";
import { toDisplayFormula, toStoredFormula } from "./formula-text";
import { engineWith, err } from "./testing";

const columns: ColumnDef[] = [
	{ id: "col_qty", name: "数量" },
	{ id: "col_price", name: "単価 (税込)" },
	{ id: "col_nameless" },
	{ id: "col_dup1", name: "重複" },
	{ id: "col_dup2", name: "重複" },
	{ id: "col_brace", name: "a}b" },
	{ id: "col_hash", name: "#1" },
];

describe("toStoredFormula", () => {
	it("{列名} を {#列ID} に書き換え、それ以外はそのまま残す", () => {
		expect(toStoredFormula('if( {数量}>0 ,\t{単価 (税込)} * {数量} , "{数量}" )', columns)).toEqual({
			ok: true,
			value: 'if( {#col_qty}>0 ,\t{#col_price} * {#col_qty} , "{数量}" )',
		});
	});

	it("すでに {#列ID} の形の参照はそのまま残す", () => {
		expect(toStoredFormula("{#col_qty} + {数量} + {#unknown}", columns)).toEqual({
			ok: true,
			value: "{#col_qty} + {#col_qty} + {#unknown}",
		});
	});

	it("字句のエラーを返す", () => {
		expect(toStoredFormula("{数量} + {単価", columns)).toEqual({
			ok: false,
			error: expect.objectContaining({ code: "#ERROR!", start: 7, end: 10 }),
		});
	});

	it("構文のエラーは返さない", () => {
		expect(toStoredFormula("{数量} +", columns)).toEqual({ ok: true, value: "{#col_qty} +" });
	});

	it("存在しない列名は #NAME? で、位置を返す", () => {
		expect(toStoredFormula("{数量} + {重さ}", columns)).toEqual({
			ok: false,
			error: expect.objectContaining({ code: "#NAME?", start: 7, end: 11 }),
		});
	});

	it("同じ名前の列が複数あれば、どの列か決められないので #NAME?", () => {
		expect(toStoredFormula("{重複}", columns)).toEqual({ ok: false, error: expect.objectContaining({ code: "#NAME?" }) });
	});
});

describe("toDisplayFormula", () => {
	it("{#列ID} を {列名} に書き換え、それ以外はそのまま残す", () => {
		expect(toDisplayFormula('IF({#col_qty}>0,{#col_price}  *  {#col_qty}, "{#col_qty}")', columns)).toBe(
			'IF({数量}>0,{単価 (税込)}  *  {数量}, "{#col_qty}")',
		);
	});

	it("存在しない列IDや name のない列の参照は {#列ID} のまま残す", () => {
		expect(toDisplayFormula("{#unknown} + {#col_nameless}", columns)).toBe("{#unknown} + {#col_nameless}");
	});

	it("名前で書き戻せない列の参照は {#列ID} のまま残す", () => {
		expect(toDisplayFormula("{#col_dup1} + {#col_brace} + {#col_hash}", columns)).toBe(
			"{#col_dup1} + {#col_brace} + {#col_hash}",
		);
	});

	it("字句解析できなければ元の文字列をそのまま返す", () => {
		expect(toDisplayFormula("{#col_qty} + {abc", columns)).toBe("{#col_qty} + {abc");
	});

	it.each([
		"{#col_qty} * {#col_price}",
		"{#unknown}+{#col_nameless}",
		"{#col_dup2} & {#col_brace} & {#col_hash}",
		'  SUM( {#col_qty} , "{a}" )  ',
	])("toStoredFormula で元の式に戻る: %s", (formula) => {
		expect(toStoredFormula(toDisplayFormula(formula, columns), columns)).toEqual({ ok: true, value: formula });
	});
});

describe("エンジンは保存形式だけを扱う", () => {
	it("登録する式に {列名} の形の参照があれば #NAME?", () => {
		expect(engineWith([...columns, { id: "x", formula: "{数量} * 2" }]).errors).toEqual({ x: err("#NAME?") });
		expect(engineWith([...columns, { id: "x", formula: "{#col_qty} * 2" }]).errors).toEqual({});
	});
});
