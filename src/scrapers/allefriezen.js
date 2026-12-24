/**
 * @site AlleFriezen
 * @url https://allefriezen.nl/
 * @pages Civil registration deeds
 * @description AlleFriezen Memorix deed record pages.
 */
var debug = require('debug')('genscrape:scrapers:allefriezen'),
    memorix = require('../lib/memorix-deeds');

// AlleFriezen Memorix/Deeds record pages.
var urls = [
  /^https?:\/\/(?:www\.)?allefriezen\.nl\/(?:[a-z]{2}\/)?zoeken\/deeds\/[^/?#]+/i
];

module.exports = function(register){
  register(urls, run);
};

function run(emitter){
  debug('run');
  memorix.scrape(emitter, {
    siteId: 'allefriezen',
    siteName: 'AlleFriezen',
    homepage: 'https://allefriezen.nl'
  });
}
