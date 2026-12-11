import type { CalendarAdapter, CalendarUnit, DateTimeFields, ElapsedUnit } from "./calendar";

type CalendarUnits = `${CalendarUnit}s`;
type Exact = { readonly epochNanoseconds: bigint };
type PlainFields = Omit<DateTimeFields, "microsecond"> & { millisecond: number; microsecond: number };

interface ZonedDateTimeLike extends Exact {
	readonly timeZoneId: string;
	readonly year: number;
	readonly month: number;
	readonly day: number;
	readonly hour: number;
	readonly minute: number;
	readonly second: number;
	readonly millisecond: number;
	readonly microsecond: number;
	readonly dayOfWeek: number;
	toString(options: { timeZoneName: "never"; fractionalSecondDigits: "auto" }): string;
	add(duration: Partial<Record<CalendarUnits, number>>): ZonedDateTimeLike;
	with(fields: { month?: number; day?: number }): ZonedDateTimeLike;
	startOfDay(): ZonedDateTimeLike;
	round(options: { smallestUnit: ElapsedUnit; roundingMode: "floor" }): ZonedDateTimeLike;
	// other には ZonedDateTime を渡す。Temporal の型では文字列なども受け付けるので、構造的に書ける型がない。
	until(
		other: unknown,
		options: { largestUnit: CalendarUnits; smallestUnit: CalendarUnits; roundingMode: "trunc" },
	): Readonly<Record<CalendarUnits, number>>;
}

// ライブラリが Temporal の型定義に依存しないよう、使うメンバーだけを構造的に書く。
export interface TemporalLike {
	Instant: {
		from(text: string): Exact;
		fromEpochNanoseconds(epochNanoseconds: bigint): { toZonedDateTimeISO(timeZone: string): ZonedDateTimeLike };
	};
	PlainDateTime: {
		from(
			item: string | PlainFields,
			options?: { overflow: "reject" },
		): { toZonedDateTime(timeZone: string, options: { disambiguation: "compatible" }): Exact };
	};
}

// §8.4 の DATETIMEVALUE の形式。オフセットは時刻の後にだけ付けられる。
const DATE_TIME_TEXT =
	/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::(?<second>\d{2})(?:\.\d{1,6})?)?(?<offset>Z|[+-]\d{2}:\d{2})?)?$/;

const COMPATIBLE = { disambiguation: "compatible" } as const;

// 入力も結果もマイクロ秒の単位にそろっているので、割り切れる。
const toUs = (t: Exact) => Number(t.epochNanoseconds / 1000n);

// Temporal は存在しない日時と、Temporal の範囲（±1億日）を超える日時で RangeError を投げる。
function unlessRangeError<T, U>(f: () => T, fallback: U): T | U {
	try {
		return f();
	} catch (e) {
		if (e instanceof RangeError) return fallback;
		throw e;
	}
}

export function temporalCalendar(T: TemporalLike): CalendarAdapter {
	const zoned = (us: number, timeZone: string) =>
		T.Instant.fromEpochNanoseconds(BigInt(us) * 1000n).toZonedDateTimeISO(timeZone);

	return {
		isValidTimeZone(timeZone) {
			try {
				// Temporal は "+09:00" のようなオフセットも受け付けるが、IANA の名前ではないので除く。
				return !/^[+-]/.test(zoned(0, timeZone).timeZoneId);
			} catch {
				return false;
			}
		},
		format(us, timeZone) {
			return zoned(us, timeZone).toString({ timeZoneName: "never", fractionalSecondDigits: "auto" });
		},
		parse(text, timeZone) {
			const groups = DATE_TIME_TEXT.exec(text)?.groups;
			// Temporal は 60 秒をうるう秒として 59 秒に丸めるが、§8.4 では存在しない時刻として扱う。
			if (groups === undefined || groups["second"] === "60") return undefined;
			const offset = groups["offset"];
			return unlessRangeError(
				() =>
					offset === undefined
						? toUs(T.PlainDateTime.from(text).toZonedDateTime(timeZone, COMPATIBLE))
						: toUs(T.Instant.from(text)),
				undefined,
			);
		},
		toFields(us, timeZone) {
			const z = zoned(us, timeZone);
			return {
				year: z.year,
				month: z.month,
				day: z.day,
				hour: z.hour,
				minute: z.minute,
				second: z.second,
				microsecond: z.millisecond * 1000 + z.microsecond,
				weekday: z.dayOfWeek,
			};
		},
		fromFields({ microsecond, ...fields }, timeZone) {
			// Temporal はミリ秒とマイクロ秒を 0〜999 で分けて持つ。0〜999999 の外なら、分けた値も範囲の外になる。
			const plain = { ...fields, millisecond: Math.floor(microsecond / 1000), microsecond: microsecond % 1000 };
			return unlessRangeError(
				() => toUs(T.PlainDateTime.from(plain, { overflow: "reject" }).toZonedDateTime(timeZone, COMPATIBLE)),
				undefined,
			);
		},
		addCalendar(us, n, unit, timeZone) {
			// Temporal の範囲を超えたら、§6.2 の範囲の外でもあるので、エンジンが #NUM! にする NaN を返す。
			return unlessRangeError(() => toUs(zoned(us, timeZone).add({ [`${unit}s`]: n })), Number.NaN);
		},
		diffCalendar(start, end, unit, timeZone) {
			const units = `${unit}s` as const;
			const options = { largestUnit: units, smallestUnit: units, roundingMode: "trunc" } as const;
			return zoned(start, timeZone).until(zoned(end, timeZone), options)[units];
		},
		truncate(us, unit, timeZone) {
			const z = zoned(us, timeZone);
			switch (unit) {
				case "year":
					return toUs(z.with({ month: 1, day: 1 }).startOfDay());
				case "month":
					return toUs(z.with({ day: 1 }).startOfDay());
				case "week":
					return toUs(z.add({ days: 1 - z.dayOfWeek }).startOfDay());
				case "day":
					return toUs(z.startOfDay());
				default:
					return toUs(z.round({ smallestUnit: unit, roundingMode: "floor" }));
			}
		},
	};
}
