# Contributing to Toolshed

Toolshed is a static site with no build step and no runtime dependencies fetched from the network.
Open `index.html` through any static server (`npm start`) and edit files directly.

## Layout

```
index.html            app shell
css/style.css         all styles (light and dark themes via CSS variables)
js/app.js             router, home page, search palette (Ctrl K or /), drop and paste handling
js/registry.js        list of categories and their tool modules
js/store.js           favorites, recents and settings in localStorage
js/ui.js              helpers every tool uses (see below)
tools/<category>.js   the tools of one category
tools/lib/*.js        pure logic with no DOM access, unit-tested in Node
vendor/               third-party libraries, each with its license file
tests/unit/*.test.mjs Node unit tests (node:test) for tools/lib
tests/smoke/<category>.mjs  browser checks per tool (Playwright)
scripts/              dev server, test runner, progress bar
```

## Adding a tool

A category module default-exports an array of tool definitions:

```js
{
  id: 'image-resize',          // unique across the whole app, kebab-case, used in the URL #/t/<id>
  name: 'Image Resizer',
  desc: 'One sentence shown on cards and under the title.',
  keywords: ['scale', 'dimensions'],      // extra search terms
  accepts: ['image/*', '.heic'],          // optional: files (MIME pattern or extension) the home drop zone
                                          // suggests this tool for. 'text/*', 'text/json', 'text/csv',
                                          // 'text/jwt', 'text/url' match pasted text.
  render(container, ctx) { ... },         // build the UI into container. ctx.file / ctx.text hold what
                                          // the user dropped or pasted on the home page, if anything.
}
```

Rules:

- Everything runs in the browser. No network requests, no external scripts, fonts or images: the
  Content-Security-Policy blocks them. Third-party code goes in `vendor/` with its license.
- Put non-trivial logic in `tools/lib/<name>.js` as pure functions and test it in `tests/unit/`.
- Add a functional check for every tool in `tests/smoke/<category>.mjs`: it gets a Playwright page
  already showing the tool and should drive the UI and assert a real result.
- Prefer the helpers in `js/ui.js`: `h()` to build elements, `textTool()` for text-in/text-out tools,
  `fileDrop()` for file input, `optionControls()`, `download()`, `copyText()`, `table()`, `kvTable()`,
  `loadImage()`, `canvasToBlob()`, `formatBytes()`. Reuse the existing CSS classes (`panel`, `row`,
  `cols`, `btn`, `out`, `err`, `kv`, `preview`, `swatch`) rather than adding new styles.
- Show errors to the user in an `.err` element; never let a bad input throw uncaught.

## Tests

```
npm test               # unit + smoke tests, with progress bars
npm run test:unit
npm run test:smoke -- --only=images   # one category or one tool id
```

The smoke tests use Playwright with Chromium. Install it with `npm i -D playwright && npx playwright install chromium`
if it is not already available.
