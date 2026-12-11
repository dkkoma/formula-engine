import type { ColumnDef } from "./compiler";
import { tokenize } from "./lexer";
import type { ColumnNameError, ParseError, Result } from "./result";

// {列名} の形で書ける名前か（§3.2）。
function isWritableName(name: string): boolean {
	return name !== "" && !name.startsWith("#") && !/[{}]/.test(name);
}

// 名前から列を引く。同じ名前の列が複数あれば null にし、どちらの列かを決めない。
function columnsByName(columns: readonly ColumnDef[]): Map<string, ColumnDef | null> {
	const byName = new Map<string, ColumnDef | null>();
	for (const column of columns) {
		if (column.name !== undefined) byName.set(column.name, byName.has(column.name) ? null : column);
	}
	return byName;
}

// {列名} を {#列ID} に書き換える。それ以外の部分は空白や大文字小文字も含めてそのまま残す。
export function toStoredFormula(
	formula: string,
	columns: readonly ColumnDef[],
): Result<string, ParseError | ColumnNameError> {
	const lexed = tokenize(formula);
	if (!lexed.ok) return lexed;
	const byName = columnsByName(columns);
	let stored = "";
	let copied = 0;
	for (const token of lexed.value) {
		if (token.kind !== "columnName") continue;
		const column = byName.get(token.name);
		if (column === undefined || column === null) {
			const message =
				column === null ? `{${token.name}} という名前の列が複数あります` : `列 {${token.name}} が見つかりません`;
			return { ok: false, error: { code: "#NAME?", message, start: token.start, end: token.end } };
		}
		stored += `${formula.slice(copied, token.start)}{#${column.id}}`;
		copied = token.end;
	}
	return { ok: true, value: stored + formula.slice(copied) };
}

// {#列ID} を {列名} に書き換える。名前で書き戻せない列（存在しない、name がない、名前が重複している、
// 名前に { } を含むなど）の参照は {#列ID} のまま残すので、toStoredFormula で元の式に戻せる。
export function toDisplayFormula(formula: string, columns: readonly ColumnDef[]): string {
	const lexed = tokenize(formula);
	if (!lexed.ok) return formula;
	const byName = columnsByName(columns);
	const byId = new Map(columns.map((column) => [column.id, column]));
	let display = "";
	let copied = 0;
	for (const token of lexed.value) {
		if (token.kind !== "columnId") continue;
		const column = byId.get(token.id);
		const name = column?.name;
		if (name === undefined || !isWritableName(name) || byName.get(name) !== column) continue;
		display += `${formula.slice(copied, token.start)}{${name}}`;
		copied = token.end;
	}
	return display + formula.slice(copied);
}
