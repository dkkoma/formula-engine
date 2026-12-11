import { error, type NonError, num, str, type Value } from "../values";
import type { Builtin, Param } from "./types";

const string = (name: string): Param => ({ name, type: "string" });
const integer = (name: string, optional?: true): Param =>
	optional ? { name, type: "number", optional } : { name, type: "number" };

const NEGATIVE_COUNT = error("#VALUE!", "文字数に負の値は使えません");
const START_TOO_SMALL = error("#VALUE!", "開始位置は 1 以上にしてください");
const START_OUT_OF_RANGE = error("#VALUE!", "開始位置が文字列の長さを超えています");
const NOT_FOUND = error("#VALUE!", "検索する文字列が見つかりません");
const BAD_INSTANCE = error("#VALUE!", "何番目には 1 以上を指定してください");
const NOT_NUMBER_TEXT = error("#VALUE!", "数値として読めない文字列です");
const NOT_TEXT_OR_NUMBER = error("#VALUE!", "VALUE には文字列か数値を渡してください");

// §7.2 の数値の形式。前後の空白（§3.4 のスペース、タブ、改行）を除いてから当てはめる。
const NUMBER_TEXT = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;
const EDGE_SPACE = /^[ \t\r\n]+|[ \t\r\n]+$/g;

// strict の impl には §7.3 で変換した値が届く。
function textOf(v: NonError | undefined): string {
	return v?.type === "string" ? v.value : "";
}

// 整数を求める引数は 0 の方へ切り捨てる（§7.3）。省略されたら fallback。
function integerOf(v: NonError | undefined, fallback: number): number {
	return v?.type === "number" ? Math.trunc(v.value) : fallback;
}

// 文字数と位置はコードポイント単位で数える（§10.2）。
function chars(s: string): string[] {
	return [...s];
}

function slice(s: string, start: number, end?: number): Value {
	return str(chars(s).slice(start, end).join(""));
}

function convert(description: string, f: (s: string) => string): Builtin {
	return {
		kind: "strict",
		signature: { params: [string("文字列")], returns: "string", description },
		impl: ([s]) => str(f(textOf(s))),
	};
}

// n 番目（1 から）の search を replacement に置き換える。n 番目がなければ元の文字列。
function replaceNth(s: string, search: string, replacement: string, n: number): string {
	let at = -search.length;
	for (let i = 0; i < n; i++) {
		at = s.indexOf(search, at + search.length);
		if (at === -1) return s;
	}
	return s.slice(0, at) + replacement + s.slice(at + search.length);
}

export const text: Record<string, Builtin> = {
	LEN: {
		kind: "strict",
		signature: { params: [string("文字列")], returns: "number", description: "文字列の文字数を返す" },
		impl: ([s]) => num(chars(textOf(s)).length),
	},
	LEFT: {
		kind: "strict",
		signature: {
			params: [string("文字列"), integer("文字数", true)],
			returns: "string",
			description: "文字列の先頭から指定した文字数を取り出す。文字数は既定 1",
		},
		impl([s, n]) {
			const length = integerOf(n, 1);
			return length < 0 ? NEGATIVE_COUNT : slice(textOf(s), 0, length);
		},
	},
	RIGHT: {
		kind: "strict",
		signature: {
			params: [string("文字列"), integer("文字数", true)],
			returns: "string",
			description: "文字列の末尾から指定した文字数を取り出す。文字数は既定 1",
		},
		impl([s, n]) {
			const length = integerOf(n, 1);
			if (length < 0) return NEGATIVE_COUNT;
			const all = chars(textOf(s));
			return str(all.slice(Math.max(all.length - length, 0)).join(""));
		},
	},
	MID: {
		kind: "strict",
		signature: {
			params: [string("文字列"), integer("開始"), integer("文字数")],
			returns: "string",
			description: "文字列の開始の位置（1 から）から指定した文字数を取り出す",
		},
		impl([s, start, n]) {
			const from = integerOf(start, 1);
			const length = integerOf(n, 0);
			if (from < 1) return START_TOO_SMALL;
			if (length < 0) return NEGATIVE_COUNT;
			return slice(textOf(s), from - 1, from - 1 + length);
		},
	},
	UPPER: convert("文字列の英字を大文字にする", (s) => s.toUpperCase()),
	LOWER: convert("文字列の英字を小文字にする", (s) => s.toLowerCase()),
	TRIM: convert("前後のスペースを除き、間の連続するスペースを1つにする", (s) =>
		s.replace(/ +/g, " ").replace(/^ | $/g, ""),
	),
	CONCAT: {
		kind: "strict",
		signature: {
			params: [string("文字列1")],
			variadic: string("…"),
			returns: "string",
			description: "文字列をつなげる。& と同じ",
		},
		impl: (args) => str(args.map(textOf).join("")),
	},
	SUBSTITUTE: {
		kind: "strict",
		signature: {
			params: [string("文字列"), string("検索"), string("置換"), integer("何番目", true)],
			returns: "string",
			description: "文字列の中の検索を置換に置き換える。何番目を省略するとすべて置き換える",
		},
		impl([s, search, replacement, n]) {
			const source = textOf(s);
			const target = textOf(search);
			const instead = textOf(replacement);
			if (n === undefined) return str(target === "" ? source : source.split(target).join(instead));
			const instance = integerOf(n, 1);
			if (instance < 1) return BAD_INSTANCE;
			return str(target === "" ? source : replaceNth(source, target, instead, instance));
		},
	},
	FIND: {
		kind: "strict",
		signature: {
			params: [string("検索"), string("対象"), integer("開始", true)],
			returns: "number",
			description: "対象の中で検索が最初に現れる位置（1 から）を返す。大文字小文字を区別する",
		},
		impl([search, within, start]) {
			const target = textOf(within);
			const from = integerOf(start, 1);
			if (from < 1) return START_TOO_SMALL;
			const all = chars(target);
			if (from > all.length + 1) return START_OUT_OF_RANGE;
			const offset = all.slice(0, from - 1).join("").length;
			const at = target.indexOf(textOf(search), offset);
			return at === -1 ? NOT_FOUND : num(chars(target.slice(0, at)).length + 1);
		},
	},
	VALUE: {
		kind: "strict",
		signature: {
			params: [{ name: "文字列", type: "any" }],
			returns: "number",
			description: "数値の形式の文字列を数値にする。数値はそのまま、空欄は空欄を返す",
		},
		impl([v]) {
			if (v?.type === "number" || v?.type === "blank") return v;
			if (v?.type !== "string") return NOT_TEXT_OR_NUMBER;
			const trimmed = v.value.replace(EDGE_SPACE, "");
			return NUMBER_TEXT.test(trimmed) ? num(Number(trimmed)) : NOT_NUMBER_TEXT;
		},
	},
};
