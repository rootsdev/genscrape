/**
 * @site Open Archives
 * @url https://www.openarchieven.nl/
 * @pages Record pages
 * @description Open Archives and OpenArchieven record pages.
 */
var debug = require('debug')('genscrape:scrapers:openarch'),
    utils = require('../lib/utils'),
    GedcomX = require('gedcomx-js'),
    schema = require('../lib/schema');

var urls = [
  // Legacy Open Archives URLs still used by the saved fixtures.
  /^https?:\/\/www\.openarch\.nl\/show/i,
  // Current record pages: /<archive>:<uuid> with optional language suffix.
  /^https?:\/\/www\.openarchieven\.nl\/[a-z0-9]+:[0-9a-f-]+/i
];

module.exports = function(register){
  register(urls, run);
};

function run(emitter){
  
  var $record = schema.queryItem(document, 'http://historical-data.org/HistoricalRecord'),
      $schemaPersons = Array.from(schema.queryItemAll(document, 'http://schema.org/Person'));

  debug('persons: ' + $schemaPersons.length);
  
  // Do we have a historical record and at least one person?
  if ($record && $schemaPersons.length) {
  
    var gedx = new GedcomX();
    var recordType = schema.queryPropContent($record, 'type');
    
    debug('recordType: ' + recordType);
    
    switch(recordType){
      
      // Marriage (2 persons, possible both with parents)
      case 'BS Huwelijk':
      case 'DTB Trouwen':
        processCoupleEvent(gedx, $record, $schemaPersons);
        break;
      
      // Baptism, Birth, Burial, Death (1 person, possible with parents)
      case 'DTB Dopen':
      case 'BS Geboorte':
      case 'DTB Begraven':
      case 'BS Overlijden':
      processPersonEvent(gedx, $record, $schemaPersons);
        break;
      
      // Just process the first person
      default:
        var primaryPerson = queryPerson(gedx, $schemaPersons[0]);
        primaryPerson.setPrincipal(true);
        gedx.addPerson(primaryPerson);
        break;
    }
    
    addAgentAndSource(gedx, schema.queryPropContent($record, 'name'));
    emitter.emit('data', gedx);
  } else {
    var currentGedx = processCurrentRecord();
    if(currentGedx){
      emitter.emit('data', currentGedx);
    } else {
      emitter.emit('noData');
    }
  }
}

/**
 * Attach the Open Archives agent and a source description.
 *
 * @param {GedcomX} gedx
 * @param {String} title
 */
function addAgentAndSource(gedx, title){
  gedx.addAgent(GedcomX.Agent()
    .setId('agent')
    .addName({
      lang: 'en',
      value: 'Open Archives'
    })
    .setHomepage({
      resource: 'https://www.openarch.nl'
    }));

  gedx.addSourceDescriptionToAll({
    about: document.location.href,
    titles: [
      {
        value: title
      }
    ],
    citations: [
      {
        value: title + ' (' + window.document.location.href
          + ' : accessed ' + utils.getDateString() + ')'
      }
    ],
    repository: {
      resource: '#agent'
    }
  });
}

/**
 * Process a marriage record.
 * 
 * @param {GedcomX} gedx
 * @param {Element} $record The itemtype="http://historical-data.org/HistoricalRecord" element
 * @param {Element[]} $schemaPersona Array of itemtype="http://schema.org/Person"
 */
function processCoupleEvent(gedx, $record, $schemaPersons){
  
  // Persons are listed in the DOM in order that the vars are declared below.
  // We account for the possibility that the parents of either the groom or
  // the groom may be missing.
  
  var groomsFather, groomsMother, groom, bride, bridesFather, bridesMother;
  
  if($schemaPersons[0].getAttribute('itemprop') === 'parent'){
    groomsFather = queryPerson(gedx, $schemaPersons.shift());
  }
  if($schemaPersons[0].getAttribute('itemprop') === 'parent'){
    groomsMother = queryPerson(gedx, $schemaPersons.shift());
  }
  groom = queryPerson(gedx, $schemaPersons.shift());
  bride = queryPerson(gedx, $schemaPersons.shift());
  if($schemaPersons[0].getAttribute('itemprop') === 'parent'){
    bridesFather = queryPerson(gedx, $schemaPersons.shift());
  }
  if($schemaPersons[0].getAttribute('itemprop') === 'parent'){
    bridesMother = queryPerson(gedx, $schemaPersons.shift());
  }
  
  gedx.addPerson(groom);
  
  if(groomsFather){
    gedx.addPerson(groomsFather);
    gedx.addRelationship({
      type: 'http://gedcomx.org/ParentChild',
      person1: groomsFather,
      person2: groom
    });
  }
  
  if(groomsMother){
    gedx.addPerson(groomsMother);
    gedx.addRelationship({
      type: 'http://gedcomx.org/ParentChild',
      person1: groomsMother,
      person2: groom
    });
  }
  
  gedx.addPerson(bride);
  var couple = GedcomX.Relationship({
    type: 'http://gedcomx.org/Couple',
    person1: groom,
    person2: bride
  });
  var marriageDate = schema.queryPropContent($record, 'date');
  if(marriageDate){
    couple.addFact({
      type: 'http://gedcomx.org/Marriage',
      date: {
        original: marriageDate,
      }
    });
  }
  gedx.addRelationship(couple);
  
  if(bridesFather){
    gedx.addPerson(bridesFather);
    gedx.addRelationship({
      type: 'http://gedcomx.org/ParentChild',
      person1: bridesFather,
      person2: groom
    });
  }
  
  if(bridesMother){
    gedx.addPerson(bridesMother);
    gedx.addRelationship({
      type: 'http://gedcomx.org/ParentChild',
      person1: bridesMother,
      person2: groom
    });
  }
}

/**
 * Process a baptism record.
 * 
 * @param {GedcomX} gedx
 * @param {Element} $record The itemtype="http://historical-data.org/HistoricalRecord" element
 * @param {Element[]} $schemaPersona Array of itemtype="http://schema.org/Person"
 */
function processPersonEvent(gedx, $record, $schemaPersons){
  
  var father, mother, child;
  
  if($schemaPersons[0].getAttribute('itemprop') === 'parent'){
    father = queryPerson(gedx, $schemaPersons.shift());
  }
  if($schemaPersons[0].getAttribute('itemprop') === 'parent'){
    mother = queryPerson(gedx, $schemaPersons.shift());
  }
  child = queryPerson(gedx, $schemaPersons.shift());
  
  child.setPrincipal(true);
  gedx.addPerson(child);
  
  if(father){
    gedx.addPerson(father);
    gedx.addRelationship({
      type: 'http://gedcomx.org/ParentChild',
      person1: father,
      person2: child
    });
  }
  
  if(mother){
    gedx.addPerson(mother);
    gedx.addRelationship({
      type: 'http://gedcomx.org/ParentChild',
      person1: mother,
      person2: child
    });
  }
  
}

/**
 * Get the GedcomX.Person data for schema.org Person
 * 
 * @param {GedcomX} gedx
 * @param {Element} $element DOM Element representing a schema.org Person
 * @return {GedcomX.Person}
 */
function queryPerson(gedx, $element){
  
  var person = GedcomX.Person({
    id: getRecordId(gedx, document.location.href)
  });
  person.setIdentifiers({
    'genscrape': getRecordIdentifier(person.getId())
  });
  
  var givenName = schema.queryPropContent($element, 'givenName'),
      familyName = schema.queryPropContent($element, 'familyName');
  
  if(givenName || familyName){
    person.addNameFromParts({
      'http://gedcomx.org/Given': givenName,
      'http://gedcomx.org/Surname': familyName
    });
  } else {
    person.addSimpleName(schema.queryPropContent($element, 'name'));
  }
  
  var gender = schema.queryPropContent($element, 'gender');
  switch(gender){
    case 'male':
      person.setGender({
        type: 'http://gedcomx.org/Male'
      });
      break;
    case 'female':
      person.setGender({
        type: 'http://gedcomx.org/Female'
      });
      break;
  }
  
  person.addFact(queryEvent($element, 'birth', 'http://gedcomx.org/Birth'));
  person.addFact(queryEvent($element, 'death', 'http://gedcomx.org/Death'));
  
  return person;
}

/**
 * Get the specified event data, if it exists
 * 
 * @param {Element} $element DOM Element to search inside of
 * @param {String} event Event name
 * @param {String} type GedcomX fact type
 * @return {GedcomX.Fact}
 */
function queryEvent($element, event, type){
  var birthPlace = schema.queryPropContent($element, event + 'Place');
  var birthDate = schema.queryPropContent($element, event + 'Date');
  
  if(birthPlace || birthDate){
    var birth = GedcomX.Fact({
      type: type
    });
    
    if(birthPlace){
      birth.setPlace({
        original: birthPlace
      });
    }
    if(birthDate){
      birth.setDate({
        original: birthDate
      });
    }
    
    return birth;
  }
}

/**
 * Get the record ID. On the site, records have IDs but persons don't so we
 * have to generate person specific IDs. We've chosen to do it incrementally
 * and if the code doesn't change too much then it will be deterministic.
 * 
 * This should only be called once per person.
 * 
 * @param {GedcomX} gedx
 * @param {String} url
 * @return {String}
 */
function getRecordId(gedx, url) {
  var recordKey = getRecordKey(url);
  return recordKey + ':' + gedx.generateId();
}

/**
 * Archive code and record identifier from either a legacy query URL or a
 * current /archive:uuid path.
 *
 * @param {String} url
 * @return {String}
 */
function getRecordKey(url) {
  var pathMatch = (url || '').match(/\/([a-z0-9]+):([0-9a-f-]+)/i);
  if(pathMatch){
    return pathMatch[1] + ':' + pathMatch[2];
  }
  var params = utils.getQueryParams(url);
  return params.archive + ':' + params.identifier;
}

/**
 * Get an identifier for the record.
 * 
 * @param {String} id
 * @return {String}
 */
function getRecordIdentifier(id) {
  return 'genscrape://openarch/' + id;
}

var ROLE_HEADINGS = {
  father: 'father',
  vader: 'father',
  'father of groom': 'groomFather',
  'father of the groom': 'groomFather',
  'vader van de bruidegom': 'groomFather',
  'vader bruidegom': 'groomFather',
  'mother of groom': 'groomMother',
  'mother of the groom': 'groomMother',
  'moeder van de bruidegom': 'groomMother',
  'moeder bruidegom': 'groomMother',
  'father of bride': 'brideFather',
  'father of the bride': 'brideFather',
  'vader van de bruid': 'brideFather',
  'vader bruid': 'brideFather',
  'mother of bride': 'brideMother',
  'mother of the bride': 'brideMother',
  'moeder van de bruid': 'brideMother',
  'moeder bruid': 'brideMother',
  mother: 'mother',
  moeder: 'mother',
  child: 'child',
  kind: 'child',
  groom: 'groom',
  bruidegom: 'groom',
  bride: 'bride',
  bruid: 'bride',
  deceased: 'primary',
  overledene: 'primary',
  'registered person': 'primary'
};

/**
 * Parse the current openarchieven.nl record layout, which no longer uses
 * historical-data.org microdata.
 *
 * @returns {GedcomX|undefined}
 */
function processCurrentRecord(){
  var roles = collectRolePersons();
  if(!roles.child && !roles.groom && !roles.bride && !roles.primary){
    return;
  }

  var gedx = new GedcomX(),
      picoNames = getPicoNameMap(),
      eventInfo = getCurrentEventInfo();

  if(roles.groom || roles.bride){
    processCurrentCouple(gedx, roles, picoNames, eventInfo);
  } else {
    processCurrentPersonEvent(gedx, roles, picoNames);
  }

  addAgentAndSource(gedx, getCurrentTitle());
  return gedx;
}

function processCurrentCouple(gedx, roles, picoNames, eventInfo){
  var groom = roles.groom ? personFromRole(gedx, roles.groom, picoNames, 'http://gedcomx.org/Male') : null,
      bride = roles.bride ? personFromRole(gedx, roles.bride, picoNames, 'http://gedcomx.org/Female') : null,
      groomFather = roles.groomFather ? personFromRole(gedx, roles.groomFather, picoNames, 'http://gedcomx.org/Male') : null,
      groomMother = roles.groomMother ? personFromRole(gedx, roles.groomMother, picoNames, 'http://gedcomx.org/Female') : null,
      brideFather = roles.brideFather ? personFromRole(gedx, roles.brideFather, picoNames, 'http://gedcomx.org/Male') : null,
      brideMother = roles.brideMother ? personFromRole(gedx, roles.brideMother, picoNames, 'http://gedcomx.org/Female') : null;

  if(groom){
    gedx.addPerson(groom);
  }
  if(groomFather){
    gedx.addPerson(groomFather);
    if(groom){
      gedx.addRelationship({
        type: 'http://gedcomx.org/ParentChild',
        person1: groomFather,
        person2: groom
      });
    }
  }
  if(groomMother){
    gedx.addPerson(groomMother);
    if(groom){
      gedx.addRelationship({
        type: 'http://gedcomx.org/ParentChild',
        person1: groomMother,
        person2: groom
      });
    }
  }
  if(bride){
    gedx.addPerson(bride);
  }
  if(groom && bride){
    var couple = GedcomX.Relationship({
      type: 'http://gedcomx.org/Couple',
      person1: groom,
      person2: bride
    });
    if(eventInfo.date || eventInfo.place){
      var marriage = GedcomX.Fact({
        type: 'http://gedcomx.org/Marriage'
      });
      if(eventInfo.date){
        marriage.setDate({ original: eventInfo.date });
      }
      if(eventInfo.place){
        marriage.setPlace({ original: eventInfo.place });
      }
      couple.addFact(marriage);
    }
    gedx.addRelationship(couple);
  }

  if(brideFather){
    gedx.addPerson(brideFather);
    if(bride){
      gedx.addRelationship({
        type: 'http://gedcomx.org/ParentChild',
        person1: brideFather,
        person2: bride
      });
    }
  }
  if(brideMother){
    gedx.addPerson(brideMother);
    if(bride){
      gedx.addRelationship({
        type: 'http://gedcomx.org/ParentChild',
        person1: brideMother,
        person2: bride
      });
    }
  }
}

function processCurrentPersonEvent(gedx, roles, picoNames){
  var childRole = roles.child || roles.primary,
      child = childRole ? personFromRole(gedx, childRole, picoNames) : null,
      father = roles.father ? personFromRole(gedx, roles.father, picoNames, 'http://gedcomx.org/Male') : null,
      mother = roles.mother ? personFromRole(gedx, roles.mother, picoNames, 'http://gedcomx.org/Female') : null;

  if(!child){
    return;
  }

  child.setPrincipal(true);
  gedx.addPerson(child);

  if(father){
    gedx.addPerson(father);
    gedx.addRelationship({
      type: 'http://gedcomx.org/ParentChild',
      person1: father,
      person2: child
    });
  }
  if(mother){
    gedx.addPerson(mother);
    gedx.addRelationship({
      type: 'http://gedcomx.org/ParentChild',
      person1: mother,
      person2: child
    });
  }
}

function personFromRole(gedx, roleInfo, picoNames, genderType){
  var person = GedcomX.Person({
    id: getRecordId(gedx, document.location.href)
  });
  person.setIdentifiers({
    'genscrape': getRecordIdentifier(person.getId())
  });

  var pico = picoNames[roleInfo.name];
  if(pico && (pico.given || pico.family)){
    person.addNameFromParts({
      'http://gedcomx.org/Given': pico.given,
      'http://gedcomx.org/Surname': pico.family
    });
  } else {
    person.addSimpleName(roleInfo.name);
  }

  if(genderType){
    person.setGender({ type: genderType });
  }

  if(roleInfo.birthDate || roleInfo.birthPlace){
    var birth = GedcomX.Fact({
      type: 'http://gedcomx.org/Birth'
    });
    if(roleInfo.birthPlace){
      birth.setPlace({ original: roleInfo.birthPlace });
    }
    if(roleInfo.birthDate){
      birth.setDate({ original: roleInfo.birthDate });
    }
    person.addFact(birth);
  }

  return person;
}

function collectRolePersons(){
  var roles = {},
      headings = document.querySelectorAll('h4');

  Array.prototype.forEach.call(headings, function(heading){
    var role = ROLE_HEADINGS[heading.textContent.replace(/\s+/g, ' ').trim().toLowerCase()];
    if(!role || roles[role]){
      return;
    }
    var container = heading.nextElementSibling;
    if(!container){
      return;
    }
    var person = readPersonFromContainer(container);
    if(person){
      roles[role] = person;
    }
  });

  return roles;
}

function readPersonFromContainer(container){
  var named = container.querySelector('[data-name]'),
      link = container.querySelector('a'),
      name = named && named.getAttribute('data-name'),
      text = (container.textContent || '').replace(/\s+/g, ' ').trim();

  if(!name && link){
    name = link.textContent.trim();
  }
  if(!name){
    return;
  }

  var birth = parseBirthDetails(text);
  return {
    name: name,
    birthDate: birth.date,
    birthPlace: birth.place
  };
}

function parseBirthDetails(text){
  var match = text.match(/born on ([^,]+(?:,\s*\d{4})?) in ([^,]+)/i) ||
      text.match(/geboren(?: op)? ([^,]+(?:,\s*\d{4})?) (?:te|in) ([^,]+)/i);
  if(!match){
    return {};
  }
  return {
    date: match[1].trim(),
    place: match[2].replace(/\s*,?\s*\d+\s+years old.*$/i, '').trim()
  };
}

function getPicoNameMap(){
  var map = {},
      script = document.getElementById('pico'),
      data, graph, i, item, full, given, family;

  if(!script){
    return map;
  }

  try {
    data = JSON.parse(script.textContent);
  } catch(e) {
    return map;
  }

  graph = data && data['@graph'] ? data['@graph'] : [];
  for(i = 0; i < graph.length; i++){
    item = graph[i];
    if(item['@type'] !== 'PersonObservation'){
      continue;
    }
    full = picoValue(item.name);
    given = picoValue(item.givenName);
    family = picoValue(item.familyName);
    if(full){
      map[full] = { given: given, family: family };
    }
  }
  return map;
}

function picoValue(value){
  if(!value){
    return '';
  }
  if(typeof value === 'string'){
    return value;
  }
  return value['@value'] || '';
}

function getCurrentEventInfo(){
  var info = { date: '', place: '' },
      script = document.getElementById('pico'),
      data, graph, i, item, meta, title, bvDate, bvPlace;

  if(script){
    try {
      data = JSON.parse(script.textContent);
      graph = data && data['@graph'] ? data['@graph'] : [];
      for(i = 0; i < graph.length; i++){
        item = graph[i];
        if(item['@type'] === 'LifeEvent'){
          info.date = picoValue(item.eventDate);
          info.place = picoValue(item.eventPlace);
          break;
        }
      }
    } catch(e) {}
  }

  bvDate = readInlineVar('bv_sourcedate') || readInlineVar('bv_eventdate');
  bvPlace = readInlineVar('bv_eventplace');
  if(!info.date && bvDate){
    info.date = bvDate;
  }
  if(!info.place && bvPlace){
    info.place = bvPlace;
  }

  meta = document.querySelector('meta[name="description"]');
  if(meta && (!info.date || !info.place)){
    var parts = (meta.getAttribute('content') || '').split(',');
    if(!info.date && parts[1]){
      info.date = parts[1].trim();
    }
    if(!info.place && parts[2]){
      info.place = parts[2].trim();
    }
  }

  title = document.title || '';
  if(!info.date){
    var titleDate = title.match(/\bon ([A-Z][a-z]+ \d{1,2}, \d{4})\b/);
    if(titleDate){
      info.date = titleDate[1];
    }
  }

  return info;
}

function readInlineVar(name){
  var scripts = document.querySelectorAll('script'),
      i, match, re = new RegExp('(?:var\\s+)?' + name + '\\s*=\\s*"([^"]*)"');
  for(i = 0; i < scripts.length; i++){
    match = (scripts[i].textContent || '').match(re);
    if(match){
      return match[1];
    }
  }
  return '';
}

function getCurrentTitle(){
  var title = (document.title || '').replace(/\s*»\s*Open Archives\s*$/, '').trim();
  if(title){
    return title;
  }
  var heading = document.querySelector('h1');
  return heading ? heading.textContent.replace(/\s+/g, ' ').trim() : document.location.href;
}