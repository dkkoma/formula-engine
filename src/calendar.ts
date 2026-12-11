export type ElapsedUnit = "microsecond" | "millisecond" | "second" | "minute" | "hour";
export type CalendarUnit = "day" | "week" | "month" | "year";

export type DateTimeFields = {
	year: number;
	month: number;
	day: number;
	hour: number;
	minute: number;
	second: number;
	microsecond: number;
};

// 時刻はすべて 1970-01-01T00:00:00Z からのマイクロ秒（安全な整数）。§6.2 の範囲の検査はエンジンが行う。
export interface CalendarAdapter {
	isValidTimeZone(timeZone: string): boolean;
	format(us: number, timeZone: string): string;
	parse(text: string, timeZone: string): number | undefined;
	toFields(us: number, timeZone: string): DateTimeFields & { weekday: number };
	fromFields(fields: DateTimeFields, timeZone: string): number | undefined;
	addCalendar(us: number, n: number, unit: CalendarUnit, timeZone: string): number;
	diffCalendar(start: number, end: number, unit: CalendarUnit, timeZone: string): number;
	truncate(us: number, unit: ElapsedUnit | CalendarUnit, timeZone: string): number;
}

// 式の評価に使う、エンジン全体で1つの設定。
export type Context = { timeZone: string; calendar: CalendarAdapter };
