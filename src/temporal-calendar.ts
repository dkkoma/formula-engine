import type { CalendarAdapter } from "./calendar";

// ライブラリが Temporal の型定義に依存しないよう、使うメンバーだけを構造的に書く。
export interface TemporalLike {
	Instant: {
		fromEpochNanoseconds(epochNanoseconds: bigint): {
			toZonedDateTimeISO(timeZone: string): {
				readonly timeZoneId: string;
				toString(options: { timeZoneName: "never"; fractionalSecondDigits: "auto" }): string;
			};
		};
	};
}

export function temporalCalendar(T: TemporalLike): CalendarAdapter {
	const zoned = (us: number, timeZone: string) =>
		T.Instant.fromEpochNanoseconds(BigInt(us) * 1000n).toZonedDateTimeISO(timeZone);

	const notImplemented = (): never => {
		throw new Error("not implemented");
	};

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
		parse: notImplemented,
		toFields: notImplemented,
		fromFields: notImplemented,
		addCalendar: notImplemented,
		diffCalendar: notImplemented,
		truncate: notImplemented,
	};
}
