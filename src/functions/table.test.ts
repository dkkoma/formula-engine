import { describe, expect, it, vi } from "vitest";
import { blank, err, evaluate, s } from "../testing";
import { BLANK, type Value } from "../values";
import type { Builtin } from "./types";

// 組み込み関数の表に、表の機能を確かめるための関数を足して、エンジンから呼ぶ。
vi.mock("./index", async (importOriginal) => {
	const original = await importOriginal<typeof import("./index")>();
	const ARGS: Builtin = {
		kind: "strict",
		blank: "skip",
		signature: { params: [], variadic: { name: "数値", type: "number" }, returns: "string" },
		impl: (args) => (args.length === 0 ? BLANK : { type: "string", value: JSON.stringify(args.map(valueOf)) }),
	};
	return { BUILTINS: { ...original.BUILTINS, ARGS } };
});

function valueOf(v: Value): unknown {
	return "value" in v ? v.value : v.type;
}

describe("組み込み関数の表", () => {
	it("blank が skip の関数は、Blank の引数を取り除いてから残りを変換して受け取る", () => {
		expect(evaluate("ARGS({#a}, 1, {#b}, 2)", { a: null, b: null })).toEqual(s("[1,2]"));
		expect(evaluate("ARGS({#a}, {#b})", { a: null, b: null })).toEqual(blank);
	});

	it("blank が skip の関数でも、エラーと型の不一致は返す", () => {
		expect(evaluate('ARGS({#a}, "x")', { a: null })).toEqual(err("#VALUE!"));
		expect(evaluate("ARGS({#a}, 1/0)", { a: null })).toEqual(err("#DIV/0!"));
	});
});
