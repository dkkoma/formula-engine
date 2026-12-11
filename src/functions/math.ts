import { BLANK, error, type NonError, num, round15 } from "../values";
import type { Builtin, Param } from "./types";

const number = (name: string, optional?: true): Param =>
	optional ? { name, type: "number", optional } : { name, type: "number" };

const DIV_ZERO = error("#DIV/0!", "除数が 0 です");

// strict の impl には §7.3 で number に変換した値が届く。
function valueOf(v: NonError | undefined): number {
	return v?.type === "number" ? v.value : 0;
}

// x を 10^digits 倍する。2進数の誤差を持ち込まないよう、10進数の文字列の指数をずらして読み直す。
function shift(x: number, digits: number): number {
	const [mantissa, exponent = "0"] = String(x).split("e");
	return Number(`${mantissa}e${Number(exponent) + digits}`);
}

// §10.2 の丸め。15桁に丸めた値を10進数のまま桁数の位置で丸める（ROUNDUP(0.1 + 0.2, 1) は 0.3）。
function roundWith(toInteger: (x: number) => number, description: string): Builtin {
	return {
		kind: "strict",
		signature: { params: [number("数値"), number("桁数", true)], returns: "number", description },
		impl([x, d]) {
			const value = round15(valueOf(x));
			const digits = Math.trunc(valueOf(d));
			const scaled = Math.abs(shift(value, digits));
			// 15桁の値を 10^15 以上にずらしたら、もう整数になっている。
			if (scaled >= 1e15) return num(value);
			return num(Math.sign(value) * shift(toInteger(scaled), -digits));
		},
	};
}

function extreme(pick: (...values: number[]) => number, description: string): Builtin {
	return {
		kind: "strict",
		skipBlank: true,
		signature: { params: [number("数値1")], variadic: number("…"), returns: "number", description },
		impl(args) {
			if (args.length === 0) return BLANK;
			return num(pick(...args.map(valueOf)));
		},
	};
}

export const math: Record<string, Builtin> = {
	SUM: {
		kind: "strict",
		signature: {
			params: [number("数値1")],
			variadic: number("…"),
			returns: "number",
			description: "数値の合計を返す。空欄は 0 として扱う",
		},
		impl: (args) => num(args.reduce((sum, v) => sum + valueOf(v), 0)),
	},
	MIN: extreme(Math.min, "数値の最小値を返す。空欄は無視し、すべて空欄なら空欄を返す"),
	MAX: extreme(Math.max, "数値の最大値を返す。空欄は無視し、すべて空欄なら空欄を返す"),
	ABS: {
		kind: "strict",
		signature: { params: [number("数値")], returns: "number", description: "数値の絶対値を返す" },
		impl: ([x]) => num(Math.abs(valueOf(x))),
	},
	ROUND: roundWith(Math.round, "数値を指定した桁数に四捨五入する（0 から遠い方へ）。桁数は既定 0、負なら整数部を丸める"),
	ROUNDUP: roundWith(Math.ceil, "数値を指定した桁数で 0 から遠い方へ切り上げる"),
	ROUNDDOWN: roundWith(Math.floor, "数値を指定した桁数で 0 の方へ切り捨てる"),
	INT: {
		kind: "strict",
		signature: { params: [number("数値")], returns: "number", description: "数値以下で最大の整数を返す" },
		impl: ([x]) => num(Math.floor(round15(valueOf(x)))),
	},
	MOD: {
		kind: "strict",
		signature: {
			params: [number("数値"), number("除数")],
			returns: "number",
			description: "数値を除数で割った余りを返す。符号は除数と同じ",
		},
		impl([x, d]) {
			const divisor = valueOf(d);
			if (divisor === 0) return DIV_ZERO;
			const r = valueOf(x) % divisor;
			return num(r !== 0 && r < 0 !== divisor < 0 ? r + divisor : r);
		},
	},
};
