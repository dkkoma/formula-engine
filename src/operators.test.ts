import { describe, expect, it } from "vitest";
import { at, b, blank, engineWith, err, evaluate, n, s } from "./testing";

const tokyo = (y: number, m: number, d: number, h = 0) => Date.UTC(y, m - 1, d, h - 9) * 1000;

describe("§6.1 Number", () => {
	it("数値を文字列にするときは有効数字15桁に丸める", () => {
		expect(evaluate('0.1 + 0.2 & ""')).toEqual(s("0.3"));
		expect(evaluate('1 / 3 & ""')).toEqual(s("0.333333333333333"));
		expect(evaluate('123456789012345678 & ""')).toEqual(s("123456789012346000"));
	});

	it("15桁に丸めた後の文字列の形は String() に従う", () => {
		expect(evaluate('1000000000 * 1000000000 * 1000 & ""')).toEqual(s("1e+21"));
		expect(evaluate('1 / 10000000 & ""')).toEqual(s("1e-7"));
	});

	it("計算結果そのものは丸めない", () => {
		expect(evaluate("0.1 + 0.2")).toEqual(n(0.1 + 0.2));
	});

	it("= と <> は15桁に丸めてから比べる", () => {
		expect(evaluate("0.1 + 0.2 = 0.3")).toEqual(b(true));
		expect(evaluate("0.1 + 0.2 <> 0.3")).toEqual(b(false));
		expect(evaluate("0.3 = 0.3000000000001")).toEqual(b(false));
	});

	it("-0 は 0 にそろえる", () => {
		expect(evaluate("-0")).toEqual(n(0));
		expect(evaluate("0 * -1")).toEqual(n(0));
		expect(evaluate("-{#a}", { a: null })).toEqual(n(0));
		expect(evaluate("{#a}", { a: -0 })).toEqual(n(0));
	});

	it("0^0 は 1", () => {
		expect(evaluate("0^0")).toEqual(n(1));
	});

	it("0 による割り算は #DIV/0!", () => {
		expect(evaluate("1 / 0")).toEqual(err("#DIV/0!"));
		expect(evaluate("0 / 0")).toEqual(err("#DIV/0!"));
		expect(evaluate("1 / {#a}", { a: null })).toEqual(err("#DIV/0!"));
	});

	it("それ以外で NaN や ±Infinity になったものは #NUM!", () => {
		expect(evaluate("10^400")).toEqual(err("#NUM!"));
		expect(evaluate("-(10^400)")).toEqual(err("#NUM!"));
		expect(evaluate("(-1)^0.5")).toEqual(err("#NUM!"));
		expect(evaluate("0^-1")).toEqual(err("#NUM!"));
	});
});

describe("§7 算術演算", () => {
	it.each([
		["+", 7, 2, 9],
		["-", 7, 2, 5],
		["*", 7, 2, 14],
		["/", 7, 2, 3.5],
		["^", 7, 2, 49],
	])("%s", (op, x, y, result) => {
		expect(evaluate(`{#a} ${op} {#b}`, { a: x, b: y })).toEqual(n(result));
	});

	it("Blank は 0 として扱う", () => {
		expect(evaluate("{#a} + 1", { a: null })).toEqual(n(1));
		expect(evaluate("2 * {#a}", {})).toEqual(n(0));
	});

	it.each([
		["文字列", "1"],
		["真偽値", true],
		["日時", { type: "instant", us: 0 }],
	] as const)("%s は #VALUE!", (_, value) => {
		expect(evaluate("{#a} + 1", { a: value })).toEqual(err("#VALUE!"));
		expect(evaluate("1 - {#a}", { a: value })).toEqual(err("#VALUE!"));
		expect(evaluate("-{#a}", { a: value })).toEqual(err("#VALUE!"));
		expect(evaluate("+{#a}", { a: value })).toEqual(err("#VALUE!"));
	});

	it("型が合わないエラーの説明文は列を名前で示す", () => {
		const engine = engineWith([{ id: "col_qty", name: "数量" }, { id: "col_x" }, { id: "out", formula: "{#col_qty} * 2" }]);
		expect(engine.compute([{ col_qty: "3" }]).out).toEqual([
			{ type: "error", code: "#VALUE!", message: "{数量} は文字列です" },
		]);
		engine.setColumns([{ id: "col_x" }, { id: "out", formula: "2 * {#col_x}" }]);
		expect(engine.compute([{ col_x: true }]).out).toEqual([
			{ type: "error", code: "#VALUE!", message: "{#col_x} は真偽値です" },
		]);
	});
});

describe("§7 文字列連結", () => {
	it.each([
		["数値は15桁に丸める", 0.1 + 0.2, "0.3"],
		["文字列はそのまま", "x", "x"],
		["真偽値は TRUE / FALSE", true, "TRUE"],
		["Blank は空文字列", null, ""],
		["Instant は timeZone でのオフセット付き ISO 8601", { type: "instant", us: tokyo(2026, 12, 11, 10) }, "2026-12-11T10:00:00+09:00"],
	] as const)("%s", (_, value, text) => {
		expect(evaluate('"[" & {#a} & "]"', { a: value })).toEqual(s(`[${text}]`));
	});

	it("FALSE は FALSE", () => {
		expect(evaluate('FALSE & ""')).toEqual(s("FALSE"));
	});
});

describe("エラーの伝播", () => {
	const e1 = { type: "error", code: "#N/A", message: "1" } as const;
	const e2 = { type: "error", code: "#REF!", message: "2" } as const;

	it.each(["+", "&", "=", "<"])("%s は左から順に最初のエラーを返す", (op) => {
		expect(evaluate(`{#a} ${op} {#b}`, { a: e1, b: e2 })).toEqual(e1);
		expect(evaluate(`1 ${op} {#b}`, { b: e2 })).toEqual(e2);
	});

	it("被演算子のエラーは、型が合わないことより先に返す", () => {
		expect(evaluate('"x" + {#b}', { b: e2 })).toEqual(e2);
	});
});

describe("§7.1 比較", () => {
	describe("Number", () => {
		it.each([
			["1 < 2", true],
			["2 < 1", false],
			["1 <= 1", true],
			["1 >= 2", false],
			["1 > -1", true],
			["0.1 + 0.2 <= 0.3", true],
			["0.1 + 0.2 > 0.3", false],
			["0.1 + 0.2 >= 0.3", true],
		])("%s は %s", (formula, result) => {
			expect(evaluate(formula)).toEqual(b(result));
		});
	});

	describe("String", () => {
		it.each([
			['"a" = "a"', true],
			['"A" = "a"', false],
			['"A" <> "a"', true],
			['"a" < "b"', true],
			['"B" < "a"', true],
			['"Z" > "a"', false],
			['"ab" > "a"', true],
			['"" < "a"', true],
		])("%s は %s", (formula, result) => {
			expect(evaluate(formula)).toEqual(b(result));
		});

		it("Unicode の正規化はしない", () => {
			expect(evaluate("{#a} = {#b}", { a: "が", b: "が" })).toEqual(b(false));
		});

		it("大小は UTF-16 のコード単位の順", () => {
			// U+FF21（全角 A）は U+1F600（😀、上位サロゲート U+D83D）より大きい。
			expect(evaluate("{#a} > {#b}", { a: "Ａ", b: "😀" })).toEqual(b(true));
		});
	});

	describe("Boolean", () => {
		it("= と <> は使える", () => {
			expect(evaluate("TRUE = TRUE")).toEqual(b(true));
			expect(evaluate("TRUE = FALSE")).toEqual(b(false));
			expect(evaluate("TRUE <> FALSE")).toEqual(b(true));
		});

		it.each(["<", ">", "<=", ">="])("%s は #VALUE!", (op) => {
			expect(evaluate(`TRUE ${op} FALSE`)).toEqual(err("#VALUE!"));
		});
	});

	describe("Instant", () => {
		const t = { type: "instant", us: tokyo(2026, 12, 11) } as const;
		const later = { type: "instant", us: tokyo(2026, 12, 11) + 1 } as const;

		it("マイクロ秒単位で正確に比べる", () => {
			expect(evaluate("{#a} = {#b}", { a: t, b: later })).toEqual(b(false));
			expect(evaluate("{#a} < {#b}", { a: t, b: later })).toEqual(b(true));
			expect(evaluate("{#a} >= {#b}", { a: t, b: later })).toEqual(b(false));
			expect(evaluate("{#a} = {#b}", { a: t, b: { ...t } })).toEqual(b(true));
		});
	});

	describe("Blank", () => {
		it.each([
			["0", true],
			['""', true],
			["FALSE", true],
			["1", false],
			['"a"', false],
			["TRUE", false],
		])("Blank = %s は %s", (other, result) => {
			expect(evaluate(`{#a} = ${other}`, { a: null })).toEqual(b(result));
			expect(evaluate(`${other} = {#a}`, { a: null })).toEqual(b(result));
			expect(evaluate(`{#a} <> ${other}`, { a: null })).toEqual(b(!result));
		});

		it("大小比較では相手の型の 0 や空文字列として扱う", () => {
			expect(evaluate("{#a} < 1", { a: null })).toEqual(b(true));
			expect(evaluate("{#a} < -1", { a: null })).toEqual(b(false));
			expect(evaluate("{#a} >= 0", { a: null })).toEqual(b(true));
			expect(evaluate('{#a} < "a"', { a: null })).toEqual(b(true));
			expect(evaluate('"" >= {#a}', { a: null })).toEqual(b(true));
		});

		it("大小比較の相手が Boolean か Instant なら #VALUE!", () => {
			expect(evaluate("{#a} < TRUE", { a: null })).toEqual(err("#VALUE!"));
			expect(evaluate("FALSE <= {#a}", { a: null })).toEqual(err("#VALUE!"));
			expect(evaluate("{#a} < {#b}", { a: null, b: { type: "instant", us: 0 } })).toEqual(err("#VALUE!"));
		});

		it("Blank どうしは等しい", () => {
			expect(evaluate("{#a} = {#b}", {})).toEqual(b(true));
			expect(evaluate("{#a} <> {#b}", {})).toEqual(b(false));
			expect(evaluate("{#a} < {#b}", {})).toEqual(b(false));
			expect(evaluate("{#a} <= {#b}", {})).toEqual(b(true));
		});

		it("Instant と Blank は異なる型として扱う", () => {
			const cells = { a: null, b: { type: "instant", us: 0 } } as const;
			expect(evaluate("{#a} = {#b}", cells)).toEqual(b(false));
			expect(evaluate("{#a} <> {#b}", cells)).toEqual(b(true));
		});
	});

	describe("異なる型", () => {
		it.each([
			['1 = "1"', b(false)],
			['1 <> "1"', b(true)],
			["1 = TRUE", b(false)],
			['"TRUE" = TRUE', b(false)],
			['1 < "1"', err("#VALUE!")],
			['"a" > TRUE', err("#VALUE!")],
		])("%s", (formula, result) => {
			expect(evaluate(formula)).toEqual(result);
		});

		it("Number と Instant", () => {
			expect(evaluate("{#a} = 0", { a: { type: "instant", us: 0 } })).toEqual(b(false));
			expect(evaluate("{#a} > 0", { a: { type: "instant", us: 0 } })).toEqual(err("#VALUE!"));
		});
	});
});

describe("§2.2 行の入力", () => {
	it("number、string、boolean はそのまま Number、String、Boolean にする", () => {
		expect(evaluate("{#a}", { a: 1.5 })).toEqual(n(1.5));
		expect(evaluate("{#a}", { a: "x" })).toEqual(s("x"));
		expect(evaluate("{#a}", { a: false })).toEqual(b(false));
	});

	it("キーがない、null、undefined のセルは Blank", () => {
		expect(evaluate("{#a}", {})).toEqual(blank);
		expect(evaluate("{#a}", { a: null })).toEqual(blank);
		expect(evaluate("{#a}", { a: undefined })).toEqual(blank);
	});

	it("Value の形の値はそのまま受け取る", () => {
		for (const value of [n(1), s("x"), b(true), blank, at(123), { type: "error", code: "#N/A", message: "m" }] as const) {
			expect(evaluate("{#a}", { a: value })).toEqual(value);
		}
	});

	it.each([
		["NaN", Number.NaN],
		["Infinity", Number.POSITIVE_INFINITY],
		["-Infinity", Number.NEGATIVE_INFINITY],
		["Value の NaN", { type: "number", value: Number.NaN }],
		["範囲外の Instant", { type: "instant", us: 2 ** 53 }],
		["範囲外の負の Instant", { type: "instant", us: -(2 ** 53) }],
		["整数でない Instant", { type: "instant", us: 0.5 }],
	] as const)("%s は #NUM!", (_, value) => {
		expect(evaluate("{#a}", { a: value })).toEqual(err("#NUM!"));
	});

	it("範囲の端の Instant は受け取る", () => {
		expect(evaluate("{#a}", { a: at(Number.MAX_SAFE_INTEGER) })).toEqual(at(Number.MAX_SAFE_INTEGER));
		expect(evaluate("{#a}", { a: at(Number.MIN_SAFE_INTEGER) })).toEqual(at(Number.MIN_SAFE_INTEGER));
	});

	it("計算式を持つ列の値と、列の定義にないキーは無視する", () => {
		const engine = engineWith([{ id: "a" }, { id: "out", formula: "{#a} + 1" }]);
		expect(engine.compute([{ a: 1, out: 100, other: 5 }]).out).toEqual([n(2)]);
	});

	it("プロトタイプのプロパティはセルとして読まない", () => {
		const engine = engineWith([{ id: "toString" }, { id: "out", formula: "{#toString}" }]);
		expect(engine.compute([{}]).out).toEqual([blank]);
	});
});
