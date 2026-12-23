var utils = require('./utils');

/**
 * Ancestry country-site TLDs. Longer suffixes come first so a pattern such as
 * `com.au` is not consumed as `com`.
 */
var COUNTRY_TLDS = ['com.au', 'co.uk', 'com', 'ca', 'de', 'fr', 'it', 'mx', 'se'];

var TLD_GROUP = '(' + COUNTRY_TLDS.join('|') + ')';

/**
 * Turn an Ancestry URL pattern into a regex. `{tld}` is replaced with the
 * country-site TLD group before `utils.urlPatternToRegex` runs.
 *
 * @param {String} pattern
 * @returns {RegExp}
 */
function urlPattern(pattern){
  return utils.urlPatternToRegex(pattern.split('{tld}').join(TLD_GROUP));
}

/**
 * Homepage for the Ancestry site that served the current page.
 *
 * @returns {String}
 */
function homepage(){
  return 'http://www.ancestry' + utils.getDomain();
}

/**
 * Site name used in citations, such as Ancestry.com or Ancestry.co.uk.
 *
 * @returns {String}
 */
function siteName(){
  return 'Ancestry' + utils.getDomain();
}

/**
 * Resolve a path against the current page origin so AJAX stays on the
 * country domain the user is viewing.
 *
 * @param {String} path
 * @returns {String}
 */
function originUrl(path){
  if(!path){
    return window.location.protocol + '//' + window.location.host;
  }
  if(/^https?:\/\//i.test(path)){
    return path;
  }
  if(path.charAt(0) !== '/'){
    path = '/' + path;
  }
  return window.location.protocol + '//' + window.location.host + path;
}

module.exports = {
  COUNTRY_TLDS: COUNTRY_TLDS,
  TLD_GROUP: TLD_GROUP,
  urlPattern: urlPattern,
  homepage: homepage,
  siteName: siteName,
  originUrl: originUrl
};
