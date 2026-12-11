import type { Context } from "./calendar";
import type { ParamType } from "./functions/types";
import {
	BLANK,
	bool,
	type ErrorValue,
	error,
	FALSE,
	type NonError,
	numberToText,
	num,
	round15,
	str,
	TYPE_NAMES,
	type Value,
} from "./values";

export type ArithmeticOp = "+" | "-" | "*" | "/" | "^";
export type ComparisonOp = "=" | "<>" | "<" | ">" | "<=" | ">=";

const DIV_ZERO = error("#DIV/0!", "0 で割りました");
const ZERO: NonError = { type: "number", value: 0 };
const EMPTY_STRING: NonError = { type: "string", value: "" };

export const ARITHMETIC: Record<ArithmeticOp, (x: number, y: number) => Value> = {
	"+": (x, y) => num(x + y),
	"-": (x, y) => num(x - y),
	"*": (x, y) => num(x * y),
	"/": (x, y) => (y === 0 ? DIV_ZERO : num(x / y)),
	"^": (x, y) => num(x ** y),
};

// label は値が列参照から来たときの列の表示（{数量} など）。context は「計算」「条件」など、値の使い道。
export function mismatch(v: Value, label: string | undefined, context: string): ErrorValue {
	const type = TYPE_NAMES[v.type];
	return error("#VALUE!", label === undefined ? `${context}に${type}は使えません` : `${label} は${type}です`);
}

// §7 の算術演算の変換。
export function toNumber(v: NonError, label: string | undefined, context: string): number | ErrorValue {
	if (v.type === "number") return v.value;
	if (v.type === "blank") return 0;
	return mismatch(v, label, context);
}

// §7 の文字列連結の変換。
export function toText(v: NonError, ctx: Context): string {
	switch (v.type) {
		case "string":
			return v.value;
		case "number":
			return numberToText(v.value);
		case "boolean":
			return v.value ? "TRUE" : "FALSE";
		case "blank":
			return "";
		case "instant":
			return ctx.calendar.format(v.us, ctx.timeZone);
	}
}

// §7 の条件の変換。
export function toCondition(v: NonError, label: string | undefined, context: string): boolean | ErrorValue {
	if (v.type === "boolean") return v.value;
	if (v.type === "blank") return false;
	return mismatch(v, label, context);
}

// §7.3 の関数の引数の変換。instant の引数に渡した Blank は Blank のまま返し、関数が Blank を返すかは呼び出し側が決める。
export function convertArg(
	v: NonError,
	type: ParamType,
	label: string | undefined,
	context: string,
	ctx: Context,
): Value {
	switch (type) {
		case "any":
			return v;
		case "number":
			return v.type === "number" ? v : v.type === "blank" ? ZERO : mismatch(v, label, context);
		case "string":
			return v.type === "string" ? v : str(toText(v, ctx));
		case "boolean":
			return v.type === "boolean" ? v : v.type === "blank" ? FALSE : mismatch(v, label, context);
		case "instant":
			return v.type === "instant" || v.type === "blank" ? v : mismatch(v, label, context);
	}
}

function isEmptyLike(v: NonError): boolean {
	switch (v.type) {
		case "blank":
			return true;
		case "number":
			return v.value === 0;
		case "string":
			return v.value === "";
		case "boolean":
			return !v.value;
		case "instant":
			return false;
	}
}

// §7.1 の =。
export function equals(a: NonError, b: NonError): boolean {
	if (a.type === "blank") return isEmptyLike(b);
	if (b.type === "blank") return isEmptyLike(a);
	switch (a.type) {
		case "number":
			return b.type === "number" && round15(a.value) === round15(b.value);
		case "string":
			return b.type === "string" && a.value === b.value;
		case "boolean":
			return b.type === "boolean" && a.value === b.value;
		case "instant":
			return b.type === "instant" && a.us === b.us;
	}
}

const BOOLEAN_ORDER = error("#VALUE!", "真偽値は大小を比べられません");

// 大小比較で Blank の代わりに使う値。相手が Boolean か Instant なら Blank のまま残し、型の不一致にする。
function emptyOf(v: NonError): NonError {
	if (v.type === "number") return ZERO;
	if (v.type === "string") return EMPTY_STRING;
	return BLANK;
}

function sign<T extends number | string>(x: T, y: T): number {
	return x < y ? -1 : x > y ? 1 : 0;
}

// §7.1 の大小比較。符号を返し、比べられない組み合わせは #VALUE!。
function order(a: NonError, b: NonError): number | ErrorValue {
	if (a.type === "blank" && b.type === "blank") return 0;
	const x = a.type === "blank" ? emptyOf(b) : a;
	const y = b.type === "blank" ? emptyOf(a) : b;
	if (x.type === "number" && y.type === "number") return sign(round15(x.value), round15(y.value));
	if (x.type === "string" && y.type === "string") return sign(x.value, y.value);
	if (x.type === "instant" && y.type === "instant") return sign(x.us, y.us);
	if (x.type === "boolean" && y.type === "boolean") return BOOLEAN_ORDER;
	return error("#VALUE!", `${TYPE_NAMES[a.type]}と${TYPE_NAMES[b.type]}は大小を比べられません`);
}

function ordered(test: (s: number) => boolean): (a: NonError, b: NonError) => Value {
	return (a, b) => {
		const s = order(a, b);
		return typeof s === "number" ? bool(test(s)) : s;
	};
}

export const COMPARISON: Record<ComparisonOp, (a: NonError, b: NonError) => Value> = {
	"=": (a, b) => bool(equals(a, b)),
	"<>": (a, b) => bool(!equals(a, b)),
	"<": ordered((s) => s < 0),
	">": ordered((s) => s > 0),
	"<=": ordered((s) => s <= 0),
	">=": ordered((s) => s >= 0),
};
