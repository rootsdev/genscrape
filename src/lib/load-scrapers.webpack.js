/**
 * Webpack-only scraper loader. `require.context` includes every file in
 * `src/scrapers` in the UMD bundle. Keys are sorted for deterministic order.
 */

var common = require('./load-scrapers-common');

module.exports = function loadScrapers(register){
  // Literal arguments are required so webpack can statically include scrapers.
  var context = require.context('../scrapers', false, /\.js$/);
  context.keys().slice().sort().forEach(function(key){
    common.registerModule(register, key, context(key));
  });
};

module.exports.SITE_NAMES = common.SITE_NAMES;
