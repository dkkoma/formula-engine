import { describe, expect, it } from "vitest";
import { blank, err, evaluate, n } from "../testing";

const errorCell = { type: "error", code: "#N/A", message: "セルのエラー" } as const;

describe("SUM", () => {
	it.each([
		["SUM(1, 2, 3)", n(6)],
		["SUM(0.1, 0.2)", n(0.1 + 0.2)],
		["SUM(-5)", n(-5)],
	])("%s", (formula, value) => {
		expect(evaluate(formula)).toEqual(value);
	});

	it("Blank は 0 として扱う", () => {
		expect(evaluate("SUM({#a}, 1)", { a: null })).toEqual(n(1));
		expect(evaluate("SUM({#a})", { a: null })).toEqual(n(0));
	});
});

describe("MIN と MAX", () => {
	it.each([
		["MIN(3, 1, 2)", n(1)],
		["MAX(3, 1, 2)", n(3)],
		["MIN(-1, -5)", n(-5)],
		["MAX(-1, -5)", n(-1)],
	])("%s", (formula, value) => {
		expect(evaluate(formula)).toEqual(value);
	});

	it("Blank の引数は無視する（0 として扱わない）", () => {
		expect(evaluate("MIN({#a}, 5)", { a: null })).toEqual(n(5));
		expect(evaluate("MAX({#a}, -1)", { a: null })).toEqual(n(-1));
	});

	it("すべて Blank なら Blank", () => {
		expect(evaluate("MIN({#a}, {#b})")).toEqual(blank);
		expect(evaluate("MAX({#a})")).toEqual(blank);
	});

	it("Blank 以外の数値でない引数は #VALUE!", () => {
		expect(evaluate('MIN({#a}, "1")')).toEqual(err("#VALUE!"));
		expect(evaluate("MAX(TRUE, 1)")).toEqual(err("#VALUE!"));
	});
});

describe("ABS", () => {
	it.each([
		["ABS(-2.5)", n(2.5)],
		["ABS(3)", n(3)],
		["ABS(0)", n(0)],
	])("%s", (formula, value) => {
		expect(evaluate(formula)).toEqual(value);
	});
});

describe("ROUND", () => {
	it.each([
		["ROUND(2.5)", n(3)],
		["ROUND(-2.5)", n(-3)],
		["ROUND(2.4)", n(2)],
		["ROUND(1.25, 1)", n(1.3)],
		["ROUND(-1.25, 1)", n(-1.3)],
		["ROUND(1234.5, -2)", n(1200)],
		["ROUND(1250, -2)", n(1300)],
		["ROUND(3.14159, 3)", n(3.142)],
	])("%s", (formula, value) => {
		expect(evaluate(formula)).toEqual(value);
	});

	it("2進数の誤差で切り捨て側に丸めない", () => {
		expect(evaluate("ROUND(2.675, 2)")).toEqual(n(2.68));
		expect(evaluate("ROUND(1.005, 2)")).toEqual(n(1.01));
		expect(evaluate("ROUND(-1.005, 2)")).toEqual(n(-1.01));
	});

	it("-0 にしない", () => {
		// toEqual は -0 と 0 を区別する。
		expect(evaluate("ROUND(-0.4)")).toEqual(n(0));
		expect(evaluate("ROUNDDOWN(-0.4)")).toEqual(n(0));
	});

	it("桁数の小数は 0 の方へ切り捨てる", () => {
		expect(evaluate("ROUND(1.55, 1.9)")).toEqual(n(1.6));
		expect(evaluate("ROUND(1250, -2.9)")).toEqual(n(1300));
	});

	it("桁数が Blank なら 0", () => {
		expect(evaluate("ROUND(2.5, {#a})", { a: null })).toEqual(n(3));
	});

	it("桁数が大きくても値を壊さない", () => {
		expect(evaluate("ROUND(1.5, 400)")).toEqual(n(1.5));
		expect(evaluate("ROUND(123456789012345, 2)")).toEqual(n(123456789012345));
		expect(evaluate("ROUND(1.5, -400)")).toEqual(n(0));
	});
});

describe("ROUNDUP と ROUNDDOWN", () => {
	it.each([
		["ROUNDUP(3.2)", n(4)],
		["ROUNDUP(-3.2)", n(-4)],
		["ROUNDUP(3)", n(3)],
		["ROUNDUP(3.14159, 3)", n(3.142)],
		["ROUNDUP(1234.1, -2)", n(1300)],
		["ROUNDDOWN(3.9)", n(3)],
		["ROUNDDOWN(-3.9)", n(-3)],
		["ROUNDDOWN(3.14159, 3)", n(3.141)],
		["ROUNDDOWN(1299, -2)", n(1200)],
	])("%s", (formula, value) => {
		expect(evaluate(formula)).toEqual(value);
	});

	it("2進数の誤差で余分に丸めない", () => {
		expect(evaluate("ROUNDUP(0.1 + 0.2, 1)")).toEqual(n(0.3));
		expect(evaluate("ROUNDDOWN(0.3 - 0.1, 1)")).toEqual(n(0.2));
		expect(evaluate("ROUNDDOWN(2.675, 2)")).toEqual(n(2.67));
	});
});

describe("INT", () => {
	it.each([
		["INT(2.7)", n(2)],
		["INT(-2.3)", n(-3)],
		["INT(-2)", n(-2)],
	])("%s", (formula, value) => {
		expect(evaluate(formula)).toEqual(value);
	});

	it("15桁に丸めた値を切り捨てる", () => {
		// (0.1 + 0.7) * 10 は 7.999999999999999 だが、15桁では 8。
		expect(evaluate("INT((0.1 + 0.7) * 10)")).toEqual(n(8));
	});
});

describe("MOD", () => {
	it.each([
		["MOD(10, 3)", n(1)],
		["MOD(-1, 3)", n(2)],
		["MOD(1, -3)", n(-2)],
		["MOD(-1, -3)", n(-1)],
		["MOD(6, 3)", n(0)],
		["MOD(-6, 3)", n(0)],
		["MOD(5.5, 2)", n(1.5)],
	])("%s", (formula, value) => {
		expect(evaluate(formula)).toEqual(value);
	});

	it("除数が 0 なら #DIV/0!", () => {
		expect(evaluate("MOD(5, 0)")).toEqual(err("#DIV/0!"));
		expect(evaluate("MOD(5, {#a})", { a: null })).toEqual(err("#DIV/0!"));
	});
});

describe("§7.3 の number の引数", () => {
	it("文字列を渡すと #VALUE!", () => {
		expect(evaluate('ABS("1")')).toEqual(err("#VALUE!"));
		expect(evaluate("ROUND(1.5, {#a})", { a: "1" })).toEqual({
			type: "error",
			code: "#VALUE!",
			message: "{#a} は文字列です",
		});
	});

	it("真偽値を渡すと #VALUE!", () => {
		expect(evaluate("SUM(1, TRUE)")).toEqual(err("#VALUE!"));
	});

	it("引数のエラーは左から順に最初のものを返す", () => {
		expect(evaluate("SUM({#a}, 1 / 0)", { a: errorCell })).toEqual(errorCell);
		expect(evaluate("SUM(1 / 0, {#a})", { a: errorCell })).toEqual(err("#DIV/0!"));
		expect(evaluate("MIN({#b}, {#a})", { a: errorCell })).toEqual(errorCell);
	});
});
