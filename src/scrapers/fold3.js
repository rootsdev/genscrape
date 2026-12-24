/**
 * @site Fold3
 * @url https://www.fold3.com/
 * @pages Memorial pages and image/record pages
 * @description Fold3 memorial pages and image/record pages, including paywalled image metadata.
 */
var debug = require('debug')('genscrape:scrapers:fold3'),
    utils = require('../lib/utils'),
    GedcomX = require('gedcomx-js');

// Memorial and image/record pages on fold3.com, with or without www, http or https.
var urls = [
  /^https?:\/\/(?:www\.)?fold3\.com\/memorial\/[^/?#]+/i,
  /^https?:\/\/(?:www\.)?fold3\.com\/image\/[^/?#]+/i
];

module.exports = function(register){
  register(urls, run);
};

var eventTypes = {
  'birth': 'http://gedcomx.org/Birth',
  'death': 'http://gedcomx.org/Death',
  'burial': 'http://gedcomx.org/Burial',
  'marriage': 'http://gedcomx.org/Marriage',
  'divorce': 'http://gedcomx.org/Divorce',
  'residence': 'http://gedcomx.org/Residence'
};

function run(emitter){

  debug('run');

  var href = document.location.href || '',
      hydrate = readHydrateData(),
      pageType = /\/image\//i.test(href) ? 'image' : 'memorial';

  try {
    if(pageType === 'image'){
      scrapeImage(emitter, hydrate);
    } else {
      scrapeMemorial(emitter, hydrate);
    }
  } catch(e) {
    debug('scrape failed', e);
    emitter.emit('error', e);
  }
}

function scrapeMemorial(emitter, hydrate){
  var content = memorialContent(hydrate),
      parsed = content ? parseMemorialElements(content.elements) : parseMemorialDom(),
      id = (content && content.metadata && content.metadata.id && content.metadata.id.objectId)
        || getRecordId(document.location.href, 'memorial'),
      name = parsed.name || memorialNameFromDom();

  if(!name && !parsed.hasFacts){
    return emitter.emit('noData');
  }

  var gedx = new GedcomX(),
      person = GedcomX.Person({
        id: id,
        principal: true,
        identifiers: {
          genscrape: 'genscrape://fold3/memorial/' + id
        }
      });

  if(name){
    person.addSimpleName(name);
  }
  parsed.alternateNames.forEach(function(alt){
    if(alt && alt !== name){
      person.addSimpleName(alt);
    }
  });
  if(parsed.gender){
    addGender(person, parsed.gender);
  }

  addEvent(person, 'http://gedcomx.org/Birth', parsed.birthDate, parsed.birthPlace);
  addEvent(person, 'http://gedcomx.org/Marriage', parsed.marriageDate, parsed.marriagePlace);

  var deathDate = parsed.deathDate,
      deathPlace = parsed.deathPlace,
      deathValue = parsed.deathCause;
  // Casualty details stand in for death when the memorial has no explicit death fact.
  if(!deathDate && !deathPlace && (parsed.casualtyDate || parsed.casualtyPlace || isKilledInAction(parsed.casualtyCause))){
    deathDate = parsed.casualtyDate;
    deathPlace = parsed.casualtyPlace;
    deathValue = deathValue || parsed.casualtyCause;
  }
  addEvent(person, 'http://gedcomx.org/Death', deathDate, deathPlace, deathValue);

  var burialPlace = parsed.burialPlace
    || (looksLikeCemetery(parsed.militaryPlace) ? parsed.militaryPlace : '');
  addEvent(person, 'http://gedcomx.org/Burial', parsed.burialDate, burialPlace);

  var service = buildMilitaryService(parsed);
  if(service){
    person.addFact(service);
  }
  parsed.awards.forEach(function(award){
    person.addFact({
      type: 'http://gedcomx.org/MilitaryAward',
      value: award
    });
  });
  parsed.extraFacts.forEach(function(fact){
    person.addFact(fact);
  });

  gedx.addPerson(person);
  parsed.relatives.forEach(function(rel){
    gedx.addRelativeFromName(person, rel.name, rel.type);
  });
  addAgentAndSource(gedx, name || document.title, 'memorial page');
  emitter.emit('data', gedx);
}

function scrapeImage(emitter, hydrate){
  var f3 = hydrate && hydrate.F3_COMPONENT_DATA,
      imageData = f3 && f3.imageData,
      id = (imageData && imageData.metadata && imageData.metadata.id && imageData.metadata.id.objectId)
        || getRecordId(document.location.href, 'image'),
      index = indexMetadata(imageData),
      breadcrumbs = breadcrumbMap(f3 && f3.breadcrumbs),
      title = imageTitle(imageData, breadcrumbs),
      name = index['full-name']
        || breadcrumbs['general.title.browse.4']
        || (imageData && imageData.document && imageData.document.parentTitle)
        || nameFromImageTitle(title);

  var gedx = new GedcomX();

  if(name){
    var person = GedcomX.Person({
      id: id,
      principal: true,
      identifiers: {
        genscrape: 'genscrape://fold3/image/' + id
      }
    });
    addImageName(person, name);
    if(index.gender){
      addGender(person, index.gender);
    }
    if(index.residence){
      person.addFact({
        type: 'http://gedcomx.org/Residence',
        place: { original: index.residence }
      });
    }
    var service = buildMilitaryService({
      conflict: index['conflict-period'],
      branch: index['service-branch'] || breadcrumbs['general.title.browse.1'],
      servedFor: index['served-for'],
      servicePlace: index['military-location']
    });
    if(service){
      person.addFact(service);
    }
    gedx.addPerson(person);
  }

  addAgentAndSource(gedx, title || name || document.title, 'image', !name, id);
  emitter.emit('data', gedx);
}

function addAgentAndSource(gedx, title, kind, attachIdentifier, id){
  gedx.addAgent(GedcomX.Agent()
    .setId('agent')
    .addName({
      lang: 'en',
      value: 'Fold3'
    })
    .setHomepage({
      resource: 'https://www.fold3.com/'
    }));

  var cleanTitle = clean(String(title || '').replace(/\s*-\s*Fold3\s*$/i, '')),
      source = {
        about: document.location.href,
        titles: [
          {
            value: cleanTitle
          }
        ],
        citations: [
          {
            value: '"Fold3", database and images (https://www.fold3.com : accessed '
              + utils.getDateString() + '), "' + cleanTitle + '" ('
              + document.location.href + '), ' + kind + '.'
          }
        ],
        repository: {
          resource: '#agent'
        }
      };

  if(attachIdentifier && id){
    source.identifiers = {
      genscrape: ['genscrape://fold3/image/' + id]
    };
  }

  gedx.addSourceDescriptionToAll(source);
}

/**
 * Read and parse the Fold3 hydrate payload. Invalid JSON is ignored so
 * paywalled or partially rendered pages can still fall back to the DOM.
 */
function readHydrateData(){
  var node = document.getElementById('hydrate-data');
  if(!node){
    return null;
  }
  try {
    return JSON.parse(node.textContent);
  } catch(e) {
    debug('hydrate-data parse failed', e);
    return null;
  }
}

function memorialContent(hydrate){
  var f3 = hydrate && hydrate.F3_COMPONENT_DATA;
  if(!f3){
    return null;
  }
  return f3.content || f3.memorialContent || null;
}

function parseMemorialElements(elements){
  var parsed = emptyMemorialFacts();
  if(!Array.isArray(elements)){
    return parsed;
  }

  elements.forEach(function(entry){
    var element = entry && entry.element;
    if(!element || !element.type || element.value === undefined || element.value === null || element.value === ''){
      return;
    }
    var type = String(element.type),
        value = clean(String(element.value));
    if(!value){
      return;
    }

    switch(type){
      case 'full-name':
        parsed.name = parsed.name || value;
        break;
      case 'gender':
        parsed.gender = value;
        break;
      case 'date.birth':
        parsed.birthDate = value;
        break;
      case 'place.birth':
        parsed.birthPlace = value;
        break;
      case 'date.death':
        parsed.deathDate = value;
        break;
      case 'place.death':
        parsed.deathPlace = value;
        break;
      case 'date.burial':
        parsed.burialDate = value;
        break;
      case 'place.burial':
        parsed.burialPlace = value;
        break;
      case 'date.military.enlistment':
        parsed.enlistmentDate = value;
        break;
      case 'place.military.enlistment':
        parsed.enlistmentPlace = value;
        break;
      case 'military.rank.enlistment':
        parsed.enlistmentRank = value;
        break;
      case 'date.military.casualty':
        parsed.casualtyDate = value;
        break;
      case 'place.military.casualty':
        parsed.casualtyPlace = value;
        break;
      case 'military.casualty.cause':
        parsed.casualtyCause = value;
        break;
      case 'military.conflict':
        parsed.conflict = value;
        break;
      case 'military.service.branch':
        parsed.branch = value;
        break;
      case 'military.rank':
        parsed.rank = value;
        break;
      case 'military.service-number':
        parsed.serviceNumber = value;
        break;
      case 'military.service.regiment':
        parsed.regiment = value;
        break;
      case 'military.award':
        addUnique(parsed.awards, value);
        break;
      case 'military.gold-star':
        if(/^(yes|true|gold star)$/i.test(value)){
          addUnique(parsed.awards, 'Gold Star');
        }
        break;
      case 'place.military.served-for':
        parsed.servedFor = value;
        break;
      case 'place.military':
        parsed.militaryPlace = value;
        break;
    }
  });

  parsed.hasFacts = !!(parsed.name || parsed.birthDate || parsed.deathDate || parsed.casualtyDate
    || parsed.conflict || parsed.rank || parsed.awards.length);
  return parsed;
}

function parseMemorialDom(){
  var parsed = emptyMemorialFacts(),
      $name = document.querySelector('h1.page-title[itemprop="name"]')
        || document.querySelector('h1.page-title'),
      $events = document.querySelectorAll('.StoryPageEvent'),
      $timeline = document.querySelector('.StoryPageEventsSection'),
      $worksFor = document.querySelector('span[itemprop="worksFor"], [itemprop="worksFor"]');

  parsed.name = memorialNameFromDom($name);

  if($worksFor){
    parsed.branch = clean(text($worksFor).replace(/^US\s+/i, ''));
  }

  Array.prototype.forEach.call($events, function($event){
    var inTimeline = !$timeline || $timeline.contains($event);
    if($event.classList.contains('military-service-event')
        || (inTimeline && $event.querySelector('h3 [itemprop="name"], [itemprop="startDate"]'))){
      readMilitaryDom($event, parsed);
    } else if(inTimeline){
      readTimelineDom($event, parsed);
    } else {
      readOtherFactsDom($event, parsed);
    }
  });

  parsed.hasFacts = !!(parsed.name || parsed.birthDate || parsed.deathDate || parsed.conflict
    || parsed.rank || parsed.awards.length || $events.length);
  return parsed;
}

function memorialNameFromDom($name){
  if($name){
    return clean(text($name));
  }
  var og = metaContent('og:title');
  if(og){
    return clean(decodeHtml(og).replace(/\s*[:|-]\s*PERSON.*$/i, '').replace(/\s*-\s*Fold3.*$/i, ''));
  }
  var heading = document.querySelector('h1');
  return heading ? clean(text(heading)) : '';
}

function readMilitaryDom($event, parsed){
  var $start = $event.querySelector('[itemprop="startDate"]'),
      $end = $event.querySelector('[itemprop="endDate"]'),
      $war = $event.querySelector('h3 [itemprop="name"], [itemprop="name"]');

  if($start){
    parsed.enlistmentDate = parsed.enlistmentDate || text($start);
  }
  if($end){
    parsed.serviceEnd = text($end);
  }
  if($war){
    parsed.conflict = parsed.conflict || text($war);
  }

  Array.prototype.forEach.call($event.querySelectorAll('.StoryPageFact'), function($fact){
    var fact = readFact($fact);
    if(!fact || !fact.value){
      return;
    }
    var label = (fact.label || '').toLowerCase();
    switch(label){
      case 'rank':
        parsed.rank = parsed.rank || fact.value;
        break;
      case 'regiment':
      case 'unit':
        parsed.regiment = parsed.regiment || fact.value;
        break;
      case 'branch':
        parsed.branch = parsed.branch || fact.value;
        break;
      case 'service number':
        parsed.serviceNumber = parsed.serviceNumber || fact.value;
        break;
      case 'served for':
        parsed.servedFor = parsed.servedFor || fact.value;
        break;
      case 'conflict period':
        parsed.conflict = parsed.conflict || fact.value;
        break;
      case 'award':
      case 'awards':
        fact.value.split(/\s*,\s*(?=[A-Z])/).forEach(function(award){
          addUnique(parsed.awards, award);
        });
        break;
      case 'place':
        // Stationed/service places are not enlistment places; keep the first
        // non-cemetery value only when no burial/cemetery place exists yet.
        if(!parsed.militaryPlace){
          parsed.militaryPlace = fact.value;
        }
        break;
    }
  });
}

function readTimelineDom($event, parsed){
  var label, date, values = [];
  var $label = $event.querySelector('h3.event-label .text-uppercase, h3.event-label');
  if($label){
    label = text($label);
  }

  Array.prototype.forEach.call($event.querySelectorAll('.StoryPageFact'), function($fact){
    var fact = readFact($fact);
    if(!fact){
      return;
    }
    if(fact.label && fact.date !== undefined && !label){
      label = fact.label;
      date = fact.date;
    } else if(fact.value){
      values.push(fact.value);
    }
  });

  var type = label && eventTypes[label.toLowerCase()];
  if(!type){
    return;
  }

  var place = type === 'http://gedcomx.org/Burial' ? burialPlace(values) : choosePlace(values);
  if(type === 'http://gedcomx.org/Birth'){
    parsed.birthDate = parsed.birthDate || date;
    parsed.birthPlace = parsed.birthPlace || place;
  } else if(type === 'http://gedcomx.org/Death'){
    parsed.deathDate = parsed.deathDate || date;
    parsed.deathPlace = parsed.deathPlace || place;
    if(!parsed.deathCause){
      values.forEach(function(value){
        if(isKilledInAction(value) || /killed|died|casualty/i.test(value)){
          parsed.deathCause = value;
        }
      });
    }
  } else if(type === 'http://gedcomx.org/Burial'){
    parsed.burialDate = parsed.burialDate || date;
    parsed.burialPlace = parsed.burialPlace || place;
  } else if(type === 'http://gedcomx.org/Marriage'){
    parsed.marriageDate = parsed.marriageDate || date;
    parsed.marriagePlace = parsed.marriagePlace || place;
  }
}

function readOtherFactsDom($event, parsed){
  Array.prototype.forEach.call($event.querySelectorAll('.StoryPageFact'), function($fact){
    var fact = readFact($fact);
    if(!fact || !fact.label || !fact.value){
      return;
    }
    switch(fact.label.toLowerCase()){
      case 'full name':
      case 'also known as':
      case 'maiden name':
        if(!parsed.name){
          parsed.name = fact.value;
        } else {
          addUnique(parsed.alternateNames, fact.value);
        }
        break;
      case 'gender':
        parsed.gender = fact.value;
        break;
      case 'father':
      case 'mother':
        addRelative(parsed.relatives, fact.value, 'Parent');
        break;
      case 'child':
      case 'son':
      case 'daughter':
        addRelative(parsed.relatives, fact.value, 'Child');
        break;
      case 'spouse':
      case 'husband':
      case 'wife':
      case 'partner':
        addRelative(parsed.relatives, fact.value, 'Couple');
        break;
      case 'place of residence':
      case 'state of residence':
        parsed.extraFacts.push({
          type: 'http://gedcomx.org/Residence',
          place: { original: fact.value }
        });
        break;
      case 'occupation':
        parsed.extraFacts.push({
          type: 'http://gedcomx.org/Occupation',
          value: fact.value
        });
        break;
      case 'religion':
        parsed.extraFacts.push({
          type: 'http://gedcomx.org/Religion',
          value: fact.value
        });
        break;
      case 'race or ethnicity':
        parsed.extraFacts.push({
          type: 'http://gedcomx.org/Ethnicity',
          value: fact.value
        });
        break;
    }
  });
}

function readFact($fact){
  var $value = $fact.querySelector('.fact-value');
  if(!$value){
    return null;
  }

  var $children = $value.children;
  if($children.length >= 2 && $children[0].classList.contains('text-uppercase')){
    if($children[0].tagName === 'DIV'){
      return {
        label: text($children[0]),
        value: text($children[1])
      };
    }
    var date = $children[1] ? text($children[1].querySelector('span') || $children[1]).replace(/^-\s*/, '') : '';
    return {
      label: text($children[0]),
      date: date
    };
  }

  return {
    value: text($value)
  };
}

function buildMilitaryService(parsed){
  var parts = [];
  if(parsed.conflict){
    parts.push(parsed.conflict);
  }
  if(parsed.rank || parsed.enlistmentRank){
    parts.push(parsed.rank || parsed.enlistmentRank);
  }
  if(parsed.regiment){
    parts.push(parsed.regiment);
  }
  if(parsed.branch){
    parts.push(parsed.branch);
  }
  if(parsed.serviceNumber){
    parts.push('Service number ' + parsed.serviceNumber);
  }
  if(parsed.servedFor){
    parts.push('Served for ' + parsed.servedFor);
  }
  if(!parts.length){
    return null;
  }

  var fact = GedcomX.Fact({
    type: 'http://gedcomx.org/MilitaryService',
    value: parts.join('; ')
  });

  var date = parsed.enlistmentDate && parsed.serviceEnd
    ? parsed.enlistmentDate + ' - ' + parsed.serviceEnd
    : parsed.enlistmentDate;
  if(date){
    fact.setDate({ original: date });
  }
  if(parsed.enlistmentPlace){
    fact.setPlace({ original: parsed.enlistmentPlace });
  } else if(parsed.servicePlace){
    fact.setPlace({ original: parsed.servicePlace });
  }
  return fact;
}

function looksLikeCemetery(value){
  return /cemetery|grave|plot|memorial park/i.test(value || '');
}

function indexMetadata(imageData){
  var fields = {},
      list = imageData && imageData.document && imageData.document.metadata;
  if(!Array.isArray(list)){
    return fields;
  }
  list.forEach(function(item){
    if(item && item.name && item.value){
      fields[item.name] = clean(String(item.value));
    }
  });
  return fields;
}

function breadcrumbMap(breadcrumbs){
  var map = {};
  if(!Array.isArray(breadcrumbs)){
    return map;
  }
  breadcrumbs.forEach(function(crumb){
    var label = crumb && crumb.selectedFacet && crumb.selectedFacet.label;
    if(crumb && crumb.facetType && label){
      map[crumb.facetType] = clean(String(label));
    }
  });
  return map;
}

function imageTitle(imageData, breadcrumbs){
  var publication = breadcrumbs['general.title.id'],
      parentTitle = imageData && imageData.document && imageData.document.parentTitle,
      pageTitle = imageData && imageData.document && imageData.document.title,
      og = decodeHtml(metaContent('og:title') || ''),
      docTitle = clean((document.title || '').replace(/\s*-\s*Fold3\s*$/i, ''));

  if(parentTitle && publication){
    return clean(parentTitle + (pageTitle ? ' - ' + pageTitle : '') + ' - ' + publication);
  }
  return clean(og || docTitle || publication || parentTitle || '');
}

function nameFromImageTitle(title){
  title = clean(title);
  if(!title){
    return '';
  }
  // "Galt, John Minson - Page 6 - US, Virginia ..."
  var match = /^([^–-]+?,\s*[^–-]+?)(?:\s+-\s+Page\s+\d+)?(?:\s+-\s+.+)?$/i.exec(title);
  if(match){
    return clean(match[1]);
  }
  return '';
}

function addImageName(person, name){
  name = clean(name);
  var comma = name.indexOf(',');
  if(comma !== -1){
    var surname = clean(name.substring(0, comma)),
        given = clean(name.substring(comma + 1));
    person.addNameFromParts({
      'http://gedcomx.org/Given': given,
      'http://gedcomx.org/Surname': surname
    });
    person.getNames()[0].getNameForms()[0].setFullText(name);
    return;
  }
  person.addSimpleName(name);
}

function addGender(person, value){
  value = clean(value).toLowerCase();
  if(value === 'm' || value === 'male'){
    person.setGender({ type: 'http://gedcomx.org/Male' });
  } else if(value === 'f' || value === 'female'){
    person.setGender({ type: 'http://gedcomx.org/Female' });
  }
}

function addEvent(person, type, date, place, value){
  if(date || place || value){
    var fact = GedcomX.Fact({ type: type });
    if(date){
      fact.setDate({ original: date });
    }
    if(place){
      fact.setPlace({ original: place });
    }
    if(value){
      fact.setValue(value);
    }
    person.addFact(fact);
  }
}

function emptyMemorialFacts(){
  return {
    name: '',
    gender: '',
    birthDate: '',
    birthPlace: '',
    deathDate: '',
    deathPlace: '',
    deathCause: '',
    burialDate: '',
    burialPlace: '',
    marriageDate: '',
    marriagePlace: '',
    alternateNames: [],
    relatives: [],
    extraFacts: [],
    enlistmentDate: '',
    enlistmentPlace: '',
    enlistmentRank: '',
    serviceEnd: '',
    casualtyDate: '',
    casualtyPlace: '',
    casualtyCause: '',
    conflict: '',
    branch: '',
    rank: '',
    serviceNumber: '',
    regiment: '',
    awards: [],
    servedFor: '',
    servicePlace: '',
    militaryPlace: '',
    hasFacts: false
  };
}

function choosePlace(values){
  for(var i = 0; i < values.length; i++){
    if(values[i].indexOf(',') !== -1){
      return values[i];
    }
  }
  return values.filter(function(v){ return !isKilledInAction(v); })[0] || values[0];
}

function burialPlace(values){
  var candidates = values.filter(function(v){
    return !/^(Buried at:|Missing in Action)/i.test(v);
  });
  if(candidates.length <= 1){
    return candidates[0] || values[0];
  }
  var locality = choosePlace(candidates),
      cemetery = candidates.filter(function(v){ return v !== locality; })[0];
  return cemetery ? cemetery + ', ' + locality : locality;
}

function isKilledInAction(value){
  return /killed in action/i.test(value || '');
}

function getRecordId(url, kind){
  var match = String(url || '').match(new RegExp('\\/' + kind + '\\/(\\d+)'));
  return match ? match[1] : undefined;
}

function metaContent(property){
  var node = document.querySelector('meta[property="' + property + '"]');
  return node ? node.getAttribute('content') : '';
}

function decodeHtml(value){
  var textValue = String(value || '');
  // Fold3 sometimes double-encodes quotes in og:title.
  for(var i = 0; i < 2; i++){
    textValue = textValue
      .replace(/&quot;/g, '"')
      .replace(/&#34;/g, '"')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>');
  }
  return textValue;
}

function addUnique(list, value){
  value = clean(value);
  if(value && list.indexOf(value) === -1){
    list.push(value);
  }
}

function addRelative(relatives, name, type){
  var exists = relatives.some(function(rel){
    return rel.name === name && rel.type === type;
  });
  if(!exists){
    relatives.push({ name: name, type: type });
  }
}

function text($el){
  return $el ? $el.textContent.replace(/\s+/g, ' ').trim() : '';
}

function clean(value){
  return value ? String(value).replace(/\s+/g, ' ').trim() : '';
}
