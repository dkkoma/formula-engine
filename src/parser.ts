import type { BinaryOp, Expr } from "./ast";
import { type Punct, type Token, tokenize } from "./lexer";
import { type ParseError, type Result, syntaxError } from "./result";

class ParseFailure {
	readonly error: ParseError;
	constructor(error: ParseError) {
		this.error = error;
	}
}

export function parse(source: string): Result<Expr> {
	const lexed = tokenize(source);
	if (!lexed.ok) return lexed;
	try {
		return { ok: true, value: parseTokens(source, lexed.value) };
	} catch (e) {
		if (e instanceof ParseFailure) return { ok: false, error: e.error };
		throw e;
	}
}

function parseTokens(source: string, tokens: Token[]): Expr {
	let pos = 0;

	// tokens は必ず eof で終わり、pos は eof より先に進まない。
	function peek(): Token {
		return tokens[pos]!;
	}

	function advance(): Token {
		const token = peek();
		if (token.kind !== "eof") pos++;
		return token;
	}

	function take<P extends Punct>(ops: readonly P[]): P | undefined {
		const token = peek();
		const op = token.kind === "punct" ? ops.find((o) => o === token.value) : undefined;
		if (op !== undefined) pos++;
		return op;
	}

	function fail(message: string, start: number, end: number): never {
		throw new ParseFailure(syntaxError(message, start, end));
	}

	function unexpected(token: Token): never {
		if (token.kind === "eof") return fail("式が途中で終わっています", token.start, token.end);
		return fail(`「${source.slice(token.start, token.end)}」はここに書けません`, token.start, token.end);
	}

	function closeParen(): void {
		if (take([")"]) !== undefined) return;
		const token = peek();
		fail("閉じる ) がありません", token.start, token.end);
	}

	function leftAssoc(ops: readonly BinaryOp[], operand: () => Expr): () => Expr {
		return () => {
			let left = operand();
			for (;;) {
				const op = take(ops);
				if (op === undefined) return left;
				left = { kind: "binary", op, left, right: operand() };
			}
		};
	}

	function unary(): Expr {
		const start = peek().start;
		const op = take(["+", "-"]);
		if (op === undefined) return primary();
		const operand = unary();
		const next = peek();
		if (next.kind === "punct" && next.value === "^") {
			fail("符号と ^ を続けるときは括弧で区切ってください", start, next.end);
		}
		return { kind: "unary", op, operand };
	}

	const power = leftAssoc(["^"], unary);
	const mult = leftAssoc(["*", "/"], power);
	const additive = leftAssoc(["+", "-"], mult);
	const concat = leftAssoc(["&"], additive);
	const comparison = leftAssoc(["=", "<>", "<", ">", "<=", ">="], concat);

	function primary(): Expr {
		const token = advance();
		switch (token.kind) {
			case "number":
				return { kind: "number", value: token.value };
			case "string":
				return { kind: "string", value: token.value };
			case "columnId":
				return { kind: "columnId", id: token.id };
			case "columnName":
				return { kind: "columnName", name: token.name };
			case "ident": {
				const name = token.name.toUpperCase();
				if (take(["("]) !== undefined) return { kind: "call", name, args: args() };
				if (name === "TRUE" || name === "FALSE") return { kind: "boolean", value: name === "TRUE" };
				return fail(`${token.name} の後に ( がありません`, token.start, token.end);
			}
			case "punct": {
				if (token.value !== "(") return unexpected(token);
				const inner = comparison();
				closeParen();
				return inner;
			}
			case "eof":
				return unexpected(token);
		}
	}

	function args(): Expr[] {
		const list: Expr[] = [];
		if (take([")"]) !== undefined) return list;
		do {
			const token = peek();
			if (token.kind === "punct" && (token.value === "," || token.value === ")")) {
				fail("空の引数があります", token.start, token.end);
			}
			list.push(comparison());
		} while (take([","]) !== undefined);
		closeParen();
		return list;
	}

	if (peek().kind === "eof") fail("式が空です", 0, source.length);
	const expr = comparison();
	const rest = peek();
	if (rest.kind !== "eof") unexpected(rest);
	return expr;
}
