# Contributing to genscrape

Thanks for helping add or fix a scraper. genscrape is a browser library: each
scraper matches a URL, reads the current page, and emits GEDCOM X.

## Add a new scraper

1. Create `src/scrapers/<site-id>.js`. Scrapers in that directory are loaded
   automatically in Node and in the webpack UMD build; you do not need to edit
   `src/main.js`.
2. Export a function that receives `register` and calls
   `register(urls, scraper)`:
   - `urls` is an array of `RegExp` objects. `utils.urlPatternToRegex()` turns
     patterns such as `https://example.com/person/*` into regexes.
   - `scraper` is `function(emitter)`. Read `window.document` /
     `window.location`, then emit `data`, `noData`, `noMatch`, or `error`.
3. Shared helpers live in `src/lib/` (`utils`, `schema`, `HorizontalTable`,
   `VerticalTable`, GEDCOM X extensions). Require them as
   `require('../lib/utils')`.
4. Use the site's own identifiers when you can, and always add a `genscrape`
   identifier such as `genscrape://example/person:123`.
5. Mark the focus person as `principal` when the page has one.

Minimal scraper:

```js
var utils = require('../lib/utils'),
    GedcomX = require('gedcomx-js');

var urls = [
  utils.urlPatternToRegex('https://example.com/person/*')
];

module.exports = function(register){
  register(urls, function(emitter){
    var gedx = GedcomX();
    // Fill `gedx` from the page, then:
    emitter.emit('data', gedx);
  });
};
```

`register` still accepts the original two arguments. You may pass an optional
third argument with a site id or `{ id, name }` metadata. Auto-loaded scrapers
already receive an id derived from the filename.

## Cache fixtures and tests

Every scraper must be covered by cached fixtures so `npm test` can run offline.

1. Save page snapshots under `test/data/<site-id>/pages/`.
   - HTML scrapers: `<name>.html`
   - JSON/AJAX scrapers: `<name>.json`
2. Add `test/src/scrapers/<site-id>.js` using the helpers in
   `test/testHelpers.js`:
   - `createTestRunner('<site-id>')` for HTML pages
   - `createTestRunnerWithNock({...})` for scrapers that request JSON
3. Record the expected GEDCOM X once:

```
GENSCRAPE_RECORDING=record npx mocha test/src/scrapers/<site-id>.js
```

   That writes `test/data/<site-id>/output/<name>.json`.
4. Re-run without recording and confirm the comparison passes:

```
npx mocha test/src/scrapers/<site-id>.js
```

Use stable fixture names and keep personally sensitive live credentials out of
the repo. Tests mock `Date` so citations that include "accessed" stay constant.

## Check the build

Before opening a pull request:

```
npm test
npm run build
```

`npm test` must pass on Node 20 and 22. `npm run build` writes
`dist/genscrape.js` and `dist/genscrape.min.js`. Both bundles should still
export `window.genscrape` and include every scraper.

## Update the docs

- Add the site to the **Supported Sites** list in `README.md`.
- If the scraper uses a GEDCOM X field that is not already described, update
  the Data Model section (or `docs/gedcomx-model.md`).
- Describe any login, AJAX, or URL-matching quirks in the pull request.

## Pull requests

Keep changes backwards compatible unless the pull request is explicitly a
breaking release. Do not change the `window.genscrape` UMD export, drop
runtime dependencies, or leave a scraper without fixtures.
