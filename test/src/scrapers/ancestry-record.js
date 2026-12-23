var helpers = require('../../testHelpers'),
    genscrape = require('../../../'),
    expect = require('chai').expect,
    ancestry = require('../../../src/lib/ancestry'),
    setupTest = helpers.createTestRunner('ancestry-record');
    
describe('ancestry-record', function(){

  it('1880 census; parents names', setupTest(
    '1880-2376696',
    'https://search.ancestry.com/cgi-bin/sse.dll?db=1880usfedcen&h=2376696&indiv=try'
  ));
  
  it('vt vitals; marriage info and different parent names', setupTest(
    'VTVitalRecs-1344848', 
    'https://search.ancestry.com/cgi-bin/sse.dll?db=VTVitalRecs&h=1344848&indiv=try'
  ));
  
  it('ssdi; death date and other birth date', setupTest(
    'ssdi-64142243', 
    'https://search.ancestry.com/cgi-bin/sse.dll?indiv=1&db=ssdi&h=64142243'
  ));
  
  it('findagrave; other death date', setupTest(
    'findagraveus-8824956', 
    'https://search.ancestry.com/cgi-bin/sse.dll?indiv=1&db=findagraveus&h=8824956'
  ));
  
  it('obituary; many relationships', setupTest(
    'webobituary-22395809',
    'https://search.ancestry.com/cgi-bin/sse.dll?indiv=1&db=web-obituary&h=22395809'
  ));
  
  it('1940 US Census', setupTest(
    '1940usfedcen-154240314',
    'https://www.ancestry.com/discoveryui-content/view/154240314:2442'
  ));
  
  it('1900 US Census', setupTest(
    '1900usfedcen-54351117',
    'https://search.ancestry.com/cgi-bin/sse.dll?indiv=1&db=1900usfedcen&h=54351117'
  ));
  
  it('Daviess County 1920 Census', setupTest(
    'davies1920-23578',
    'https://search.ancestry.com/cgi-bin/sse.dll?indiv=1&db=davies1920&h=23578'
  ));
  
  it('Marion County Oregon Marriage', setupTest(
    'OrMarriages-4777',
    'https://search.ancestry.com/cgi-bin/sse.dll?h=4777&db=OrMarriages&indiv=1'
  ));
  
  it('Virginia Marriage', setupTest(
    'general-9279-30484846',
    'https://search.ancestry.com/cgi-bin/sse.dll?indiv=1&db=general-9279&h=30484846'
  ));
  
  it('Missouri Marriage', setupTest(
    'momarriages-504688469',
    'https://search.ancestry.com/cgi-bin/sse.dll?indiv=1&db=momarriages&h=504688469'
  ));
  
  it('New York Passenger Lists', setupTest(
    'nypl-14261124',
    'https://search.ancestry.com/cgi-bin/sse.dll?indiv=1&db=nypl&h=14261124'
  ));
  
  it('Honolulu, Hawaii, Passenger and Crew Lists', setupTest(
    'HonoluluPL-574941',
    'https://search.ancestry.com/cgi-bin/sse.dll?h=574941&db=HonoluluPL&indiv=1'
  ));

  it('1915 New York State Census; years in US', setupTest(
    '1915NYStateCensus-13275450',
    'https://www.ancestry.com/search/collections/2703/records/13275450'
  ));

  it('detects a comma-separated name suffix', setupTest(
    'suffix-jr',
    'https://search.ancestry.com/cgi-bin/sse.dll?indiv=1&db=examplecen&h=1'
  ));
  
  it('no data', function(done){
    var url = 'https://search.ancestry.com/cgi-bin/sse.dll?nodata',
        filePath = __dirname + '/../../data/ancestry-record/pages/nodata.html';
    helpers.mockDom(url, filePath, function(){
      genscrape()
        .on('noData', function(){
          done();
        })
        .on('error', done)
        .on('data', function(){
          done(new Error('no data should be emitted'));
        });
    });
  });

  describe('country domains', function(){

    ancestry.COUNTRY_TLDS.forEach(function(tld){
      it('matches record URLs on .' + tld, function(){
        expect(matchesRecordUrl('https://search.ancestry.' + tld + '/cgi-bin/sse.dll?db=1880usfedcen&h=2376696&indiv=try')).to.equal(true);
        expect(matchesRecordUrl('https://search.ancestryinstitution.' + tld + '/cgi-bin/sse.dll?db=1880usfedcen&h=2376696')).to.equal(true);
        expect(matchesRecordUrl('https://search.ancestrylibrary.' + tld + '/cgi-bin/sse.dll?indiv=1&db=ssdi&h=64142243')).to.equal(true);
        expect(matchesRecordUrl('https://www.ancestry.' + tld + '/discoveryui-content/view/154240314:2442')).to.equal(true);
        expect(matchesRecordUrl('https://www.ancestry.' + tld + '/search/collections/2703/records/13275450')).to.equal(true);
      });
    });

    [
      { tld: 'co.uk', searchHost: 'search.ancestry.co.uk', wwwHost: 'www.ancestry.co.uk' },
      { tld: 'ca', searchHost: 'search.ancestry.ca', wwwHost: 'www.ancestry.ca' },
      { tld: 'com.au', searchHost: 'search.ancestry.com.au', wwwHost: 'www.ancestry.com.au' },
      { tld: 'de', searchHost: 'search.ancestry.de', wwwHost: 'www.ancestry.de' },
      { tld: 'fr', searchHost: 'search.ancestry.fr', wwwHost: 'www.ancestry.fr' }
    ].forEach(function(domain){
      it('scrapes a search record on .' + domain.tld, scrapeRecordOnDomain(
        domain,
        'https://' + domain.searchHost + '/cgi-bin/sse.dll?db=1880usfedcen&h=2376696&indiv=try',
        '1880-2376696',
        'Frank Van Sky',
        '1880usfedcen:2376696'
      ));

      it('scrapes a collection record on .' + domain.tld, scrapeRecordOnDomain(
        domain,
        'https://' + domain.wwwHost + '/search/collections/2703/records/13275450',
        '1915NYStateCensus-13275450',
        'Mamie Sassano',
        '2703:13275450'
      ));
    });

    it('scrapes a discoveryui record on .co.uk', scrapeRecordOnDomain(
      { tld: 'co.uk' },
      'https://www.ancestry.co.uk/discoveryui-content/view/154240314:2442',
      '1940usfedcen-154240314',
      null,
      null
    ));

    it('scrapes a discoveryui record on .de', scrapeRecordOnDomain(
      { tld: 'de' },
      'https://www.ancestry.de/discoveryui-content/view/154240314:2442',
      '1940usfedcen-154240314',
      null,
      null
    ));

  });
  
});

function matchesRecordUrl(url){
  var sites = genscrape.getSupportedSites(),
      site = sites.filter(function(entry){ return entry.id === 'ancestry-record'; })[0];
  return site.patterns.some(function(pattern){
    return regexFromPattern(pattern).test(url);
  });
}

function regexFromPattern(pattern){
  var lastSlash = pattern.lastIndexOf('/');
  return new RegExp(pattern.slice(1, lastSlash), pattern.slice(lastSlash + 1));
}

function scrapeRecordOnDomain(domain, url, fixtureName, expectedName, expectedId){
  return function(done){
    var filePath = __dirname + '/../../data/ancestry-record/pages/' + fixtureName + '.html';
    helpers.mockDom(url, filePath, function(){
      genscrape({ generic: false })
        .on('data', function(data){
          var json = data.toJSON(),
              person = json.persons.filter(function(entry){ return entry.principal; })[0],
              agent = json.agents[0],
              source = json.sourceDescriptions.filter(function(entry){
                return entry.about === url;
              })[0];

          if(expectedName){
            expect(person.names[0].nameForms[0].fullText).to.equal(expectedName);
          } else {
            expect(person.names[0].nameForms[0].fullText).to.be.a('string').and.not.empty;
          }
          if(expectedId){
            expect(person.id).to.equal(expectedId);
          }
          expect(agent.homepage.resource).to.equal('http://www.ancestry.' + domain.tld);
          expect(source).to.exist;
          done();
        })
        .on('error', done)
        .on('noMatch', function(){
          done(new Error('expected ancestry-record to match ' + url));
        })
        .on('noData', function(){
          done(new Error('expected ancestry-record data on ' + url));
        });
    });
  };
}