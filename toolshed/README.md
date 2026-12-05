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

### Images (10)

- **Image Converter**: Convert images between PNG, JPEG, WebP and AVIF, one or many at a time.
- **Image Compressor**: Shrink a photo with a live quality preview and see how many bytes you save.
- **Image Resizer**: Resize an image by pixels or percent with high-quality smoothing.
- **Image Cropper**: Crop an image by dragging a box or typing exact pixels, with aspect presets.
- **Rotate & Flip**: Rotate by 90° steps or any angle, and flip horizontally or vertically.
- **Image Filters**: Adjust brightness, contrast, saturation and hue, or apply blur, grayscale, sepia and invert.
- **Image Metadata**: See EXIF, GPS, camera and other metadata stored in a photo.
- **Remove Metadata**: Strip EXIF, GPS location and other hidden data from a photo before sharing it.
- **Image to Data URI**: Turn an image into a Base64 data URI with ready-to-paste CSS and HTML.
- **Favicon Generator**: Make favicon.ico and PNG icons for browsers, iOS and Android from one image.

### PDF (8)

- **Merge PDFs**: Combine several PDF files into one, in the order you choose.
- **Split PDF**: Split a PDF into several files by page ranges, or one file per page.
- **Extract Pages**: Keep only the pages you choose, in one new PDF.
- **Delete Pages**: Remove pages from a PDF.
- **Reorder Pages**: Put the pages of a PDF in a new order, or reverse them.
- **Rotate Pages**: Rotate all pages, or some of them, by 90, 180 or 270 degrees.
- **Images to PDF**: Turn photos and images into a PDF, one image per page.
- **PDF Metadata**: View and edit a PDF’s title, author and other properties, and see its page sizes.

### Data (8)

- **JSON Formatter & Validator**: Pretty-print, minify or sort JSON and pinpoint syntax errors by line and column.
- **JSON Viewer**: Explore JSON as a collapsible tree and copy the path of any value.
- **CSV Viewer & Profiler**: Open a CSV or TSV file as a table and profile each column: type, blanks, distinct values, min, max and mean.
- **CSV ⇄ JSON**: Convert CSV to a JSON array of objects or arrays, and JSON back to CSV.
- **JSON ⇄ YAML**: Convert JSON to YAML and YAML (common subset) to JSON.
- **CSV Cleaner**: Trim cells, drop empty and duplicate rows, remove columns and change the delimiter.
- **Table to Markdown**: Turn CSV or TSV into a Markdown table or an HTML table.
- **JSON Query**: Pick values out of JSON with paths like a.b[0], ["key"], [*] and ..name.

### Developer (14)

- **Base64 Encode / Decode**: Convert text to and from Base64, including URL-safe Base64.
- **URL Encode / Decode & Parser**: Percent-encode or decode text and split a URL into its parts and query parameters.
- **HTML Entity Encode / Decode**: Escape text for HTML or decode named and numeric entities.
- **JWT Decoder**: Decode a JSON Web Token, check its dates and verify HS256/384/512 signatures.
- **Hash Generator**: MD5, SHA-1, SHA-256, SHA-384 and SHA-512 of text, with optional HMAC key.
- **UUID Generator**: Generate UUID v4 or time-ordered v7 in bulk, and inspect any UUID.
- **Timestamp Converter**: Convert Unix seconds or milliseconds to dates and back, with a live clock.
- **Regex Tester**: Test JavaScript regular expressions with highlighted matches, groups and replace preview.
- **Diff Checker**: Compare two texts line by line or word by word, side by side or unified.
- **SQL Formatter**: Pretty-print or minify SQL queries with uppercase keywords and indented subqueries.
- **Number Base Converter**: Convert integers of any size between binary, octal, decimal, hex and any base 2–36.
- **String Escape / Unescape**: Escape or unescape text for JSON strings, JavaScript string literals and CSV fields.
- **NanoID Generator**: Generate compact random IDs with a custom alphabet and length.
- **Cron Explainer**: Explain a 5-field cron expression in plain English and list its next run times.

### Text (10)

- **Word Counter**: Count words, characters, sentences and paragraphs, with reading time and the most used words.
- **Case Converter**: Change text to UPPER, lower, Title, Sentence, camelCase, snake_case, kebab-case and more.
- **Line Tools**: Sort, deduplicate, reverse, shuffle, trim, number or prefix the lines of a text.
- **Find & Replace**: Find and replace text, with plain or regular expression search, whole words and match count.
- **Markdown Preview**: Write Markdown and see it rendered side by side, then copy or download the HTML.
- **Lorem Ipsum Generator**: Generate placeholder text by paragraphs, sentences or words.
- **Slug Generator**: Turn titles into clean URL slugs: lowercase, accents removed, one per line.
- **Extract Emails, URLs & More**: Pull URLs, email addresses, phone numbers, numbers, hashtags or @mentions out of any text.
- **Whitespace Cleaner**: Convert tabs, trim trailing spaces, collapse blank lines, straighten smart quotes and remove invisible characters.
- **Reverse, Repeat & Wrap Text**: Reverse characters, words or lines, repeat text N times, or hard-wrap it at a column.

### Design (7)

- **Color Converter**: Convert a color between HEX, RGB, HSL, HSV, OKLCH and CMYK.
- **Contrast Checker**: Check the WCAG contrast ratio between text and background colors.
- **Gradient Generator**: Build linear, radial and conic CSS gradients with up to five stops.
- **Palette Generator**: Color harmonies from a base color, or the dominant colors of an image.
- **Box Shadow**: Design layered CSS box shadows with a live preview.
- **Border Radius**: Set each corner radius with a live preview and CSS output.
- **Type Scale**: Generate a modular type scale with CSS custom properties.

### Files (5)

- **ZIP Creator**: Pack files into a ZIP archive, stored or compressed.
- **ZIP Extractor**: List the contents of a ZIP archive and save single files from it.
- **File Hash**: SHA-1, SHA-256, SHA-384, SHA-512 and CRC-32 checksums of a file, and compare with an expected hash.
- **File Inspector**: See a file’s size, dates and real type from its magic bytes, with a hex dump of its start.
- **File ↔ Base64**: Encode a file as Base64 or a data: URL, or turn Base64 back into a file.

### Utilities (10)

- **QR Code Generator**: Make QR codes for links, text, Wi-Fi, contacts, email, phone and SMS. Export PNG or SVG.
- **Unit Converter**: Convert length, mass, temperature, volume, area, speed, time, data size, pressure, energy, angle and fuel economy.
- **Scientific Calculator**: Calculator with functions, powers, factorials, degrees or radians and a reusable history.
- **Percentage Calculator**: Percent of a number, what percent one number is of another, percent change, and increase or decrease by a percent.
- **Date Calculator**: Days, weeks, months and business days between two dates, or add and subtract days, months or years.
- **Compound Interest Calculator**: Grow savings with compounding and monthly contributions, with a year-by-year table.
- **Loan / Mortgage Calculator**: Monthly payment, total interest and amortization schedule, with optional extra payments.
- **Aspect Ratio Calculator**: Simplify a width:height ratio and compute the missing dimension when resizing.
- **Time Zone Converter**: Convert a date and time from one time zone to many others, with UTC offsets and daylight saving.
- **Stopwatch & Timer**: Stopwatch with laps and a countdown timer that beeps when done.

### Security (7)

- **Password Generator**: Generate strong random passwords with the character sets you choose.
- **Passphrase Generator**: Generate memorable passphrases from a list of common English words.
- **Password Strength Checker**: Estimate how hard a password is to guess. Nothing is stored or sent.
- **Random String / Token**: Generate random tokens in hex, Base64url, alphanumeric, numeric or your own characters.
- **Secret Key Generator**: Generate random symmetric keys, or an ECDSA / RSA key pair as PEM.
- **Text Redactor**: Mask emails, phone numbers, cards, IPs, IBANs, SSNs, URLs and your own terms.
- **TOTP Generator**: Show the current one-time code for a 2FA secret or otpauth:// URI.

### Media (6)

- **Audio Inspector**: Duration, sample rate, channels and a waveform of an audio file.
- **Audio Trimmer**: Cut a section of audio, with fades and normalization, and save it as WAV.
- **Convert to WAV**: Convert audio to 16-bit PCM WAV, mono or stereo, at 44.1 or 48 kHz.
- **Video Frame Extractor**: Save any frame of a video as an image, or a frame every few seconds as a ZIP.
- **Video Info**: Duration, resolution and size of a video, with a strip of thumbnails.
- **Voice Recorder**: Record from your microphone with a level meter, then play back and save.

### Business (6)

- **Invoice Generator**: Fill in an invoice, preview it live and print or save it as a PDF. Drafts stay in this browser.
- **Receipt Generator**: Make a simple sales receipt and print it.
- **Margin & Markup Calculator**: Enter any two of cost, price, profit, margin and markup to get the rest.
- **Break-even Calculator**: How many units you need to sell to cover fixed and variable costs, with a chart.
- **Sales Tax / VAT Calculator**: Add tax to a net amount or extract it from a gross amount.
- **Discount Calculator**: Final price after a percent or fixed discount, an optional extra stacked discount and tax.

### Social (3)

- **Post Length Checker**: Count characters the way X, Threads, Bluesky, Mastodon, Instagram and others do, plus SMS segments.
- **Social Image Resizer**: Resize and crop an image to the sizes social networks use for posts, covers and thumbnails.
- **Caption & Hashtag Formatter**: Turn words or lines into hashtags, extract or remove hashtags, and tidy captions.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the project layout and the
three-field tool contract. Adding a tool is one object in a category module.

## License

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE). Third-party
parts keep their own licenses: pdf-lib in `vendor/`, and the BIP-0039 word
list used for passphrases in `licenses/`.
