/**
 * @site JewishGen
 * @url https://www.jewishgen.org/
 * @pages JOWBR burial records
 * @description JewishGen Online Worldwide Burial Registry record pages. The live site may strip the query string after reading rec.
 */
var debug = require('debug')('genscrape:scrapers:jewishgen'),
    utils = require('../lib/utils'),
    GedcomX = require('gedcomx-js');

// JewishGen JOWBR burial record pages. The live site may strip the query
// string after reading `rec`, so match the path with or without `?...`.
var urls = [
  /^https?:\/\/(?:www\.)?jewishgen\.org\/search\/jowbr-record\.php(?:[?#].*)?$/i
];

var MALE = 'http://gedcomx.org/Male',
    FEMALE = 'http://gedcomx.org/Female',
    DEFAULT_HEADING = 'JewishGen Online Worldwide Burial Registry',
    LOAD_WAIT_MS = 1500,
    LOAD_POLL_MS = 100;

module.exports = function(register){
  register(urls, run);
};

function run(emitter){
  debug('run');

  if(hasRecordContent()){
    return scrape(emitter);
  }

  if(isLoading()){
    return waitForRecord(emitter, 0);
  }

  emitter.emit('noData');
}

function waitForRecord(emitter, waited){
  setTimeout(function(){
    if(hasRecordContent()){
      return scrape(emitter);
    }
    if(waited + LOAD_POLL_MS >= LOAD_WAIT_MS || !isLoading()){
      return emitter.emit('noData');
    }
    waitForRecord(emitter, waited + LOAD_POLL_MS);
  }, LOAD_POLL_MS);
}

function scrape(emitter){
  var name = readPersonName();
  if(!name.given && !name.surname && !name.fullText){
    return emitter.emit('noData');
  }

  var fields = readFactFields(),
      cemetery = readCemetery(),
      id = getRecordId(),
      gedx = new GedcomX(),
      person = GedcomX.Person({
        principal: true,
        id: id || 'unknown',
        identifiers: {
          genscrape: 'genscrape://jewishgen/' + (id || 'unknown')
        }
      });

  addPrimaryName(person, name);
  addAlternateNames(person, name, fields);
  addGender(person, firstField(fields, ['Gender', 'Sex']));

  addEvent(
    person,
    'http://gedcomx.org/Birth',
    firstField(fields, ['Date of Birth', 'Birth Date']),
    firstField(fields, ['Place of Birth', 'Birth Place'])
  );
  addEvent(
    person,
    'http://gedcomx.org/Death',
    firstField(fields, ['Date of Death', 'Death Date']),
    firstField(fields, ['Place of Death', 'Death Place'])
  );
  addBurial(person, fields, cemetery);

  gedx.addPerson(person);
  addRelatives(gedx, person, fields);

  gedx.addAgent(GedcomX.Agent()
    .setId('agent')
    .addName({
      lang: 'en',
      value: 'JewishGen'
    })
    .setHomepage({
      resource: 'https://www.jewishgen.org/'
    }));

  var displayName = name.fullText,
      heading = readHeading(),
      title = displayName ? (displayName + ' - ' + heading) : heading,
      citation = '"' + heading + '", database, JewishGen ('
        + document.location.href + ' : accessed ' + utils.getDateString()
        + '), entry for ' + displayName;
  if(cemetery.name || cemetery.location){
    citation += ', ' + [cemetery.name, cemetery.location].filter(Boolean).join(', ');
  }
  citation += '.';

  gedx.addSourceDescriptionToAll({
    about: document.location.href,
    titles: [{ value: title }],
    citations: [{ value: citation }],
    repository: { resource: '#agent' }
  });

  debug('data', gedx);
  emitter.emit('data', gedx);
}

function hasRecordContent(){
  var name = readPersonName();
  return !!(name.given || name.surname || name.fullText);
}

function isLoading(){
  var loading = document.getElementById('jowbr-loading'),
      content = document.getElementById('jowbr-content');
  if(loading && loading.style.display !== 'none'){
    return true;
  }
  if(content && content.style.display === 'none' && !clean(content.textContent)){
    return true;
  }
  return false;
}

function readHeading(){
  var heading = document.getElementById('jowbr-heading'),
      text = heading ? clean(heading.textContent) : '';
  if(!text || /^JOWBR$/i.test(text)){
    return DEFAULT_HEADING;
  }
  return text;
}

function readPersonName(){
  var heading = document.querySelector('.record-name-block h2'),
      strong, text, given, surname, comma;

  if(!heading){
    return { given: '', surname: '', fullText: '' };
  }

  strong = heading.querySelector('strong');
  text = clean(heading.textContent);
  if(strong){
    surname = clean(strong.textContent);
    comma = text.indexOf(',');
    given = comma !== -1 ? clean(text.substring(comma + 1)) : clean(text.replace(surname, ''));
    return {
      given: given,
      surname: surname,
      fullText: [given, surname].filter(Boolean).join(' ')
    };
  }

  return parseDisplayName(text);
}

/**
 * Parse "SURNAME, Given" or a plain name without a comma.
 */
function parseDisplayName(text){
  var comma, given, surname, parts;
  text = clean(text);
  if(!text){
    return { given: '', surname: '', fullText: '' };
  }

  comma = text.indexOf(',');
  if(comma !== -1){
    surname = clean(text.substring(0, comma));
    given = clean(text.substring(comma + 1));
    return {
      given: given,
      surname: surname,
      fullText: [given, surname].filter(Boolean).join(' ')
    };
  }

  parts = utils.splitName(text);
  given = clean(parts[0]);
  surname = clean(parts[1]);
  return {
    given: given,
    surname: surname,
    fullText: [given, surname].filter(Boolean).join(' ') || text
  };
}

function addPrimaryName(person, name){
  var parts = {};
  if(name.given){
    parts['http://gedcomx.org/Given'] = name.given;
  }
  if(name.surname){
    parts['http://gedcomx.org/Surname'] = name.surname;
  }
  if(name.given || name.surname){
    person.addNameFromParts(parts);
    person.getNames()[0].getNameForms()[0].setFullText(name.fullText);
  } else if(name.fullText){
    person.addSimpleName(name.fullText);
  }
}

function addAlternateNames(person, name, fields){
  var hebrew = firstField(fields, ['Hebrew Name']),
      maiden = firstField(fields, ['Maiden Name']),
      others = collectOtherSurnames(fields);

  if(hebrew){
    person.addName({
      type: 'http://gedcomx.org/AlsoKnownAs',
      nameForms: [{
        fullText: hebrew
      }]
    });
  }

  if(maiden){
    person.addName({
      type: 'http://gedcomx.org/BirthName',
      nameForms: [{
        fullText: [name.given, maiden].filter(Boolean).join(' '),
        parts: [
          name.given ? { type: 'http://gedcomx.org/Given', value: name.given } : null,
          { type: 'http://gedcomx.org/Surname', value: maiden }
        ].filter(Boolean)
      }]
    });
  }

  others.forEach(function(surname){
    if(!surname || surname === name.surname || surname === maiden || nameHasToken(name, surname)){
      return;
    }
    person.addName({
      type: 'http://gedcomx.org/AlsoKnownAs',
      nameForms: [{
        fullText: [name.given, surname].filter(Boolean).join(' '),
        parts: [
          name.given ? { type: 'http://gedcomx.org/Given', value: name.given } : null,
          { type: 'http://gedcomx.org/Surname', value: surname }
        ].filter(Boolean)
      }]
    });
  });
}

function collectOtherSurnames(fields){
  var values = [],
      field = firstField(fields, ['Other Surnames', 'Other Surname']);
  if(field){
    splitNameList(field).forEach(function(value){
      values.push(value);
    });
  }
  Array.prototype.forEach.call(document.querySelectorAll('.record-name-block .alt-names span'), function(node){
    splitNameList(clean(node.textContent)).forEach(function(value){
      values.push(value);
    });
  });
  return unique(values);
}

function splitNameList(value){
  return clean(value).split(/\s*[\/;,]\s*/).map(clean).filter(Boolean);
}

function readFactFields(){
  var fields = {};
  Array.prototype.forEach.call(document.querySelectorAll('.fact-group .fact-row'), function(row){
    var labelNode = row.querySelector('.fact-label'),
        valueNode = row.querySelector('.fact-value'),
        label = labelNode ? clean(labelNode.textContent).replace(/:$/, '') : '',
        value = valueNode ? clean(valueNode.textContent) : '';
    if(label && value && !fields[label.toLowerCase()]){
      fields[label.toLowerCase()] = value;
    }
  });
  return fields;
}

function firstField(fields, labels){
  for(var i = 0; i < labels.length; i++){
    var value = fields[labels[i].toLowerCase()];
    if(value){
      return value;
    }
  }
  return '';
}

function readCemetery(){
  var nameNode = document.querySelector('.cem-info .cem-name, .cem-name'),
      locationNode = document.querySelector('.cem-info .cem-location, .cem-location');
  return {
    name: nameNode ? clean(nameNode.textContent) : '',
    location: locationNode ? stripCemeteryId(clean(locationNode.textContent)) : ''
  };
}

function stripCemeteryId(value){
  return clean(String(value || '').replace(/\s*[·•]\s*Cemetery ID:.*$/i, ''));
}

function addBurial(person, fields, cemetery){
  var date = firstField(fields, ['Date of Burial', 'Burial Date']),
      place = [cemetery.name, cemetery.location].filter(Boolean).join(', '),
      plot = firstField(fields, ['Plot']);
  if(!date && !place){
    return;
  }
  var fact = GedcomX.Fact({ type: 'http://gedcomx.org/Burial' });
  if(date){
    fact.setDate({ original: date });
  }
  if(place){
    fact.setPlace({ original: place });
  }
  if(plot){
    fact.setValue(plot);
  }
  person.addFact(fact);
}

function addRelatives(gedx, person, fields){
  var father = firstField(fields, ['Father']),
      mother = firstField(fields, ['Mother']),
      spouse = firstField(fields, ['Spouse']);
  if(father){
    gedx.addRelativeFromName(person, father, 'Parent');
  }
  if(mother){
    gedx.addRelativeFromName(person, mother, 'Parent');
  }
  if(spouse){
    gedx.addRelativeFromName(person, spouse, 'Couple');
  }
}

function addGender(person, value){
  value = clean(value).toLowerCase();
  if(value === 'm' || value === 'male'){
    person.setGender({ type: MALE });
  } else if(value === 'f' || value === 'female'){
    person.setGender({ type: FEMALE });
  }
}

function addEvent(person, type, date, place){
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

function getRecordId(){
  var href = document.location.href || '',
      params = href.indexOf('?') === -1 ? {} : utils.getQueryParams(href),
      rec = params.rec,
      note, match;
  if(rec){
    try {
      return decodeURIComponent(rec);
    } catch(e) {
      return rec;
    }
  }
  note = document.querySelector('.record-id-note');
  match = note ? clean(note.textContent).match(/Record ID:\s*(\S+)/i) : null;
  return match ? match[1] : '';
}

function nameHasToken(name, token){
  var haystack = ' ' + clean(name.fullText).toLowerCase() + ' ',
      needle = ' ' + clean(token).toLowerCase() + ' ';
  return haystack.indexOf(needle) !== -1;
}

function unique(values){
  var seen = {},
      result = [];
  values.forEach(function(value){
    var key = value.toLowerCase();
    if(!seen[key]){
      seen[key] = true;
      result.push(value);
    }
  });
  return result;
}

function clean(value){
  return value ? String(value).replace(/\s+/g, ' ').trim() : '';
}
