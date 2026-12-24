/**
 * @site AlleGroningers
 * @url https://www.allegroningers.nl/
 * @pages Civil registration deeds
 * @description AlleGroningers Memorix deed record pages.
 */
var debug = require('debug')('genscrape:scrapers:allegroningers'),
    memorix = require('../lib/memorix-deeds');

// AlleGroningers Memorix/Deeds record pages.
var urls = [
  /^https?:\/\/(?:www\.)?allegroningers\.nl\/(?:[a-z0-9-]+\/)?(?:zoeken-op-naam\/)?deeds\/[^/?#]+/i
];

module.exports = function(register){
  register(urls, run);
};

function run(emitter){
  debug('run');
  memorix.scrape(emitter, {
    siteId: 'allegroningers',
    siteName: 'AlleGroningers',
    homepage: 'https://www.allegroningers.nl'
  });
}
