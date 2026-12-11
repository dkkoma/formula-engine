export type ErrorCode = "#VALUE!" | "#DIV/0!" | "#NUM!" | "#N/A" | "#REF!" | "#NAME?" | "#CYCLE!" | "#ERROR!";

export type ErrorValue = { type: "error"; code: ErrorCode; message: string };

export type Value =
	| { type: "number"; value: number }
	| { type: "string"; value: string }
	| { type: "boolean"; value: boolean }
	| { type: "blank" }
	| { type: "instant"; us: number }
	| ErrorValue;

export type NonError = Exclude<Value, ErrorValue>;
export type ValueType = Value["type"];

export const TYPE_NAMES: Record<ValueType, string> = {
	number: "数値",
	string: "文字列",
	boolean: "真偽値",
	blank: "空欄",
	instant: "日時",
	error: "エラー",
};

export const BLANK: { type: "blank" } = { type: "blank" };
export const TRUE: Value = { type: "boolean", value: true };
export const FALSE: Value = { type: "boolean", value: false };
const ZERO: Value = { type: "number", value: 0 };

export function error(code: ErrorCode, message: string): ErrorValue {
	return { type: "error", code, message };
}

const NOT_A_NUMBER = error("#NUM!", "数値として扱えない値です");
const TOO_LARGE = error("#NUM!", "数値が大きすぎます");
const INSTANT_OUT_OF_RANGE = error("#NUM!", "日時が扱える範囲（1684年〜2255年）の外です");

export function bool(value: boolean): Value {
	return value ? TRUE : FALSE;
}

export function str(value: string): Value {
	return { type: "string", value };
}

// §6.1: NaN と ±Infinity は #NUM!、-0 は 0 にそろえる。
export function num(value: number): Value {
	if (value === 0) return ZERO;
	if (value - value !== 0) return Number.isNaN(value) ? NOT_A_NUMBER : TOO_LARGE;
	return { type: "number", value };
}

// §6.2: 安全な整数のマイクロ秒だけを Instant にする。
export function instant(us: number): Value {
	return Number.isSafeInteger(us) ? { type: "instant", us } : INSTANT_OUT_OF_RANGE;
}

// 15桁以下の整数は丸めても変わらないので、toPrecision を省く。
export function round15(x: number): number {
	return Number.isInteger(x) && Math.abs(x) < 1e15 ? x : Number(x.toPrecision(15));
}

export function numberToText(x: number): string {
	return String(round15(x));
}

const ERROR_CODES: ReadonlySet<unknown> = new Set<ErrorCode>([
	"#VALUE!",
	"#DIV/0!",
	"#NUM!",
	"#N/A",
	"#REF!",
	"#NAME?",
	"#CYCLE!",
	"#ERROR!",
]);

function isErrorCode(x: unknown): x is ErrorCode {
	return ERROR_CODES.has(x);
}

const INVALID_INPUT = error("#VALUE!", "値の形式が正しくありません");

// アプリから受け取る値（セルの入力や独自関数の戻り値）を検査して Value にする（§2.2）。
export function fromInput(x: unknown): Value {
	switch (typeof x) {
		case "number":
			return num(x);
		case "string":
			return str(x);
		case "boolean":
			return bool(x);
		case "undefined":
			return BLANK;
		case "object":
			if (x === null) return BLANK;
			if (!("type" in x)) return INVALID_INPUT;
			switch (x.type) {
				case "blank":
					return BLANK;
				case "number":
					return "value" in x && typeof x.value === "number" ? num(x.value) : INVALID_INPUT;
				case "string":
					return "value" in x && typeof x.value === "string" ? str(x.value) : INVALID_INPUT;
				case "boolean":
					return "value" in x && typeof x.value === "boolean" ? bool(x.value) : INVALID_INPUT;
				case "instant":
					return "us" in x && typeof x.us === "number" ? instant(x.us) : INVALID_INPUT;
				case "error":
					return "code" in x && isErrorCode(x.code) && "message" in x && typeof x.message === "string"
						? error(x.code, x.message)
						: INVALID_INPUT;
			}
	}
	return INVALID_INPUT;
}
