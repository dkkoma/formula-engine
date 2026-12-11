export type ParseError = { code: "#ERROR!"; message: string; start: number; end: number };

export type Result<T> = { ok: true; value: T } | { ok: false; error: ParseError };

export function syntaxError(message: string, start: number, end: number): ParseError {
	return { code: "#ERROR!", message, start, end };
}
