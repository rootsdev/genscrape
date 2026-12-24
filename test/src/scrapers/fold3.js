var setupTest = require('../../testHelpers').createTestRunner('fold3'),
    helpers = require('../../testHelpers'),
    genscrape = require('../../..'),
    expect = require('chai').expect;

describe('fold3', function(){

  it('memorial page with hydrate-data JSON', setupTest(
    'edward-castaneda',
    'https://www.fold3.com/memorial/653595675/edward-avelardo-v-castaneda'
  ));

  it('extracts memorial hydrate fields for Edward Castaneda', function(done){
    var url = 'https://www.fold3.com/memorial/653595675/edward-avelardo-v-castaneda',
        filePath = __dirname + '/../../data/fold3/pages/edward-castaneda.html';
    helpers.mockDom(url, filePath, function(){
      genscrape({ generic: false })
        .on('data', function(gedx){
          var json = gedx.toJSON(),
              person = json.persons.filter(function(entry){ return entry.principal; })[0],
              facts = person.facts || [],
              death = facts.filter(function(fact){ return fact.type === 'http://gedcomx.org/Death'; })[0],
              burial = facts.filter(function(fact){ return fact.type === 'http://gedcomx.org/Burial'; })[0],
              service = facts.filter(function(fact){ return fact.type === 'http://gedcomx.org/MilitaryService'; })[0],
              awards = facts.filter(function(fact){ return fact.type === 'http://gedcomx.org/MilitaryAward'; })
                .map(function(fact){ return fact.value; });
          expect(person.id).to.equal('653595675');
          expect(person.names[0].nameForms[0].fullText).to.equal('"Edward" Avelardo V. Castaneda');
          expect(death.date.original).to.equal('8 Nov 1943');
          expect(death.place.original).to.equal('Italy');
          expect(death.value).to.equal('Killed in Action');
          expect(burial.place.original).to.contain('Sicily-Rome American Cemetery');
          expect(service.value).to.contain('World War II');
          expect(service.value).to.contain('Private First Class');
          expect(service.value).to.contain('38161571');
          expect(service.date.original).to.equal('12 May 1942');
          expect(service.place.original).to.equal('Houston, Harris, Texas, USA');
          expect(awards).to.include.members(['Silver Star', 'Purple Heart', 'Gold Star']);
          done();
        })
        .on('error', done);
    });
  });

  it('memorial page DOM-only fallback', setupTest(
    'edward-castaneda-dom',
    'https://www.fold3.com/memorial/653595675/edward-avelardo-v-castaneda'
  ));

  it('image page with hydrate-data breadcrumbs and metadata', setupTest(
    'galt-john-minson',
    'https://www.fold3.com/image/616517685/galt-john-minson-page-6-us-virginia-half-pay-pension-application-files-1778-1875'
  ));

  describe('URL patterns', function(){

    [
      'https://www.fold3.com/memorial/653595675/edward-avelardo-v-castaneda',
      'http://www.fold3.com/memorial/653595675/edward-avelardo-v-castaneda',
      'https://fold3.com/memorial/653595675/edward-avelardo-v-castaneda',
      'http://fold3.com/memorial/653595675/edward-avelardo-v-castaneda',
      'https://www.fold3.com/image/616517685/galt-john-minson-page-6-us-virginia-half-pay-pension-application-files-1778-1875',
      'http://www.fold3.com/image/616517685/galt-john-minson-page-6-us-virginia-half-pay-pension-application-files-1778-1875',
      'https://fold3.com/image/616517685/galt-john-minson-page-6-us-virginia-half-pay-pension-application-files-1778-1875',
      'http://fold3.com/image/616517685/galt-john-minson-page-6-us-virginia-half-pay-pension-application-files-1778-1875'
    ].forEach(function(url){
      it('matches ' + url, function(){
        expect(matchesFold3Url(url)).to.equal(true);
      });
    });

    [
      'https://www.fold3.com/',
      'https://www.fold3.com/search',
      'https://www.findagrave.com/memorial/123'
    ].forEach(function(url){
      it('does not match ' + url, function(){
        expect(matchesFold3Url(url)).to.equal(false);
      });
    });

  });

  it('emits source metadata for a paywalled image page', function(done){
    var url = 'https://www.fold3.com/image/616517685/galt-john-minson-page-6-us-virginia-half-pay-pension-application-files-1778-1875',
        filePath = __dirname + '/../../data/fold3/pages/galt-john-minson.html';
    helpers.mockDom(url, filePath, function(){
      genscrape({ generic: false })
        .on('data', function(gedx){
          var json = gedx.toJSON(),
              person = json.persons.filter(function(entry){ return entry.principal; })[0],
              source = json.sourceDescriptions[0],
              agent = json.agents[0];
          expect(person.names[0].nameForms[0].fullText).to.equal('Galt, John Minson');
          expect(source.about).to.equal(url);
          expect(source.citations[0].value).to.contain('"Fold3", database and images (https://www.fold3.com : accessed 17 April 2013)');
          expect(agent.names[0].value).to.equal('Fold3');
          expect(agent.homepage.resource).to.equal('https://www.fold3.com/');
          done();
        })
        .on('error', done)
        .on('noData', function(){
          done(new Error('paywalled image page should still emit data'));
        });
    });
  });

});

function matchesFold3Url(url){
  var sites = genscrape.getSupportedSites(),
      site = sites.filter(function(entry){ return entry.id === 'fold3'; })[0];
  return !!(site && site.patterns.some(function(pattern){
    return regexFromPattern(pattern).test(url);
  }));
}

function regexFromPattern(pattern){
  var lastSlash = pattern.lastIndexOf('/');
  return new RegExp(pattern.slice(1, lastSlash), pattern.slice(lastSlash + 1));
}
