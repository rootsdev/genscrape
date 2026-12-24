/**
 * @site Western Michigan Genealogical Society
 * @url http://data.wmgs.org/
 * @pages FileMaker record detail pages
 * @description WMGS FileMaker record detail pages. Search forms and index pages emit noData.
 */
var debug = require('debug')('genscrape:scrapers:wmgs'),
    utils = require('../lib/utils'),
    GedcomX = require('gedcomx-js');

// All data.wmgs.org pages. Record detail pages emit data; search forms, index
// pages, and other non-record pages emit noData.
var urls = [
  /^https?:\/\/data\.wmgs\.org(?:\/|$)/i
];

module.exports = function(register){
  register(urls, run);
};

function run(emitter){

  debug('run');

  if(!isRecordDetailPage()){
    return emitter.emit('noData');
  }

  var fields = getFields(),
      name = extractName(fields);

  if(!name.given && !name.surname && !name.fullText){
    return emitter.emit('noData');
  }

  var id = getRecordId(fields),
      gedx = new GedcomX(),
      person = GedcomX.Person({
        id: id,
        principal: true,
        identifiers: {
          'genscrape': 'genscrape://wmgs/' + getDatabase() + '/' + id
        }
      });

  addName(person, name);
  addGender(person, firstField(fields, ['Gender', 'Sex']));

  var lifeDates = parseLifeDates(firstField(fields, ['Dates', 'Life Dates'])),
      birthDate = firstField(fields, ['Birth Date', 'Born', 'Date of Birth']) || lifeDates.birth,
      deathDate = firstField(fields, ['Death Date', 'Died', 'Date of Death']) || lifeDates.death,
      birthPlace = firstField(fields, ['Birth Place', 'Birthplace', 'Place of Birth']),
      deathPlace = firstField(fields, ['Death Place', 'Deathplace', 'Place of Death']),
      cemetery = firstField(fields, ['Cemetery', 'Burial Place', 'Cemetery Name']);

  // RecordSeek's genscrapeToShareParams reads deathPlace from the Death fact,
  // so a cemetery value is stored there when no explicit death place exists.
  if(!deathPlace && cemetery){
    deathPlace = cemetery;
  }

  addEvent(person, 'http://gedcomx.org/Birth', birthDate, birthPlace);
  addEvent(person, 'http://gedcomx.org/Death', deathDate, deathPlace);

  if(cemetery){
    person.addFact({
      type: 'http://gedcomx.org/Burial',
      place: {original: cemetery}
    });
  }

  var notes = firstField(fields, ['Notes', 'Note', 'Remarks']);
  if(notes){
    person.addNote({
      text: notes
    });
  }

  gedx.addPerson(person);

  gedx.addAgent(GedcomX.Agent()
    .setId('agent')
    .addName({
      lang: 'en',
      value: 'Western Michigan Genealogical Society'
    })
    .setHomepage({
      resource: 'http://data.wmgs.org'
    }));

  var displayName = name.fullText || [name.given, name.surname].filter(Boolean).join(' '),
      title = displayName + ' - Western Michigan Genealogical Society';
  gedx.addSourceDescriptionToAll({
    about: document.location.href,
    titles: [
      {
        value: title
      }
    ],
    citations: [
      {
        value: 'Western Michigan Genealogical Society, "' + displayName + '" ('
          + document.location.href + ' : accessed ' + utils.getDateString() + ').'
      }
    ],
    repository: {
      resource: '#agent'
    }
  });

  emitter.emit('data', gedx);
}

function isRecordDetailPage(){
  var href = document.location.href || '',
      title = document.title || '';
  if(/record_detail\.htm/i.test(href) || /Individual Record Detail/i.test(title)){
    return true;
  }
  return false;
}

/**
 * Read FileMaker label/value rows from the detail table.
 */
function getFields(){
  var fields = {};
  Array.prototype.forEach.call(document.querySelectorAll('table.table tr'), function(row){
    var cells = row.querySelectorAll('td');
    if(cells.length < 2){
      return;
    }
    var label = clean(cells[0].textContent).replace(/:$/, ''),
        value = clean(cells[1].textContent);
    if(label){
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

function extractName(fields){
  var given = firstField(fields, ['Given Name', 'First Name', 'Given', 'Forename']),
      surname = firstField(fields, ['Surname', 'Last Name', 'Family Name']),
      full = firstField(fields, ['Marker', 'Name', 'Full Name', 'Deceased']),
      parsed;

  if(full){
    parsed = splitFullName(stripParentheticals(full), surname);
    if(!given && parsed.given){
      given = parsed.given;
    }
    if(!surname && parsed.surname){
      surname = parsed.surname;
    }
  }

  return {
    given: given,
    surname: surname,
    fullText: [given, surname].filter(Boolean).join(' ') || stripParentheticals(full)
  };
}

function stripParentheticals(value){
  return clean(String(value || '').replace(/\([^)]*\)/g, ' '));
}

/**
 * Split "First Last" or "Last, First". When an explicit surname is already
 * known, keep it and take the remainder as the given name.
 */
function splitFullName(full, explicitSurname){
  var given = '',
      surname = explicitSurname || '',
      comma, remainder, parts;

  full = clean(full);
  if(!full){
    return {given: '', surname: surname};
  }

  comma = full.indexOf(',');
  if(comma !== -1){
    if(!surname){
      surname = clean(full.substring(0, comma));
    }
    given = clean(full.substring(comma + 1));
    return {given: given, surname: surname};
  }

  if(surname){
    remainder = stripTrailingSurname(full, surname);
    given = remainder || full;
    if(given.toLowerCase() === surname.toLowerCase()){
      given = '';
    }
    return {given: given, surname: surname};
  }

  parts = full.split(/\s+/);
  if(parts.length === 1){
    return {given: parts[0], surname: ''};
  }
  return {
    given: parts.slice(0, -1).join(' '),
    surname: parts[parts.length - 1]
  };
}

function stripTrailingSurname(full, surname){
  var pattern = new RegExp('\\s+' + escapeRegExp(surname) + '$', 'i');
  if(pattern.test(full)){
    return clean(full.replace(pattern, ''));
  }
  return full;
}

function escapeRegExp(value){
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseLifeDates(value){
  var match;
  value = clean(value);
  if(!value){
    return {};
  }
  match = value.match(/^(.+?)\s*[-–—]\s*(.+)$/);
  if(match){
    return {
      birth: clean(match[1]),
      death: clean(match[2])
    };
  }
  return {birth: value};
}

function addName(person, name){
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

function addGender(person, value){
  value = clean(value).toLowerCase();
  if(value === 'm' || value === 'male'){
    person.setGender({type: 'http://gedcomx.org/Male'});
  } else if(value === 'f' || value === 'female'){
    person.setGender({type: 'http://gedcomx.org/Female'});
  }
}

function addEvent(person, type, date, place){
  if(date || place){
    var fact = GedcomX.Fact({type: type});
    if(date){
      fact.setDate({original: date});
    }
    if(place){
      fact.setPlace({original: place});
    }
    person.addFact(fact);
  }
}

function getRecordId(fields){
  var params = getParams(),
      recid = params['-recid'] || params['-Recid'];
  if(recid){
    return recid;
  }
  return firstField(fields, ['Serial', 'Record Number', 'ID']) || 'unknown';
}

function getDatabase(){
  var params = getParams(),
      pathMatch;
  if(params['-db']){
    return params['-db'];
  }
  pathMatch = (document.location.pathname || '').match(/^\/([^\/]+)/);
  return pathMatch ? pathMatch[1] : 'wmgs';
}

function getParams(){
  var href = document.location.href || '';
  if(href.indexOf('?') === -1){
    return {};
  }
  return utils.getQueryParams(href);
}

function clean(text){
  return text ? String(text).replace(/\s+/g, ' ').trim() : '';
}
