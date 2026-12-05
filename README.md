# pr-dash-web

All your open PRs, one browser tab. No gh, no backend — just the GitHub API.

A dashboard that lists open pull requests across multiple GitHub repositories, entirely in the browser.
It is a web version of `pr-dash`, a terminal tool built with `gh` and Python rich, made with Google AI Studio.

## Features

- Lists open pull requests for your repositories, one card per repository
- Opens the pull request on GitHub from its number or title
- Dims or hides pull requests from bots such as Dependabot
- Imports and exports the repository list as JSON (`{"repositories": ["owner/repo"]}`)

## Usage

1. Add repositories one by one, or paste JSON to import them.
2. To include private repositories, enter a GitHub token. Public repositories need no token.
3. Click Refresh.

## Token handling

- The token is kept in memory only. It is never saved to localStorage, cookies, or the URL.
- It is sent only to `https://api.github.com`, and the only call is the read-only `GET /repos/{owner}/{repo}/pulls`.
- Only the repository list is saved in localStorage.

## Development

Dependencies are fetched from the registry set in `.npmrc`.

```bash
npm ci
npm run build
```
