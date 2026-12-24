/**
 * @site Newspapers.com
 * @url https://www.newspapers.com/
 * @pages Image, article, and clipping pages
 * @description Newspapers.com image, article, and clipping pages, plus the newsp.com short domain.
 */
var debug = require('debug')('genscrape:scrapers:newspapers'),
    utils = require('../lib/utils'),
    GedcomX = require('gedcomx-js');

// Newspapers.com image, article, and clipping pages, plus the newsp.com short domain.
var urls = [
  /^https?:\/\/(?:[\w-]+\.)?newspapers\.com\/(?:image|article|clip)\/[^/?#]+/i,
  /^https?:\/\/(?:[\w-]+\.)?newsp\.com(?:\/|$)/i
];

module.exports = function(register){
  register(urls, run);
};

function run(emitter){
  debug('run');

  var meta = readMetadata(),
      parsed = parseCitation(meta),
      id = getRecordId();

  if(!parsed.newspaper && !parsed.title && !meta.title){
    return emitter.emit('noData');
  }

  var gedx = new GedcomX(),
      personName = parsed.personName;

  if(personName){
    var person = GedcomX.Person({
      principal: true,
      id: id,
      identifiers: {
        genscrape: 'genscrape://newspapers/' + id
      }
    }).addSimpleName(personName);
    gedx.addPerson(person);
  }

  gedx.addAgent(GedcomX.Agent()
    .setId('agent')
    .addName({
      lang: 'en',
      value: 'Newspapers.com'
    })
    .setHomepage({
      resource: 'https://www.newspapers.com'
    }));

  var title = parsed.title || meta.title || parsed.newspaper,
      citation = buildCitation(parsed, meta);
  var source = {
    about: document.location.href,
    titles: [{ value: title }],
    citations: [{ value: citation }],
    repository: { resource: '#agent' }
  };
  if(!personName){
    source.identifiers = {
      genscrape: ['genscrape://newspapers/' + id]
    };
  }
  gedx.addSourceDescriptionToAll(source);

  emitter.emit('data', gedx);
}

function readMetadata(){
  var nextData = readNextData(),
      jsonLd = readJsonLd();
  return {
    title: metaContent('og:title') || document.title || '',
    description: metaContent('og:description') || metaContent('description', 'name') || '',
    nextData: nextData,
    jsonLd: jsonLd
  };
}

function parseCitation(meta){
  var title = clean(meta.title).replace(/\s+-\s+Newspapers\.com\s*$/i, ''),
      description = clean(meta.description),
      jsonLd = meta.jsonLd || {},
      newspaper = '',
      date = '',
      page = '',
      location = '',
      articleTitle = '',
      personName = '';

  // "Oct 10, 1916, page 14 - The Milwaukee Journal at Newspapers.com"
  var imageMatch = /^([A-Za-z]{3,9}\.?\s+\d{1,2},\s+\d{4}),\s*page\s+(\d+)\s+-\s+(.+?)(?:\s+at Newspapers\.com)?$/i.exec(title);
  if(imageMatch){
    date = imageMatch[1];
    page = imageMatch[2];
    newspaper = clean(imageMatch[3]);
  }

  var descMatch = /from (.+?) dated ([^,]+(?:,\s*\d{4})?),\s*page\s+(\d+)/i.exec(description);
  if(descMatch){
    newspaper = newspaper || clean(descMatch[1]);
    date = date || clean(descMatch[2]);
    page = page || descMatch[3];
  }

  // Clipping titles such as "Obituary for John Smith - The Milwaukee Journal"
  var clipMatch = /^(?:Obituary for|Death notice for|Marriage of)\s+(.+?)(?:\s+-\s+(.+))?$/i.exec(title);
  if(clipMatch){
    personName = clean(clipMatch[1]);
    articleTitle = title;
    newspaper = newspaper || clean(clipMatch[2] || '');
  }

  if(jsonLd.headline && !articleTitle){
    articleTitle = jsonLd.headline;
  }
  if(jsonLd.datePublished && !date){
    date = formatIsoDate(jsonLd.datePublished);
  }
  if(jsonLd.publisher && jsonLd.publisher.name && !newspaper){
    newspaper = jsonLd.publisher.name;
  }

  var locMatch = /\b([A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+)*),\s*([A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+)*)\b/.exec(description);
  if(locMatch){
    location = clean(locMatch[1] + ', ' + locMatch[2]);
  }
  if(!date){
    var clipDate = /\bon\s+([A-Za-z]{3,9}\.?\s+\d{1,2},\s+\d{4})/.exec(description);
    if(clipDate){
      date = clipDate[1];
    }
  }
  if(!page){
    var pageMatch = /\bpage\s+(\d+)\b/i.exec(description + ' ' + text(document.body));
    if(pageMatch){
      page = pageMatch[1];
    }
  }

  if(!personName){
    var heading = text(document.querySelector('h1, .clipping-title, [data-testid="clip-title"]'));
    var headingPerson = /^(?:Obituary for|Death notice for)\s+(.+)$/i.exec(heading);
    if(headingPerson){
      personName = clean(headingPerson[1]);
      articleTitle = articleTitle || heading;
    }
  }

  return {
    title: articleTitle || title,
    newspaper: newspaper,
    date: date,
    page: page,
    location: location,
    articleTitle: articleTitle,
    personName: personName
  };
}

function buildCitation(parsed, meta){
  var bits = [];
  if(parsed.articleTitle && parsed.personName){
    bits.push('"' + parsed.articleTitle + '"');
  }
  if(parsed.newspaper){
    bits.push(parsed.newspaper);
  }
  if(parsed.location){
    bits.push(parsed.location);
  }
  if(parsed.date){
    bits.push(parsed.date);
  }
  if(parsed.page){
    bits.push('page ' + parsed.page);
  }
  if(!bits.length){
    bits.push(meta.title || document.location.href);
  }
  return bits.join(', ') + ', Newspapers.com (' + document.location.href
    + ' : accessed ' + utils.getDateString() + ').';
}

function getRecordId(){
  var path = document.location.pathname || '',
      match = /\/(image|article|clip)\/([^/?#]+)/i.exec(path),
      article = utils.getQueryParams(document.location.href).article;
  if(match){
    return match[1].toLowerCase() + ':' + match[2] + (article ? ':article:' + article : '');
  }
  return path.replace(/^\//, '') || 'newspapers';
}

function metaContent(value, attr){
  attr = attr || 'property';
  var node = document.querySelector('meta[' + attr + '="' + value + '"]');
  return node ? node.getAttribute('content') : '';
}

function readJsonLd(){
  var scripts = document.querySelectorAll('script[type="application/ld+json"]');
  for(var i = 0; i < scripts.length; i++){
    try {
      var json = JSON.parse(scripts[i].textContent);
      if(json && (json.headline || json['@type'] === 'NewsArticle')){
        return json;
      }
    } catch(e) {
      debug('invalid json-ld');
    }
  }
  return {};
}

function readNextData(){
  var node = document.getElementById('__NEXT_DATA__');
  if(!node){
    return null;
  }
  try {
    return JSON.parse(node.textContent);
  } catch(e) {
    return null;
  }
}

function formatIsoDate(value){
  var months = ['January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'],
      match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(value || '');
  if(match && months[parseInt(match[2], 10) - 1]){
    return parseInt(match[3], 10) + ' ' + months[parseInt(match[2], 10) - 1] + ' ' + match[1];
  }
  return value;
}

function text(node){
  return node ? clean(node.textContent) : '';
}

function clean(value){
  return value ? String(value).replace(/\s+/g, ' ').trim() : '';
}
