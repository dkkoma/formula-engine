import type { Context } from "../calendar";
import type { NonError, Value } from "../values";

export type ParamType = "number" | "string" | "boolean" | "instant" | "any";
export type Param = { name: string; type: ParamType; optional?: boolean };
export type Signature = {
	params: Param[];
	variadic?: Param;
	returns: ParamType;
	description?: string;
};
export type CustomFunction = (args: Value[]) => Value;

export type Thunk = () => Value;

// 組み込み関数の実装。引数の数はシグネチャ（と pairs）で登録時に検査済みなので、impl は宣言した数の引数を受け取る。
// strict: 引数を左から評価し、エラーがあれば impl を呼ばずにそのエラーを返す。impl は §7.3 の変換を済ませた値を受け取る。
// lazy: impl は引数を評価する関数を受け取り、必要なものだけを評価する。評価した値は §7.3 の変換を済ませてあるが、
//       エラーはそのまま返るので、伝播させるかどうかは impl が決める。
export type Builtin = {
	signature: Signature;
	// 引数を params の組の繰り返しとして受け取る（IFS）。引数の数は params の数の倍数でなければならない。
	pairs?: true;
} & (
	| {
			kind: "strict";
			// Blank の引数の扱い。既定では §7.3 の変換に従う（instant の引数の Blank だけは Blank を返す）。
			// skip: 変換する前に取り除き、impl に渡さない（MIN、MAX）。
			// blank: どの引数でも Blank なら Blank を返す（§8.4 の日時の関数）。
			blank?: "skip" | "blank";
			impl(args: NonError[], ctx: Context): Value;
	  }
	| { kind: "lazy"; impl(args: Thunk[], ctx: Context): Value }
);
