var debug = require('debug')('genscrape:utils');

var monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

var utils = {};

/**
 * Get a human readable format of the current date
 *
 * @returns {String}
 */
utils.getDateString = function(){
  var date = new Date();
  return date.getDate() + ' ' + monthNames[date.getMonth()] + ' ' + date.getFullYear();
};

/**
 * Returns an array of strings with [0] being the given names and
 * [1] being the family name. This function assumes that there is
 * only one family name.
 */
utils.splitName = function(name) {
  if(typeof name === 'string' && name) {
    var trimmed = name.trim();

    // ", Smith" or "Smith," means the given name is blank and the surname is known.
    var leadingComma = trimmed.match(/^,\s*(.+)$/);
    if(leadingComma){
      return ['', leadingComma[1].trim()];
    }
    var trailingComma = trimmed.match(/^([^,]+?)\s*,$/);
    if(trailingComma){
      return ['', trailingComma[1].trim()];
    }

    // Preserve the original split, including names with trailing spaces.
    return name.split(/\s+(?=\S*$)/);
  } else {
    return ['',''];
  }
};

/**
 * Common generational and professional suffixes found in genealogy names.
 * Keys are lowercase with periods removed so "Jr.", "JR", and "jr" match.
 */
var NAME_SUFFIXES = {
  jr: true,
  sr: true,
  ii: true,
  iii: true,
  iv: true,
  v: true,
  vi: true,
  esq: true,
  md: true,
  phd: true,
  dds: true,
  jd: true
};

/**
 * Pull a quoted nickname out of a display name.
 * Matches John "Jack" Smith and John 'Jack' Smith without treating
 * apostrophes in names such as O'Brien as nicknames.
 *
 * @param {String} name
 * @returns {{name: String, nickname: String}}
 */
utils.extractNickname = function(name) {
  if(typeof name !== 'string' || !name){
    return { name: name || '', nickname: '' };
  }

  var match = name.match(/(^|\s)(["'])([^"']+)\2(?=\s|$)/);
  if(!match){
    return { name: name, nickname: '' };
  }

  var nickname = match[3].trim();
  var cleaned = (name.slice(0, match.index) + match[1] + name.slice(match.index + match[0].length))
    .replace(/\s+/g, ' ')
    .trim();

  return { name: cleaned, nickname: nickname };
};

/**
 * Detect a trailing name suffix such as Jr, Sr., III, or MD.
 * Handles both comma-separated ("John Smith, Jr.") and spaced ("John Smith Jr") forms.
 *
 * @param {String} name
 * @returns {{name: String, suffix: String}}
 */
utils.extractNameSuffix = function(name) {
  if(typeof name !== 'string' || !name){
    return { name: name || '', suffix: '' };
  }

  var trimmed = name.replace(/\s+/g, ' ').trim(),
      commaMatch = trimmed.match(/^(.*?),\s*([^,]+)$/),
      parts, candidate, normalized;

  if(commaMatch && isNameSuffix(commaMatch[2])){
    return {
      name: commaMatch[1].trim(),
      suffix: commaMatch[2].trim()
    };
  }

  parts = trimmed.split(' ');
  if(parts.length > 1){
    candidate = parts[parts.length - 1];
    if(isNameSuffix(candidate)){
      parts.pop();
      return {
        name: parts.join(' '),
        suffix: candidate
      };
    }
  }

  return { name: trimmed, suffix: '' };
};

function isNameSuffix(value){
  var normalized = String(value || '').toLowerCase().replace(/\./g, '').trim();
  return !!NAME_SUFFIXES[normalized];
}

/**
 * Takes in a simple url match pattern and returns a regex
 * for matching. Special chars are escaped except for * which
 * will have a . prepended to it.
 */
utils.urlPatternToRegex = function(pattern){
  pattern = pattern.replace(/\//g, '\/');
  pattern = pattern.replace(/\./g, '\.');
  pattern = pattern.replace(/\-/g, '\-');
  pattern = pattern.replace(/\*/g, '.*');
  return new RegExp(pattern);
};

/**
 * Returns the hash values as a map {key:value}
 */
utils.getHashParts = function() {
  var hashParts = {};
  if( window.location.hash ) {
    window.location.hash.substring(1).split('&').forEach(function(part) {
      var partPieces = part.split('=');
      hashParts[partPieces[0]] = partPieces[1];
    });
  }
  return hashParts;
};

/**
 * Return query params as a map
 */
utils.getQueryParams = function(url){
  var query = url ? url.split('?')[1] : window.location.search.substr(1);
  if(!query){
    return {};
  }
  var paramArray = query.split("&");
  var params = {};

  for ( var i = 0; i < paramArray.length; i++) {
    if(paramArray[i]){
      var tempArray = paramArray[i].split("=");
      params[tempArray[0]] = tempArray[1];
    }
  }

  return params;
};

/**
 * Return an empty object if passed in a null or undefined
 */
utils.maybe = function(value) {
  return value != null ? value : {}; // != null also covers undefined
};

/**
 * Capitalizes a string according to title case (first letter of each word)
 */
utils.toTitleCase = function(str){
  return str.replace(/\w\S*/g, function(txt){
    return txt.charAt(0).toUpperCase() + txt.substr(1).toLowerCase();
  });
};

/**
 * Find the first matching object in an array
 */
utils.find = function(list, matcher){
  for(var i = 0; i < list.length; i++){
    if(matcher(list[i])){
      return list[i];
    }
  }
};

/**
 * Calculate the proper domain ending: .co.uk, .com, .ie, .com.au
 * Useful for sites like findmypast and Ancestry that have multiple domains
 *
 * @return {String}
 */
utils.getDomain = function(){
  return '.' + document.location.host.split('.').slice(2).join('.');
};

/**
 * Simple JSON AJAX without jQuery
 * http://youmightnotneedjquery.com/#json
 *
 * @param {String} url
 * @param {Object=} headers - optional map of headers
 * @param {Function} callback - function(error, data)
 */
utils.getJSON = function(url, headers, callback){

  if(typeof headers === 'function' && typeof callback === 'undefined'){
    callback = headers;
    headers = [];
  }

  // Create the request
  debug('getJSON: ' + url);
  var request = new window.XMLHttpRequest();
  request.open('GET', url);

  // Process headers
  for(var header in headers){
    request.setRequestHeader(header, headers[header]);
  }

  // Set Accept header to application/json if it wasn't already set
  if(headers['Accept'] === undefined){
    request.setRequestHeader('Accept', 'application/json');
  }

  // Finished handler
  request.onload = function() {
    debug('getJSON:onload');

    // Good HTTP response
    if (request.status >= 200 && request.status < 400) {
      debug('getJSON:success');

      try {
        callback(undefined, JSON.parse(request.responseText));
      } catch (e) {
        callback(e);
      }
    }

    // HTTP error
    else {
      debug('getJSON:http error');
      callback(new Error(request.statusText));
    }
  };

  // Error handler
  request.onerror = function(e) {
    debug('getJSON:onerror');
    callback(new Error('Network error'));
  };

  // We can send it now that we've attached the event handlers
  request.send();
};

/**
 * Simple HTML AJAX without jQuery
 * http://youmightnotneedjquery.com/#json
 *
 * @param {String} url
 * @param {Object=} headers - optional map of headers
 * @param {Function} callback - function(error, data)
 */
utils.getHTML = function(url, headers, callback){

  if(typeof headers === 'function' && typeof callback === 'undefined'){
    callback = headers;
    headers = [];
  }

  // Create the request
  debug('getHTML: ' + url);
  var request = new window.XMLHttpRequest();
  request.open('GET', url);

  // Process headers
  for(var header in headers){
    request.setRequestHeader(header, headers[header]);
  }

  // Set Accept header to text/html if it wasn't already set
  if(headers['Accept'] === undefined){
    request.setRequestHeader('Accept', 'text/html');
  }

  // Finished handler
  request.onload = function() {
    debug('getHTML:onload');

    // Good HTTP response
    if (request.status >= 200 && request.status < 400) {
      debug('getHTML:success');

      try {
        callback(undefined, request.responseText);
      } catch (e) {
        callback(e);
      }
    }

    // HTTP error
    else {
      debug('getHTML:http error');
      callback(new Error(request.statusText));
    }
  };

  // Error handler
  request.onerror = function(e) {
    debug('getHTML:onerror');
    callback(new Error('Network error'));
  };

  // We can send it now that we've attached the event handlers
  request.send();
};

module.exports = utils;
