import { Temporal } from "temporal-polyfill";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createEngine, toRows } from "./engine";
import { calendar, engineWith, err, evaluate, n, s } from "./testing";

describe("compute", () => {
	it("計算式を持つ列だけを、rows と同じ長さの配列で返す", () => {
		const engine = engineWith([{ id: "price" }, { id: "doubled", formula: "{#price} * 2" }, { id: "label", formula: '"#" & {#price}' }]);
		expect(engine.compute([{ price: 100 }, { price: 200 }, { price: 300 }])).toEqual({
			doubled: [n(200), n(400), n(600)],
			label: [s("#100"), s("#200"), s("#300")],
		});
	});

	it("行が0件なら空の配列を返す", () => {
		const engine = engineWith([{ id: "a" }, { id: "x", formula: "{#a}" }]);
		expect(engine.compute([])).toEqual({ x: [] });
	});

	it("定義の順番によらず、参照される列を先に計算する", () => {
		const engine = engineWith([
			{ id: "d", formula: "{#c} & {#b}" },
			{ id: "c", formula: "{#b} * 10" },
			{ id: "b", formula: "{#a} + 1" },
			{ id: "a" },
		]);
		expect(engine.compute([{ a: 1 }, { a: 2 }])).toEqual({
			d: [s("202"), s("303")],
			c: [n(20), n(30)],
			b: [n(2), n(3)],
		});
	});

	it("8,192文字の式でもスタックがあふれない", () => {
		const formula = `${"1+".repeat(4095)}1`;
		expect(formula.length).toBeLessThanOrEqual(8192);
		expect(evaluate(formula)).toEqual(n(4096));
		expect(evaluate(`${'"a"&'.repeat(2047)}"a"`)).toEqual(s("a".repeat(2048)));
	});

	it("エンジンは行のデータを持たない", () => {
		const engine = engineWith([{ id: "a" }, { id: "x", formula: "{#a} + 1" }]);
		engine.compute([{ a: 1 }]);
		expect(engine.compute([{ a: 5 }])).toEqual({ x: [n(6)] });
	});
});

describe("toRows", () => {
	it("行ごとの形に組み替える", () => {
		expect(toRows({ x: [n(1), n(2)], y: [s("a"), s("b")] })).toEqual([
			{ x: n(1), y: s("a") },
			{ x: n(2), y: s("b") },
		]);
	});

	it("計算式を持つ列がなければ空の配列を返す", () => {
		const engine = engineWith([{ id: "a" }]);
		expect(toRows(engine.compute([{ a: 1 }, { a: 2 }]))).toEqual([]);
	});
});

describe("§4.4 登録時の検査", () => {
	const columns = (formula: string) => [{ id: "a" }, { id: "b", name: "名前" }, { id: "x", formula }];
	const errorOf = (formula: string) => engineWith(columns(formula)).errors.x;

	it("エラーのない式なら errors は空", () => {
		expect(engineWith(columns("{#a} + {#b}")).errors).toEqual({});
	});

	describe("1. 構文", () => {
		it.each(["1 +", "{a", "", "-2^2", `${"1+".repeat(4096)}1`])("%j は #ERROR!", (formula) => {
			expect(errorOf(formula)).toEqual(err("#ERROR!"));
		});

		it("構文エラーは列参照のエラーより先", () => {
			expect(errorOf("{#missing} + ")).toEqual(err("#ERROR!"));
		});
	});

	describe("2. 列参照", () => {
		it("{列名} の形は #NAME?", () => {
			expect(errorOf("{名前} + 1")).toEqual(err("#NAME?"));
		});

		it("存在しない列IDは #REF!", () => {
			expect(errorOf("{#missing} + 1")).toEqual(err("#REF!"));
		});

		it("同じ段階では左にあるものを先に返す", () => {
			expect(errorOf("{#missing} + {名前}")).toEqual(err("#REF!"));
			expect(errorOf("{名前} + {#missing}")).toEqual(err("#NAME?"));
		});

		it("列参照のエラーは関数のエラーより先", () => {
			expect(errorOf("NOSUCH(1) + {#missing}")).toEqual(err("#REF!"));
			expect(errorOf("NOSUCH({名前})")).toEqual(err("#NAME?"));
			expect(errorOf("NOSUCH({名前})")?.message).toContain("名前");
		});
	});

	describe("3. 関数", () => {
		it("存在しない関数は #NAME?", () => {
			expect(errorOf("{#a} + NOSUCH(1)")).toEqual(err("#NAME?"));
			expect(errorOf("{#a} + NOSUCH(1)")?.message).toContain("NOSUCH");
		});
	});

	describe("5. 同じ行の参照による循環", () => {
		it("循環に含まれるすべての列を #CYCLE! にする", () => {
			const engine = engineWith([
				{ id: "p", formula: "{#q} + 1" },
				{ id: "q", formula: "{#r} + 1" },
				{ id: "r", formula: "{#p} + 1" },
				{ id: "ok", formula: "1" },
			]);
			expect(engine.errors).toEqual({ p: err("#CYCLE!"), q: err("#CYCLE!"), r: err("#CYCLE!") });
		});

		it("自分自身を参照する式も循環", () => {
			expect(engineWith([{ id: "x", formula: "{#x} + 1" }]).errors).toEqual({ x: err("#CYCLE!") });
		});

		it("循環を参照するだけの列は登録時のエラーにせず、計算でエラーを受け取る", () => {
			const engine = engineWith([
				{ id: "p", formula: "{#q}" },
				{ id: "q", formula: "{#p}" },
				{ id: "after", formula: "{#p} + 1" },
			]);
			expect(Object.keys(engine.errors)).toEqual(["p", "q"]);
			expect(engine.compute([{}]).after).toEqual([err("#CYCLE!")]);
		});

		it("循環より前の段階のエラーがある列は、参照を辺に数えない", () => {
			const engine = engineWith([
				{ id: "p", formula: "{#q} + NOSUCH()" },
				{ id: "q", formula: "{#p} * 2" },
			]);
			expect(engine.errors).toEqual({ p: err("#NAME?") });
			expect(engine.compute([{}, {}])).toEqual({ p: [err("#NAME?"), err("#NAME?")], q: [err("#NAME?"), err("#NAME?")] });
		});
	});

	it("登録時のエラーがある列は、すべての行がそのエラーになる", () => {
		const engine = engineWith([{ id: "x", formula: "1 +" }]);
		const [e] = Object.values(engine.errors);
		expect(engine.compute([{}, {}, {}]).x).toEqual([e, e, e]);
	});
});

describe("setColumns", () => {
	it("列の定義を置き換え、検証し直した errors を返す", () => {
		const engine = engineWith([{ id: "a" }, { id: "x", formula: "{#a} + 1" }]);
		expect(engine.setColumns([{ id: "x", formula: "{#a} + 1" }])).toEqual({ x: err("#REF!") });
		expect(engine.errors).toEqual({ x: err("#REF!") });
		expect(engine.setColumns([{ id: "a" }, { id: "x", formula: "{#a} * 3" }])).toEqual({});
		expect(engine.compute([{ a: 2 }])).toEqual({ x: [n(6)] });
	});

	it("渡した配列を後から変えても、エンジンの列は変わらない", () => {
		const columns = [{ id: "a" }, { id: "x", formula: "{#a} + 1" }];
		const engine = engineWith(columns);
		columns[1]!.formula = "{#a} + 100";
		expect(engine.compute([{ a: 1 }])).toEqual({ x: [n(2)] });
	});
});

describe("呼び出し側の誤りは TypeError", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it.each(["Foo/Bar", "", "+09:00"])("timeZone が %j", (timeZone) => {
		expect(() => engineWith([], { timeZone })).toThrow(TypeError);
	});

	it("列IDが重複している", () => {
		expect(() => engineWith([{ id: "a" }, { id: "a", formula: "1" }])).toThrow(TypeError);
		const engine = engineWith([]);
		expect(() => engine.setColumns([{ id: "a" }, { id: "a" }])).toThrow(TypeError);
	});

	it("calendar を省略したのに、実行環境に Temporal がない", () => {
		expect(Reflect.get(globalThis, "Temporal")).toBeUndefined();
		expect(() => createEngine({ timeZone: "Asia/Tokyo", columns: [] })).toThrow(TypeError);
	});

	it("実行環境に Temporal があれば calendar を省略できる", () => {
		vi.stubGlobal("Temporal", Temporal);
		const engine = createEngine({ timeZone: "UTC", columns: [{ id: "a" }, { id: "x", formula: '{#a} & ""' }] });
		expect(engine.compute([{ a: { type: "instant", us: 0 } }]).x).toEqual([s("1970-01-01T00:00:00+00:00")]);
	});

	it("calendar を渡せば Temporal がなくても使える", () => {
		expect(createEngine({ timeZone: "Asia/Tokyo", columns: [], calendar }).errors).toEqual({});
	});
});
