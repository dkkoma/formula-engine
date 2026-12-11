import { datetime } from "./datetime";
import { logic } from "./logic";
import { math } from "./math";
import { text } from "./text";
import type { Builtin } from "./types";

// 分類ごとの表を1行ずつ並べる。import とこの並びはファイル名の順にする。
export const BUILTINS: Readonly<Record<string, Builtin>> = {
	...datetime,
	...logic,
	...math,
	...text,
};
