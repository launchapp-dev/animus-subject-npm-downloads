# animus-subject-npm-downloads

npm package download counts subject backend plugin for Animus.

This plugin reads the public npm downloads API and exposes each configured package download total as an `npm.download` subject. It defaults to weekly download counts for React, TypeScript, `@types/node`, Next.js, and Vue.

## Install

```sh
animus plugin install launchapp-dev/animus-subject-npm-downloads --tag v0.1.0 --require-signature
```

## Use

```sh
animus subject list --kind npm.download --limit 5 --json
```

```sh
animus subject get --kind npm.download --id npm.download:last-week:react --json
```

Scoped package IDs use percent encoding:

```sh
animus subject get --kind npm.download --id npm.download:last-week:%40types%2Fnode --json
```

## Configuration

- `NPM_DOWNLOADS_API_URL`: optional npm downloads API base URL. Defaults to `https://api.npmjs.org/downloads`.
- `NPM_DOWNLOADS_PACKAGES`: optional comma-separated package names. Defaults to `react,typescript,@types/node,next,vue`.
- `NPM_DOWNLOADS_PERIOD`: optional period: `last-day`, `last-week`, `last-month`, `last-year`, `YYYY-MM-DD`, or `YYYY-MM-DD:YYYY-MM-DD`. Defaults to `last-week`.
- `NPM_DOWNLOADS_MIN_DOWNLOADS`: optional local minimum download-count filter.
- `NPM_DOWNLOADS_MAX_DOWNLOADS`: optional local maximum download-count filter.
- `NPM_DOWNLOADS_LOCAL_QUERY`: optional local text query applied to download records after fetch.
- `NPM_DOWNLOADS_LIMIT`: optional maximum package count from 1 to 50. Defaults to 10.

## Source

- npm download counts documentation: https://github.com/npm/registry/blob/main/docs/download-counts.md
- npm weekly React download count endpoint: https://api.npmjs.org/downloads/point/last-week/react
- npm weekly React download range endpoint: https://api.npmjs.org/downloads/range/last-week/react
