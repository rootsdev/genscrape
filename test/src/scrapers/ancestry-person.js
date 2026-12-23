var setupTest = require('../../testHelpers').createTestRunnerWithNock({
  scraperName: 'ancestry-person',
  domain: 'https://www.ancestry.com', 
  testName: function(treeId, personId){
    return `${treeId}-${personId}`;
  },
  ajaxPath: function(treeId, personId){
    return `/family-tree/person/tree/${treeId}/person/${personId}/content/factsbody`;
  },
  windowPath: function(treeId, personId){
    return `/family-tree/person/tree/${treeId}/person/${personId}`;
  }
});

var helpers = require('../../testHelpers'),
    genscrape = require('../../..'),
    nock = require('nock'),
    expect = require('chai').expect,
    ancestry = require('../../../src/lib/ancestry');

var TREE_ID = '70025770',
    PERSON_ID = '30206952907',
    PERSON_NAME = 'Theodore Yurkiewicz',
    FACTS_PATH = `/family-tree/person/tree/${TREE_ID}/person/${PERSON_ID}/content/factsbody`,
    PERSON_PATH = `/family-tree/person/tree/${TREE_ID}/person/${PERSON_ID}`,
    FIXTURE = __dirname + `/../../data/ancestry-person/pages/${TREE_ID}-${PERSON_ID}.json`;

describe('ancestry person', function(){

  it('basic', setupTest('70025770', '30206952907'));
  
  it('no facts', setupTest('70025770', '30206952948'));

  it('missing spouse', setupTest('70025770', '30206952953'));
  
  it('missing parents', setupTest('70025770', '30206952959'));
  
  it('child of unknown spouse; marriage event not associated with a spouse', setupTest('75549', '110053435746'));

  it('attached sources from PersonSources', setupTest('123456', '987654321'));
  
  it('multiple spouses');

  describe('country domains', function(){

    ancestry.COUNTRY_TLDS.forEach(function(tld){
      it('matches tree profile URLs on .' + tld, function(){
        expect(matchesPersonUrl('https://www.ancestry.' + tld + PERSON_PATH + '/facts')).to.equal(true);
        expect(matchesPersonUrl('https://www.ancestryinstitution.' + tld + PERSON_PATH)).to.equal(true);
        expect(matchesPersonUrl('https://www.ancestrylibrary.' + tld + PERSON_PATH)).to.equal(true);
        expect(matchesPersonUrl('https://trees.ancestry.' + tld + PERSON_PATH)).to.equal(true);
      });
    });

    [
      { tld: 'co.uk', host: 'www.ancestry.co.uk' },
      { tld: 'ca', host: 'www.ancestry.ca' },
      { tld: 'com.au', host: 'www.ancestry.com.au' },
      { tld: 'de', host: 'www.ancestry.de' },
      { tld: 'fr', host: 'www.ancestry.fr' }
    ].forEach(function(domain){
      it('scrapes a tree profile on .' + domain.tld, scrapePersonOnDomain(domain));
    });

  });
  
});

function matchesPersonUrl(url){
  var sites = genscrape.getSupportedSites(),
      site = sites.filter(function(entry){ return entry.id === 'ancestry-person'; })[0];
  return site.patterns.some(function(pattern){
    return regexFromPattern(pattern).test(url);
  });
}

function regexFromPattern(pattern){
  var lastSlash = pattern.lastIndexOf('/');
  return new RegExp(pattern.slice(1, lastSlash), pattern.slice(lastSlash + 1));
}

function scrapePersonOnDomain(domain){
  return function(done){
    var origin = 'https://' + domain.host;

    nock(origin)
      .defaultReplyHeaders({
        'content-type': 'application/json'
      })
      .get(FACTS_PATH)
      .replyWithFile(200, FIXTURE);

    helpers.mockWindow(origin + PERSON_PATH, function(){
      genscrape({ generic: false })
        .on('data', function(data){
          var json = data.toJSON(),
              person = json.persons.filter(function(entry){ return entry.principal; })[0],
              agent = json.agents[0],
              source = json.sourceDescriptions.filter(function(entry){
                return entry.about === origin + PERSON_PATH;
              })[0];

          expect(person.names[0].nameForms[0].fullText).to.equal(PERSON_NAME);
          expect(agent.homepage.resource).to.equal('http://www.ancestry.' + domain.tld);
          expect(source).to.exist;
          expect(source.citations[0].value).to.contain('Ancestry.' + domain.tld);
          expect(source.citations[0].value).to.contain(origin + PERSON_PATH);
          done();
        })
        .on('error', done)
        .on('noMatch', function(){
          done(new Error('expected ancestry-person to match ' + origin + PERSON_PATH));
        })
        .on('noData', function(){
          done(new Error('expected ancestry-person data on ' + origin));
        });
    });
  };
}
