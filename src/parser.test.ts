import { describe, expect, it } from "vitest";
import type { Expr } from "./ast";
import { parse } from "./parser";

function sexpr(expr: Expr): string {
	switch (expr.kind) {
		case "number":
			return String(expr.value);
		case "string":
			return JSON.stringify(expr.value);
		case "boolean":
			return expr.value ? "TRUE" : "FALSE";
		case "columnId":
			return `{#${expr.id}}`;
		case "columnName":
			return `{${expr.name}}`;
		case "unary":
			return `(${expr.op} ${sexpr(expr.operand)})`;
		case "binary":
			return `(${expr.op} ${sexpr(expr.left)} ${sexpr(expr.right)})`;
		case "call":
			return `(${[expr.name, ...expr.args.map(sexpr)].join(" ")})`;
	}
}

function show(source: string): string {
	const result = parse(source);
	if (!result.ok) throw new Error(`構文解析に失敗した: ${JSON.stringify(source)}`);
	return sexpr(result.value);
}

function expectSyntaxError(source: string) {
	expect(parse(source)).toMatchObject({ ok: false, error: { code: "#ERROR!" } });
}

describe("parse", () => {
	describe("リテラル", () => {
		it.each<[string, Expr]>([
			["123", { kind: "number", value: 123 }],
			["1.5", { kind: "number", value: 1.5 }],
			['"a""b"', { kind: "string", value: 'a"b' }],
			['""', { kind: "string", value: "" }],
			["TRUE", { kind: "boolean", value: true }],
			["true", { kind: "boolean", value: true }],
			["False", { kind: "boolean", value: false }],
			["fAlSe", { kind: "boolean", value: false }],
			["{#col_price}", { kind: "columnId", id: "col_price" }],
			["{数量}", { kind: "columnName", name: "数量" }],
			["{単価 (税込)}", { kind: "columnName", name: "単価 (税込)" }],
			["((1))", { kind: "number", value: 1 }],
		])("%s", (source, expr) => {
			expect(parse(source)).toEqual({ ok: true, value: expr });
		});

		it("負の数は単項 - になる", () => {
			expect(parse("-1.5")).toEqual({
				ok: true,
				value: { kind: "unary", op: "-", operand: { kind: "number", value: 1.5 } },
			});
		});

		it.each([".5", "5.", "1e3", "1.2.3", "12abc", '"abc', "{}", "{#}", "{abc", "1　+ 2", "10%"])(
			"%j は構文エラー",
			expectSyntaxError,
		);
	});

	describe("関数呼び出し", () => {
		it("名前を大文字にし、引数を順に並べる", () => {
			expect(parse("f(1, {a})")).toEqual({
				ok: true,
				value: {
					kind: "call",
					name: "F",
					args: [
						{ kind: "number", value: 1 },
						{ kind: "columnName", name: "a" },
					],
				},
			});
		});

		it.each([
			["F()", "(F)"],
			["f(1, 2)", "(F 1 2)"],
			["Sum_2(1)", "(SUM_2 1)"],
			["_f()", "(_F)"],
			["TRUE()", "(TRUE)"],
			["false(1)", "(FALSE 1)"],
			["F (1)", "(F 1)"],
			['IF({a} > 1, "大", "小")', '(IF (> {a} 1) "大" "小")'],
			["F(G(), H(1, 2))", "(F (G) (H 1 2))"],
			["F(1 + 2 * 3, -{x})", "(F (+ 1 (* 2 3)) (- {x}))"],
			["AND(TRUE, NOT(FALSE))", "(AND TRUE (NOT FALSE))"],
			["PREV(1, 0) + {#col_in} - {#col_out}", "(- (+ (PREV 1 0) {#col_in}) {#col_out})"],
		])("%s → %s", (source, expected) => {
			expect(show(source)).toBe(expected);
		});

		it.each(["foo", "_x", "foo + 1", "F(1,)", "F(,1)", "F(,)", "F(1 2)", "F(1", "F(", "関数()"])(
			"%s は構文エラー",
			expectSyntaxError,
		);
	});

	describe("優先順位", () => {
		it.each([
			["1 = 2 & 3", "(= 1 (& 2 3))"],
			['"a" & "b" <> "c"', '(<> (& "a" "b") "c")'],
			["1 & 2 + 3", "(& 1 (+ 2 3))"],
			["1 - 2 & 3", "(& (- 1 2) 3)"],
			["1 + 2 * 3", "(+ 1 (* 2 3))"],
			["1 / 2 - 3", "(- (/ 1 2) 3)"],
			["2 * 3 ^ 2", "(* 2 (^ 3 2))"],
			["2 ^ 3 / 2", "(/ (^ 2 3) 2)"],
			["-2 * 3", "(* (- 2) 3)"],
			["2 ^ -1", "(^ 2 (- 1))"],
			["(1 + 2) * 3", "(* (+ 1 2) 3)"],
			["1 < 2", "(< 1 2)"],
			["1 > 2", "(> 1 2)"],
			["1 <= 2", "(<= 1 2)"],
			["1 >= 2", "(>= 1 2)"],
			["{#col_price} * 1.1", "(* {#col_price} 1.1)"],
		])("%s → %s", (source, expected) => {
			expect(show(source)).toBe(expected);
		});
	});

	describe("結合", () => {
		it.each([
			["1 - 2 - 3", "(- (- 1 2) 3)"],
			["1 + 2 - 3", "(- (+ 1 2) 3)"],
			["8 / 4 / 2", "(/ (/ 8 4) 2)"],
			["2 * 3 / 4", "(/ (* 2 3) 4)"],
			["2 ^ 3 ^ 2", "(^ (^ 2 3) 2)"],
			['"a" & "b" & "c"', '(& (& "a" "b") "c")'],
			["1 < 2 = TRUE", "(= (< 1 2) TRUE)"],
			["--2", "(- (- 2))"],
			["-+2", "(- (+ 2))"],
		])("%s → %s", (source, expected) => {
			expect(show(source)).toBe(expected);
		});
	});

	describe("単項演算子と ^", () => {
		it.each([
			["(-2)^2", "(^ (- 2) 2)"],
			["-(2^2)", "(- (^ 2 2))"],
			["2^-1", "(^ 2 (- 1))"],
			["2^+1", "(^ 2 (+ 1))"],
			["2^-(1^2)", "(^ 2 (- (^ 1 2)))"],
			["-2+3", "(+ (- 2) 3)"],
			["1--2", "(- 1 (- 2))"],
			["-{a}", "(- {a})"],
			["F(-2)^2", "(^ (F (- 2)) 2)"],
		])("%s → %s", (source, expected) => {
			expect(show(source)).toBe(expected);
		});

		it.each(["-2^2", "+2^2", "-{a}^2", "--2^2", "-(2)^2", "2^-1^2", "1 + -2^2", "2 * -3 ^ 2", "-F(1)^2"])(
			"%s は構文エラー",
			expectSyntaxError,
		);
	});

	describe("式の全体", () => {
		it("空白はトークンの間に置ける", () => {
			expect(show("\t( 1 +\n2 )\r\n* 3 ")).toBe("(* (+ 1 2) 3)");
		});

		it.each(["", "  \n", "1 2", "1 )", "(1", "()", ")", "1 +", "* 2", "(1 + 2", "TRUE && FALSE"])(
			"%j は構文エラー",
			expectSyntaxError,
		);
	});

	describe("入れ子の上限", () => {
		const parens = (n: number, inner = "1") => "(".repeat(n) + inner + ")".repeat(n);
		const calls = (n: number, inner = "1") => "F(".repeat(n) + inner + ")".repeat(n);
		const signs = (n: number, inner = "1") => "-".repeat(n) + inner;

		it.each([
			["括弧", parens],
			["関数呼び出し", calls],
			["単項の符号", signs],
		])("%s は20段まで書けて、21段は構文エラー", (_, nest) => {
			expect(parse(nest(20)).ok).toBe(true);
			expectSyntaxError(nest(21));
		});

		it("括弧、関数呼び出し、単項の符号の段数は合わせて数える", () => {
			expect(parse(calls(7, parens(7, signs(6)))).ok).toBe(true);
			expectSyntaxError(calls(7, parens(7, signs(7))));
		});

		it("隣り合う引数の段数は足し合わせない", () => {
			expect(parse(`F(${parens(19)}, ${parens(19)})`).ok).toBe(true);
		});

		it("SPEC の例は通る", () => {
			expect(show("IF({a}, (1 + 2) * 3, -{b})")).toBe("(IF {a} (* (+ 1 2) 3) (- {b}))");
		});

		it("極端に深い入れ子でも例外を投げずにエラーを返す", () => {
			expectSyntaxError(parens(100_000));
			expectSyntaxError(calls(100_000));
			expectSyntaxError(signs(100_000));
		});

		it("エラーの位置は21段目を開いたトークン", () => {
			expect(parse(parens(21))).toMatchObject({ ok: false, error: { start: 20, end: 21 } });
			expect(parse(calls(21))).toMatchObject({ ok: false, error: { start: 40, end: 41 } });
			expect(parse(signs(21))).toMatchObject({ ok: false, error: { start: 20, end: 21 } });
		});
	});

	describe("式の長さの上限", () => {
		const sum = (length: number) => "1+".repeat((length - 1) / 2) + "1";

		it("8,192文字までは書けて、8,193文字は構文エラー", () => {
			expect(sum(8191)).toHaveLength(8191);
			expect(parse(sum(8191)).ok).toBe(true);
			expect(parse(`${sum(8191)} `).ok).toBe(true);
			expect(parse(`${sum(8191)}  `)).toMatchObject({ ok: false, error: { code: "#ERROR!", start: 8192, end: 8193 } });
		});

		it("長さは UTF-16 のコード単位で数える", () => {
			const text = (units: number) => `"${"😀".repeat((units - 2) / 2)}"`;
			expect(text(8192)).toHaveLength(8192);
			expect(parse(text(8192)).ok).toBe(true);
			expect(parse(`${text(8192)} `).ok).toBe(false);
		});
	});

	describe("エラーの位置", () => {
		it.each([
			["1 + %", 4, 5],
			['"abc', 0, 4],
			["{abc", 0, 4],
			["1 2", 2, 3],
			["-2^2", 0, 3],
			["1 + -{a}^2", 4, 9],
			["F(1,)", 4, 5],
			["F(,1)", 2, 3],
			["foo", 0, 3],
			["(1 + 2", 6, 6],
			["1 +", 3, 3],
			["", 0, 0],
		])("%j は %d〜%d", (source, start, end) => {
			expect(parse(source)).toMatchObject({ ok: false, error: { code: "#ERROR!", start, end } });
		});
	});
});
