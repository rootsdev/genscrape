/**
 * @site Genealogie Online
 * @url https://www.genealogieonline.nl/
 * @pages Person pages
 * @description Genealogie Online person pages.
 */
var debug = require('debug')('genscrape:scrapers:genealogieonline'),
    utils = require('../lib/utils'),
    GedcomX = require('gedcomx-js'),
    schema = require('../lib/schema');

var urls = [
  utils.urlPatternToRegex("https://www.genealogieonline.nl/*")
];

module.exports = function(register){
  register(urls, run);
};

function run(emitter){
  
  debug('run');
  
  var $schemaPerson = document.querySelector('[itemtype="http://schema.org/Person"]');
  
  if($schemaPerson) {
      
    debug('schema person');
      
    var gedx = new GedcomX(),
        primaryPerson = queryPerson($schemaPerson);
        
    primaryPerson.setPrincipal(true);
    primaryPerson.setId(getRecordId(document.location.href));
    primaryPerson.setIdentifiers({
      'genscrape': getRecordIdentifier(document.location.href)
    });
    gedx.addPerson(primaryPerson);
    
    schema.queryPropAll($schemaPerson, 'spouse').map(queryPerson).forEach(function(spouse){
      gedx.addPerson(spouse);
      gedx.addRelationship({
        type: 'http://gedcomx.org/Couple',
        person1: primaryPerson,
        person2: spouse
      });
    });
    
    schema.queryPropAll($schemaPerson, 'parent').map(queryPerson).forEach(function(parent){
      gedx.addPerson(parent);
      gedx.addRelationship({
        type: 'http://gedcomx.org/ParentChild',
        person1: parent,
        person2: primaryPerson
      });
    });
    
    schema.queryPropAll($schemaPerson, 'children').map(queryPerson).forEach(function(child){
      gedx.addPerson(child);
      gedx.addRelationship({
        type: 'http://gedcomx.org/ParentChild',
        person1: primaryPerson,
        person2: child
      });
    });
    
    // Agent
    gedx.addAgent(GedcomX.Agent()
      .setId('agent')
      .addName({
        lang: 'en',
        value: 'Genealogie Online'
      })
      .setHomepage({
        resource: 'https://www.genealogieonline.nl'
      }));
    
    // SourceDescription
    gedx.addSourceDescriptionToAll({
      about: document.location.href,
      titles: [
        {
          value: document.title
        }
      ],
      citations: [
        {
          value: document.title + ' (' + window.document.location.href 
            + ' : accessed ' + utils.getDateString() + ')'
        }
      ],
      repository: {
        resource: '#agent'
      }
    });
   
    emitter.emit('data', gedx);
  }
    
  else {
    emitter.emit('noData') ;     
  }  
}

/**
 * Get the GedcomX.Person data for schema.org Person
 * 
 * @param {Element} $element DOM Element representing a schema.org Person
 * @return {GedcomX.Person}
 */
function queryPerson($element){
  
  var url = schema.queryPropContent($element, 'url'),
      givenName = schema.queryPropContent($element, 'givenName'),
      familyName = schema.queryPropContent($element, 'familyName'),
      person = GedcomX.Person({
        id: getRecordId(url),
        identifiers: {
          'genscrape': getRecordIdentifier(url)
        }
      });
  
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
  var birthPlace = schema.queryPropContentDeep($element, [event + 'Place', 'address', 'addressLocality']);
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
 * Get the record ID
 * 
 * @param {String} url
 * @return {String}
 */
function getRecordId(url) {
  return url.split('/').pop().split('.')[0];
}

/**
 * Get an identifier for the record
 * 
 * @param {String} url
 * @return {String}
 */
function getRecordIdentifier(url) {
  return 'genscrape://genealogieonline/' + getRecordId(url);
}