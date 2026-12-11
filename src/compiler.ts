import type { BinaryOp, Expr } from "./ast";
import type { Context } from "./calendar";
import type { Builtin, ParamType, Signature } from "./functions/types";
import { ARITHMETIC, COMPARISON, convertArg, toNumber, toText } from "./operators";
import { parse } from "./parser";
import { BLANK, bool, type ErrorValue, error, type NonError, num, str, type Value } from "./values";

export type ColumnId = string;
export type ColumnDef = { id: ColumnId; name?: string; formula?: string };

// 列ごとの値の配列（data[slot][行]）と行の位置から、その行の値を求める。
export type Node = (data: Value[][], r: number) => Value;
export type Direction = "prev" | "next" | "none";

export type Step =
	| { kind: "error"; slot: number; error: ErrorValue }
	| { kind: "formula"; slot: number; direction: Direction; node: Node };

export type Plan = {
	slotCount: number;
	inputs: readonly Column[];
	steps: Step[];
	outputs: readonly Column[];
	errors: Record<ColumnId, ErrorValue>;
};

type Column = { id: ColumnId; slot: number; label: string; formula: string | undefined };

type Compiled = { ok: true; node: Node; refs: Set<ColumnId>; direction: Direction } | { ok: false; error: ErrorValue };

// §4.4 の段階 2〜4。段階 1（構文）は parse が、段階 5（循環）は compilePlan が受け持つ。
const STAGES = ["reference", "function", "rowOffset"] as const;
type Stage = (typeof STAGES)[number];

function labelOf(column: ColumnDef): string {
	return column.name === undefined ? `{#${column.id}}` : `{${column.name}}`;
}

const constant =
	(v: Value): Node =>
	() =>
		v;

// エラーを報告した式の代わりに置く。その式は計算しないので、値は使われない。
const UNUSED = constant(BLANK);

export type Functions = ReadonlyMap<string, Builtin>;

// PREV と NEXT は関数の表に入れず、コンパイラが特別に扱う（§4）。
type RowOffset = "PREV" | "NEXT";

const rowOffsetSignature = (description: string): Signature => ({
	params: [
		{ name: "n", type: "number" },
		{ name: "既定値", type: "any", optional: true },
	],
	returns: "any",
	description,
});

export const ROW_OFFSET_SIGNATURES: Readonly<Record<RowOffset, Signature>> = {
	PREV: rowOffsetSignature("この列の n 行前の値を返す。範囲外なら既定値（省略すると #N/A）を返す"),
	NEXT: rowOffsetSignature("この列の n 行後の値を返す。範囲外なら既定値（省略すると #N/A）を返す"),
};

function isRowOffset(name: string): name is RowOffset {
	return name === "PREV" || name === "NEXT";
}

function usesRowOffset(expr: Expr): boolean {
	const stack = [expr];
	for (let e = stack.pop(); e !== undefined; e = stack.pop()) {
		if (e.kind === "call") {
			if (isRowOffset(e.name)) return true;
			stack.push(...e.args);
		} else if (e.kind === "unary") {
			stack.push(e.operand);
		} else if (e.kind === "binary") {
			stack.push(e.left, e.right);
		}
	}
	return false;
}

function arityProblem(
	name: string,
	{ signature, pairs }: Pick<Builtin, "signature" | "pairs">,
	count: number,
): string | undefined {
	const { params, variadic } = signature;
	const min = params.filter((p) => !p.optional).length;
	const max = variadic === undefined ? params.length : Number.POSITIVE_INFINITY;
	if (count < min || count > max) {
		if (min === max) return `${name} の引数は${min}個です`;
		if (max === Number.POSITIVE_INFINITY) return `${name} の引数は${min}個以上です`;
		return `${name} の引数は${min}〜${max}個です`;
	}
	if (pairs && count % params.length !== 0) return `${name} の引数は${params.length}個ずつの組で書いてください`;
	return undefined;
}

function paramTypeAt({ signature, pairs }: Builtin, i: number): ParamType {
	const { params, variadic } = signature;
	const param = pairs ? params[i % params.length] : (params[i] ?? variadic);
	return param?.type ?? "any";
}

function compileFormula(
	self: Column,
	formula: string,
	columns: ReadonlyMap<ColumnId, Column>,
	functions: Functions,
	ctx: Context,
): Compiled {
	const parsed = parse(formula);
	if (!parsed.ok) return { ok: false, error: error("#ERROR!", parsed.error.message) };

	const found = new Map<Stage, ErrorValue>();
	const report = (stage: Stage, e: ErrorValue): Node => {
		if (!found.has(stage)) found.set(stage, e);
		return UNUSED;
	};
	const refs = new Set<ColumnId>();
	let direction: Direction = "none";

	const labelAt = (expr: Expr) => (expr.kind === "columnId" ? columns.get(expr.id)?.label : undefined);

	// 式の左から順に（行きがけ順に）たどるので、同じ段階では左にあるエラーが先に報告される。
	function compile(expr: Expr): Node {
		switch (expr.kind) {
			case "number":
				return constant(num(expr.value));
			case "string":
				return constant(str(expr.value));
			case "boolean":
				return constant(bool(expr.value));
			case "columnName":
				return report("reference", error("#NAME?", `列 {${expr.name}} が見つかりません`));
			case "columnId": {
				const column = columns.get(expr.id);
				if (column === undefined) return report("reference", error("#REF!", `列 {#${expr.id}} は削除されています`));
				refs.add(expr.id);
				const { slot } = column;
				return (data, r) => data[slot]![r]!;
			}
			case "unary":
				return unary(expr.op, compile(expr.operand), labelAt(expr.operand));
			case "binary":
				return chain(expr);
			case "call":
				return call(expr);
		}
	}

	function call({ name, args }: Extract<Expr, { kind: "call" }>): Node {
		if (isRowOffset(name)) return rowOffset(name, args);
		const entry = functions.get(name);
		if (entry === undefined) {
			report("function", error("#NAME?", `関数 ${name} はありません`));
		} else {
			const problem = arityProblem(name, entry, args.length);
			if (problem !== undefined) report("function", error("#ERROR!", problem));
		}
		const nodes = args.map(compile);
		if (entry === undefined) return UNUSED;

		const context = `${name} の引数`;
		const types = args.map((_, i) => paramTypeAt(entry, i));
		const converters = args.map((arg, i) => {
			const type = types[i] ?? "any";
			const label = labelAt(arg);
			return (v: NonError) => convertArg(v, type, label, context, ctx);
		});

		if (entry.kind === "lazy") {
			const { impl } = entry;
			return (data, r) =>
				impl(
					nodes.map((node, i) => () => {
						const v = node(data, r);
						return v.type === "error" ? v : converters[i]!(v);
					}),
					ctx,
				);
		}

		const { impl, blank } = entry;
		return (data, r) => {
			const values: NonError[] = new Array(nodes.length);
			for (let i = 0; i < nodes.length; i++) {
				const v = nodes[i]!(data, r);
				if (v.type === "error") return v;
				values[i] = v;
			}
			let kept = 0;
			for (let i = 0; i < nodes.length; i++) {
				const value = values[i]!;
				if (value.type === "blank") {
					if (blank === "skip") continue;
					// §7.3: instant の引数に Blank を渡すと、関数は Blank を返す。§8.4: 日時の関数はどの引数でも。
					if (blank === "blank" || types[i] === "instant") return BLANK;
				}
				const v = converters[i]!(value);
				if (v.type === "error") return v;
				values[kept++] = v;
			}
			values.length = kept;
			return impl(values, ctx);
		};
	}

	function rowOffset(name: RowOffset, args: Expr[]): Node {
		const problem = arityProblem(name, { signature: ROW_OFFSET_SIGNATURES[name] }, args.length);
		const [n, fallbackExpr] = args;
		const k = n?.kind === "number" && Number.isInteger(n.value) && n.value > 0 ? n.value : undefined;
		const own = name === "PREV" ? "prev" : "next";
		if (problem !== undefined) {
			report("function", error("#ERROR!", problem));
		} else {
			if (direction !== "none" && direction !== own) {
				report("rowOffset", error("#CYCLE!", "PREV と NEXT は1つの式の中で一緒に使えません"));
			}
			if (k === undefined) report("rowOffset", error("#ERROR!", `${name} の1つ目の引数には正の整数を書いてください`));
			if (fallbackExpr !== undefined && usesRowOffset(fallbackExpr)) {
				report("rowOffset", error("#ERROR!", `${name} の既定値の中では PREV と NEXT を使えません`));
			}
			if (direction === "none") direction = own;
		}
		const [, fallback] = args.map(compile);
		if (k === undefined) return UNUSED;

		const missing = error("#N/A", name === "PREV" ? `${k}行前の行がありません` : `${k}行後の行がありません`);
		const { slot } = self;
		const offset = name === "PREV" ? -k : k;
		// 自分の列は PREV なら先頭から、NEXT なら末尾から計算するので、参照先の行は計算済み。
		return (data, r) => {
			const values = data[slot]!;
			const target = r + offset;
			if (target >= 0 && target < values.length) return values[target]!;
			return fallback === undefined ? missing : fallback(data, r);
		};
	}

	function unary(op: "+" | "-", operand: Node, label: string | undefined): Node {
		const sign = op === "-" ? -1 : 1;
		return (data, r) => {
			const a = operand(data, r);
			if (a.type === "error") return a;
			const x = toNumber(a, label, "計算");
			return typeof x === "number" ? num(sign * x) : x;
		};
	}

	// 左結合の演算子の連なり（1+1+…）は AST の左側に深く伸びる。式の長さの上限（§3.6）までの連なりでも
	// スタックがあふれないよう、コンパイルも評価も再帰せずにループでたどる。
	function chain(expr: Extract<Expr, { kind: "binary" }>): Node {
		const spine: Extract<Expr, { kind: "binary" }>[] = [];
		let leftmost: Expr = expr;
		while (leftmost.kind === "binary") {
			spine.push(leftmost);
			leftmost = leftmost.left;
		}
		const first = compile(leftmost);
		const steps = spine.reverse().map((e) => ({
			apply: binary(e.op, labelAt(e.left), labelAt(e.right)),
			right: compile(e.right),
		}));
		const [only] = steps;
		if (only !== undefined && steps.length === 1) {
			const { apply, right } = only;
			return (data, r) => {
				const a = first(data, r);
				return a.type === "error" ? a : apply(a, right(data, r));
			};
		}
		return (data, r) => {
			let a = first(data, r);
			for (let i = 0; i < steps.length && a.type !== "error"; i++) {
				const { apply, right } = steps[i]!;
				a = apply(a, right(data, r));
			}
			return a;
		};
	}

	function binary(op: BinaryOp, leftLabel: string | undefined, rightLabel: string | undefined): (a: NonError, b: Value) => Value {
		switch (op) {
			case "&":
				return (a, b) => (b.type === "error" ? b : str(toText(a, ctx) + toText(b, ctx)));
			case "=":
			case "<>":
			case "<":
			case ">":
			case "<=":
			case ">=": {
				const test = COMPARISON[op];
				return (a, b) => (b.type === "error" ? b : test(a, b));
			}
			case "+":
			case "-":
			case "*":
			case "/":
			case "^": {
				const apply = ARITHMETIC[op];
				return (a, b) => {
					if (b.type === "error") return b;
					const x = toNumber(a, leftLabel, "計算");
					if (typeof x !== "number") return x;
					const y = toNumber(b, rightLabel, "計算");
					if (typeof y !== "number") return y;
					return apply(x, y);
				};
			}
		}
	}

	const node = compile(parsed.value);
	for (const stage of STAGES) {
		const e = found.get(stage);
		if (e !== undefined) return { ok: false, error: e };
	}
	return { ok: true, node, refs, direction };
}

// Tarjan の強連結成分分解。辺は参照する側から参照される側へ向けるので、参照される側の成分から順に返す。
function components<T>(nodes: readonly T[], edges: (node: T) => readonly T[]): T[][] {
	const state = new Map<T, { index: number; low: number }>();
	const stack: T[] = [];
	const onStack = new Set<T>();
	const result: T[][] = [];

	function visit(v: T): { index: number; low: number } {
		const s = { index: state.size, low: state.size };
		state.set(v, s);
		stack.push(v);
		onStack.add(v);
		for (const w of edges(v)) {
			const t = state.get(w);
			if (t === undefined) s.low = Math.min(s.low, visit(w).low);
			else if (onStack.has(w)) s.low = Math.min(s.low, t.index);
		}
		if (s.low === s.index) {
			const component = stack.splice(stack.indexOf(v));
			for (const w of component) onStack.delete(w);
			result.push(component);
		}
		return s;
	}

	for (const node of nodes) if (!state.has(node)) visit(node);
	return result;
}

type FormulaColumn = Column & { compiled: Compiled; deps: FormulaColumn[] };

export function compilePlan(defs: readonly ColumnDef[], functions: Functions, ctx: Context): Plan {
	const columns = new Map<ColumnId, Column>(
		defs.map((def, slot) => [def.id, { id: def.id, slot, label: labelOf(def), formula: def.formula }]),
	);
	const formulas: FormulaColumn[] = [...columns.values()].flatMap((c) =>
		c.formula === undefined
			? []
			: [{ ...c, compiled: compileFormula(c, c.formula, columns, functions, ctx), deps: [] }],
	);
	const formulaById = new Map(formulas.map((f) => [f.id, f]));
	for (const f of formulas) {
		if (f.compiled.ok) f.deps = [...f.compiled.refs].flatMap((id) => formulaById.get(id) ?? []);
	}

	const steps: Step[] = [];
	const errors = new Map<FormulaColumn, ErrorValue>();
	const inputs = new Set<ColumnId>();
	for (const component of components(formulas, (f) => f.deps)) {
		const [first] = component;
		const cyclic = component.length > 1 || (first !== undefined && first.deps.includes(first));
		const cycle = cyclic ? error("#CYCLE!", cycleMessage(component)) : undefined;
		for (const f of component) {
			const compiled: Compiled = cycle === undefined ? f.compiled : { ok: false, error: cycle };
			if (compiled.ok) {
				for (const id of compiled.refs) if (!formulaById.has(id)) inputs.add(id);
				steps.push({ kind: "formula", slot: f.slot, direction: compiled.direction, node: compiled.node });
			} else {
				errors.set(f, compiled.error);
				steps.push({ kind: "error", slot: f.slot, error: compiled.error });
			}
		}
	}

	return {
		slotCount: defs.length,
		inputs: [...inputs].flatMap((id) => columns.get(id) ?? []),
		steps,
		outputs: formulas,
		errors: Object.fromEntries(
			formulas.flatMap((f) => {
				const e = errors.get(f);
				return e === undefined ? [] : [[f.id, e] as const];
			}),
		),
	};
}

function cycleMessage(component: readonly Column[]): string {
	const labels = [...component].sort((a, b) => a.slot - b.slot).map((c) => c.label);
	return labels.length === 1 ? `${labels[0]} が自分自身を参照しています` : `${labels.join("、")} が循環参照しています`;
}
