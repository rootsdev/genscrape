/**
 * @site Ancestry historical records
 * @url https://www.ancestry.com/
 * @pages Historical record detail pages
 * @description Ancestry search, collection, and discovery UI record pages across country domains.
 */
var debug = require('debug')('genscrape:scrapers:ancestry-record'),
    utils = require('../lib/utils'),
    ancestry = require('../lib/ancestry'),
    GedcomX = require('gedcomx-js'),
    HorizontalTable = require('../lib/HorizontalTable'),
    VerticalTable = require('../lib/VerticalTable');

var urls = [
  ancestry.urlPattern('https://search.ancestry.{tld}/cgi-bin/sse.dll*'),
  ancestry.urlPattern('https://search.ancestryinstitution.{tld}/cgi-bin/sse.dll*'),
  ancestry.urlPattern('https://search.ancestrylibrary.{tld}/cgi-bin/sse.dll*'),
  ancestry.urlPattern('https://www.ancestry.{tld}/discoveryui-content/view/*'),
  ancestry.urlPattern('https://www.ancestryinstitution.{tld}/discoveryui-content/view/*'),
  ancestry.urlPattern('https://www.ancestrylibrary.{tld}/discoveryui-content/view/*'),
  ancestry.urlPattern('https://www.ancestry.{tld}/search/collections/*/records/*'),
  ancestry.urlPattern('https://www.ancestryinstitution.{tld}/search/collections/*/records/*'),
  ancestry.urlPattern('https://www.ancestrylibrary.{tld}/search/collections/*/records/*')
];

var eventsConfig = [
  {
    type: 'http://gedcomx.org/Birth',
    date: /^(birth year|birth date|born)$/,
    place: /^(birth ?place)$/
  },
  {
    type: 'http://gedcomx.org/Death',
    date: /^(death date|died)$/,
    place: /^(death place)$/
  },
  {
    type: 'http://gedcomx.org/Immigration',
    date: /^arrival date$/,
    place: /^port of arrival$/
  },
  {
    type: 'http://gedcomx.org/Emigration',
    date: /^departure date$/,
    place: /^port of departure/
  }
];

var factsConfig = [
  {
    regex: /^(color or )?race$/,
    type: 'http://gedcomx.org/Race'
  },
  {
    regex: /^ethnicity\/\s*nationality$/,
    type: 'http://gedcomx.org/Ethnicity'
  },
  {
    label: 'marital status',
    type: 'http://gedcomx.org/MaritalStatus'
  },
  {
    label: 'ssn',
    type: 'http://gedcomx.org/NationalId'
  }
];

module.exports = function(register){
  register(urls, setup);
};

function setup(emitter) {
  debug('run');
  
  var dataTable, householdTable;
  
  // Parse the record table
  dataTable = parseRecordTable();
  
  // Emit `noData` event if we have no data
  if(!dataTable.hasData()) {
    debug('no data');
    emitter.emit('noData');
    return;
  }
  
  // Parse the household table, it if exists
  householdTable = parseHouseholdTable(dataTable);
  
  //
  // Process the data
  //
  
  
  var recordYear = getRecordYear();
  
  var gedx = new GedcomX(),
      primaryPerson = new GedcomX.Person({
        id: getRecordId(document.location.href),
        principal: true,
        identifiers: {
          'genscrape': getRecordIdentifier(document.location.href)
        }
      });
      
  gedx.addPerson(primaryPerson);
  
  // Name
  dataTable.getText('name').trim().split(/\[|\]/g).forEach(function(name){
    addAncestryName(primaryPerson, name.trim());
  });
  
  // Split names
  var givenName = dataTable.getText('given name'),
      surname = dataTable.getText('surname');
  if(givenName || surname){
    var nameForm = GedcomX.NameForm();
    if(givenName){
      nameForm.addPart({
        type: 'http://gedcomx.org/Given',
        value: givenName.trim()
      });
    }
    if(surname){
      nameForm.addPart({
        type: 'http://gedcomx.org/Surname',
        value: surname.trim()
      });
    }
    primaryPerson.addName(GedcomX.Name().addNameForm(nameForm));
  }
  
  // Gender
  if(dataTable.hasMatch(/gender|sex/)){
    var genderType = getGender(dataTable.getMatchText(/gender|sex/));
    if(genderType){
      primaryPerson.setGender({
        type: genderType
      });
    }
  }
  
  // Events
  eventsConfig.forEach(function(config){
    var date = dataTable.getMatchText(config.date);
    var place = dataTable.getMatchText(config.place);
    if(date || place){
      var fact = GedcomX.Fact({
        type: config.type
      });
      if(date){
        fact.setDate({
          original: date
        });
      }
      if(place){
        fact.setPlace({
          original: place
        });
      }
      primaryPerson.addFact(fact);
    }
  });
  
  // Residence
  dataTable.getLabelsMatch(/^(home|residence) in \d{4}$/).forEach(function(homeLabel){
    var year = homeLabel.replace(/^(home|residence) in /,'');
    primaryPerson.addFact({
      type: 'http://gedcomx.org/Residence',
      date: {
        original: year,
        formal: '+' + year
      },
      place: {
        original: dataTable.getText(homeLabel)
      }
    });
  });

  // Modern census pages list "Residence Place" instead of "Home in YYYY"
  if(dataTable.hasLabel('residence place') && !dataTable.hasMatch(/^(home|residence) in \d{4}$/)){
    var residenceFact = {
      type: 'http://gedcomx.org/Residence',
      place: {
        original: dataTable.getText('residence place')
      }
    };
    if(recordYear){
      residenceFact.date = {
        original: String(recordYear),
        formal: '+' + recordYear
      };
    }
    primaryPerson.addFact(residenceFact);
  }

  // "Number of Years in US" implies an approximate arrival year
  addYearsInUsFact(primaryPerson, dataTable, recordYear);
  
  // Simple Facts
  factsConfig.forEach(function(config){
    if(config.label && dataTable.hasLabel(config.label)){
      primaryPerson.addFact({
        type: config.type,
        value: dataTable.getText(config.label)
      });
    }
    
    else if(config.regex && dataTable.hasMatch(config.regex)){
      primaryPerson.addFact({
        type: config.type,
        value: dataTable.getMatchText(config.regex)
      });
    }
  });
  
  //
  // Family
  //
  
  // Father
  if(dataTable.hasMatch(/^father('s)?/)){
    var fathersName = dataTable.getMatchText(/^father('s)?( name)?$/);
    if(fathersName){
      var father = gedx.addRelativeFromName(primaryPerson, fathersName, 'Parent');
      if(dataTable.hasMatch(/^father('s)? (birthplace|place of birth)$/)){
        father.addFact({
          type: 'http://gedcomx.org',
          place: {
            original: dataTable.getMatchText(/^father('s)? (birthplace|place of birth)$/)
          }
        });
      }
    }
  }
  
  // Mother
  if(dataTable.hasMatch(/^mother('s)?/)){
    var mothersName = dataTable.getMatchText(/^mother('s)?( name)?$/);
    if(mothersName){
      var mother = gedx.addRelativeFromName(primaryPerson, mothersName, 'Parent');
      if(dataTable.hasMatch(/^mother('s)? (birthplace|place of birth)$/)){
        mother.addFact({
          type: 'http://gedcomx.org',
          place: {
            original: dataTable.getMatchText(/^mother('s)? (birthplace|place of birth)$/)
          }
        });
      }
    }
  }
  
  // Spouse
  if(dataTable.hasMatch(/^spouse('s)?/)){
    var spouse = GedcomX.Person({
      id: gedx.generateId()
    });
    
    if(dataTable.hasMatch(/^spouse('s)?( name)?$/)){
      addAncestryName(spouse, dataTable.getMatchText(/^spouse('s)?( name)?$/).trim());
    }
    
    if(dataTable.hasLabel('spouse gender')){
      var spouseGender = getGender(dataTable.getText('spouse gender'));
      if(spouseGender){
        spouse.setGender({
          type: spouseGender
        });
      }
    }
    
    gedx.addPerson(spouse);
    
    var coupleRel = GedcomX.Relationship({
      type: 'http://gedcomx.org/Couple',
      person1: primaryPerson,
      person2: spouse
    });
    gedx.addRelationship(coupleRel);
    
    // Marriage
    // TODO: is it possible for a event to be listed without a spouse? If so
    // then this code block won't detect it
    var marriageDate = dataTable.getText('marriage date');
    var marriagePlace = dataTable.getText('marriage place');
    if(marriageDate || marriagePlace){
      var marriage = GedcomX.Fact({
        type: 'http://gedcomx.org/Marriage'
      });
      
      if(marriageDate){
        marriage.setDate({
          original: marriageDate
        });
      }
      
      if(marriagePlace){
        marriage.setPlace({
          original: marriagePlace
        });
      }
      
      coupleRel.addFact(marriage);
    }
  }
  
  if(dataTable.hasLabel('children')){
    dataTable.getText('children').split('; ').forEach(function(name){
      gedx.addRelativeFromName(primaryPerson, name, 'Child');
    });
  }
  
  // TODO: siblings; see web obituary test; how do we detect and handle "of {PLACE}" strings?
  
  // Process household persons
  if(householdTable){
    var householdPerson;
    householdTable.getRows().forEach(function(rowData){
      
      // There's no point in processing this data if there isn't at least a name
      if(rowData.name){
        
        // Check to see if we've already added this person. Parents are often
        // explicitly listed in the data table which we process above.
        var name = createAncestryName(rowData.name.text),
            existingPerson = gedx.findPersonByName(name),
            personId = rowData.name.href ? getRecordId(rowData.name.href) : gedx.generateId(),
            identifiers = {
              'genscrape': rowData.name.href ? getRecordIdentifier(rowData.name.href) : undefined
            };
        if(!identifiers.genscrape){
          delete identifiers.genscrape;
        }
        
        // Update an existing person's IDs when the household row links to a
        // record. Modern census pages leave the current person unlinked, so
        // keep the record ID already taken from the page URL.
        if(existingPerson) {
          if(rowData.name.href){
            gedx.updatePersonsID(existingPerson.id, personId);
            existingPerson.setIdentifiers(identifiers);
          }
        } 
        
        // Create a new person
        else {
          householdPerson = GedcomX.Person({
            id: personId,
            identifiers: identifiers
          });
          addAncestryName(householdPerson, rowData.name.text);
          gedx.addPerson(householdPerson);
          existingPerson = householdPerson;
        }
        
        // Primary person already has birth year extracted
        // TODO: enhance to check whether the primary person actually has
        // a birth fact; right now we're just assuming since Ancestry
        // usually calculates an estimated age for us
        if(existingPerson !== primaryPerson){
          var age = parseInt(rowData.age.text, 10);
          if(!isNaN(age) && recordYear){
            var estimatedBirthYear = recordYear - age;
            existingPerson.addFact({
              type: 'http://gedcomx.org',
              date: {
                original: 'about ' + estimatedBirthYear,
                formal: 'A+' + estimatedBirthYear
              }
            });
          }
        }
      }
    });
  }
  
  // Handle FamilySearch style events labeled as "Event Type","Event Date","Event Place"
  // We do this last so that we can properly attach any relationship events
  if(dataTable.hasLabel('event type')){
    var otherEventType = eventType(dataTable.getText('event type')),
        otherEventDate = dataTable.getText('event date'),
        otherEventPlace = dataTable.getText('event place');
    if(otherEventType){
      var otherEvent = GedcomX.Fact({
        type: otherEventType
      });
      if(otherEventDate){
        otherEvent.setDate({
          original: otherEventDate
        });
      }
      if(otherEventPlace){
        otherEvent.setPlace({
          original: otherEventPlace
        });
      }
      if(otherEventType === 'http://gedcomx.org/Marriage' && coupleRel){
        coupleRel.addFact(otherEvent);
      } else {
        primaryPerson.addFact(otherEvent);
      }
    }
  }
  
  // Agent
  var agent = GedcomX.Agent()
    .setId('agent')
    .addName({
      lang: 'en',
      value: 'Ancestry'
    })
    .setHomepage({
      resource: ancestry.homepage()
    });
  gedx.addAgent(agent);
  
  // Calculate source citation and description. Add source reference to all
  // persons in the GedcomX document.
  var source = getSourceDescription();
  source.setRepository({
    resource: '#agent'
  });
  gedx.addSourceDescriptionToAll(source);
  
  debug('data');
  emitter.emit('data', gedx);
}

/**
 * Create a SourceDescription for the record.
 * 
 * @returns {SourceDescription}
 */
function getSourceDescription(){
  var description = GedcomX.SourceDescription()
    .setAbout(document.location.href)
    .addTitle({value: getTitle()})
    .addCitation(getCitation());
  return description;
}

/**
 * Get a Citation for the record
 * 
 * @returns {Citation}
 */
function getCitation(){
  var sourceText = document.querySelector('.sourceText');
  if(sourceText){
    return {value: sourceText.textContent.replace(/\s/g,' ').trim()};
  }
  return {value: getTitle()};
}

/**
 * Attempt to calculate a year for the record.
 * 
 * Right now it just tries to get a year (4-digit number) from the title.
 * 
 * @returns {Integer}
 */
function getRecordYear(){
  var title = getTitle();
  var matches = title.match(/\d{4}/g);
  if(matches && matches.length === 1){
    return parseInt(matches[0], 10);
  }
  matches = (document.title || '').match(/\d{4}/g);
  if(matches && matches.length === 1){
    return parseInt(matches[0], 10);
  }
}

/**
 * Get the record title
 * 
 * @returns {String}
 */
function getTitle(){
  var heading = document.querySelector('h1.pageTitle, h1.title, h1'),
      text = heading ? heading.textContent.replace(/\s/g,' ').trim() : '',
      collection = document.querySelector('.collectionTitle, .pageDescriptionMain a');

  // Modern record pages put only the person's name in the heading.
  if(text && collection && text.toLowerCase().indexOf('in the') === -1){
    text = text + ' in the ' + collection.textContent.replace(/\s/g,' ').trim();
  }

  return text || document.title.trim();
}

/**
 * Translate a string into a GedcomX gender type
 * 
 * @param {String} gender
 * @returns {String}
 */
function getGender(gender){
  switch(gender){
    case 'M':
    case 'M (Male)':
    case 'Male':
      return 'http://gedcomx.org/Male';
    case 'F':
    case 'F (Female)':
    case 'Female':
      return 'http://gedcomx.org/Female';
  }
}

/**
 * Translate a string into a GedcomX event type
 * 
 * @param {String} type
 * @returns {String}
 */
function eventType(type){
  switch(type){
    case 'Marriage':
      return 'http://gedcomx.org/Marriage';
  }
  console.log('ancestry-record: unknown event type: ' + type);
}

/**
 * Given the URL of a record, return an ID of the format ${dbID}-${recordID}.
 * 
 * Example URL: http://search.ancestry.com/cgi-bin/sse.dll?indiv=1&dbid=7602&h=73219065
 * 
 * @param {String} url
 * @return {String}
 */
function getRecordId(url) {
  var collectionsMatch;
  if(!url){
    return '';
  }
  collectionsMatch = url.match(/\/search\/collections\/([^\/\?\#]+)\/records\/([^\/\?\#]+)/);
  if(collectionsMatch){
    return collectionsMatch[1] + ':' + collectionsMatch[2];
  }
  if (url.indexOf('discoveryui-content') !== -1) {
    return url.split('/').pop().split(':')[0];
  } else {
    var params = utils.getQueryParams(url);
    return (params.dbid || params.db) + ':' + params.h;
  }
}

/**
 * Generate an Identifier for the record
 * 
 * @param {String} url
 * @return {String}
 */
function getRecordIdentifier(url) {
  return 'genscrape://ancestry:record/' + getRecordId(url);
}

/**
 * Parse the record facts from a legacy table or a modern definition list.
 *
 * @returns {HorizontalTable}
 */
function parseRecordTable(){
  var recordData = document.getElementById('recordData') || document.getElementById('recordFieldsContainer') || document.body,
      dataTable = new HorizontalTable(recordData, {
        rowSelector: '.tableHorizontal > tbody > tr',
        labelMapper: function(label){
          return label.toLowerCase().replace(/:$/,'');
        }
      });

  if(!dataTable.hasData()){
    dataTable = new HorizontalTable(tableFromDefinitionList(recordData), {
      labelMapper: function(label){
        return label.toLowerCase().replace(/:$/,'');
      }
    });
  }

  return dataTable;
}

function tableFromDefinitionList(root){
  var dl = root && root.querySelector ? root.querySelector('dl') : null,
      table, children, i, label, value, tr, th, td;

  if(!dl){
    return null;
  }

  table = document.createElement('table');
  children = dl.children;
  for(i = 0; i < children.length; i++){
    if(children[i].tagName === 'DT'){
      label = children[i].textContent;
      value = '';
      if(children[i+1] && children[i+1].tagName === 'DD'){
        value = children[i+1];
        i++;
      }
      tr = document.createElement('tr');
      th = document.createElement('th');
      td = document.createElement('td');
      th.textContent = label;
      if(value && value.cloneNode){
        td.appendChild(value.cloneNode(true));
      } else {
        td.textContent = value || '';
      }
      tr.appendChild(th);
      tr.appendChild(td);
      table.appendChild(tr);
    }
  }
  return table;
}

function parseHouseholdTable(dataTable){
  var table, tables, i, headerText;

  if(dataTable.hasLabel('household members')){
    table = dataTable.getValue('household members');
  } else {
    tables = document.querySelectorAll('table');
    for(i = 0; i < tables.length; i++){
      headerText = (tables[i].textContent || '').toLowerCase();
      if(headerText.indexOf('household members') !== -1){
        table = tables[i];
        break;
      }
    }
  }

  if(!table){
    return;
  }

  return new VerticalTable(table, {
    labelMapper: function(label){
      label = label.toLowerCase();
      // Modern household tables label the name column "Household Members (Name)"
      if(label.indexOf('household members') === 0){
        return 'name';
      }
      return label;
    },
    valueMapper: function(cell){
      var a = cell.querySelector('a');
      return {
        text: cell.textContent.trim(),
        href: a ? a.href : ''
      };
    }
  });
}

function addYearsInUsFact(person, dataTable, recordYear){
  var yearsText = dataTable.getMatchText(/^number of years in (the )?us$/),
      years = parseInt(yearsText, 10),
      arrivalYear;

  if(!yearsText || isNaN(years) || !recordYear){
    return;
  }

  arrivalYear = recordYear - years;
  if(arrivalYear <= 0){
    return;
  }

  person.addFact({
    type: 'http://gedcomx.org/Immigration',
    date: {
      original: 'about ' + arrivalYear,
      formal: 'A+' + arrivalYear
    }
  });
}

function addAncestryName(person, nameText){
  var name = createAncestryName(nameText);
  if(name){
    person.addName(name);
  }
}

function createAncestryName(nameText){
  var extracted, name, form;
  if(!nameText){
    return;
  }
  extracted = utils.extractNameSuffix(nameText);
  name = GedcomX.Name.createFromString(extracted.suffix ? extracted.name : nameText);
  if(name && extracted.suffix){
    form = name.getNameForms()[0];
    form.setFullText(nameText);
    form.addPart({
      type: 'http://gedcomx.org/Suffix',
      value: extracted.suffix
    });
  }
  return name;
}