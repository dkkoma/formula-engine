import { describe, expect, it, vi } from "vitest";
import type { CustomFunction } from "./functions/types";
import { blank, engineWith, err, n, s } from "./testing";

describe("§4 PREV と NEXT", () => {
	it("PREV で前の行の同じ列を参照する（SPEC §2 の残高の例）", () => {
		const engine = engineWith([
			{ id: "col_in" },
			{ id: "col_out" },
			{ id: "col_balance", formula: "PREV(1, 0) + {#col_in} - {#col_out}" },
		]);
		const rows = [
			{ col_in: 100, col_out: 0 },
			{ col_in: 50, col_out: 30 },
			{ col_in: 0, col_out: 20 },
			{ col_in: 10 },
		];
		expect(engine.compute(rows)).toEqual({ col_balance: [n(100), n(120), n(100), n(110)] });
	});

	it("NEXT で後の行の同じ列を参照し、末尾の行から計算する", () => {
		const engine = engineWith([{ id: "a" }, { id: "rest", formula: "NEXT(1, 0) + {#a}" }]);
		expect(engine.compute([{ a: 1 }, { a: 2 }, { a: 3 }, { a: 4 }])).toEqual({ rest: [n(10), n(9), n(7), n(4)] });
	});

	it("n 行離れた行を参照する", () => {
		const engine = engineWith([
			{ id: "a" },
			{ id: "p", formula: '{#a} & "<" & PREV(2, "-")' },
			{ id: "q", formula: '{#a} & ">" & NEXT(3, "-")' },
		]);
		const rows = [{ a: 1 }, { a: 2 }, { a: 3 }, { a: 4 }];
		expect(engine.compute(rows)).toEqual({
			p: [s("1<-"), s("2<-"), s("3<1<-"), s("4<2<-")],
			q: [s("1>4>-"), s("2>-"), s("3>-"), s("4>-")],
		});
	});

	it("default を省略して範囲外を参照すると #N/A", () => {
		const engine = engineWith([{ id: "p", formula: "PREV(1)" }, { id: "q", formula: "NEXT(1)" }]);
		expect(engine.compute([{}])).toEqual({ p: [err("#N/A")], q: [err("#N/A")] });
	});

	it("参照先の値がエラーなら、そのエラーを返す", () => {
		const engine = engineWith([{ id: "a" }, { id: "filled", formula: "IF(ISBLANK({#a}), PREV(1), {#a})" }]);
		const e = { type: "error", code: "#REF!", message: "x" } as const;
		expect(engine.compute([{ a: 1 }, {}, { a: e }, {}, { a: 2 }]).filled).toEqual([n(1), n(1), e, e, n(2)]);
	});

	it("default は範囲外のときだけ、今の行の値で評価する", () => {
		const impl = vi.fn<CustomFunction>(([v]) => v ?? blank);
		const engine = engineWith([{ id: "a" }, { id: "p", formula: "PREV(1, F({#a} * 10))" }]);
		engine.registerFunction("F", impl, { params: [{ name: "v", type: "number" }], returns: "number" });
		expect(engine.compute([{ a: 1 }, { a: 2 }, { a: 3 }]).p).toEqual([n(10), n(10), n(10)]);
		expect(impl).toHaveBeenCalledTimes(1);
	});

	it("同じ行の参照の順番と、行をまたぐ参照の向きは列ごとに独立している", () => {
		const engine = engineWith([
			{ id: "total", formula: "PREV(1, 0) + {#net}" },
			{ id: "remaining", formula: "NEXT(1, 0) + {#net}" },
			{ id: "net", formula: "{#in} - {#out}" },
			{ id: "in" },
			{ id: "out" },
		]);
		const rows = [
			{ in: 10, out: 1 },
			{ in: 20, out: 2 },
			{ in: 30, out: 3 },
		];
		expect(engine.compute(rows)).toEqual({
			total: [n(9), n(27), n(54)],
			remaining: [n(54), n(45), n(27)],
			net: [n(9), n(18), n(27)],
		});
	});

	describe("§4.4 4. PREV と NEXT の検査", () => {
		const errorOf = (formula: string) => engineWith([{ id: "a" }, { id: "x", formula }]).errors.x;

		it.each(["PREV(0)", "PREV(-1)", "NEXT(1.5)", "PREV({#a})", "PREV(1 + 1)", 'NEXT("1")'])(
			"n が正の整数リテラルでない %s は #ERROR!",
			(formula) => {
				expect(errorOf(formula)).toEqual(err("#ERROR!"));
			},
		);

		it.each(["PREV(1, PREV(2))", "PREV(1, NEXT(1))", "NEXT(1, IF(TRUE, 0, NEXT(2)))"])(
			"default の中の PREV や NEXT は #ERROR!: %s",
			(formula) => {
				expect(errorOf(formula)).toEqual(err("#ERROR!"));
			},
		);

		it.each(["PREV(1) + NEXT(1)", "IF({#a}, PREV(1, 0), NEXT(1, 0))", "NEXT(1, 0) & PREV(1, 0) & PREV(2, 0)"])(
			"PREV と NEXT の両方を使えば、条件分岐の中でも #CYCLE!: %s",
			(formula) => {
				expect(errorOf(formula)).toEqual(err("#CYCLE!"));
			},
		);

		it("同じ段階では左にあるものを先に返す", () => {
			expect(errorOf("PREV(0) + NEXT(1)")).toEqual(err("#ERROR!"));
			expect(errorOf("PREV(1) + NEXT(0)")).toEqual(err("#CYCLE!"));
		});

		it("前の段階のエラーを先に返す", () => {
			expect(errorOf("PREV({#missing})")).toEqual(err("#REF!"));
			expect(errorOf("PREV(0) + NOSUCH()")).toEqual(err("#NAME?"));
			expect(errorOf("PREV()")).toEqual(err("#ERROR!"));
			expect(errorOf("PREV(1, 2, 3) + NEXT(1)")).toEqual(err("#ERROR!"));
		});

		it("循環より先に返す", () => {
			expect(engineWith([{ id: "x", formula: "{#x} + PREV(0)" }]).errors).toEqual({ x: err("#ERROR!") });
		});
	});

	it("PREV の参照は同じ行の参照に数えないが、default の中の列参照は数える", () => {
		expect(engineWith([{ id: "x", formula: "PREV(1, 0) + 1" }]).errors).toEqual({});
		expect(engineWith([{ id: "x", formula: "PREV(1, {#x})" }]).errors).toEqual({ x: err("#CYCLE!") });
	});

	it("PREV と NEXT は独自関数の名前に使えず、signatures に含まれる", () => {
		const engine = engineWith([]);
		expect(() => engine.registerFunction("prev", () => blank, { params: [], returns: "any" })).toThrow(TypeError);
		expect(() => engine.registerFunction("NEXT", () => blank, { params: [], returns: "any" })).toThrow(TypeError);
		expect(engine.signatures()).toMatchObject({
			PREV: { params: [{ name: "n", type: "number" }, { type: "any", optional: true }] },
			NEXT: { params: [{ name: "n", type: "number" }, { type: "any", optional: true }] },
		});
	});
});
