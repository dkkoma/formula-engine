import { Temporal } from "temporal-polyfill";
import { describe, expect, it } from "vitest";
import { temporalCalendar } from "./temporal-calendar";

const calendar = temporalCalendar(Temporal);
const utc = (...args: Parameters<typeof Date.UTC>) => Date.UTC(...args) * 1000;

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
			[utc(2026, 11, 11, 1), "Asia/Tokyo", "2026-12-11T10:00:00+09:00"],
			[utc(2026, 11, 11, 1) + 500_000, "Asia/Tokyo", "2026-12-11T10:00:00.5+09:00"],
			[utc(2026, 11, 11, 1) + 1, "Asia/Tokyo", "2026-12-11T10:00:00.000001+09:00"],
			[utc(2026, 6, 1, 12), "America/New_York", "2026-07-01T08:00:00-04:00"],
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
});
