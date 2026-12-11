# 変更履歴

## 0.1.0

最初のリリース。

- 計算式の字句解析と構文解析（`tokenize`、`parse`）。
- エンジン（`createEngine`）。列の定義の登録と検査、全行の計算（`compute`）、行ごとの形への組み替え（`toRows`）。
- 前後の行の参照（`PREV`、`NEXT`）。
- 組み込み関数46個（論理11、数値9、文字列11、日時13、行2）と独自関数の登録（`registerFunction`）。入力補完のためのシグネチャ（`signatures`）。
- 列名と列IDの形の変換（`toStoredFormula`、`toDisplayFormula`）。
- Temporal の名前空間からカレンダーのアダプタを作る `temporalCalendar`。
