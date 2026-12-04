# Toolshed

An open-source collection of everyday tools that run entirely in your browser.
Images, PDFs, CSV and JSON, developer utilities, text, colors, ZIP archives,
passwords, QR codes, invoices and more. **Nothing is uploaded.** There are no
accounts, cookies, analytics or third-party requests.

- **Private by design.** Files are read with the File API and processed locally
  with JavaScript, Canvas, Web Crypto and compression streams. A strict
  Content-Security-Policy allows the page to load only its own files.
- **Works offline.** A service worker caches the app after the first visit.
- **No build step.** Plain HTML, CSS and ES modules. Serve the folder and it runs.
- **Find tools fast.** Search with <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>K</kbd> or <kbd>/</kbd>,
  or drop a file or paste text on the home page to see the tools that handle it.
  Star tools to pin them to your favorites.

## Run it

```sh
cd toolshed
npm start            # serves on http://127.0.0.1:8080/
```

Any static file server works too (`python3 -m http.server`). To host it, copy
the folder to any static host (GitHub Pages, Netlify, an S3 bucket, nginx).
Opening `index.html` straight from disk does not work, because browsers block
ES modules on `file://` URLs.

## Test it

```sh
npm test             # Node unit tests + Playwright smoke tests of every tool
npm run test:smoke -- --only=pdf
```

The smoke tests need Playwright with Chromium
(`npm i -D playwright && npx playwright install chromium`).

## Tools

TOOL_LIST

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the project layout and the
three-field tool contract. Adding a tool is one object in a category module.

## License

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE). Vendored
libraries keep their own licenses, in `vendor/`.
