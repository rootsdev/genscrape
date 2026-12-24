<p align="center">
  <img src="assets/scrappy-mascot.png" alt="Scrappy, the GenScrape mascot" width="160">
</p>

[![npm](https://img.shields.io/npm/v/genscrape.svg?maxAge=2592000)](https://www.npmjs.com/package/genscrape)
[![CI](https://github.com/rootsdev/genscrape/actions/workflows/ci.yml/badge.svg)](https://github.com/rootsdev/genscrape/actions/workflows/ci.yml)
[![Docs](https://img.shields.io/badge/docs-rootsdev.github.io%2Fgenscrape-115249)](https://rootsdev.github.io/genscrape/)
[![License: MIT](https://img.shields.io/badge/license-MIT-115249.svg)](LICENSE)

# genscrape

A JavaScript library that scrapes person data from genealogy websites and returns it in [GEDCOM X](http://www.gedcomx.org/) format. It is designed for browser extensions and other in-page tools.

**Documentation:** [https://rootsdev.github.io/genscrape/](https://rootsdev.github.io/genscrape/) — install, usage, lazy-loading, GEDCOM X data model, changelog, and contributing.

**Supported sites:** [https://rootsdev.github.io/genscrape/#supported-sites](https://rootsdev.github.io/genscrape/#supported-sites)

## Quick start

```
npm install genscrape
```

```js
genscrape().on('data', function(data){
  // Do something with the GEDCOM X document
});
```

## Credits

GenScrape was created by Justin York ([@justincy](https://github.com/justincy)) and is maintained by Dōvy Paukstys ([@dovy](https://github.com/dovy)). MIT License.
