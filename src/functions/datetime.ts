import type { CalendarUnit, DateTimeFields, ElapsedUnit } from "../calendar";
import { BLANK, error, instant, type NonError, num, type Value } from "../values";
import type { Builtin, Param, ParamType } from "./types";

// §8.3 の単位。経過時間の単位は、マイクロ秒での長さを持つ。
type Unit = { type: "elapsed"; name: ElapsedUnit; us: number } | { type: "calendar"; name: CalendarUnit };

const UNITS: ReadonlyMap<string, Unit> = new Map(
	(
		[
			{ type: "elapsed", name: "microsecond", us: 1 },
			{ type: "elapsed", name: "millisecond", us: 1_000 },
			{ type: "elapsed", name: "second", us: 1_000_000 },
			{ type: "elapsed", name: "minute", us: 60_000_000 },
			{ type: "elapsed", name: "hour", us: 3_600_000_000 },
			{ type: "calendar", name: "day" },
			{ type: "calendar", name: "week" },
			{ type: "calendar", name: "month" },
			{ type: "calendar", name: "year" },
		] satisfies Unit[]
	).map((unit) => [unit.name, unit]),
);

type Instant = Extract<NonError, { type: "instant" }>;

// instant の引数は、エンジンが Instant に変換してから渡す（§7.3）。
const usOf = (v: NonError | undefined) => (v as Instant).us;

// number と string の引数は、エンジンが変換してから渡す（§7.3）。Blank は blank: "blank" でエンジンが先に返す（§8.4）。
const numOf = (v: NonError | undefined) => (v as Extract<NonError, { type: "number" }>).value;
const textOf = (v: NonError | undefined) => (v as Extract<NonError, { type: "string" }>).value;

function unitOf(v: NonError | undefined): Unit | Value {
	const text = textOf(v);
	return UNITS.get(text) ?? error("#VALUE!", `"${text}" は単位として使えません`);
}

const param = (name: string, type: ParamType, optional?: true): Param =>
	optional ? { name, type, optional } : { name, type };

const roundHalfAwayFromZero = (x: number) => Math.sign(x) * Math.round(Math.abs(x));

const NOT_A_DATE_TIME = error("#NUM!", "DATETIME の引数が日時として正しい範囲にありません");

function part(field: keyof DateTimeFields | "weekday", description: string): Builtin {
	return {
		kind: "strict",
		signature: { params: [param("日時", "instant")], returns: "number", description },
		impl: ([t], ctx) => num(ctx.calendar.toFields(usOf(t), ctx.timeZone)[field]),
	};
}

export const datetime: Record<string, Builtin> = {
	DATEADD: {
		kind: "strict",
		blank: "blank",
		signature: {
			params: [param("日時", "instant"), param("数", "number"), param("単位", "string")],
			returns: "instant",
			description: "日時に、単位（\"day\" や \"hour\" など）で数えた数を足す。day 以上の単位では数を整数にする",
		},
		impl([t, n, u], ctx) {
			const x = numOf(n);
			const unit = unitOf(u);
			if (unit.type === "elapsed") return instant(usOf(t) + roundHalfAwayFromZero(x * unit.us));
			if (unit.type !== "calendar") return unit;
			if (!Number.isInteger(x)) return error("#VALUE!", `${unit.name} を単位にするときは、足す数を整数にしてください`);
			return instant(ctx.calendar.addCalendar(usOf(t), x, unit.name, ctx.timeZone));
		},
	},
	DATEDIFF: {
		kind: "strict",
		blank: "blank",
		signature: {
			params: [param("開始", "instant"), param("終了", "instant"), param("単位", "string")],
			returns: "number",
			description: "開始から終了までを単位で数える。day 以上の単位では、経過した満の数を返す",
		},
		impl([s, e, u], ctx) {
			const unit = unitOf(u);
			const start = usOf(s);
			const end = usOf(e);
			if (unit.type === "elapsed") return num((end - start) / unit.us);
			if (unit.type !== "calendar") return unit;
			return num(ctx.calendar.diffCalendar(start, end, unit.name, ctx.timeZone));
		},
	},
	DATETIME: {
		kind: "strict",
		blank: "blank",
		signature: {
			params: [
				param("年", "number"),
				param("月", "number"),
				param("日", "number"),
				param("時", "number", true),
				param("分", "number", true),
				param("秒", "number", true),
				param("マイクロ秒", "number", true),
			],
			returns: "instant",
			description: "timeZone の上の日時を返す。引数はすべて整数",
		},
		impl(args, ctx) {
			const xs = args.map(numOf);
			if (!xs.every(Number.isInteger)) return error("#VALUE!", "DATETIME の引数は整数にしてください");
			const [year, month, day, hour = 0, minute = 0, second = 0, microsecond = 0] = xs;
			const fields = { year: year!, month: month!, day: day!, hour, minute, second, microsecond };
			const us = ctx.calendar.fromFields(fields, ctx.timeZone);
			return us === undefined ? NOT_A_DATE_TIME : instant(us);
		},
	},
	DATETIMEVALUE: {
		kind: "strict",
		blank: "blank",
		signature: {
			params: [param("文字列", "string")],
			returns: "instant",
			description: "ISO 8601 形式の文字列を日時にする。オフセットがなければ timeZone の上の時刻とみなす",
		},
		impl([v], ctx) {
			const text = textOf(v);
			const us = ctx.calendar.parse(text, ctx.timeZone);
			return us === undefined ? error("#VALUE!", `"${text}" は日時として読み取れません`) : instant(us);
		},
	},
	DATETRUNC: {
		kind: "strict",
		blank: "blank",
		signature: {
			params: [param("日時", "instant"), param("単位", "string")],
			returns: "instant",
			description: "日時を単位の始まりに切り捨てる（\"month\" なら月初の0時）。週は月曜日から始まる",
		},
		impl([t, u], ctx) {
			const unit = unitOf(u);
			if (unit.type !== "elapsed" && unit.type !== "calendar") return unit;
			return instant(ctx.calendar.truncate(usOf(t), unit.name, ctx.timeZone));
		},
	},
	YEAR: part("year", "日時の年を返す"),
	MONTH: part("month", "日時の月（1〜12）を返す"),
	DAY: part("day", "日時の日を返す"),
	HOUR: part("hour", "日時の時（0〜23）を返す"),
	MINUTE: part("minute", "日時の分を返す"),
	SECOND: part("second", "日時の秒を返す"),
	MICROSECOND: part("microsecond", "日時の秒未満の部分をマイクロ秒（0〜999999）で返す"),
	WEEKDAY: part("weekday", "日時の曜日を、月曜日を 1、日曜日を 7 として返す"),
};
