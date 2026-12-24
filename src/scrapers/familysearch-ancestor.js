/**
 * @site FamilySearch Family Tree
 * @url https://www.familysearch.org/
 * @pages Family Tree person pages
 * @description FamilySearch Family Tree person detail pages, including in-app navigation.
 */
var debug = require('debug')('genscrape:scrapers:familysearch-ancestor'),
    utils = require('../lib/utils'),
    GedcomX = require('gedcomx-js');

var urls = [
  utils.urlPatternToRegex("https://www.familysearch.org/tree/*"),
  utils.urlPatternToRegex("https://www.familysearch.org/*/tree/*"),
  utils.urlPatternToRegex("https://familysearch.org/tree/*"),
  utils.urlPatternToRegex("https://familysearch.org/*/tree/*")
];

module.exports = function(register){
  register(urls, run);
};

function run(emitter){
  debug('run');
  
  // The Family Tree uses the HTML5 History API. Sometimes popstate events are
  // fired, sometimes their not. Therefore we must do polling of the URL to
  // detect any changes.
  var path = window.location.pathname;
  
  window.setInterval(function(){
    debug('polling');
    if(window.location.pathname !== path){
      path = window.location.pathname;
      debug('new path ' + path);
      processUrl(emitter);
    }
  }, 100);
  
  processUrl(emitter);
}

// Called every time the URL changes
function processUrl(emitter) {    
  debug('processUrl');

  // Try to get a personId
  if(window.location.pathname.indexOf('/tree/person/') !== -1){
    
    var personId = getPersonIdFromPath(window.location.pathname);
    
    // If we have a personId and we are in the ancestor view then fetch the data
    if(personId) {
      
      debug('personId', personId);
      
      // Get person info
      getPersonAndRelationships(personId, function(error, json){
        if(error){
          debug('error');
          emitter.emit('error', error);
        } else {
          debug('data');
          
          // For some reason the persons are not linked to the high-level source
          // description that links to Family Tree so here we setup that link.
          // We also mark the principal person.
          
          var gedx = GedcomX(json),
              descriptionRef = gedx.getDescription();
              
          if(descriptionRef){
            gedx.getPersons().forEach(function(person){
              if(person.getId() === personId){
                person.addSource({
                  description: descriptionRef
                });
                person.setPrincipal(true);
              }
            });
          }
          
          // Set primary identifiers for all persons
          gedx.getPersons().forEach(function(person){
            var identifiers = person.getIdentifiers();
            identifiers.addValue('genscrape://familysearch:tree/person:' + person.getId(), 'genscrape');
          });
          
          // Add the agent and connect to the root source description
          var agent = GedcomX.Agent({
            id: 'agent',
            names: [{
              lang: 'en',
              value: 'FamilySearch Family Tree'
            }],
            homepage: {
              resource: 'https://familysearch.org/tree'
            }
          });
          gedx.addAgent(agent);
          var description = gedx.getSourceDescriptions().filter(function(d){
            return d.getId() === descriptionRef.substring(1);
          })[0];
          if(description){
            description.setRepository({
              resource: '#agent'
            });
          }

          attachPersonSources(gedx, personId, function(){
            emitter.emit('data', gedx);
          });
        }
      });
      
    } else {
      emitter.emit('noData');
      debug('no personId');
    }
  } else {
    emitter.emit('noData');
    debug('not in person view');
  }
}

/**
 * Get a person and all their 1st degree relationships
 * 
 * @param {String} personId
 * @param {Function} callback
 */
function getPersonAndRelationships(personId, callback){
  debug('getPersonAndRelationships: ' + personId);
  utils.getJSON('https://www.familysearch.org/platform/tree/persons/' + personId + '?relatives', {
    'X-FS-Feature-Tag': 'consolidate-redundant-resources'
  }, callback);
}

/**
 * Person pages use /tree/person/{view}/{pid} and localized /en/tree/person/{view}/{pid}.
 *
 * @param {String} pathname
 * @returns {String}
 */
function getPersonIdFromPath(pathname){
  var parts = pathname.split('/').filter(Boolean),
      personIndex = parts.indexOf('person');
  if(personIndex === -1){
    return '';
  }
  // /tree/person/details/K2HD-1TC or /tree/person/sources/LQRG-321
  if(parts[personIndex + 2]){
    return parts[personIndex + 2];
  }
  return parts[personIndex + 1] || '';
}

/**
 * Fetch sources attached to the person and add them to the GEDCOM X document.
 * Failures are ignored so a missing sources endpoint still returns the person.
 */
function attachPersonSources(gedx, personId, done){
  var sourceIds = collectSourceIds(gedx, personId);

  function finish(error, payload){
    if(!error && payload){
      addSourcesToGedx(gedx, personId, payload);
    }
    done();
  }

  if(sourceIds.length){
    utils.getJSON(
      'https://www.familysearch.org/service/tree/links/sources/' + sourceIds.join(',') + '?readExternalData=true',
      function(error, json){
        if(!error && json){
          finish(null, json);
        } else {
          fetchPlatformSources(personId, finish);
        }
      }
    );
  } else {
    fetchPlatformSources(personId, finish);
  }
}

function fetchPlatformSources(personId, callback){
  utils.getJSON('https://www.familysearch.org/platform/tree/persons/' + personId + '/sources', function(error, json){
    if(!error && json){
      callback(null, json);
    } else {
      callback(null, { sources: [] });
    }
  });
}

function collectSourceIds(gedx, personId){
  var ids = [],
      seen = {},
      person = gedx.getPersons().filter(function(p){ return p.getId() === personId; })[0],
      refs, i, id;

  function addId(value){
    if(!value){
      return;
    }
    value = String(value).replace(/^#/, '');
    if(value && !seen[value] && value.indexOf('SD-') !== 0){
      seen[value] = true;
      ids.push(value);
    }
  }

  if(person && person.getSources){
    refs = person.getSources() || [];
    for(i = 0; i < refs.length; i++){
      addId(refs[i].getDescription && refs[i].getDescription());
    }
  }

  // Some tree payloads list source ids on the person JSON itself.
  if(person && person.sources){
    for(i = 0; i < person.sources.length; i++){
      addId(person.sources[i].descriptionId || person.sources[i].description);
    }
  }

  return ids;
}

function addSourcesToGedx(gedx, personId, payload){
  var person = gedx.getPersons().filter(function(p){ return p.getId() === personId; })[0],
      descriptions = payload.sourceDescriptions || [],
      sources = payload.sources || [],
      i, description, source;

  for(i = 0; i < descriptions.length; i++){
    description = GedcomX.SourceDescription(descriptions[i]);
    if(!description.getId()){
      description.setId(gedx.generateId());
    }
    addSourceDescription(gedx, description);
    addPersonSource(person, description.getId());
  }

  for(i = 0; i < sources.length; i++){
    source = sources[i] || {};
    if(source.tombstoned){
      continue;
    }
    description = GedcomX.SourceDescription()
      .setId(source.id || gedx.generateId())
      .addTitle({ value: source.title || source.fsCollectionTitle || 'FamilySearch source' });
    if(source.citation){
      description.addCitation({ value: source.citation });
    }
    if(source.uri && source.uri.uri){
      description.setAbout(source.uri.uri);
    } else if(source.fsRecordUri){
      description.setAbout('https://www.familysearch.org' + source.fsRecordUri);
    }
    addSourceDescription(gedx, description);
    addPersonSource(person, description.getId());
  }
}

function addSourceDescription(gedx, description){
  var existing = gedx.getSourceDescriptions().filter(function(d){
    return d.getId() === description.getId();
  })[0];
  if(!existing){
    gedx.addSourceDescription(description);
  }
}

function addPersonSource(person, descriptionId){
  var refs, i, desc;
  if(!person || !descriptionId){
    return;
  }
  refs = person.getSources() || [];
  for(i = 0; i < refs.length; i++){
    desc = refs[i].getDescription && refs[i].getDescription();
    if(desc === '#' + descriptionId || desc === descriptionId){
      return;
    }
  }
  person.addSource({ description: '#' + descriptionId });
}