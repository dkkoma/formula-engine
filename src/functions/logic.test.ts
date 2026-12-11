import { describe, expect, it } from "vitest";
import { b, blank, engineWith, err, evaluate, n, s } from "../testing";

const errorCell = { type: "error", code: "#N/A", message: "セルのエラー" } as const;

// 評価されれば #DIV/0! になる引数。短絡評価で評価されないことを確かめるのに使う。
const BOOM = "1/0";

describe("IF", () => {
	it.each([
		["IF(TRUE, 1, 2)", n(1)],
		["IF(FALSE, 1, 2)", n(2)],
		["IF(1 < 2, \"yes\", \"no\")", s("yes")],
		["if(true, 1, 2)", n(1)],
	])("%s", (formula, value) => {
		expect(evaluate(formula)).toEqual(value);
	});

	it("偽の値を省略して条件が FALSE なら Blank", () => {
		expect(evaluate("IF(FALSE, 1)")).toEqual(blank);
	});

	it("条件の Blank は FALSE", () => {
		expect(evaluate("IF({#a}, 1, 2)", { a: null })).toEqual(n(2));
	});

	it("条件が Boolean でも Blank でもなければ #VALUE!", () => {
		expect(evaluate("IF(1, 1, 2)")).toEqual({ type: "error", code: "#VALUE!", message: "IF の引数に数値は使えません" });
		expect(evaluate("IF({#a}, 1, 2)", { a: "x" })).toEqual({ type: "error", code: "#VALUE!", message: "{#a} は文字列です" });
	});

	it("条件のエラーを返す", () => {
		expect(evaluate("IF({#a}, 1, 2)", { a: errorCell })).toEqual(errorCell);
	});

	it("評価しなかった引数のエラーは伝播しない", () => {
		expect(evaluate(`IF(TRUE, 1, ${BOOM})`)).toEqual(n(1));
		expect(evaluate(`IF(FALSE, ${BOOM}, 2)`)).toEqual(n(2));
		expect(evaluate("IF(TRUE, 1, {#a})", { a: errorCell })).toEqual(n(1));
	});

	it("選んだ値のエラーはそのまま返す", () => {
		expect(evaluate(`IF(TRUE, ${BOOM}, 2)`)).toEqual(err("#DIV/0!"));
	});
});

describe("IFS", () => {
	it("最初に TRUE になった条件の値を返す", () => {
		expect(evaluate("IFS(FALSE, 1, TRUE, 2, TRUE, 3)")).toEqual(n(2));
	});

	it("どれも TRUE でなければ #N/A", () => {
		expect(evaluate("IFS(FALSE, 1, {#a}, 2)", { a: null })).toEqual(err("#N/A"));
	});

	it("2つ目以降の条件も boolean として変換する", () => {
		expect(evaluate("IFS(FALSE, 1, 5, 2)")).toEqual(err("#VALUE!"));
	});

	it("TRUE になった後の条件と値は評価しない", () => {
		expect(evaluate(`IFS(TRUE, 1, ${BOOM}, ${BOOM})`)).toEqual(n(1));
		expect(evaluate(`IFS(FALSE, ${BOOM}, TRUE, 2)`)).toEqual(n(2));
	});

	it("条件のエラーを返す", () => {
		expect(evaluate(`IFS(FALSE, 1, ${BOOM}, 2)`)).toEqual(err("#DIV/0!"));
	});
});

describe("AND と OR", () => {
	it.each([
		["AND(TRUE)", true],
		["AND(TRUE, TRUE, TRUE)", true],
		["AND(TRUE, FALSE, TRUE)", false],
		["AND(TRUE, {#a})", false],
		["OR(FALSE)", false],
		["OR(FALSE, FALSE, TRUE)", true],
		["OR(FALSE, {#a})", false],
	])("%s は %s", (formula, value) => {
		expect(evaluate(formula, { a: null })).toEqual(b(value));
	});

	it("結果が決まったら残りを評価しない", () => {
		expect(evaluate(`AND(FALSE, ${BOOM})`)).toEqual(b(false));
		expect(evaluate(`OR(TRUE, ${BOOM})`)).toEqual(b(true));
	});

	it("結果が決まる前のエラーを返す", () => {
		expect(evaluate(`AND(TRUE, ${BOOM}, FALSE)`)).toEqual(err("#DIV/0!"));
		expect(evaluate(`OR(FALSE, ${BOOM}, TRUE)`)).toEqual(err("#DIV/0!"));
	});

	it("Boolean でも Blank でもない引数は #VALUE!", () => {
		expect(evaluate('AND(TRUE, "TRUE")')).toEqual(err("#VALUE!"));
		expect(evaluate("OR(FALSE, 1)")).toEqual(err("#VALUE!"));
	});
});

describe("NOT", () => {
	it.each([
		["NOT(TRUE)", b(false)],
		["NOT(FALSE)", b(true)],
		["NOT({#a})", b(true)],
		["NOT(1)", err("#VALUE!")],
		[`NOT(${BOOM})`, err("#DIV/0!")],
	])("%s", (formula, value) => {
		expect(evaluate(formula, { a: null })).toEqual(value);
	});
});

describe("SWITCH", () => {
	it.each([
		['SWITCH(2, 1, "one", 2, "two")', s("two")],
		['SWITCH(3, 1, "one", 2, "two", "other")', s("other")],
		['SWITCH(3, 1, "one", 2, "two")', err("#N/A")],
		['SWITCH(0.1 + 0.2, 0.3, "eq", "ne")', s("eq")],
		['SWITCH("A", "a", "eq", "ne")', s("ne")],
		['SWITCH({#a}, 0, "zero", "other")', s("zero")],
		['SWITCH(1, "1", "eq", "ne")', s("ne")],
	])("%s は §7.1 の = で比べる", (formula, value) => {
		expect(evaluate(formula, { a: null })).toEqual(value);
	});

	it("一致した後の値と、一致しなかった結果は評価しない", () => {
		expect(evaluate(`SWITCH(1, 1, "one", ${BOOM}, ${BOOM})`)).toEqual(s("one"));
		expect(evaluate(`SWITCH(2, 1, ${BOOM}, 2, "two", ${BOOM})`)).toEqual(s("two"));
	});

	it("式や比べた値のエラーを返す", () => {
		expect(evaluate(`SWITCH(${BOOM}, 1, "one")`)).toEqual(err("#DIV/0!"));
		expect(evaluate(`SWITCH(2, ${BOOM}, "one", 2, "two")`)).toEqual(err("#DIV/0!"));
	});
});

describe("IFERROR", () => {
	it("値がエラーなら代わりの値を返す", () => {
		expect(evaluate(`IFERROR(${BOOM}, "x")`)).toEqual(s("x"));
		expect(evaluate("IFERROR({#a}, 0)", { a: errorCell })).toEqual(n(0));
	});

	it("値がエラーでなければ値を返し、代わりの値は評価しない", () => {
		expect(evaluate(`IFERROR(1, ${BOOM})`)).toEqual(n(1));
		expect(evaluate("IFERROR({#a}, 1)", { a: null })).toEqual(blank);
	});
});

describe("ISERROR、ISBLANK、ISNUMBER、ISTEXT", () => {
	it.each([
		[`ISERROR(${BOOM})`, true],
		["ISERROR(1)", false],
		["ISBLANK({#a})", true],
		['ISBLANK("")', false],
		[`ISBLANK(${BOOM})`, false],
		["ISNUMBER(1)", true],
		['ISNUMBER("1")', false],
		[`ISNUMBER(${BOOM})`, false],
		['ISTEXT("a")', true],
		["ISTEXT({#a})", false],
		[`ISTEXT(${BOOM})`, false],
	])("%s は %s", (formula, value) => {
		expect(evaluate(formula, { a: null })).toEqual(b(value));
	});
});

describe("引数の数", () => {
	const errorOf = (formula: string) => engineWith([{ id: "a" }, { id: "x", formula }]).errors.x;

	it.each([
		"IF(TRUE)",
		"IF(TRUE, 1, 2, 3)",
		"IFS()",
		"IFS(TRUE)",
		"IFS(TRUE, 1, FALSE)",
		"AND()",
		"OR()",
		"NOT()",
		"NOT(TRUE, FALSE)",
		"SWITCH(1, 1)",
		"IFERROR(1)",
		"ISBLANK()",
		"ISBLANK(1, 2)",
	])("%s は登録時に #ERROR!", (formula) => {
		expect(errorOf(formula)).toEqual(err("#ERROR!"));
	});

	it("引数の数の誤りは、存在しない関数と同じ段階で、左にあるものを先に返す", () => {
		expect(errorOf("IF(TRUE) + NOSUCH()")).toEqual(err("#ERROR!"));
		expect(errorOf("NOSUCH() + IF(TRUE)")).toEqual(err("#NAME?"));
	});

	it("列参照のエラーは引数の数の誤りより先", () => {
		expect(errorOf("IF({#missing})")).toEqual(err("#REF!"));
	});
});
