/**
 * @site Australian Cemeteries Index
 * @url https://austcemindex.com/
 * @pages Inscription pages
 * @description Australian Cemeteries Index inscription detail pages.
 */
var debug = require('debug')('genscrape:scrapers:austcemindex'),
    utils = require('../lib/utils'),
    GedcomX = require('gedcomx-js');

// Australian Cemeteries Index inscription pages.
var urls = [
  /^https?:\/\/(?:www\.)?austcemindex\.com\/inscription\/?\?/i
];

var MALE = 'http://gedcomx.org/Male',
    FEMALE = 'http://gedcomx.org/Female';

module.exports = function(register){
  register(urls, run);
};

function run(emitter){
  debug('run');

  var fields = readFields(),
      given = fields['Given names'],
      surname = fields['Family Name'],
      maiden = fields['Birth/Maiden Name'];

  if(!given && !surname){
    return emitter.emit('noData');
  }

  var id = getInscriptionId(),
      gedx = new GedcomX(),
      person = GedcomX.Person({
        principal: true,
        id: id,
        identifiers: {
          genscrape: 'genscrape://austcemindex/' + id
        }
      });

  person.addNameFromParts({
    'http://gedcomx.org/Given': given,
    'http://gedcomx.org/Surname': surname
  });
  if(person.getNames()[0]){
    person.getNames()[0].getNameForms()[0].setFullText([given, surname].filter(Boolean).join(' '));
  }
  if(maiden){
    person.addName({
      type: 'http://gedcomx.org/BirthName',
      nameForms: [{
        fullText: [given, maiden].filter(Boolean).join(' '),
        parts: [
          given ? { type: 'http://gedcomx.org/Given', value: given } : null,
          { type: 'http://gedcomx.org/Surname', value: maiden }
        ].filter(Boolean)
      }]
    });
  }

  addGender(person, fields['Gender']);
  addFact(person, 'http://gedcomx.org/Birth', fields['Birth Date'], birthPlace(fields));
  addFact(person, 'http://gedcomx.org/Death', fields['Death Date']);
  addBurial(person, fields);

  gedx.addPerson(person);
  addRelatives(gedx, person, fields);

  gedx.addAgent(GedcomX.Agent()
    .setId('agent')
    .addName({
      lang: 'en',
      value: 'Australian Cemeteries Index'
    })
    .setHomepage({
      resource: 'https://austcemindex.com'
    }));

  var title = document.title || ('Inscription ' + id),
      photographer = fields['Photographer Name'],
      transcriber = fields['Transcriber Name'],
      citation = title;
  if(fields['Age']){
    citation += ', age ' + fields['Age'];
  }
  if(fields['Other Information']){
    citation += ', ' + fields['Other Information'];
  }
  if(photographer){
    citation += ', photographed by ' + photographer;
  }
  if(transcriber){
    citation += ', transcribed by ' + transcriber;
  }
  citation += ', Australian Cemeteries Index (' + document.location.href
    + ' : accessed ' + utils.getDateString() + ').';

  gedx.addSourceDescriptionToAll({
    about: document.location.href,
    titles: [{ value: title }],
    citations: [{ value: citation }],
    repository: { resource: '#agent' }
  });

  emitter.emit('data', gedx);
}

function readFields(){
  var fields = {};
  Array.from(document.querySelectorAll('label')).forEach(function(label){
    var key = clean(label.textContent),
        valueNode = label.parentNode && label.parentNode.querySelector('p.likeinput1, p.likeinput, p');
    if(key && valueNode){
      fields[key] = clean(valueNode.textContent);
    }
  });
  return fields;
}

function addGender(person, value){
  value = clean(value).toLowerCase();
  if(value === 'm' || value === 'male'){
    person.setGender({ type: MALE });
  } else if(value === 'f' || value === 'female'){
    person.setGender({ type: FEMALE });
  }
}

function birthPlace(fields){
  return [fields['Birth Town and State'], fields['Birth Country']].filter(Boolean).join(', ');
}

function addBurial(person, fields){
  var cemetery = fields['Cemetery'],
      plotBits = [
        fields['Cem Portion'] && ('portion ' + fields['Cem Portion']),
        fields['Cem Row'] && ('row ' + fields['Cem Row']),
        fields['Cem Plot'] && ('plot ' + fields['Cem Plot'])
      ].filter(Boolean),
      coords = [fields['Latitude'], fields['Longitude']].filter(Boolean).join(', '),
      place = [cemetery].concat(plotBits).filter(Boolean).join(', ');
  if(coords){
    place = place ? place + ' (' + coords + ')' : coords;
  }
  addFact(person, 'http://gedcomx.org/Burial', fields['Interred Date'], place);
}

function addRelatives(gedx, person, fields){
  var father = joinName(fields['Father Given Names'], fields['Father Birth Name']),
      mother = joinName(fields['Mother Given Names'], fields['Mother Birth/Maiden Name']),
      spouse = joinName(fields['Spouse Given Names'], fields['Spouse Birth/Maiden Name']);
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

function joinName(given, surname){
  return [given, surname].filter(Boolean).join(' ');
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

function getInscriptionId(){
  var params = utils.getQueryParams(document.location.href);
  return params.id || 'unknown';
}

function clean(value){
  return value ? String(value).replace(/\s+/g, ' ').trim() : '';
}
