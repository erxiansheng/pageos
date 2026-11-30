# DASB Workspace

[简体中文](README.md)

A browser-based workspace for **dasb.cn**, with 30 open-source tools in six categories: images, documents, audio, video, development and other utilities. Each category contains five distinct projects. Word and Excel share one Office card with equally sized entrances, and open on separate pages.

The interface supports Simplified Chinese and English. Language preferences are stored in your browser. Switching the interface language must preserve document contents, JSON keys and values, filenames, layer names and subtitle text.

Files are processed on your device without a site account. API requests go to the address you explicitly enter. Speech transcription and summarization run locally after downloading their models. Important work should also be exported using each tool's native project format.

Use **Node.js 24**:

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview:local
```

The first build downloads pinned upstream sources and builds several applications. Allow sufficient memory, disk space, time and network access. Generated editor assets are excluded from Git. Deploy the **`dist`** directory through EdgeOne Pages connected to GitHub; this project does not use the Edge CLI.

See [tool sources and verification](docs/17-community-tools.md), [bilingual interface](docs/18-bilingual-interface.md), [compatibility](docs/04-compatibility.md) and [deployment](docs/07-edgeone-deployment.md). Upstream licenses, attribution and corresponding integration source are available from the application's source page. Reusing a mature engine does not imply complete desktop-client parity or lossless compatibility with every file.
