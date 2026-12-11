export type ParseError = { code: "#ERROR!"; message: string; start: number; end: number };

// toStoredFormula が返す、存在しない（または1つに決まらない）列名の参照。
export type ColumnNameError = { code: "#NAME?"; message: string; start: number; end: number };

export type Result<T, E = ParseError> = { ok: true; value: T } | { ok: false; error: E };

export function syntaxError(message: string, start: number, end: number): ParseError {
	return { code: "#ERROR!", message, start, end };
}
