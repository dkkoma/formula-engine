import { describe, expect, it } from "vitest";
import { blank, err, evaluate, n, s } from "../testing";

const errorCell = { type: "error", code: "#N/A", message: "セルのエラー" } as const;

describe("LEN", () => {
	it.each([
		['LEN("abc")', n(3)],
		['LEN("")', n(0)],
		['LEN("日本語")', n(3)],
		['LEN("😀𠮷")', n(2)],
	])("%s", (formula, value) => {
		expect(evaluate(formula)).toEqual(value);
	});
});

describe("LEFT と RIGHT", () => {
	it.each([
		['LEFT("abc")', s("a")],
		['LEFT("abc", 2)', s("ab")],
		['LEFT("abc", 10)', s("abc")],
		['LEFT("abc", 0)', s("")],
		['LEFT("abc", 2.9)', s("ab")],
		['LEFT("😀𠮷x", 2)', s("😀𠮷")],
		['RIGHT("abc")', s("c")],
		['RIGHT("abc", 2)', s("bc")],
		['RIGHT("abc", 10)', s("abc")],
		['RIGHT("abc", 0)', s("")],
		['RIGHT("x😀𠮷", 2)', s("😀𠮷")],
	])("%s", (formula, value) => {
		expect(evaluate(formula)).toEqual(value);
	});

	it("文字数が負なら #VALUE!", () => {
		expect(evaluate('LEFT("abc", -1)')).toEqual(err("#VALUE!"));
		expect(evaluate('RIGHT("abc", -1)')).toEqual(err("#VALUE!"));
	});

	it("0 の方へ切り捨てて 0 になる文字数は負ではない", () => {
		expect(evaluate('LEFT("abc", -0.5)')).toEqual(s(""));
	});
});

describe("MID", () => {
	it.each([
		['MID("abcdef", 2, 3)', s("bcd")],
		['MID("abcdef", 5, 10)', s("ef")],
		['MID("abcdef", 10, 2)', s("")],
		['MID("abcdef", 2, 0)', s("")],
		['MID("abcdef", 2.9, 2.9)', s("bc")],
		['MID("a😀𠮷b", 2, 2)', s("😀𠮷")],
	])("%s", (formula, value) => {
		expect(evaluate(formula)).toEqual(value);
	});

	it("開始が 1 未満なら #VALUE!", () => {
		expect(evaluate('MID("abc", 0, 1)')).toEqual(err("#VALUE!"));
	});

	it("文字数が負なら #VALUE!", () => {
		expect(evaluate('MID("abc", 1, -1)')).toEqual(err("#VALUE!"));
	});
});

describe("UPPER と LOWER", () => {
	it.each([
		['UPPER("abc Def")', s("ABC DEF")],
		['LOWER("ABC Def")', s("abc def")],
		['UPPER("ß")', s("SS")],
		['LOWER("İ")', s("i̇")],
		['UPPER("ａｂｃ")', s("ＡＢＣ")],
	])("%s", (formula, value) => {
		expect(evaluate(formula)).toEqual(value);
	});
});

describe("TRIM", () => {
	it.each([
		['TRIM("  a  b   c  ")', s("a b c")],
		['TRIM("   ")', s("")],
		['TRIM("abc")', s("abc")],
	])("%s", (formula, value) => {
		expect(evaluate(formula)).toEqual(value);
	});

	it("U+0020 以外の空白は残す", () => {
		expect(evaluate("TRIM({#a})", { a: "\t a　　b \n" })).toEqual(s("\t a　　b \n"));
	});
});

describe("CONCAT", () => {
	it("& と同じ変換でつなげる", () => {
		expect(evaluate('CONCAT("a", 1, TRUE, {#a}, 0.1 + 0.2)', { a: null })).toEqual(s("a1TRUE0.3"));
		expect(evaluate('CONCAT("a", 1, TRUE, {#a}, 0.1 + 0.2)', { a: null })).toEqual(
			evaluate('"a" & 1 & TRUE & {#a} & 0.1 + 0.2', { a: null }),
		);
	});

	it("引数が1個でもよい", () => {
		expect(evaluate('CONCAT("a")')).toEqual(s("a"));
	});
});

describe("SUBSTITUTE", () => {
	it.each([
		['SUBSTITUTE("a-b-c", "-", "+")', s("a+b+c")],
		['SUBSTITUTE("a-b-c", "-", "+", 2)', s("a-b+c")],
		['SUBSTITUTE("a-b-c", "-", "+", 3)', s("a-b-c")],
		['SUBSTITUTE("a-b-c", "-", "+", 1.9)', s("a+b-c")],
		['SUBSTITUTE("aaaa", "aa", "b")', s("bb")],
		['SUBSTITUTE("aaaa", "aa", "b", 2)', s("aab")],
		['SUBSTITUTE("abc", "B", "x")', s("abc")],
		['SUBSTITUTE("abc", "b", "")', s("ac")],
		['SUBSTITUTE("abc", "", "x")', s("abc")],
		['SUBSTITUTE("abc", "", "x", 1)', s("abc")],
	])("%s", (formula, value) => {
		expect(evaluate(formula)).toEqual(value);
	});

	it("何番目が 1 未満なら #VALUE!", () => {
		expect(evaluate('SUBSTITUTE("abc", "b", "x", 0)')).toEqual(err("#VALUE!"));
	});
});

describe("FIND", () => {
	it.each([
		['FIND("b", "abcb")', n(2)],
		['FIND("b", "abcb", 3)', n(4)],
		['FIND("cb", "abcb")', n(3)],
		['FIND("c", "😀b𠮷c")', n(4)],
		['FIND("😀", "😀c😀c", 2)', n(3)],
		['FIND("b", "abc", 2.9)', n(2)],
	])("%s", (formula, value) => {
		expect(evaluate(formula)).toEqual(value);
	});

	it("大文字小文字を区別し、見つからなければ #VALUE!", () => {
		expect(evaluate('FIND("B", "abc")')).toEqual(err("#VALUE!"));
		expect(evaluate('FIND("a", "abc", 2)')).toEqual(err("#VALUE!"));
	});

	it("検索が空文字列なら開始の位置を返す", () => {
		expect(evaluate('FIND("", "abc")')).toEqual(n(1));
		expect(evaluate('FIND("", "abc", 3)')).toEqual(n(3));
		expect(evaluate('FIND("", "abc", 4)')).toEqual(n(4));
		expect(evaluate('FIND("", "")')).toEqual(n(1));
	});

	it("開始が 1 未満か、文字数 + 1 より大きければ #VALUE!", () => {
		expect(evaluate('FIND("a", "abc", 0)')).toEqual(err("#VALUE!"));
		expect(evaluate('FIND("", "abc", 5)')).toEqual(err("#VALUE!"));
	});
});

describe("VALUE", () => {
	it.each([
		["12", n(12)],
		["-1.5", n(-1.5)],
		["+3", n(3)],
		[".5", n(0.5)],
		["5.", n(5)],
		["1.23E+15", n(1.23e15)],
		["2e-3", n(0.002)],
		["-0", n(0)],
		[" \t12\r\n ", n(12)],
	])("%j", (text, value) => {
		expect(evaluate("VALUE({#a})", { a: text })).toEqual(value);
	});

	it.each(["", " ", "0x10", "Infinity", "1,000", "1e", "e5", ".", "1 2", "　12"])(
		"%j は #VALUE!",
		(text) => {
			expect(evaluate("VALUE({#a})", { a: text })).toEqual(err("#VALUE!"));
		},
	);

	it("範囲を超える数値は #NUM!", () => {
		expect(evaluate('VALUE("1e400")')).toEqual(err("#NUM!"));
	});

	it("数値はそのまま、Blank は Blank", () => {
		expect(evaluate("VALUE(0.1 + 0.2)")).toEqual(n(0.1 + 0.2));
		expect(evaluate("VALUE({#a})", { a: null })).toEqual(blank);
	});

	it("真偽値と日時は #VALUE!", () => {
		expect(evaluate("VALUE(TRUE)")).toEqual(err("#VALUE!"));
		expect(evaluate("VALUE({#a})", { a: { type: "instant", us: 0 } })).toEqual(err("#VALUE!"));
	});

	it("エラーはそのまま返す", () => {
		expect(evaluate("VALUE({#a})", { a: errorCell })).toEqual(errorCell);
	});
});

describe("§7.3 の引数の変換", () => {
	it("string の引数に数値を渡すと15桁の文字列にする", () => {
		expect(evaluate("LEN(0.1 + 0.2)")).toEqual(n(3));
		expect(evaluate("LEFT(1 / 3, 4)")).toEqual(s("0.33"));
		expect(evaluate("FIND(3, 0.1 + 0.2)")).toEqual(n(3));
	});

	it("string の引数の真偽値は TRUE / FALSE、Blank は空文字列、日時は ISO 8601", () => {
		expect(evaluate("LOWER(TRUE)")).toEqual(s("true"));
		expect(evaluate("LEN({#a})", { a: null })).toEqual(n(0));
		expect(evaluate("UPPER({#a})", { a: { type: "instant", us: 0 } })).toEqual(s("1970-01-01T09:00:00+09:00"));
	});

	it("number の引数に文字列を渡すと #VALUE!", () => {
		expect(evaluate('LEFT("abc", "2")')).toEqual(err("#VALUE!"));
		expect(evaluate('MID("abc", {#a}, 1)', { a: "1" })).toEqual({
			type: "error",
			code: "#VALUE!",
			message: "{#a} は文字列です",
		});
	});

	it("number の引数の Blank は 0", () => {
		expect(evaluate('LEFT("abc", {#a})', { a: null })).toEqual(s(""));
	});

	it("引数のエラーは左から順に最初のものを返す", () => {
		expect(evaluate("LEFT({#a}, 1 / 0)", { a: errorCell })).toEqual(errorCell);
		expect(evaluate("CONCAT(1 / 0, {#a})", { a: errorCell })).toEqual(err("#DIV/0!"));
	});
});
