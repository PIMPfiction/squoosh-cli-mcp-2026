# Squoosh CLI & MCP

A working fork of [Squoosh](https://github.com/GoogleChromeLabs/squoosh) with its CLI revived, plus an MCP server so AI coding agents can compress images for you.

Codecs: MozJPEG, OxiPNG, WebP, AVIF, JXL, WebP2.

## Install

```bash
npm install -g PIMPfiction/squoosh-cli-mcp-2026
```

Gives you two commands: `squoosh-cli` and `squoosh-mcp`. Needs Node 20.6+.

## Add to your AI agent

**Claude Code**

```bash
claude mcp add squoosh-mcp -s user -- squoosh-mcp
```

**Codex**

```bash
codex mcp add squoosh-mcp -- squoosh-mcp
```

**Claude Desktop** — add to `~/Library/Application Support/Claude/claude_desktop_config.json` (Windows: `%APPDATA%\Claude\claude_desktop_config.json`), then restart the app:

```json
{
  "mcpServers": {
    "squoosh-mcp": {
      "command": "squoosh-mcp"
    }
  }
}
```

Then just ask: _"compress the images in public/images with squoosh"_. The tool always uses `--mozjpeg` and writes `.jpg`; pass `updateReferencesIn` and it will also rewrite the old filenames in your HTML/JS/CSS.

## CLI

```bash
squoosh-cli photo.png --mozjpeg auto -d ./optimized
squoosh-cli *.jpg --resize '{"width":1200}' --webp auto -d ./optimized
squoosh-cli --help
```

## Development

```bash
git clone https://github.com/PIMPfiction/squoosh-cli-mcp-2026.git
cd squoosh-cli-mcp-2026
npm install && npm install --prefix cli

node cli/src/prod.js --help
node squoosh-mcp.mjs
```

### A note on the wasm loader

`@frostoven/libsquoosh` loads its `.wasm` files with `fetch(<filesystem path>)`, which browsers accept but Node rejects (`ERR_INVALID_URL`). `cli/src/fetch-file-shim.mjs` patches the global `fetch` to serve local paths. Because libsquoosh decodes in worker threads — and workers only inherit `--import` flags that were on the real command line at startup — the CLI re-executes itself once with `--import` so the workers get the shim too. Don't remove that without checking the worker path still works.
