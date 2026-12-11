import { describe, expect, it } from "vitest";
import { tokenize } from "./lexer";

function expectError(source: string, start: number, end: number) {
	expect(tokenize(source)).toMatchObject({ ok: false, error: { code: "#ERROR!", start, end } });
}

function onlyToken(source: string) {
	const result = tokenize(source);
	if (!result.ok) throw new Error(`字句解析に失敗した: ${source}`);
	expect(result.value).toHaveLength(2);
	return result.value[0];
}

describe("tokenize", () => {
	it("トークンの種類と UTF-16 の位置を返し、最後に eof を置く", () => {
		expect(tokenize('{数量} * 1.5 & "円😀"')).toEqual({
			ok: true,
			value: [
				{ kind: "columnName", name: "数量", start: 0, end: 4 },
				{ kind: "punct", value: "*", start: 5, end: 6 },
				{ kind: "number", value: 1.5, start: 7, end: 10 },
				{ kind: "punct", value: "&", start: 11, end: 12 },
				{ kind: "string", value: "円😀", start: 13, end: 18 },
				{ kind: "eof", start: 18, end: 18 },
			],
		});
	});

	it("空の入力と空白だけの入力は eof だけになる", () => {
		expect(tokenize("")).toEqual({ ok: true, value: [{ kind: "eof", start: 0, end: 0 }] });
		expect(tokenize(" \t\r\n")).toEqual({ ok: true, value: [{ kind: "eof", start: 4, end: 4 }] });
	});

	describe("数値", () => {
		it.each([
			["123", 123],
			["1.5", 1.5],
			["0", 0],
			["0.25", 0.25],
			["007", 7],
		])("%s は %d", (source, value) => {
			expect(onlyToken(source)).toEqual({ kind: "number", value, start: 0, end: source.length });
		});

		it.each([
			[".5", 0, 2],
			["5.", 0, 2],
			["1e3", 0, 3],
			["1.2.3", 0, 5],
			["12abc", 0, 5],
			["1_000", 0, 5],
			["1 + 2.x", 4, 7],
		])("%s はエラー（%d〜%d）", expectError);
	});

	describe("文字列", () => {
		it.each([
			['"abc"', "abc"],
			['""', ""],
			['"a""b"', 'a"b'],
			['""""', '"'],
			['"改\n行"', "改\n行"],
			['"  a  "', "  a  "],
			['"{#x} & 1"', "{#x} & 1"],
		])("%j の値は %j", (source, value) => {
			expect(onlyToken(source)).toEqual({ kind: "string", value, start: 0, end: source.length });
		});

		it.each([
			['"abc', 0, 4],
			['"a""', 0, 4],
			['1 & "x', 4, 6],
		])("閉じていない %j はエラー（%d〜%d）", expectError);
	});

	describe("列参照", () => {
		it.each([
			["{#col_price}", { kind: "columnId", id: "col_price" }],
			["{数量}", { kind: "columnName", name: "数量" }],
			["{単価 (税込)}", { kind: "columnName", name: "単価 (税込)" }],
			["{ a }", { kind: "columnName", name: " a " }],
			["{a#b}", { kind: "columnName", name: "a#b" }],
		])("%s を読む", (source, token) => {
			expect(onlyToken(source)).toEqual({ ...token, start: 0, end: source.length });
		});

		it.each([
			["{}", 0, 2],
			["{#}", 0, 3],
			["{abc", 0, 4],
			["{#abc", 0, 5],
			["{a{b}", 0, 2],
			["1 + {", 4, 5],
			["}", 0, 1],
		])("%s はエラー（%d〜%d）", expectError);
	});

	it.each(["Sum_2", "_x1", "TRUE", "true"])("%s は綴りのまま名前になる", (name) => {
		expect(onlyToken(name)).toEqual({ kind: "ident", name, start: 0, end: name.length });
	});

	describe("演算子と記号", () => {
		it.each(["(", ")", ",", "+", "-", "*", "/", "^", "&", "=", "<>", "<", ">", "<=", ">="])("%s", (value) => {
			expect(onlyToken(value)).toEqual({ kind: "punct", value, start: 0, end: value.length });
		});

		it.each([
			["<=>", "<=", ">"],
			["<<>", "<", "<>"],
			["< >", "<", ">"],
			["=<", "=", "<"],
		])("%s は最長一致で %s と %s になる", (source, first, second) => {
			expect(tokenize(source)).toMatchObject({
				ok: true,
				value: [{ value: first }, { value: second }, { kind: "eof" }],
			});
		});
	});

	describe("空白とそれ以外の文字", () => {
		it("スペース、タブ、CR、LF はトークンの間に置ける", () => {
			expect(tokenize("\t1\r\n+\n2 ")).toMatchObject({
				ok: true,
				value: [{ kind: "number" }, { kind: "punct", value: "+" }, { kind: "number" }, { kind: "eof" }],
			});
		});

		it.each([
			["1　+ 2", 1, 2],
			["10%", 2, 3],
			["!TRUE", 0, 1],
			["1 + 😀", 4, 6],
			["関数()", 0, 1],
		])("%j はエラー（%d〜%d）", expectError);
	});
});
