# pr-dash-web

All your open PRs, one browser tab. No gh, no backend — just the GitHub API.

複数の GitHub リポジトリのオープンな Pull Request を、ブラウザだけで一覧表示するダッシュボードです。
ターミナル版の `pr-dash`（`gh` + Python rich）を、Google AI Studio で Web アプリにしたものです。

## できること

- 登録したリポジトリのオープンな PR を、リポジトリごとのカードで一覧表示
- PR 番号・タイトルから GitHub の PR ページを開く
- ボットの PR（dependabot など）を薄く表示、または除外
- 対象リポジトリを JSON で読み込み・書き出し（`{"repositories": ["owner/repo"]}`）

## 使い方

1. 対象リポジトリを1件ずつ追加するか、JSON を貼り付けて読み込みます。
2. private リポジトリを含める場合は、GitHub のトークンを入力します。public リポジトリだけならトークンは不要です。
3. 「更新」を押します。

## トークンの扱い

- トークンはメモリ上にだけ保持し、localStorage・Cookie・URL には保存しません。
- 送信先は `https://api.github.com` だけで、呼ぶのは読み取りの `GET /repos/{owner}/{repo}/pulls` だけです。
- localStorage に保存するのは、対象リポジトリの一覧だけです。

## 開発

依存は `.npmrc` のレジストリから取得します。

```bash
npm ci
npm run build
```
