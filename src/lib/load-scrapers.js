/**
 * Load every scraper in `src/scrapers` and register it.
 *
 * Node (mocha / `require('genscrape')`) reads the directory with `fs`.
 * The webpack build aliases this module to `load-scrapers.webpack.js`, which
 * uses `require.context` so the UMD bundle includes every scraper.
 */

var fs = require('fs'),
    path = require('path'),
    common = require('./load-scrapers-common');

module.exports = function loadScrapers(register){
  var dir = path.join(__dirname, '..', 'scrapers');

  fs.readdirSync(dir).filter(function(file){
    return /\.js$/.test(file);
  }).sort().forEach(function(file){
    common.registerModule(register, file, require('../scrapers/' + file));
  });
};

module.exports.SITE_NAMES = common.SITE_NAMES;
