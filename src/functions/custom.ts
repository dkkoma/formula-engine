import { type ErrorValue, error, fromInput, type Value } from "../values";
import type { Builtin, CustomFunction, Param, ParamType, Signature } from "./types";

const PARAM_TYPES: ReadonlySet<unknown> = new Set<ParamType>(["number", "string", "boolean", "instant", "any"]);

function checkParam(param: Param): Param {
	if (typeof param?.name !== "string" || !PARAM_TYPES.has(param.type)) {
		throw new TypeError(`引数の宣言 ${JSON.stringify(param)} の name か type が正しくありません`);
	}
	return param.optional ? { name: param.name, type: param.type, optional: true } : { name: param.name, type: param.type };
}

// シグネチャを検査して複製する。登録した後で呼び出し側がオブジェクトを書き換えても、エンジンの関数は変わらない。
export function copySignature(signature: Signature): Signature {
	if (!Array.isArray(signature?.params) || !PARAM_TYPES.has(signature.returns)) {
		throw new TypeError("signature の params か returns が正しくありません");
	}
	const params = signature.params.map(checkParam);
	if (params.some((p, i) => !p.optional && params[i - 1]?.optional)) {
		throw new TypeError("optional の引数は末尾にだけ置けます");
	}
	const copy: Signature = { params, returns: signature.returns };
	if (signature.variadic !== undefined) copy.variadic = checkParam(signature.variadic);
	if (signature.description !== undefined) copy.description = String(signature.description);
	return copy;
}

function thrown(e: unknown): ErrorValue {
	return error("#VALUE!", e instanceof Error ? e.message : String(e));
}

// §10.1: impl が例外を投げたら #VALUE!。戻り値はセルの入力と同じく検査する（§6.1 の Number の規則を含む）。
export function customFunction(impl: CustomFunction, signature: Signature): Builtin {
	return {
		kind: "strict",
		signature: copySignature(signature),
		impl(args): Value {
			try {
				return fromInput(impl(args));
			} catch (e) {
				return thrown(e);
			}
		},
	};
}
