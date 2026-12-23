/**
 * Shared parser for Dutch Memorix/Deeds record pages used by AlleFriezen
 * and AlleGroningers. Both sites render the same Picturae genealogy DOM
 * (`#pic-genealogy`, `.registration-info-list`, `person-data`, `.record-scource`).
 */

var utils = require('./utils'),
    GedcomX = require('gedcomx-js');

var MALE = 'http://gedcomx.org/Male',
    FEMALE = 'http://gedcomx.org/Female';

var ROLE_MAP = [
  { regex: /^(zoon|dochter|kind|son|daughter|child)$/i, role: 'principal-birth', genderFromRole: true },
  { regex: /^(overledene|deceased)$/i, role: 'principal-death' },
  { regex: /^(bruidegom|groom)$/i, role: 'groom', gender: MALE },
  { regex: /^(bruid|bride)$/i, role: 'bride', gender: FEMALE },
  { regex: /^(vader van de bruidegom|father of the groom)$/i, role: 'groom-father', gender: MALE },
  { regex: /^(moeder van de bruidegom|mother of the groom)$/i, role: 'groom-mother', gender: FEMALE },
  { regex: /^(vader van de bruid|father of the bride)$/i, role: 'bride-father', gender: MALE },
  { regex: /^(moeder van de bruid|mother of the bride)$/i, role: 'bride-mother', gender: FEMALE },
  { regex: /^(vader|father)$/i, role: 'father', gender: MALE },
  { regex: /^(moeder|mother)$/i, role: 'mother', gender: FEMALE }
];

function scrape(emitter, options){
  var record = readRecord();
  if(!record || !record.people.length){
    return emitter.emit('noData');
  }

  var gedx = new GedcomX(),
      peopleByRole = {},
      id = getRecordId(),
      principal;

  record.people.forEach(function(info){
    var person = createPerson(info, id);
    if(person){
      peopleByRole[info.role] = person;
      gedx.addPerson(person);
    }
  });

  principal = pickPrincipal(peopleByRole, record.eventType);
  if(!principal){
    return emitter.emit('noData');
  }
  principal.setPrincipal(true);
  principal.setIdentifiers({
    genscrape: 'genscrape://' + options.siteId + '/' + id
  });

  addEventFacts(principal, peopleByRole, record);
  addRelationships(gedx, peopleByRole, record);

  gedx.addAgent(GedcomX.Agent()
    .setId('agent')
    .addName({
      lang: 'nl',
      value: options.siteName
    })
    .setHomepage({
      resource: options.homepage
    }));

  var title = record.title || document.title,
      citationBits = [title, record.registrationType, record.date, record.place, record.source]
        .filter(Boolean);
  gedx.addSourceDescriptionToAll({
    about: document.location.href,
    titles: [{ value: title }],
    citations: [{
      value: citationBits.join(', ') + ', ' + options.siteName + ' (' + document.location.href
        + ' : accessed ' + utils.getDateString() + ').'
    }],
    repository: { resource: '#agent' }
  });

  emitter.emit('data', gedx);
}

function readRecord(){
  var $root = document.querySelector('#pic-genealogy, #picturae-genealogy-container, .tablerecord');
  if(!$root && !document.querySelector('.registration-info-list, person-data, .person')){
    return null;
  }

  var fields = readRegistrationFields(),
      people = readPeople(),
      heading = text(document.querySelector('.tablerecord h1, #pic-genealogy h1, h1')),
      eventType = detectEventType(fields.registrationType || heading);

  return {
    title: heading,
    registrationType: fields.registrationType,
    date: fields.date,
    place: fields.place,
    remarks: fields.remarks,
    source: readSourceCitation(),
    eventType: eventType,
    people: people
  };
}

function readRegistrationFields(){
  var fields = {},
      items = document.querySelectorAll('.registration-info-list li');

  Array.from(items).forEach(function(li){
    var label = text(li.querySelector('strong')).replace(/:$/, '').toLowerCase(),
        value = clean(li.textContent.replace(text(li.querySelector('strong')), ''));
    if(/soort registratie|type of registration|registration type/.test(label)){
      fields.registrationType = value;
    } else if(/akte.?datum|datum|date/.test(label)){
      fields.date = value;
    } else if(/plaats|place/.test(label)){
      fields.place = value;
    }
  });

  var remarks = text(document.querySelector('.pic-diversen .pic-newlines, .pic-diversen'));
  if(remarks){
    fields.remarks = remarks.replace(/^Bijzonderheden:\s*/i, '').replace(/^Remarks:\s*/i, '');
  }
  return fields;
}

function readPeople(){
  var people = [],
      blocks = document.querySelectorAll('person-data');

  Array.from(blocks).forEach(function(block){
    var li = closest(block, 'li'),
        roleLabel = text(li && li.querySelector('h2')),
        mapped = mapRole(roleLabel),
        name = text(block.querySelector('a.person, .person')),
        details = text(block),
        gender = mapped && mapped.gender;

    if(!name){
      return;
    }

    name = name.replace(/\s*\([^)]*\)\s*$/, '').trim();
    if(!gender && li){
      if(li.classList.contains('male') || (li.querySelector('.pic-icon-male-1, .pic-icon-boy'))){
        gender = MALE;
      } else if(li.classList.contains('female') || (li.querySelector('.pic-icon-female-1, .pic-icon-girl'))){
        gender = FEMALE;
      }
    }
    if(mapped && mapped.genderFromRole){
      if(/^(zoon|son)$/i.test(roleLabel)){
        gender = MALE;
      } else if(/^(dochter|daughter)$/i.test(roleLabel)){
        gender = FEMALE;
      }
    }

    people.push({
      role: mapped ? mapped.role : 'other',
      roleLabel: roleLabel,
      name: name,
      gender: gender,
      occupation: extractOccupation(block),
      birthDate: extractLabeled(details, /geboren(?:\s+op)?\s+(\d{1,2}-\d{1,2}-\d{4}|\d{4})/i)
        || extractLabeled(details, /born(?:\s+on)?\s+([A-Za-z0-9 ,.-]+?)(?:\s+te|\s+in|$)/i),
      birthPlace: extractLabeled(details, /(?:geboren|born).*?\b(?:te|in)\s+([A-Za-zÀ-ÿ' .-]+)/i),
      deathDate: extractLabeled(details, /overleden(?:\s+op)?\s+(\d{1,2}-\d{1,2}-\d{4}|\d{4})/i),
      deathPlace: extractLabeled(details, /overleden.*?\b(?:te|in)\s+([A-Za-zÀ-ÿ' .-]+)/i)
    });
  });

  return people;
}

function extractOccupation(block){
  var spans = block.querySelectorAll('a.person span, .person span');
  for(var i = 0; i < spans.length; i++){
    var value = text(spans[i]).replace(/^\(|\)$/g, '');
    if(value && !/zoeken|permalink/i.test(value)){
      return value;
    }
  }
  var match = /\(([^)]+)\)/.exec(text(block.querySelector('a.person, .person')));
  return match ? match[1] : '';
}

function extractLabeled(details, regex){
  var match = regex.exec(details || '');
  return match ? clean(match[1]) : '';
}

function mapRole(label){
  label = clean(label);
  for(var i = 0; i < ROLE_MAP.length; i++){
    if(ROLE_MAP[i].regex.test(label)){
      return ROLE_MAP[i];
    }
  }
}

function createPerson(info, recordId){
  if(!info.name){
    return;
  }
  var person = GedcomX.Person().addSimpleName(info.name);
  if(info.gender){
    person.setGender({ type: info.gender });
  }
  if(info.occupation){
    person.addFact({
      type: 'http://gedcomx.org/Occupation',
      value: info.occupation
    });
  }
  if(info.birthDate || info.birthPlace){
    addFact(person, 'http://gedcomx.org/Birth', info.birthDate, info.birthPlace);
  }
  person.setId(recordId + ':' + info.role);
  return person;
}

function pickPrincipal(peopleByRole, eventType){
  if(eventType === 'Birth' && peopleByRole['principal-birth']){
    return peopleByRole['principal-birth'];
  }
  if(eventType === 'Death' && peopleByRole['principal-death']){
    return peopleByRole['principal-death'];
  }
  if(peopleByRole.groom){
    return peopleByRole.groom;
  }
  if(peopleByRole.bride){
    return peopleByRole.bride;
  }
  return peopleByRole['principal-birth'] || peopleByRole['principal-death']
    || peopleByRole.father || peopleByRole.mother;
}

function addEventFacts(principal, peopleByRole, record){
  if(record.eventType === 'Birth'){
    addFact(principal, 'http://gedcomx.org/Birth',
      principalBirthDate(peopleByRole['principal-birth'], record),
      record.place);
  } else if(record.eventType === 'Death'){
    addFact(principal, 'http://gedcomx.org/Death', record.date, record.place);
  } else if(record.eventType === 'Marriage'){
    // Marriage is attached to the couple relationship.
  } else if(record.date || record.place){
    addFact(principal, 'http://gedcomx.org/Birth', record.date, record.place);
  }

  var bride = peopleByRole.bride;
  if(bride && record.eventType === 'Marriage'){
    if(!bride.getFacts() || !bride.getFacts().length){
      // Birth place already added in createPerson when present.
    }
  }
}

function principalBirthDate(person, record){
  if(person && person.getFacts()){
    var birth = person.getFacts().filter(function(f){
      return f.getType() === 'http://gedcomx.org/Birth';
    })[0];
    if(birth && birth.getDate()){
      return birth.getDate().getOriginal();
    }
  }
  return record.date;
}

function addRelationships(gedx, peopleByRole, record){
  var child = peopleByRole['principal-birth'] || peopleByRole['principal-death'] || peopleByRole.groom,
      father = peopleByRole.father || peopleByRole['groom-father'],
      mother = peopleByRole.mother || peopleByRole['groom-mother'];

  addParent(gedx, father, child);
  addParent(gedx, mother, child);

  if(peopleByRole.bride){
    addParent(gedx, peopleByRole['bride-father'], peopleByRole.bride);
    addParent(gedx, peopleByRole['bride-mother'], peopleByRole.bride);
  }

  if(peopleByRole.groom && peopleByRole.bride){
    var couple = GedcomX.Relationship({
      type: 'http://gedcomx.org/Couple',
      person1: peopleByRole.groom,
      person2: peopleByRole.bride
    });
    if(record.eventType === 'Marriage' && (record.date || record.place)){
      var marriage = GedcomX.Fact({ type: 'http://gedcomx.org/Marriage' });
      if(record.date){
        marriage.setDate({ original: record.date });
      }
      if(record.place){
        marriage.setPlace({ original: record.place });
      }
      couple.addFact(marriage);
    }
    gedx.addRelationship(couple);
  }
}

function addParent(gedx, parent, child){
  if(parent && child){
    gedx.addRelationship({
      type: 'http://gedcomx.org/ParentChild',
      person1: parent,
      person2: child
    });
  }
}

function addFact(person, type, date, place){
  if(!person || (!date && !place)){
    return;
  }
  var existing = (person.getFacts() || []).filter(function(f){ return f.getType() === type; })[0],
      fact = existing || GedcomX.Fact({ type: type });
  if(date && !fact.getDate()){
    fact.setDate({ original: date });
  }
  if(place && !fact.getPlace()){
    fact.setPlace({ original: place });
  }
  if(!existing){
    person.addFact(fact);
  }
}

function detectEventType(value){
  value = (value || '').toLowerCase();
  if(/huwelijk|marriage|trouw/.test(value)){
    return 'Marriage';
  }
  if(/overlijden|death|overlijdens/.test(value)){
    return 'Death';
  }
  if(/geboorte|birth/.test(value)){
    return 'Birth';
  }
  if(/doop|bapt/.test(value)){
    return 'Baptism';
  }
  return '';
}

function readSourceCitation(){
  var aside = document.querySelector('.record-scource, .record-source, aside');
  if(!aside){
    return '';
  }
  return clean(aside.textContent.replace(/Bronvermelding|Source citation/ig, ''));
}

function getRecordId(){
  var match = /\/deeds\/([0-9a-f-]+)/i.exec(document.location.pathname || document.location.href);
  return match ? match[1] : 'unknown';
}

function closest(node, selector){
  while(node){
    if(node.matches && node.matches(selector)){
      return node;
    }
    node = node.parentNode;
  }
}

function text(node){
  return node ? clean(node.textContent) : '';
}

function clean(value){
  return value ? String(value).replace(/\s+/g, ' ').trim() : '';
}

module.exports = {
  scrape: scrape,
  readRecord: readRecord
};
