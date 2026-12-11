import { type ParseError, type Result, syntaxError } from "./result";

// 2文字の演算子を先に並べ、最長一致にする。
const PUNCTS = ["<>", "<=", ">=", "(", ")", ",", "+", "-", "*", "/", "^", "&", "=", "<", ">"] as const;

export type Punct = (typeof PUNCTS)[number];

export type Token =
	| { kind: "number"; value: number; start: number; end: number }
	| { kind: "string"; value: string; start: number; end: number }
	| { kind: "ident"; name: string; start: number; end: number }
	| { kind: "columnId"; id: string; start: number; end: number }
	| { kind: "columnName"; name: string; start: number; end: number }
	| { kind: "punct"; value: Punct; start: number; end: number }
	| { kind: "eof"; start: number; end: number };

const SPACE = /[ \t\r\n]+/y;
const NUMBER_START = /[0-9.]/;
const NUMBER = /\d+(?:\.\d+)?/y;
const NUMBER_TAIL = /[A-Za-z0-9_.]+/y;
const IDENT = /[A-Za-z_][A-Za-z0-9_]*/y;
const STRING = /"[^"]*(?:""[^"]*)*"(?!")/y;
const COLUMN_BODY = /[^{}]*/y;
const CHAR = /./suy;

function scan(re: RegExp, source: string, at: number): string | undefined {
	re.lastIndex = at;
	return re.exec(source)?.[0];
}

export function tokenize(source: string): Result<Token[]> {
	const tokens: Token[] = [];
	let i = 0;
	for (;;) {
		i += scan(SPACE, source, i)?.length ?? 0;
		if (i === source.length) break;
		const token = readToken(source, i);
		if ("code" in token) return { ok: false, error: token };
		tokens.push(token);
		i = token.end;
	}
	tokens.push({ kind: "eof", start: i, end: i });
	return { ok: true, value: tokens };
}

function readToken(source: string, start: number): Token | ParseError {
	const c = source.charAt(start);

	if (c === '"') {
		const text = scan(STRING, source, start);
		if (text === undefined) return syntaxError('閉じる " がありません', start, source.length);
		return { kind: "string", value: text.slice(1, -1).replaceAll('""', '"'), start, end: start + text.length };
	}

	if (c === "{") {
		const isId = source.charAt(start + 1) === "#";
		const bodyStart = start + (isId ? 2 : 1);
		const body = scan(COLUMN_BODY, source, bodyStart) ?? "";
		const bodyEnd = bodyStart + body.length;
		if (source.charAt(bodyEnd) !== "}") return syntaxError("閉じる } がありません", start, bodyEnd);
		const end = bodyEnd + 1;
		if (body === "") return syntaxError("列参照が空です", start, end);
		return isId ? { kind: "columnId", id: body, start, end } : { kind: "columnName", name: body, start, end };
	}

	if (NUMBER_START.test(c)) {
		const text = scan(NUMBER, source, start) ?? "";
		const tail = scan(NUMBER_TAIL, source, start + text.length) ?? "";
		const end = start + text.length + tail.length;
		if (text === "" || tail !== "") return syntaxError("数値の書き方が正しくありません", start, end);
		return { kind: "number", value: Number(text), start, end };
	}

	const name = scan(IDENT, source, start);
	if (name !== undefined) return { kind: "ident", name, start, end: start + name.length };

	const punct = PUNCTS.find((p) => source.startsWith(p, start));
	if (punct !== undefined) return { kind: "punct", value: punct, start, end: start + punct.length };

	const char = scan(CHAR, source, start) ?? c;
	return syntaxError(`使えない文字「${char}」があります`, start, start + char.length);
}
