/**
 * @site WieWasWie
 * @url https://www.wiewaswie.nl/
 * @pages Person and record pages
 * @description WieWasWie person and record detail pages in Dutch and English.
 */
var debug = require('debug')('genscrape:scrapers:wiewaswie'),
    utils = require('../lib/utils'),
    GedcomX = require('gedcomx-js');

// WieWasWie person and record detail pages in Dutch and English.
var urls = [
  /^https?:\/\/(?:www\.)?wiewaswie\.nl\/(?:en|nl)\/(?:detail|person)\/.+/i
];

var MALE = 'http://gedcomx.org/Male',
    FEMALE = 'http://gedcomx.org/Female';

module.exports = function(register){
  register(urls, run);
};

function run(emitter){
  debug('run');

  var name = getName();
  if(!name){
    return emitter.emit('noData');
  }

  var id = getPersonId(),
      gedx = new GedcomX(),
      person = GedcomX.Person({
        principal: true,
        id: id,
        identifiers: {
          genscrape: 'genscrape://wiewaswie/' + id
        }
      }).addSimpleName(name);

  addGender(person);
  addLifeEvents(person);
  gedx.addPerson(person);
  addRelatives(gedx, person);

  gedx.addAgent(GedcomX.Agent()
    .setId('agent')
    .addName({
      lang: 'nl',
      value: 'WieWasWie'
    })
    .setHomepage({
      resource: 'https://www.wiewaswie.nl'
    }));

  var title = document.title || name,
      citation = title + ', WieWasWie (' + document.location.href
        + ' : accessed ' + utils.getDateString() + ')';
  var sourceBits = getSourceCitation();
  if(sourceBits){
    citation = sourceBits + '; ' + citation;
  }
  gedx.addSourceDescriptionToAll({
    about: document.location.href,
    titles: [{ value: title }],
    citations: [{ value: citation }],
    repository: { resource: '#agent' }
  });

  emitter.emit('data', gedx);
}

function getName(){
  var heading = document.querySelector('h1.page-title, h1');
  if(!heading){
    return '';
  }
  var clone = heading.cloneNode(true),
      pill = clone.querySelector('.label--pill');
  if(pill){
    pill.parentNode.removeChild(pill);
  }
  return clean(clone.textContent);
}

function addGender(person){
  var value = clean(text(document.querySelector('.gender-and-age-of-death span'))).toLowerCase();
  if(value === 'male' || value === 'man'){
    person.setGender({ type: MALE });
  } else if(value === 'female' || value === 'vrouw' || value === 'woman'){
    person.setGender({ type: FEMALE });
  }
}

function addLifeEvents(person){
  var summary = '';
  Array.from(document.querySelectorAll('.subject--self p, main p')).some(function(p){
    var value = clean(p.textContent);
    if(/^(Born|Geboren)\b/i.test(value)){
      summary = value;
      return true;
    }
  });

  var birth = parseEvent(summary, [
    /Born in (.+?) on ([A-Za-z]{3,9}\.?\s+\d{1,2},\s+\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\.?\s+\d{4})/i,
    /Geboren in (.+?) op (\d{1,2}\s+[A-Za-z]{3,9}\.?\s+\d{4})/i
  ]);
  var death = parseEvent(summary, [
    /died in (.+?) on ([A-Za-z]{3,9}\.?\s+\d{1,2},\s+\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\.?\s+\d{4})/i,
    /overleden in (.+?) op (\d{1,2}\s+[A-Za-z]{3,9}\.?\s+\d{4})/i
  ]);

  if(!birth.date){
    var years = /(\d{4})\s*[–-]\s*(\d{4}|\?)/.exec(text(document.querySelector('.label--pill')));
    if(years){
      birth.date = years[1];
      if(years[2] && years[2] !== '?'){
        death.date = death.date || years[2];
      }
    }
  }

  addFact(person, 'http://gedcomx.org/Birth', birth.date, birth.place);
  addFact(person, 'http://gedcomx.org/Death', death.date, death.place);
}

function parseEvent(summary, patterns){
  for(var i = 0; i < patterns.length; i++){
    var match = patterns[i].exec(summary || '');
    if(match){
      return { place: clean(match[1]), date: clean(match[2]) };
    }
  }
  return {};
}

function addRelatives(gedx, person){
  Array.from(document.querySelectorAll('.subject--relatives--list--outer')).forEach(function(block){
    var role = clean(text(block.querySelector('h3 .text, h3'))).toLowerCase(),
        items = block.querySelectorAll('.subject--relatives--list li');
    Array.from(items).forEach(function(li){
      var clone = li.cloneNode(true),
          lifespan = clone.querySelector('.lifespan');
      if(lifespan){
        lifespan.parentNode.removeChild(lifespan);
      }
      var name = clean(clone.textContent).replace(/,$/, '');
      if(!name || isRedacted(name)){
        return;
      }
      if(/son of|daughter of|child of|zoon van|dochter van|kind van/.test(role)){
        gedx.addRelativeFromName(person, name, 'Parent');
      } else if(/husband of|wife of|spouse of|partner of|echtgeno|man van|vrouw van/.test(role)){
        gedx.addRelativeFromName(person, name, 'Couple');
      } else if(/father of|mother of|parent of|vader van|moeder van/.test(role)){
        gedx.addRelativeFromName(person, name, 'Child');
      }
    });
  });
}

function isRedacted(name){
  return /x{3,}/i.test(name.replace(/\s+/g, ''));
}

function getSourceCitation(){
  var items = document.querySelectorAll('.subject--sources--list li, .source--outer');
  var bits = [];
  Array.from(items).forEach(function(item){
    var value = clean(item.textContent);
    if(value){
      bits.push(value);
    }
  });
  return bits.slice(0, 3).join(' | ');
}

function getPersonId(){
  var attr = document.querySelector('[data-person-visit-person-id-value]');
  if(attr){
    return attr.getAttribute('data-person-visit-person-id-value');
  }
  var copy = document.querySelector('[data-copy-url-identifier-value]');
  if(copy){
    var ident = copy.getAttribute('data-copy-url-identifier-value') || '';
    var ark = /(ark:\/?\d+\/\w+)/i.exec(ident);
    if(ark){
      return ark[1].replace('ark:/', 'ark:');
    }
  }
  var match = /\/(?:person|detail)\/(.+)$/i.exec(document.location.pathname || '');
  return match ? decodeURIComponent(match[1]) : 'unknown';
}

function addFact(person, type, date, place){
  if(!date && !place){
    return;
  }
  var fact = GedcomX.Fact({ type: type });
  if(date){
    fact.setDate({ original: date });
  }
  if(place){
    fact.setPlace({ original: place });
  }
  person.addFact(fact);
}

function text(node){
  return node ? node.textContent : '';
}

function clean(value){
  return value ? String(value).replace(/\s+/g, ' ').trim() : '';
}
