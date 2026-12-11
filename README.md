# formula-engine

テーブル編集アプリ（Airtable のような、列ごとに計算式を持つ表）のための計算式ライブラリです。

- **列ごとに式を1つ持つ。** 式は同じ行の別の列と、`PREV` や `NEXT` で前後の行の同じ列を参照できます。
- **状態を持たない。** 列の定義と行の配列を受け取り、計算結果を返すだけです。セルのデータはアプリ側だけが持ちます。
- **決定的。** `NOW()` や `RAND()` のような関数はなく、同じ入力からは必ず同じ結果が出ます。
- **どこでも動く。** 純粋な TypeScript で書かれ、依存パッケージはありません。ブラウザ、Web Worker、Node、Electron で動きます。`eval` も `new Function` も使いません。
- **エラーは値。** 型の不一致や0除算は、例外ではなく `#VALUE!` などのエラー値になり、説明文を持ちます。

仕様の詳細は [SPEC.md](./SPEC.md) にあります。

## インストール

```sh
npm install formula-engine
```

ESM と CommonJS の両方で読み込めます。型定義も同梱しています。

### Temporal について

日時の計算には [Temporal API](https://tc39.es/proposal-temporal/docs/) を使います。実行環境に `globalThis.Temporal` があれば、そのまま使えます。ない環境では、polyfill を入れて `temporalCalendar` でアダプタを作り、`calendar` に渡してください。

```sh
npm install temporal-polyfill
```

```ts
import { Temporal } from "temporal-polyfill";
import { createEngine, temporalCalendar } from "formula-engine";

const engine = createEngine({
  timeZone: "Asia/Tokyo",
  columns: [],
  calendar: temporalCalendar(Temporal),
});
```

`calendar` を省略したのに Temporal がない環境では、`createEngine` が `TypeError` を投げます。

## 使い方

```ts
import { createEngine, toRows } from "formula-engine";

const engine = createEngine({
  timeZone: "Asia/Tokyo", // 必須。実行環境のタイムゾーンは暗黙に使わない
  columns: [
    { id: "price" },
    { id: "qty" },
    { id: "total", formula: "{#price} * {#qty}" },
    { id: "label", formula: 'IF({#total} >= 1000, "大口", "通常")' },
  ],
});

const result = engine.compute([
  { price: 100, qty: 3 },
  { price: 250, qty: 4 },
]);

result.total; // [{ type: "number", value: 300 }, { type: "number", value: 1000 }]
result.label; // [{ type: "string", value: "通常" }, { type: "string", value: "大口" }]

toRows(result)[1]; // { total: { type: "number", value: 1000 }, label: { type: "string", value: "大口" } }
```

- `compute` は毎回すべての行を計算します。行のデータはエンジンに残りません。
- 結果は列ごとの配列で、計算式を持つ列だけを含みます。`result[列ID][i]` が `rows[i]` に対応します。
- 行ごとの形が必要なら `toRows` で組み替えます。

### 行の入力

行は、列IDをキーにしたオブジェクトです。

| 入力 | 扱い |
|---|---|
| `number`、`string`、`boolean` | そのまま Number、String、Boolean |
| `null`、`undefined`、キーなし | 空欄（Blank） |
| `{ type: "instant", us }` | 日時。`us` は UNIX エポックからのマイクロ秒 |
| `Value` | そのまま |

有限でない数値や範囲外の日時は `#NUM!` になります。計算式を持つ列の値が行に入っていても無視して計算し直します。

### 結果の値

```ts
type Value =
  | { type: "number"; value: number }
  | { type: "string"; value: string }
  | { type: "boolean"; value: boolean }
  | { type: "blank" }
  | { type: "instant"; us: number }
  | { type: "error"; code: ErrorCode; message: string };
```

`message` はツールチップなどに表示するための説明文です。

## 式の書き方

```
{#price} * 1.1
IF(ISBLANK({#due}), "", DATEDIFF({#start}, {#due}, "day"))
"合計: " & {#total}
```

- **列参照：** エンジンに登録する式では、列を `{#列ID}` で参照します。
- **リテラル：** 数値（`1.5`、`1e3`）、文字列（`"..."`、`"` は `""` と書く）、`TRUE`、`FALSE`。
- **演算子：** 比較（`=` `<>` `<` `<=` `>` `>=`）、文字列の連結（`&`）、`+` `-` `*` `/` `^`、単項の `-` と `+`。
- **関数：** 名前の大文字と小文字は区別しません。
- 入れ子は20段まで、式の長さは8,192文字までです。

### 前後の行を参照する（PREV、NEXT）

`PREV(n, default)` はこの列の n 行前の値を、`NEXT(n, default)` は n 行後の値を返します。範囲外なら `default` を返し、省略すると `#N/A` になります。

```ts
const engine = createEngine({
  timeZone: "Asia/Tokyo",
  columns: [
    { id: "in" },
    { id: "out" },
    { id: "balance", formula: "PREV(1, 0) + {#in} - {#out}" },
  ],
});

engine.compute([
  { in: 1000, out: 0 },
  { in: 0, out: 300 },
  { in: 500, out: 0 },
]).balance; // 1000, 700, 1200
```

- `n` は正の整数のリテラルに限ります。
- 1つの式で `PREV` と `NEXT` を両方使うことはできません（`#CYCLE!`）。
- 「前の行」は `rows` の配列の順番です。並べ替えやフィルタの結果で計算したいときは、その順番の配列を渡してください。

### 列名で書いた式を変換する

ユーザーが `{列名}` で書いた式は、`toStoredFormula` で `{#列ID}` の形に変換してから登録します。表示するときは `toDisplayFormula` で戻します。列名を変えても、保存した式は書き換えずに済みます。

```ts
import { toDisplayFormula, toStoredFormula } from "formula-engine";

const columns = [
  { id: "c1", name: "単価" },
  { id: "c2", name: "数量" },
];

const stored = toStoredFormula("{単価} * {数量}", columns);
if (stored.ok) stored.value; // "{#c1} * {#c2}"

toDisplayFormula("{#c1} * {#c2}", columns); // "{単価} * {数量}"
```

`toStoredFormula` は、存在しない列名を `{ ok: false, error }` で返します。

## 登録時のエラー

構文エラー、存在しない列や関数、循環参照は、式を登録した時点で見つかります。

```ts
engine.errors; // { 列ID: ErrorValue }。エラーのある列だけを持つ

const errors = engine.setColumns([
  { id: "a", formula: "{#b} + 1" },
  { id: "b", formula: "{#a} + 1" },
]);
errors.a.code; // "#CYCLE!"
```

- `setColumns` と `registerFunction` は、更新した後のエラーを返します。
- エラーのある列は、すべての行がそのエラー値になります。
- 呼び出し方の誤り（タイムゾーン名が不正、列IDの重複など）は `TypeError` を投げます。

| コード | 意味 |
|---|---|
| `#VALUE!` | 型が合わない |
| `#DIV/0!` | 0で割った |
| `#NUM!` | 結果が数値として表せない。日時が範囲外 |
| `#N/A` | `PREV` や `NEXT` が範囲外を参照し、既定値がない |
| `#REF!` | 参照している列がない |
| `#NAME?` | 存在しない関数名や列名 |
| `#CYCLE!` | 循環参照。`PREV` と `NEXT` の混在 |
| `#ERROR!` | 構文エラー。引数の数が合わない |

## 独自の関数を追加する

```ts
engine.registerFunction(
  "TAX",
  ([amount, rate]) => {
    // 引数はシグネチャの型に変換済み。この検査は TypeScript の型の絞り込みのため
    if (amount?.type !== "number") throw new Error("amount が数値ではありません");
    const r = rate?.type === "number" ? rate.value : 0.1;
    return { type: "number", value: amount.value * (1 + r) };
  },
  {
    params: [
      { name: "amount", type: "number" },
      { name: "rate", type: "number", optional: true },
    ],
    returns: "number",
    description: "税込みの金額を返す",
  },
);
```

- `impl` には、シグネチャの型に変換済みの値が渡されます。たとえば `number` の引数に空欄を渡すと `0` になります。省略した引数は配列に入りません。
- 引数にエラーがあれば `impl` は呼ばれず、そのエラーが結果になります。
- `impl` が例外を投げると `#VALUE!` になります。
- 登録より前に `TAX` を使っていた式も、登録した時点で有効になります。
- 独自関数も決定的にしてください（同じ引数には同じ結果を返す）。

`engine.signatures()` は、組み込み関数と独自関数のシグネチャをまとめて返します。入力補完に使えます。

## 組み込み関数

| 分類 | 関数 |
|---|---|
| 論理 | `IF` `IFS` `SWITCH` `AND` `OR` `NOT` `IFERROR` `ISERROR` `ISBLANK` `ISNUMBER` `ISTEXT` |
| 数値 | `SUM` `MIN` `MAX` `ABS` `ROUND` `ROUNDUP` `ROUNDDOWN` `INT` `MOD` |
| 文字列 | `LEN` `LEFT` `RIGHT` `MID` `UPPER` `LOWER` `TRIM` `CONCAT` `SUBSTITUTE` `FIND` `VALUE` |
| 日時 | `DATETIME` `DATETIMEVALUE` `DATEADD` `DATEDIFF` `DATETRUNC` `YEAR` `MONTH` `DAY` `HOUR` `MINUTE` `SECOND` `MICROSECOND` `WEEKDAY` |
| 行 | `PREV` `NEXT` |

各関数の細かい挙動は [SPEC.md の §10.2](./SPEC.md) にあります。

## 性能

5万行×計算式30列の全体計算が、手元の環境で中央値およそ100ミリ秒です。もっと重い場合は、Web Worker や Electron の utilityProcess で `compute` を動かせます。エンジンの状態は列の定義と行の配列だけで再現できます。

## 開発

```sh
pnpm install
pnpm typecheck
pnpm test
pnpm build
pnpm bench
```

## ライセンス

[MIT](./LICENSE)
