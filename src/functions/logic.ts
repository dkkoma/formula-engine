import { equals } from "../operators";
import { BLANK, bool, error, FALSE, TRUE, type Value } from "../values";
import type { Builtin, Param } from "./types";

const condition = (name: string): Param => ({ name, type: "boolean" });
const any = (name: string, optional?: true): Param => (optional ? { name, type: "any", optional } : { name, type: "any" });

const NO_MATCH_IFS = error("#N/A", "どの条件も TRUE になりませんでした");
const NO_MATCH_SWITCH = error("#N/A", "一致する値がありません");

function is(description: string, test: (v: Value) => boolean): Builtin {
	return {
		kind: "lazy",
		signature: { params: [any("値")], returns: "boolean", description },
		impl: (args) => bool(test(args[0]!())),
	};
}

export const logic: Record<string, Builtin> = {
	IF: {
		kind: "lazy",
		signature: {
			params: [condition("条件"), any("真の値"), any("偽の値", true)],
			returns: "any",
			description: "条件が TRUE なら真の値を、FALSE なら偽の値を返す。偽の値を省略すると空欄を返す",
		},
		impl(args) {
			const c = args[0]!();
			if (c.type !== "boolean") return c;
			if (c.value) return args[1]!();
			return args[2]?.() ?? BLANK;
		},
	},
	IFS: {
		kind: "lazy",
		pairs: true,
		signature: {
			params: [condition("条件1"), any("値1")],
			variadic: any("…"),
			returns: "any",
			description: "最初に TRUE になった条件の値を返す。どれも TRUE でなければ #N/A",
		},
		impl(args) {
			for (let i = 0; i + 1 < args.length; i += 2) {
				const c = args[i]!();
				if (c.type !== "boolean") return c;
				if (c.value) return args[i + 1]!();
			}
			return NO_MATCH_IFS;
		},
	},
	AND: {
		kind: "lazy",
		signature: {
			params: [condition("条件1")],
			variadic: condition("…"),
			returns: "boolean",
			description: "すべての条件が TRUE なら TRUE を返す。FALSE が見つかった時点で残りを評価しない",
		},
		impl(args) {
			for (const arg of args) {
				const c = arg();
				if (c.type !== "boolean") return c;
				if (!c.value) return FALSE;
			}
			return TRUE;
		},
	},
	OR: {
		kind: "lazy",
		signature: {
			params: [condition("条件1")],
			variadic: condition("…"),
			returns: "boolean",
			description: "いずれかの条件が TRUE なら TRUE を返す。TRUE が見つかった時点で残りを評価しない",
		},
		impl(args) {
			for (const arg of args) {
				const c = arg();
				if (c.type !== "boolean") return c;
				if (c.value) return TRUE;
			}
			return FALSE;
		},
	},
	NOT: {
		kind: "strict",
		signature: { params: [condition("条件")], returns: "boolean", description: "TRUE と FALSE を反転する" },
		impl: ([c]) => bool(c?.type === "boolean" && !c.value),
	},
	SWITCH: {
		kind: "lazy",
		signature: {
			params: [any("式"), any("値1"), any("結果1")],
			variadic: any("…"),
			returns: "any",
			description: "式と = で等しい最初の値に対応する結果を返す。引数の数が偶数なら最後の引数を既定値にする",
		},
		impl(args) {
			const subject = args[0]!();
			if (subject.type === "error") return subject;
			let i = 1;
			for (; i + 1 < args.length; i += 2) {
				const candidate = args[i]!();
				if (candidate.type === "error") return candidate;
				if (equals(subject, candidate)) return args[i + 1]!();
			}
			return args[i]?.() ?? NO_MATCH_SWITCH;
		},
	},
	IFERROR: {
		kind: "lazy",
		signature: {
			params: [any("値"), any("代わりの値")],
			returns: "any",
			description: "値がエラーなら代わりの値を、そうでなければ値を返す",
		},
		impl(args) {
			const v = args[0]!();
			return v.type === "error" ? args[1]!() : v;
		},
	},
	ISERROR: is("値がエラーなら TRUE を返す", (v) => v.type === "error"),
	ISBLANK: is("値が空欄なら TRUE を返す", (v) => v.type === "blank"),
	ISNUMBER: is("値が数値なら TRUE を返す", (v) => v.type === "number"),
	ISTEXT: is("値が文字列なら TRUE を返す", (v) => v.type === "string"),
};
