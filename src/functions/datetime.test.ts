import { describe, expect, it } from "vitest";
import type { CellInput } from "../engine";
import { at, blank, engineWith, err, n, s } from "../testing";
import type { Value } from "../values";

// UTC からのオフセット（時間）の上の壁時計の時刻を、エポックからのマイクロ秒にする。月は 1 から数える。
const wall =
	(offset: number) =>
	(y: number, m: number, d: number, h = 0, mi = 0, sec = 0, us = 0) =>
		(Date.UTC(y, m - 1, d, h, mi, sec) - offset * 3_600_000) * 1000 + us;
const utc = wall(0);
const jst = wall(9);
const est = wall(-5);
const edt = wall(-4);

const HOUR = 3_600_000_000;

// timeZone のエンジンで、入力の列 a、b と formula を持つ列 out を1行だけ計算し、out の値を返す。
const evaluateIn =
	(timeZone: string) =>
	(formula: string, cells: Record<string, CellInput> = {}): Value => {
		const engine = engineWith([{ id: "a" }, { id: "b" }, { id: "out", formula }], { timeZone });
		expect(engine.errors).toEqual({});
		return engine.compute([cells]).out![0]!;
	};
const tokyo = evaluateIn("Asia/Tokyo");
const inUtc = evaluateIn("UTC");
const newYork = evaluateIn("America/New_York");

describe("DATETIME", () => {
	it.each([
		["DATETIME(2026, 12, 11)", jst(2026, 12, 11)],
		["DATETIME(2026, 12, 11, 10)", jst(2026, 12, 11, 10)],
		["DATETIME(2026, 12, 11, 10, 20, 30, 123456)", jst(2026, 12, 11, 10, 20, 30, 123_456)],
		["DATETIME(2028, 2, 29)", jst(2028, 2, 29)],
	])("%s は timeZone（Asia/Tokyo）の上の時刻", (formula, us) => {
		expect(tokyo(formula)).toEqual(at(us));
	});

	it("UTC の上の時刻", () => {
		expect(inUtc("DATETIME(1970, 1, 1)")).toEqual(at(0));
		expect(inUtc("DATETIME(2026, 12, 11, 10)")).toEqual(at(utc(2026, 12, 11, 10)));
	});

	it("夏時間で存在しない時刻は後ろへずらし、2回ある時刻は早い方にする", () => {
		expect(newYork("DATETIME(2026, 3, 8, 2, 30)")).toEqual(at(edt(2026, 3, 8, 3, 30)));
		expect(newYork("DATETIME(2026, 11, 1, 1, 30)")).toEqual(at(edt(2026, 11, 1, 1, 30)));
	});

	it.each([
		"DATETIME(2026, 13, 1)",
		"DATETIME(2026, 0, 1)",
		"DATETIME(2026, 2, 29)",
		"DATETIME(2026, 2, 30)",
		"DATETIME(2026, 4, 31)",
		"DATETIME(2026, 1, 0)",
		"DATETIME(2026, 1, 1, 24)",
		"DATETIME(2026, 1, 1, -1)",
		"DATETIME(2026, 1, 1, 0, 60)",
		"DATETIME(2026, 1, 1, 0, 0, 60)",
		"DATETIME(2026, 1, 1, 0, 0, 0, 1000000)",
		"DATETIME(2026, 1, 1, 0, 0, 0, -1)",
	])("範囲外の %s は #NUM!", (formula) => {
		expect(tokyo(formula)).toEqual(err("#NUM!"));
	});

	it("§6.2 の範囲の端まで作れて、その外は #NUM!", () => {
		expect(inUtc("DATETIME(2255, 6, 5, 23, 47, 34, 740991)")).toEqual(at(Number.MAX_SAFE_INTEGER));
		expect(inUtc("DATETIME(2255, 6, 5, 23, 47, 34, 740992)")).toEqual(err("#NUM!"));
		expect(inUtc("DATETIME(1684, 7, 28, 0, 12, 25, 259009)")).toEqual(at(Number.MIN_SAFE_INTEGER));
		expect(inUtc("DATETIME(1684, 7, 28, 0, 12, 25, 259008)")).toEqual(err("#NUM!"));
		expect(inUtc("DATETIME(300000, 1, 1)")).toEqual(err("#NUM!"));
	});

	it.each([
		"DATETIME(2026, 1.5, 1)",
		"DATETIME(2026, 1, 1, 0, 0, 0, 0.5)",
		'DATETIME("2026", 1, 1)',
		"DATETIME(2026, TRUE, 1)",
	])("整数でない %s は #VALUE!", (formula) => {
		expect(tokyo(formula)).toEqual(err("#VALUE!"));
	});

	it("型と整数の検査は、範囲の検査より先", () => {
		expect(tokyo("DATETIME(2026, 13, 1.5)")).toEqual(err("#VALUE!"));
	});

	it("どの引数に Blank を渡しても Blank", () => {
		expect(tokyo("DATETIME({#a}, 1, 1)")).toEqual(blank);
		expect(tokyo("DATETIME(2026, 1, {#a})")).toEqual(blank);
		expect(tokyo("DATETIME(2026, 1, 1, 0, 0, 0, {#a})")).toEqual(blank);
	});

	it("Blank と型の不一致は、左にある方を返す", () => {
		expect(tokyo('DATETIME(2026, "x", {#a})')).toEqual(err("#VALUE!"));
		expect(tokyo('DATETIME(2026, {#a}, "x")')).toEqual(blank);
	});

	it("Blank は、整数や範囲の検査より先に返す", () => {
		expect(tokyo("DATETIME(2026, 1.5, {#a})")).toEqual(blank);
		expect(tokyo("DATETIME(2026, 13, {#a})")).toEqual(blank);
	});

	it("引数のエラーは Blank より先に返す", () => {
		expect(tokyo("DATETIME({#a}, 1/0, 1)")).toEqual(err("#DIV/0!"));
	});
});

describe("DATETIMEVALUE", () => {
	it.each([
		['DATETIMEVALUE("2026-12-11")', jst(2026, 12, 11)],
		['DATETIMEVALUE("2026-12-11T10:20")', jst(2026, 12, 11, 10, 20)],
		['DATETIMEVALUE("2026-12-11T10:20:30.5")', jst(2026, 12, 11, 10, 20, 30, 500_000)],
		['DATETIMEVALUE("2026-12-11T10:20Z")', utc(2026, 12, 11, 10, 20)],
		['DATETIMEVALUE("2026-12-11T10:20:30.123456+05:30")', wall(5.5)(2026, 12, 11, 10, 20, 30, 123_456)],
	])("%s", (formula, us) => {
		expect(tokyo(formula)).toEqual(at(us));
	});

	it("オフセットのない文字列は timeZone の上の時刻として、夏時間を compatible で解決する", () => {
		expect(newYork('DATETIMEVALUE("2026-03-08T02:30")')).toEqual(at(edt(2026, 3, 8, 3, 30)));
		expect(inUtc('DATETIMEVALUE("2026-12-11")')).toEqual(at(utc(2026, 12, 11)));
	});

	it.each([
		'DATETIMEVALUE("")',
		'DATETIMEVALUE("2026-12-11 10:20")',
		'DATETIMEVALUE("2026-12-11Z")',
		'DATETIMEVALUE("2026-12-11T10:20:30.1234567")',
		'DATETIMEVALUE("2026-02-30")',
		'DATETIMEVALUE("2026-12-31T23:59:60")',
		"DATETIMEVALUE(20261211)",
		"DATETIMEVALUE(TRUE)",
	])("§8.4 の形式でない %s は #VALUE!", (formula) => {
		expect(tokyo(formula)).toEqual(err("#VALUE!"));
	});

	it("§6.2 の範囲外の日付は #NUM!", () => {
		expect(tokyo('DATETIMEVALUE("3000-01-01")')).toEqual(err("#NUM!"));
		expect(tokyo('DATETIMEVALUE("0000-01-01")')).toEqual(err("#NUM!"));
	});

	it("Blank なら Blank", () => {
		expect(tokyo("DATETIMEVALUE({#a})")).toEqual(blank);
	});

	it("Instant は §8.5 の文字列にしてから読むので、同じ Instant になる", () => {
		const t = jst(2026, 12, 11, 10, 20, 30, 500_000);
		expect(tokyo("DATETIMEVALUE({#a})", { a: at(t) })).toEqual(at(t));
	});
});

describe("YEAR、MONTH、DAY、HOUR、MINUTE、SECOND、MICROSECOND、WEEKDAY", () => {
	// 2026-12-11 は金曜日。UTC ではまだ 12月10日（木曜日）の 23時。
	const t = at(jst(2026, 12, 11, 8, 20, 30, 123_456));

	it.each([
		["YEAR", 2026, 2026],
		["MONTH", 12, 12],
		["DAY", 11, 10],
		["HOUR", 8, 23],
		["MINUTE", 20, 20],
		["SECOND", 30, 30],
		["MICROSECOND", 123_456, 123_456],
		["WEEKDAY", 5, 4],
	])("%s は Asia/Tokyo で %d、UTC で %d", (name, inTokyo, utcValue) => {
		expect(tokyo(`${name}({#a})`, { a: t })).toEqual(n(inTokyo));
		expect(inUtc(`${name}({#a})`, { a: t })).toEqual(n(utcValue));
	});

	it("WEEKDAY は月曜日が 1、日曜日が 7", () => {
		expect(inUtc("WEEKDAY({#a})", { a: at(utc(2026, 12, 7)) })).toEqual(n(1));
		expect(inUtc("WEEKDAY({#a})", { a: at(utc(2026, 12, 13, 23, 59)) })).toEqual(n(7));
	});

	it("夏時間が終わる日の 1時台は、2回とも HOUR が 1", () => {
		expect(newYork("HOUR({#a})", { a: at(edt(2026, 11, 1, 1, 30)) })).toEqual(n(1));
		expect(newYork("HOUR({#a})", { a: at(est(2026, 11, 1, 1, 30)) })).toEqual(n(1));
	});

	it.each(["YEAR", "MONTH", "DAY", "HOUR", "MINUTE", "SECOND", "MICROSECOND", "WEEKDAY"])("%s(Blank) は Blank", (name) => {
		expect(tokyo(`${name}({#a})`)).toEqual(blank);
	});

	it("Instant 以外は #VALUE!", () => {
		expect(tokyo("YEAR(2026)")).toEqual(err("#VALUE!"));
		expect(tokyo('YEAR("2026-12-11")')).toEqual(err("#VALUE!"));
	});
});

describe("DATEADD", () => {
	const t = jst(2026, 12, 11, 10);

	it.each([
		["1.5, \"hour\"", t + 1.5 * HOUR],
		["-90, \"minute\"", t - 1.5 * HOUR],
		["3, \"second\"", t + 3_000_000],
		["1, \"millisecond\"", t + 1_000],
		["1, \"microsecond\"", t + 1],
		["0.0005, \"millisecond\"", t + 1],
		["1.5, \"microsecond\"", t + 2],
		["2.5, \"microsecond\"", t + 3],
		["-1.5, \"microsecond\"", t - 2],
		["-2.5, \"microsecond\"", t - 3],
		["0.4, \"microsecond\"", t],
	])("経過時間の単位 DATEADD(t, %s) は小数も足し、0 から遠い方へマイクロ秒に丸める", (rest, us) => {
		expect(tokyo(`DATEADD({#a}, ${rest})`, { a: at(t) })).toEqual(at(us));
	});

	it.each([
		["-3, \"day\"", jst(2026, 12, 8, 10)],
		["2, \"week\"", jst(2026, 12, 25, 10)],
		["1, \"month\"", jst(2027, 1, 11, 10)],
		["-1, \"year\"", jst(2025, 12, 11, 10)],
	])("カレンダーの単位 DATEADD(t, %s)", (rest, us) => {
		expect(tokyo(`DATEADD({#a}, ${rest})`, { a: at(t) })).toEqual(at(us));
	});

	it.each([
		[utc(2026, 1, 31, 9), 1, "month", utc(2026, 2, 28, 9)],
		[utc(2028, 1, 31, 9), 1, "month", utc(2028, 2, 29, 9)],
		[utc(2026, 3, 31, 9), -1, "month", utc(2026, 2, 28, 9)],
		[utc(2026, 5, 31, 9), 1, "month", utc(2026, 6, 30, 9)],
		[utc(2024, 2, 29, 9), 1, "year", utc(2025, 2, 28, 9)],
		[utc(2024, 2, 29, 9), 4, "year", utc(2028, 2, 29, 9)],
	])("存在しない日になったら月末に丸める（%d に %d %s）", (start, k, unit, us) => {
		expect(inUtc(`DATEADD({#a}, ${k}, "${unit}")`, { a: at(start) })).toEqual(at(us));
	});

	it("夏時間をまたいで 1 day 足すと壁時計の時刻を保ち、24 hour 足すと保たない", () => {
		const before = { a: at(est(2026, 3, 7, 12)) };
		expect(newYork('DATEADD({#a}, 1, "day")', before)).toEqual(at(edt(2026, 3, 8, 12)));
		expect(newYork('DATEADD({#a}, 24, "hour")', before)).toEqual(at(edt(2026, 3, 8, 13)));

		const autumn = { a: at(edt(2026, 10, 31, 12)) };
		expect(newYork('DATEADD({#a}, 1, "day")', autumn)).toEqual(at(est(2026, 11, 1, 12)));
		expect(newYork('DATEADD({#a}, 24, "hour")', autumn)).toEqual(at(est(2026, 11, 1, 11)));
	});

	it("足した先の壁時計の時刻が存在しなければ compatible で解決する", () => {
		expect(newYork('DATEADD({#a}, 1, "day")', { a: at(est(2026, 3, 7, 2, 30)) })).toEqual(at(edt(2026, 3, 8, 3, 30)));
	});

	it("カレンダーの単位で整数でない数は #VALUE!", () => {
		expect(tokyo('DATEADD({#a}, 1.5, "day")', { a: at(t) })).toEqual(err("#VALUE!"));
		expect(tokyo('DATEADD({#a}, 0.5, "month")', { a: at(t) })).toEqual(err("#VALUE!"));
	});

	it.each(['"Day"', '"DAY"', '"days"', '"hours"', '"ms"', '""', '" day"', '"constructor"', '"__proto__"', "1", "TRUE"])(
		"単位 %s は #VALUE!",
		(unit) => {
			expect(tokyo(`DATEADD({#a}, 1, ${unit})`, { a: at(t) })).toEqual(err("#VALUE!"));
		},
	);

	it("数が Number でなければ #VALUE!", () => {
		expect(tokyo('DATEADD({#a}, "1", "day")', { a: at(t) })).toEqual(err("#VALUE!"));
		expect(tokyo('DATEADD({#a}, TRUE, "day")', { a: at(t) })).toEqual(err("#VALUE!"));
	});

	it("日時が Instant でなければ #VALUE!", () => {
		expect(tokyo('DATEADD(0, 1, "day")')).toEqual(err("#VALUE!"));
	});

	it("どの引数に Blank を渡しても Blank", () => {
		expect(tokyo('DATEADD({#b}, 1, "day")', { a: at(t) })).toEqual(blank);
		expect(tokyo('DATEADD({#a}, {#b}, "day")', { a: at(t) })).toEqual(blank);
		expect(tokyo("DATEADD({#a}, 1, {#b})", { a: at(t) })).toEqual(blank);
	});

	it("Blank と型の不一致は左にある方を、引数のエラーは何より先に返す", () => {
		expect(tokyo('DATEADD({#a}, "x", {#b})', { a: at(t) })).toEqual(err("#VALUE!"));
		expect(tokyo('DATEADD({#a}, {#b}, "x")', { a: at(t) })).toEqual(blank);
		expect(tokyo('DATEADD({#b}, 1/0, "day")')).toEqual(err("#DIV/0!"));
	});

	it("§6.2 の範囲を出たら #NUM!", () => {
		expect(inUtc('DATEADD({#a}, 1, "microsecond")', { a: at(Number.MAX_SAFE_INTEGER) })).toEqual(err("#NUM!"));
		expect(inUtc('DATEADD({#a}, -1, "microsecond")', { a: at(Number.MIN_SAFE_INTEGER) })).toEqual(err("#NUM!"));
		expect(tokyo('DATEADD({#a}, 300, "year")', { a: at(t) })).toEqual(err("#NUM!"));
		expect(tokyo('DATEADD({#a}, -400, "year")', { a: at(t) })).toEqual(err("#NUM!"));
		expect(tokyo('DATEADD({#a}, 1000000000, "year")', { a: at(t) })).toEqual(err("#NUM!"));
		expect(tokyo('DATEADD({#a}, 10^300, "hour")', { a: at(t) })).toEqual(err("#NUM!"));
	});
});

describe("DATEDIFF", () => {
	const start = at(jst(2026, 12, 11, 10));
	const later = at(jst(2026, 12, 11, 11, 30));

	it.each([
		["hour", 1.5],
		["minute", 90],
		["second", 5400],
		["millisecond", 5_400_000],
		["microsecond", 5_400_000_000],
	])("経過時間の単位 %s は小数で返す", (unit, value) => {
		expect(tokyo(`DATEDIFF({#a}, {#b}, "${unit}")`, { a: start, b: later })).toEqual(n(value));
	});

	it("終了が開始より前なら負", () => {
		expect(tokyo('DATEDIFF({#b}, {#a}, "hour")', { a: start, b: later })).toEqual(n(-1.5));
	});

	it.each([
		[utc(2026, 1, 15), utc(2026, 3, 14), "month", 1],
		[utc(2026, 1, 15), utc(2026, 3, 15), "month", 2],
		[utc(2026, 3, 14), utc(2026, 1, 15), "month", -1],
		[utc(2026, 3, 15), utc(2026, 1, 15), "month", -2],
		[utc(2026, 1, 31), utc(2026, 2, 28), "month", 1],
		[utc(2026, 1, 31), utc(2026, 2, 27), "month", 0],
		[utc(2024, 2, 29), utc(2025, 2, 28), "year", 1],
		[utc(2024, 6, 1), utc(2026, 5, 31, 23, 59), "year", 1],
		[utc(2026, 1, 1), utc(2026, 1, 15), "week", 2],
		[utc(2026, 1, 1), utc(2026, 1, 14, 23, 59, 59, 999_999), "week", 1],
		[utc(2026, 1, 1, 10), utc(2026, 1, 2, 10), "day", 1],
		[utc(2026, 1, 1, 10), utc(2026, 1, 2, 9, 59), "day", 0],
		[utc(2026, 1, 2, 9, 59), utc(2026, 1, 1, 10), "day", 0],
		[utc(2026, 1, 3, 9, 59), utc(2026, 1, 1, 10), "day", -1],
	])("カレンダーの単位は満の数を返す（%d から %d まで %s 単位で %d）", (a, b, unit, value) => {
		expect(inUtc(`DATEDIFF({#a}, {#b}, "${unit}")`, { a: at(a), b: at(b) })).toEqual(n(value));
	});

	it("夏時間で 23 時間の日も 1 day と数える", () => {
		const cells = { a: at(est(2026, 3, 8)), b: at(edt(2026, 3, 9)) };
		expect(newYork('DATEDIFF({#a}, {#b}, "day")', cells)).toEqual(n(1));
		expect(newYork('DATEDIFF({#a}, {#b}, "hour")', cells)).toEqual(n(23));
	});

	it("単位が §8.3 の名前でなければ #VALUE!", () => {
		expect(tokyo('DATEDIFF({#a}, {#b}, "days")', { a: start, b: later })).toEqual(err("#VALUE!"));
	});

	it("どの引数に Blank を渡しても Blank", () => {
		expect(tokyo('DATEDIFF({#a}, {#b}, "day")', { a: start })).toEqual(blank);
		expect(tokyo("DATEDIFF({#a}, {#a}, {#b})", { a: start })).toEqual(blank);
	});
});

describe("DATETRUNC", () => {
	const t = jst(2026, 12, 11, 10, 20, 30, 123_456);

	it.each([
		["microsecond", t],
		["millisecond", jst(2026, 12, 11, 10, 20, 30, 123_000)],
		["second", jst(2026, 12, 11, 10, 20, 30)],
		["minute", jst(2026, 12, 11, 10, 20)],
		["hour", jst(2026, 12, 11, 10)],
		["day", jst(2026, 12, 11)],
		["week", jst(2026, 12, 7)],
		["month", jst(2026, 12, 1)],
		["year", jst(2026, 1, 1)],
	])("%s の始まりに切り捨てる", (unit, us) => {
		expect(tokyo(`DATETRUNC({#a}, "${unit}")`, { a: at(t) })).toEqual(at(us));
	});

	it("週は月曜日から始まる", () => {
		expect(tokyo('DATETRUNC({#a}, "week")', { a: at(jst(2026, 12, 13, 23)) })).toEqual(at(jst(2026, 12, 7)));
		expect(tokyo('DATETRUNC({#a}, "week")', { a: at(jst(2026, 12, 14)) })).toEqual(at(jst(2026, 12, 14)));
	});

	it("timeZone の上の日付で切り捨てる", () => {
		const early = { a: at(jst(2026, 12, 11, 8)) };
		expect(tokyo('DATETRUNC({#a}, "day")', early)).toEqual(at(jst(2026, 12, 11)));
		expect(inUtc('DATETRUNC({#a}, "day")', early)).toEqual(at(utc(2026, 12, 10)));
	});

	it("夏時間をまたいで切り捨てる", () => {
		expect(newYork('DATETRUNC({#a}, "week")', { a: at(edt(2026, 3, 8, 12)) })).toEqual(at(est(2026, 3, 2)));
		expect(newYork('DATETRUNC({#a}, "day")', { a: at(est(2026, 11, 1, 1, 30)) })).toEqual(at(edt(2026, 11, 1)));
		expect(newYork('DATETRUNC({#a}, "hour")', { a: at(est(2026, 11, 1, 1, 30)) })).toEqual(at(est(2026, 11, 1, 1)));
	});

	it("§6.2 の範囲を出たら #NUM!", () => {
		const min = { a: at(Number.MIN_SAFE_INTEGER) };
		expect(inUtc('DATETRUNC({#a}, "microsecond")', min)).toEqual(at(Number.MIN_SAFE_INTEGER));
		expect(inUtc('DATETRUNC({#a}, "day")', min)).toEqual(err("#NUM!"));
		expect(inUtc('DATETRUNC({#a}, "year")', min)).toEqual(err("#NUM!"));
	});

	it("単位が §8.3 の名前でなければ #VALUE!", () => {
		expect(tokyo('DATETRUNC({#a}, "quarter")', { a: at(t) })).toEqual(err("#VALUE!"));
	});

	it("どの引数に Blank を渡しても Blank", () => {
		expect(tokyo('DATETRUNC({#b}, "day")')).toEqual(blank);
		expect(tokyo("DATETRUNC({#a}, {#b})", { a: at(t) })).toEqual(blank);
	});
});

describe("& で Instant を §8.5 の文字列にする", () => {
	it.each([
		[jst(2026, 12, 11, 10), "2026-12-11T10:00:00+09:00"],
		[jst(2026, 12, 11, 10, 0, 0, 500_000), "2026-12-11T10:00:00.5+09:00"],
		[jst(2026, 12, 11, 10, 0, 0, 120_000), "2026-12-11T10:00:00.12+09:00"],
		[jst(2026, 12, 11, 10, 0, 0, 1), "2026-12-11T10:00:00.000001+09:00"],
	])("%d は %s（小数点以下の末尾の0は省く）", (us, text) => {
		expect(tokyo('"" & {#a}', { a: at(us) })).toEqual(s(text));
	});

	it("timeZone のオフセットを付ける", () => {
		const t = at(utc(2026, 12, 11, 1));
		expect(inUtc('{#a} & ""', { a: t })).toEqual(s("2026-12-11T01:00:00+00:00"));
		expect(newYork('{#a} & ""', { a: t })).toEqual(s("2026-12-10T20:00:00-05:00"));
	});

	it("関数の結果も連結できる", () => {
		expect(tokyo('"締切: " & DATEADD(DATETIME(2026, 12, 11), 3, "day")')).toEqual(s("締切: 2026-12-14T00:00:00+09:00"));
	});
});
