var debug = require('debug')('genscrape:main'),
    EventEmitter2 = require('eventemitter2').EventEmitter2,
    generic = require('./generic'),
    loadScrapers = require('./lib/load-scrapers');

/**
 * Main genscrape function.
 *
 * Compares the current url to the list of regexes registered by the scrapers to
 * find a scraper that can handle this page.
 *
 * When no scraper matches, the generic extractor reads the page instead. It
 * emits 'data' (with a second argument of {generic: true, strategy}) if it
 * finds a person with at least one event or relative; otherwise 'noMatch'.
 * Pass {generic: false} to always emit 'noMatch' for unsupported sites.
 *
 * Returns an EventEmitter object.
 */
var genscrape = function(options){
  options = options || {};
  var emitter = new EventEmitter2();
  var thisUrl = window.location.href;
  debug('url', thisUrl);

  // Loop through all registered scrapers
  var i, j, scraper, regex, match = false;
  for(i = 0; i < scrapers.length && !match; i++){
    scraper = scrapers[i];

    // Loop through all url regex matchers for this scraper
    for(j = 0; j < scraper.urls.length && !match; j++){
      regex = scraper.urls[j];
      debug(regex);

      // We have a match
      if(regex.test(thisUrl)){
        debug('match');
        setTimeout(function(){
          // A scraper that throws (usually a changed page layout) would
          // otherwise leave the caller waiting for an event forever.
          try {
            scraper.scraper(emitter);
          } catch(e) {
            debug('scraper failed', e);
            emitter.emit('error', e);
          }
        });
        match = true; // For short-circuiting the match loops
      }
    }
  }

  // Nothing matched. Try the generic extractor, then send a 'noMatch' event.
  if(!match){
    debug('no match');
    setTimeout(function(){
      var result = null;
      if(options.generic !== false){
        try {
          result = generic.extract(window.document, thisUrl);
        } catch(e) {
          debug('generic failed', e);
        }
      }
      if(result && generic.isUsable(result.record)){
        debug('generic', result.strategy);
        emitter.emit('data', result.gedx, { generic: true, strategy: result.strategy });
      } else {
        emitter.emit('noMatch');
      }
    });
  }

  return emitter;
};

// TODO: remove `genscrape._scrapers`. It's not being used. Perhaps it could
// be useful for debugging but we've never actually used it.
var scrapers = genscrape._scrapers = [];

/**
 * Normalize the optional third `register` argument.
 *
 * Accepts a site id string or a metadata object `{ id, name, ... }`.
 *
 * @param {String|Object=} metadata
 * @returns {Object}
 */
function normalizeMetadata(metadata){
  if(!metadata){
    return {};
  }
  if(typeof metadata === 'string'){
    return { id: metadata };
  }
  if(typeof metadata === 'object'){
    return metadata;
  }
  return {};
}

/**
 * Register a scraper.
 *
 * Existing callers keep using `register(urls, scraper)`. An optional third
 * argument supplies a site id or metadata object so the supported-site list
 * can be inspected programmatically.
 *
 * @param {Regex[]} urls Regex for matching URLs
 * @param {Function} scraper Initiates scraper and returns and EventEmitter object
 * @param {String|Object=} metadata Optional site id or `{ id, name }`
 */
var register = genscrape.register = function(urls, scraper, metadata){
  // TODO: prevent duplicate registration
  debug('register');
  if(Array.isArray(urls) && typeof scraper === 'function'){
    metadata = normalizeMetadata(metadata);
    scrapers.push({
      urls: urls,
      scraper: scraper,
      id: metadata.id,
      name: metadata.name,
      metadata: metadata
    });
  }
};

/**
 * Return metadata for every registered scraper / supported site.
 *
 * Each entry includes `id`, `name`, and the URL `patterns` (regex source
 * strings) used to match pages. The array is a snapshot; mutating it does
 * not change the registered scrapers.
 *
 * @returns {Object[]}
 */
genscrape.getSupportedSites = function(){
  var sites = [],
      indexById = {};

  scrapers.forEach(function(scraper){
    var patterns = scraper.urls.map(function(regex){
          return regex.toString();
        }),
        site;

    // A scraper module may call register() more than once (MyHeritage person
    // pages do this). Merge those registrations under one site id.
    if(scraper.id && indexById[scraper.id] !== undefined){
      site = sites[indexById[scraper.id]];
      patterns.forEach(function(pattern){
        if(site.patterns.indexOf(pattern) === -1){
          site.patterns.push(pattern);
        }
      });
      return;
    }

    site = {
      id: scraper.id,
      name: scraper.name,
      patterns: patterns
    };
    if(scraper.id){
      indexById[scraper.id] = sites.length;
    }
    sites.push(site);
  });

  return sites;
};

Object.defineProperty(genscrape, 'sites', {
  enumerable: true,
  get: function(){
    return genscrape.getSupportedSites();
  }
});

module.exports = genscrape;

require('./lib/gedx-extensions');

loadScrapers(register);
