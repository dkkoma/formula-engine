import { describe, expect, it, vi } from "vitest";
import { at, b, blank, engineWith, err, n, s } from "../testing";
import type { Value } from "../values";
import type { CustomFunction, Signature } from "./types";

const echo: CustomFunction = (args) => ({ type: "string", value: JSON.stringify(args) });

function engineFor(formula: string) {
	return engineWith([{ id: "a" }, { id: "b" }, { id: "x", formula }]);
}

describe("registerFunction", () => {
	it("登録より前に登録した式も、その関数を使っていれば有効になる", () => {
		const engine = engineFor("DOUBLE({#a})");
		expect(engine.errors).toEqual({ x: err("#NAME?") });
		const errors = engine.registerFunction("double", ([v]) => n(v?.type === "number" ? v.value * 2 : 0), {
			params: [{ name: "v", type: "number" }],
			returns: "number",
		});
		expect(errors).toEqual({});
		expect(engine.errors).toEqual({});
		expect(engine.compute([{ a: 21 }]).x).toEqual([n(42)]);
	});

	it("関数名の大文字小文字は区別しない", () => {
		const engine = engineFor("my_Func()");
		engine.registerFunction("MY_FUNC", () => n(1), { params: [], returns: "number" });
		expect(engine.compute([{}]).x).toEqual([n(1)]);
	});

	describe("§7.3 の変換を済ませた値を impl に渡す", () => {
		const cases: [string, Signature["params"][number]["type"], Value, Value][] = [
			["number の Blank は 0", "number", blank, n(0)],
			["string の数値は15桁の文字列", "string", n(0.1 + 0.2), s("0.3")],
			["string の真偽値は TRUE / FALSE", "string", b(true), s("TRUE")],
			["string の Blank は空文字列", "string", blank, s("")],
			["string の Instant は ISO 8601", "string", at(0), s("1970-01-01T09:00:00+09:00")],
			["boolean の Blank は FALSE", "boolean", blank, b(false)],
			["any はそのまま", "any", blank, blank],
			["instant の Instant はそのまま", "instant", at(5), at(5)],
		];
		it.each(cases)("%s", (_, type, input, received) => {
			const impl = vi.fn<CustomFunction>(() => n(0));
			const engine = engineFor("F({#a})");
			engine.registerFunction("F", impl, { params: [{ name: "v", type }], returns: "any" });
			engine.compute([{ a: input }]);
			expect(impl).toHaveBeenCalledWith([received]);
		});

		it.each([
			["number", s("1")],
			["number", b(true)],
			["number", at(0)],
			["boolean", n(1)],
			["boolean", s("TRUE")],
			["instant", n(0)],
			["instant", s("2026-01-01")],
		] as const)("%s の引数に %j を渡すと impl を呼ばずに #VALUE!", (type, input) => {
			const impl = vi.fn<CustomFunction>(() => n(0));
			const engine = engineFor("F({#a})");
			engine.registerFunction("F", impl, { params: [{ name: "v", type }], returns: "any" });
			expect(engine.compute([{ a: input }]).x).toEqual([err("#VALUE!")]);
			expect(impl).not.toHaveBeenCalled();
		});

		it("instant の引数に Blank を渡すと、impl を呼ばずに Blank を返す", () => {
			const impl = vi.fn<CustomFunction>(() => n(0));
			const engine = engineFor("F({#a})");
			engine.registerFunction("F", impl, { params: [{ name: "t", type: "instant" }], returns: "number" });
			expect(engine.compute([{ a: null }]).x).toEqual([blank]);
			expect(impl).not.toHaveBeenCalled();
		});

		it("省略した引数は配列に入らず、可変長の引数は variadic の型で変換する", () => {
			const engine = engineWith([{ id: "x", formula: "F(1)" }, { id: "y", formula: "F(1, 2, TRUE, 3)" }]);
			engine.registerFunction("F", echo, {
				params: [
					{ name: "a", type: "string" },
					{ name: "b", type: "any", optional: true },
				],
				variadic: { name: "rest", type: "string" },
				returns: "string",
			});
			expect(engine.compute([{}])).toEqual({
				x: [s(JSON.stringify([s("1")]))],
				y: [s(JSON.stringify([s("1"), n(2), s("TRUE"), s("3")]))],
			});
		});
	});

	it("引数にエラーがあれば impl を呼ばず、左から最初のエラーを返す", () => {
		const impl = vi.fn<CustomFunction>(() => n(0));
		const engine = engineFor("F({#a}, {#b})");
		engine.registerFunction("F", impl, {
			params: [
				{ name: "a", type: "any" },
				{ name: "b", type: "any" },
			],
			returns: "any",
		});
		const e1 = { type: "error", code: "#N/A", message: "1" } as const;
		const e2 = { type: "error", code: "#REF!", message: "2" } as const;
		expect(engine.compute([{ a: e1, b: e2 }, { a: 1, b: e2 }]).x).toEqual([e1, e2]);
		expect(impl).not.toHaveBeenCalled();
	});

	it("引数の数がシグネチャに合わなければ登録時に #ERROR!", () => {
		const engine = engineFor("F(1, 2)");
		expect(engine.registerFunction("F", echo, { params: [{ name: "a", type: "any" }], returns: "any" })).toEqual({
			x: err("#ERROR!"),
		});
	});

	it("impl が例外を投げたら #VALUE! にし、例外のメッセージを説明文にする", () => {
		const engine = engineFor("F()");
		engine.registerFunction(
			"F",
			() => {
				throw new Error("こわれた");
			},
			{ params: [], returns: "any" },
		);
		expect(engine.compute([{}]).x).toEqual([{ type: "error", code: "#VALUE!", message: "こわれた" }]);
	});

	it.each([
		["NaN", n(Number.NaN), err("#NUM!")],
		["Infinity", n(Number.POSITIVE_INFINITY), err("#NUM!")],
		["-0", n(-0), n(0)],
		["範囲外の Instant", at(2 ** 53), err("#NUM!")],
	])("impl が返した %s は §6 の規則で検査する", (_, returned, value) => {
		const engine = engineFor("F()");
		engine.registerFunction("F", () => returned, { params: [], returns: "any" });
		expect(engine.compute([{}]).x).toEqual([value]);
	});

	it("同じ名前でもう一度登録すると置き換える", () => {
		const engine = engineFor("F()");
		engine.registerFunction("F", () => n(1), { params: [], returns: "number" });
		engine.registerFunction("f", () => n(2), { params: [], returns: "number" });
		expect(engine.compute([{}]).x).toEqual([n(2)]);
	});

	it.each(["IF", "if", "IsBlank"])("組み込み関数と同じ名前 %s は TypeError", (name) => {
		expect(() => engineFor("1").registerFunction(name, echo, { params: [], returns: "any" })).toThrow(TypeError);
	});

	it.each(["", "1F", "MY-FUNC", "関数", "F(", "F G"])("§3.3 の形式に合わない名前 %j は TypeError", (name) => {
		expect(() => engineFor("1").registerFunction(name, echo, { params: [], returns: "any" })).toThrow(TypeError);
	});

	it("optional の引数の後に必須の引数を置いたシグネチャは TypeError", () => {
		const signature: Signature = {
			params: [
				{ name: "a", type: "any", optional: true },
				{ name: "b", type: "any" },
			],
			returns: "any",
		};
		expect(() => engineFor("1").registerFunction("F", echo, signature)).toThrow(TypeError);
	});
});

describe("signatures", () => {
	it("組み込み関数と独自関数のシグネチャを返す", () => {
		const engine = engineFor("1");
		const signature: Signature = { params: [{ name: "v", type: "number" }], returns: "number", description: "説明" };
		engine.registerFunction("MyFunc", () => n(0), signature);
		const signatures = engine.signatures();
		expect(signatures.MYFUNC).toEqual(signature);
		expect(signatures.IF).toMatchObject({ params: [{ type: "boolean" }, { type: "any" }, { type: "any", optional: true }] });
		expect(Object.keys(signatures)).toEqual(
			expect.arrayContaining(["IF", "IFS", "AND", "OR", "NOT", "SWITCH", "IFERROR", "ISERROR", "ISBLANK", "ISNUMBER", "ISTEXT"]),
		);
	});

	it("返したシグネチャや登録に渡したシグネチャを書き換えても、エンジンは変わらない", () => {
		const engine = engineWith([{ id: "x", formula: "IF(TRUE, 1)" }, { id: "y", formula: "F(1)" }]);
		const signature: Signature = { params: [{ name: "v", type: "any" }], returns: "any" };
		engine.registerFunction("F", ([v]) => v ?? n(0), signature);
		signature.params.pop();
		engine.signatures().IF?.params.splice(1);
		expect(engine.setColumns([{ id: "x", formula: "IF(TRUE, 1)" }, { id: "y", formula: "F(1)" }])).toEqual({});
		expect(engineWith([{ id: "x", formula: "IF(TRUE, 1)" }]).errors).toEqual({});
	});
});
