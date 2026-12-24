/**
 * @site FamilyTreeNow
 * @url https://www.familytreenow.com/
 * @pages Census and vital record details
 * @description FamilyTreeNow record detail views. Search result lists emit noData.
 */
var debug = require('debug')('genscrape:scrapers:familytreenow'),
    utils = require('../lib/utils'),
    GedcomX = require('gedcomx-js');

// FamilyTreeNow record detail views. Search result lists without a selected
// record emit noData.
var urls = [
  /^https?:\/\/(?:www\.)?familytreenow\.com\/search\/[^/]+\/results\b/i,
  /^https?:\/\/(?:www\.)?familytreenow\.com\/records\/.+/i
];

var MALE = 'http://gedcomx.org/Male',
    FEMALE = 'http://gedcomx.org/Female';

module.exports = function(register){
  register(urls, run);
};

function run(emitter){
  debug('run');

  var fields = readDetailFields(),
      name = fields['Full Name'] || fields['Name'],
      params = utils.getQueryParams(document.location.href),
      isDetail = !!document.querySelector('.detail-label') || !!params.rid;

  if(!isDetail || !name){
    return emitter.emit('noData');
  }

  var id = getRecordId(),
      gedx = new GedcomX(),
      person = GedcomX.Person({
        principal: true,
        id: id,
        identifiers: {
          genscrape: 'genscrape://familytreenow/' + id
        }
      }).addSimpleName(name);

  addGender(person, fields['Gender'] || fields['Sex']);
  addFact(person, 'http://gedcomx.org/Birth', fields['Birth Date'] || fields['Birth Year'] || fields['DOB'], fields['Birth Place']);

  var censusYear = getCensusYear(),
      residence = residencePlace(fields);
  if(censusYear || residence){
    addFact(person, 'http://gedcomx.org/Census', censusYear, residence);
  } else if(residence){
    addFact(person, 'http://gedcomx.org/Residence', fields['Residence Date'], residence);
  }

  if(fields['Marital Status']){
    person.addFact({
      type: 'http://gedcomx.org/MaritalStatus',
      value: fields['Marital Status']
    });
  }

  gedx.addPerson(person);
  addHousehold(gedx, person);

  gedx.addAgent(GedcomX.Agent()
    .setId('agent')
    .addName({
      lang: 'en',
      value: 'FamilyTreeNow'
    })
    .setHomepage({
      resource: 'https://www.familytreenow.com'
    }));

  var title = document.title || name,
      sourceCitation = clean(text(document.querySelector('.source-citation'))),
      citation = (sourceCitation || title) + ' FamilyTreeNow (' + document.location.href
        + ' : accessed ' + utils.getDateString() + ').';
  gedx.addSourceDescriptionToAll({
    about: document.location.href,
    titles: [{ value: title }],
    citations: [{ value: citation }],
    repository: { resource: '#agent' }
  });

  emitter.emit('data', gedx);
}

function readDetailFields(){
  var fields = {};
  Array.from(document.querySelectorAll('table tr')).forEach(function(row){
    var labelNode = row.querySelector('.detail-label, td:first-child'),
        valueNode = row.querySelector('td:last-child');
    if(!labelNode || !valueNode || labelNode === valueNode){
      return;
    }
    var label = clean(labelNode.textContent).replace(/:$/, ''),
        value = clean(valueNode.textContent);
    if(label && value && !fields[label]){
      fields[label] = value;
    }
  });
  return fields;
}

function addHousehold(gedx, person){
  var heading = Array.from(document.querySelectorAll('h2, h3, .panel-heading')).filter(function(node){
    return /household|relatives|family members/i.test(node.textContent);
  })[0];
  if(!heading){
    return;
  }
  var table = heading.parentNode && heading.parentNode.querySelector('table');
  if(!table){
    return;
  }
  Array.from(table.querySelectorAll('tr')).forEach(function(row){
    var cells = row.querySelectorAll('td');
    if(!cells.length){
      return;
    }
    var name = clean(cells[0].textContent),
        role = cells[1] ? clean(cells[1].textContent).toLowerCase() : '';
    if(!name || name === person.getNames()[0].getNameForms()[0].getFullText()){
      return;
    }
    if(/wife|husband|spouse/.test(role)){
      gedx.addRelativeFromName(person, name, 'Couple');
    } else if(/son|daughter|child/.test(role)){
      gedx.addRelativeFromName(person, name, 'Child');
    } else if(/father|mother|parent/.test(role)){
      gedx.addRelativeFromName(person, name, 'Parent');
    } else {
      gedx.addPerson(GedcomX.Person().addSimpleName(name));
    }
  });
}

function addGender(person, value){
  value = clean(value).toLowerCase();
  if(value === 'male' || value === 'm'){
    person.setGender({ type: MALE });
  } else if(value === 'female' || value === 'f'){
    person.setGender({ type: FEMALE });
  }
}

function residencePlace(fields){
  return [fields['City'], fields['County'] && (fields['County'] + ' County'), fields['State']]
    .filter(Boolean).join(', ');
}

function getCensusYear(){
  var match = /\b(1[7-9]\d{2}|20\d{2})\s+United States Census\b/i.exec(document.title || '');
  return match ? match[1] : '';
}

function getRecordId(){
  var params = utils.getQueryParams(document.location.href);
  if(params.rid){
    return params.rid;
  }
  var path = (document.location.pathname || '').replace(/^\//, '');
  return path || 'unknown';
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
