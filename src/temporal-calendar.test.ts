import { Temporal } from "temporal-polyfill";
import { describe, expect, it } from "vitest";
import type { CalendarUnit, ElapsedUnit } from "./calendar";
import { temporalCalendar } from "./temporal-calendar";

const calendar = temporalCalendar(Temporal);

// UTC からのオフセット（時間）の上の壁時計の時刻を、エポックからのマイクロ秒にする。月は 1 から数える。
const wall =
	(offset: number) =>
	(y: number, m: number, d: number, h = 0, mi = 0, s = 0, us = 0) =>
		(Date.UTC(y, m - 1, d, h, mi, s) - offset * 3_600_000) * 1000 + us;
const utc = wall(0);
const jst = wall(9);
const est = wall(-5);
const edt = wall(-4);

const NY = "America/New_York";

describe("temporalCalendar", () => {
	it.each([
		["Asia/Tokyo", true],
		["asia/tokyo", true],
		["UTC", true],
		["America/New_York", true],
		["Foo/Bar", false],
		["", false],
		["+09:00", false],
		["-05:00", false],
	])("isValidTimeZone(%j) は %s", (timeZone, valid) => {
		expect(calendar.isValidTimeZone(timeZone)).toBe(valid);
	});

	describe("format は §8.5 の形式にする", () => {
		it.each([
			[utc(2026, 12, 11, 1), "Asia/Tokyo", "2026-12-11T10:00:00+09:00"],
			[utc(2026, 12, 11, 1) + 500_000, "Asia/Tokyo", "2026-12-11T10:00:00.5+09:00"],
			[utc(2026, 12, 11, 1) + 1, "Asia/Tokyo", "2026-12-11T10:00:00.000001+09:00"],
			[utc(2026, 7, 1, 12), "America/New_York", "2026-07-01T08:00:00-04:00"],
			[0, "UTC", "1970-01-01T00:00:00+00:00"],
			[-1, "UTC", "1969-12-31T23:59:59.999999+00:00"],
		])("%d (%s) → %s", (us, timeZone, text) => {
			expect(calendar.format(us, timeZone)).toBe(text);
		});

		it("§6.2 の範囲の両端も変換できる", () => {
			expect(calendar.format(Number.MAX_SAFE_INTEGER, "UTC")).toMatch(/^2255-/);
			expect(calendar.format(Number.MIN_SAFE_INTEGER, "UTC")).toMatch(/^1684-/);
		});
	});

	describe("parse は §8.4 の形式だけを受け付ける", () => {
		it.each([
			["2026-12-11", jst(2026, 12, 11)],
			["2026-12-11T10:20", jst(2026, 12, 11, 10, 20)],
			["2026-12-11T10:20:30", jst(2026, 12, 11, 10, 20, 30)],
			["2026-12-11T10:20:30.5", jst(2026, 12, 11, 10, 20, 30, 500_000)],
			["2026-12-11T10:20:30.000001", jst(2026, 12, 11, 10, 20, 30, 1)],
			["2026-12-11T10:20Z", utc(2026, 12, 11, 10, 20)],
			["2026-12-11T10:20:30.123456Z", utc(2026, 12, 11, 10, 20, 30, 123_456)],
			["2026-12-11T10:20+05:30", wall(5.5)(2026, 12, 11, 10, 20)],
			["2026-12-11T10:20-04:00", edt(2026, 12, 11, 10, 20)],
			["2026-12-11T10:20-00:00", utc(2026, 12, 11, 10, 20)],
		])("%j（Asia/Tokyo）", (text, us) => {
			expect(calendar.parse(text, "Asia/Tokyo")).toBe(us);
		});

		it.each([
			"",
			"2026-12-1",
			"26-12-11",
			"+002026-12-11",
			"2026/12/11",
			"20261211",
			" 2026-12-11",
			"2026-12-11 ",
			"2026-12-11T10",
			"2026-12-11 10:20",
			"2026-12-11t10:20",
			"2026-12-11T10:20z",
			"2026-12-11T10:20:30.",
			"2026-12-11T10:20:30.1234567",
			"2026-12-11T10:20+09",
			"2026-12-11T10:20+0900",
			"2026-12-11T10:20[Asia/Tokyo]",
			"2026-12-11Z",
			"2026-12-11+09:00",
			"２０２６-12-11",
		])("形式が違う %j は undefined", (text) => {
			expect(calendar.parse(text, "Asia/Tokyo")).toBeUndefined();
		});

		it.each([
			"2026-02-29",
			"2026-02-30",
			"2026-13-01",
			"2026-00-10",
			"2026-12-00",
			"2026-12-11T24:00",
			"2026-12-11T10:60",
			"2026-12-31T23:59:60",
			"2026-12-31T23:59:60Z",
			"2026-12-11T10:20+24:00",
			"2026-12-11T10:20+09:60",
		])("存在しない日時 %j は undefined", (text) => {
			expect(calendar.parse(text, "Asia/Tokyo")).toBeUndefined();
		});

		it("閏年の 2月29日は受け付ける", () => {
			expect(calendar.parse("2028-02-29", "UTC")).toBe(utc(2028, 2, 29));
		});

		it("オフセットのない時刻は、夏時間の切り替えを compatible で解決する", () => {
			expect(calendar.parse("2026-03-08T02:30", NY)).toBe(edt(2026, 3, 8, 3, 30));
			expect(calendar.parse("2026-11-01T01:30", NY)).toBe(edt(2026, 11, 1, 1, 30));
		});
	});

	describe("toFields", () => {
		it("timeZone の上の日時の各部分と、月曜日を 1 とする曜日を返す", () => {
			const t = jst(2026, 12, 11, 8, 20, 30, 123_456);
			expect(calendar.toFields(t, "Asia/Tokyo")).toEqual({
				year: 2026,
				month: 12,
				day: 11,
				hour: 8,
				minute: 20,
				second: 30,
				microsecond: 123_456,
				weekday: 5,
			});
			expect(calendar.toFields(t, "UTC")).toEqual({
				year: 2026,
				month: 12,
				day: 10,
				hour: 23,
				minute: 20,
				second: 30,
				microsecond: 123_456,
				weekday: 4,
			});
		});

		it.each([
			[utc(2026, 12, 7), 1],
			[utc(2026, 12, 13), 7],
		])("曜日 %d → %d", (us, weekday) => {
			expect(calendar.toFields(us, "UTC").weekday).toBe(weekday);
		});
	});

	describe("fromFields", () => {
		const fields = (y: number, m: number, d: number, h = 0, mi = 0, s = 0, us = 0) => ({
			year: y,
			month: m,
			day: d,
			hour: h,
			minute: mi,
			second: s,
			microsecond: us,
		});

		it("timeZone の上の時刻として解釈する", () => {
			expect(calendar.fromFields(fields(2026, 12, 11, 10, 20, 30, 999_999), "Asia/Tokyo")).toBe(
				jst(2026, 12, 11, 10, 20, 30, 999_999),
			);
		});

		it("夏時間の切り替えは compatible で解決する", () => {
			expect(calendar.fromFields(fields(2026, 3, 8, 2, 30), NY)).toBe(edt(2026, 3, 8, 3, 30));
			expect(calendar.fromFields(fields(2026, 11, 1, 1, 30), NY)).toBe(edt(2026, 11, 1, 1, 30));
		});

		it.each([
			["月が 13", fields(2026, 13, 1)],
			["月が 0", fields(2026, 0, 1)],
			["2月30日", fields(2026, 2, 30)],
			["閏年でない 2月29日", fields(2026, 2, 29)],
			["日が 0", fields(2026, 1, 0)],
			["時が 24", fields(2026, 1, 1, 24)],
			["分が 60", fields(2026, 1, 1, 0, 60)],
			["秒が 60", fields(2026, 1, 1, 0, 0, 60)],
			["マイクロ秒が 1000000", fields(2026, 1, 1, 0, 0, 0, 1_000_000)],
			["マイクロ秒が負", fields(2026, 1, 1, 0, 0, 0, -1)],
			["Temporal の範囲外の年", fields(300_000, 1, 1)],
		])("%s なら undefined", (_, f) => {
			expect(calendar.fromFields(f, "UTC")).toBeUndefined();
		});
	});

	describe("addCalendar", () => {
		it.each([
			[utc(2026, 1, 31), 1, "month", utc(2026, 2, 28)],
			[utc(2028, 1, 31), 1, "month", utc(2028, 2, 29)],
			[utc(2026, 3, 31), -1, "month", utc(2026, 2, 28)],
			[utc(2024, 2, 29), 1, "year", utc(2025, 2, 28)],
			[utc(2026, 12, 11, 10), 2, "week", utc(2026, 12, 25, 10)],
			[utc(2026, 12, 11, 10), -3, "day", utc(2026, 12, 8, 10)],
		] as const)("%d に %d %s 足すと %d（月末は丸める）", (us, n, unit, expected) => {
			expect(calendar.addCalendar(us, n, unit, "UTC")).toBe(expected);
		});

		it("夏時間をまたいでも壁時計の時刻を保つ", () => {
			expect(calendar.addCalendar(est(2026, 3, 7, 12), 1, "day", NY)).toBe(edt(2026, 3, 8, 12));
			expect(calendar.addCalendar(edt(2026, 10, 31, 12), 1, "day", NY)).toBe(est(2026, 11, 1, 12));
		});

		it("存在しない壁時計の時刻になったら compatible で解決する", () => {
			expect(calendar.addCalendar(est(2026, 3, 7, 2, 30), 1, "day", NY)).toBe(edt(2026, 3, 8, 3, 30));
		});

		it("Temporal の範囲を超えたら安全な整数でない値を返す", () => {
			expect(Number.isSafeInteger(calendar.addCalendar(0, 1e9, "year", "UTC"))).toBe(false);
			expect(Number.isSafeInteger(calendar.addCalendar(0, -1e12, "day", "UTC"))).toBe(false);
		});
	});

	describe("diffCalendar は満の単位数を返す", () => {
		it.each([
			[utc(2026, 1, 15), utc(2026, 3, 14), "month", 1],
			[utc(2026, 1, 15), utc(2026, 3, 15), "month", 2],
			[utc(2026, 3, 14), utc(2026, 1, 15), "month", -1],
			[utc(2026, 1, 31), utc(2026, 2, 28), "month", 1],
			[utc(2026, 1, 31), utc(2026, 2, 27), "month", 0],
			[utc(2024, 2, 29), utc(2025, 2, 28), "year", 1],
			[utc(2026, 1, 1), utc(2026, 1, 15), "week", 2],
			[utc(2026, 1, 1), utc(2026, 1, 14, 23, 59, 59, 999_999), "week", 1],
			[utc(2026, 1, 15), utc(2026, 1, 1, 0, 0, 0, 1), "week", -1],
			[utc(2026, 1, 1, 10), utc(2026, 1, 2, 10), "day", 1],
			[utc(2026, 1, 1, 10), utc(2026, 1, 2, 9, 59), "day", 0],
		] as const)("%d から %d まで %s 単位で %d", (start, end, unit, expected) => {
			expect(calendar.diffCalendar(start, end, unit, "UTC")).toBe(expected);
		});

		it("夏時間で 23 時間の日も 1 日と数える", () => {
			expect(calendar.diffCalendar(est(2026, 3, 8), edt(2026, 3, 9), "day", NY)).toBe(1);
		});
	});

	describe("truncate は timeZone の壁時計の上で切り捨てる", () => {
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
		] as [ElapsedUnit | CalendarUnit, number][])("%s", (unit, expected) => {
			expect(calendar.truncate(t, unit, "Asia/Tokyo")).toBe(expected);
		});

		it("週は月曜日から始まる", () => {
			expect(calendar.truncate(jst(2026, 12, 13, 23), "week", "Asia/Tokyo")).toBe(jst(2026, 12, 7));
			expect(calendar.truncate(jst(2026, 12, 7), "week", "Asia/Tokyo")).toBe(jst(2026, 12, 7));
		});

		it("時は 30 分ずれたオフセットでも壁時計の正時にする", () => {
			const ist = wall(5.5);
			expect(calendar.truncate(ist(2026, 1, 1, 10, 45), "hour", "Asia/Kolkata")).toBe(ist(2026, 1, 1, 10));
		});

		it("夏時間をまたぐ", () => {
			expect(calendar.truncate(edt(2026, 3, 8, 12), "week", NY)).toBe(est(2026, 3, 2));
			expect(calendar.truncate(est(2026, 11, 1, 1, 30), "day", NY)).toBe(edt(2026, 11, 1));
			expect(calendar.truncate(est(2026, 11, 1, 1, 30), "hour", NY)).toBe(est(2026, 11, 1, 1));
		});

		it("1970年より前も、時刻の前の方へ切り捨てる", () => {
			expect(calendar.truncate(-1, "second", "UTC")).toBe(-1_000_000);
		});
	});
});
