# formula-engine

テーブル編集アプリ向けの計算式ライブラリ。純粋な TypeScript で書き、Electron にも Node にも依存しない。

## 仕様書

- 仕様は [SPEC.md](./SPEC.md) にある。実装の判断はすべて SPEC.md に従う。
- SPEC.md は生きた仕様書として扱う。**仕様を変えるときは、コードより先に SPEC.md を更新する。**
- SPEC.md と実装が食い違ったら、どちらが正しいかを判断せずにユーザーに確認する。

## pstack の使い方

このリポジトリでは、Cursor 公式の pstack プラグインを使う。Claude Code では `pstack@cursor-plugins` としてインストールし、Cursor の名前はプラグインに同梱されている `docs/harness/claude-code.md` の対応表で読み替える。以下はこのリポジトリでの上書きルールで、pstack の記述より優先する。

### サブエージェント

- pstack のスキルやプレイブックが指示するサブエージェントへの委任（実装の委任、`arena`、`swarm`、`interrogate` など）は、ユーザーが承認済み。毎回の確認はいらない。
- Claude Code では Gemini を使えない。複数のモデルを並べる panel に Gemini の席がある場合は、代わりに `sonnet` を `high` で使う。

### Claude Code で使えないもの

Claude Code では、次のものが使えない。該当する手順は `Skipped in Claude Code: <手順>. <理由>.` と1行書いて飛ばす。

- `cursor-team-kit` プラグインのスキル（`/deslop`、`control-ui`、`control-cli`）。`/deslop` の代わりに、コミット前に自分で差分を見直す。
- Cursor の Automations、Bugbot、クラウドエージェント。

### リモートがない間

このリポジトリにはまだリモートがない。リモートが設定されるまでは次のとおりにする。

- **Opening a PR**、**Babysit**、**Shipping** の各プレイブックは実行しない。小さく順序立てたローカルコミットで作業を終える。
- push はしない。

## 言語

- ユーザーへの返答は日本語で書く。
- SPEC.md などのドキュメントは日本語で書く。
- コミットメッセージは、Conventional Commits の type（`feat:`、`fix:` など）に日本語の要約を続ける。

## 開発環境

- ツールチェーン（パッケージマネージャー、テストランナー、ビルドツール）は最初の実装タスクで決め、決めたらこの節に追記する。
- 検証は、少なくとも型検査とテストの両方が通ることを確認する。
