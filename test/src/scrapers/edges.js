var expect = require('chai').expect,
    nock = require('nock'),
    helpers = require('../../testHelpers'),
    genscrape = require('../../../');

function expectEvent(url, html, eventName, done, extra){
  helpers.mockHtml(url, html, function(){
    var emitter = genscrape({ generic: false });
    emitter.on(eventName, function(payload){
      if(extra){
        extra(payload);
      }
      done();
    });
    ['data', 'noData', 'noMatch', 'error'].forEach(function(name){
      if(name !== eventName){
        emitter.on(name, function(err){
          done(new Error(url + ' expected ' + eventName + ' but got ' + name + (err && err.message ? ': ' + err.message : '')));
        });
      }
    });
  });
}

describe('scraper edge cases', function(){

  afterEach(function(){
    nock.cleanAll();
  });

  var emptyPages = [
    ['abmc', 'https://www.abmc.gov/profile/jane-smith'],
    ['austcemindex', 'https://austcemindex.com/inscription?id=1'],
    ['awm', 'https://www.awm.gov.au/collection/R1'],
    ['cvwm', 'https://www.veterans.gc.ca/eng/remembrance/memorials/canadian-virtual-war-memorial/detail/1'],
    ['digitalarkivet', 'https://www.digitalarkivet.no/en/census/person/pf01000000000001'],
    ['familysearch ancestors public', 'https://ancestors.familysearch.org/en/XXXX-XXX/jane-smith'],
    ['familytreenow', 'https://www.familytreenow.com/records/people/id/abc'],
    ['findmypast record', 'https://search.findmypast.com/record?id=1'],
    ['fold3', 'https://www.fold3.com/memorial/1/jane-smith'],
    ['freecen', 'https://www.freecen.org.uk/search_records/aaaaaaaaaaaaaaaaaaaaaaaa'],
    ['freereg', 'https://www.freereg.org.uk/search_records/bbbbbbbbbbbbbbbbbbbbbbbb'],
    ['gedbas', 'https://gedbas.genealogy.net/person/show/1'],
    ['genealogieonline', 'https://www.genealogieonline.nl/en/genealogie/I1.php'],
    ['geneanet', 'https://gw.geneanet.org/user?lang=en&n=smith&p=jane'],
    ['geni', 'https://www.geni.com/people/Jane-Smith/1'],
    ['irishgenealogy', 'https://www.irishgenealogy.ie/view/?record_id=abc'],
    ['jewishgen', 'https://www.jewishgen.org/search/jowbr-record.php?rec=J_TEST_1'],
    ['legacy', 'https://www.legacy.com/us/obituaries/name/jane-smith-obituary?id=1'],
    ['newspapers', 'https://www.newspapers.com/image/1'],
    ['openarch', 'https://www.openarchieven.nl/elo:00000000-0000-0000-0000-000000000000'],
    ['rodovid', 'https://en.rodovid.org/wk/Person:1'],
    ['thepeerage', 'https://www.thepeerage.com/p1.htm'],
    ['wiewaswie', 'https://www.wiewaswie.nl/nl/detail/1'],
    ['wikitree', 'https://www.wikitree.com/wiki/Smith-1'],
    ['wmgs search', 'http://data.wmgs.org/'],
    ['allefriezen', 'https://allefriezen.nl/zoeken/deeds/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'],
    ['allegroningers', 'https://www.allegroningers.nl/zoeken-op-naam/deeds/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'],
    ['ancestry record', 'https://www.ancestry.com/discoveryui-content/view/1:2'],
    ['myheritage tree missing person', 'https://www.myheritage.com/family-trees/york/TREE123']
  ];

  emptyPages.forEach(function(entry){
    it('emits noData for an empty ' + entry[0] + ' page', function(done){
      expectEvent(entry[1], '<html><head><title></title></head><body></body></html>', 'noData', done);
    });
  });

  it('emits noData when Archieven.nl never loads a record', function(done){
    this.timeout(15000);
    expectEvent(
      'https://www.archieven.nl/nl/zoeken?mivast=0&mizig=100&miadt=0&miaet=1&micode=TEST&minr=1',
      '<html><body></body></html>',
      'noData',
      done
    );
  });

  it('emits noMatch for a Find A Grave URL that is not a memorial', function(done){
    expectEvent('https://www.findagrave.com/cgi-bin/fg.cgi?page=csr&GRid=1', '<html></html>', 'noMatch', done);
  });

  it('emits error when BillionGraves props cannot be parsed', function(done){
    expectEvent(
      'https://billiongraves.com/grave/Jane-Smith/1',
      '<html><body><div id="props">not-base64</div></body></html>',
      'error',
      done
    );
  });

  it('emits error when a MyHeritage record page has no title element', function(done){
    expectEvent(
      'https://www.myheritage.com/research/record-1-1',
      '<html><body></body></html>',
      'error',
      done
    );
  });

  it('emits noData for findmypast trees without a focused person', function(done){
    expectEvent('http://tree.findmypast.com/#/tree', '<html></html>', 'noData', done);
  });

  it('emits noData for FamilySearch tree pages that are not a person view', function(done){
    expectEvent('https://www.familysearch.org/tree/pedigree/landscape/K2HD-1TC', '<html></html>', 'noData', done);
  });

  it('emits ancestry person API errors and empty fact bodies', function(done){
    nock('https://www.ancestry.com')
      .get(/\/family-tree\/person\/tree\/1\/person\/2\/content\/factsbody/)
      .reply(200, { HasError: true, ErrorMessage: 'gone', FailurePoint: 'facts' });

    helpers.mockWindow('https://www.ancestry.com/family-tree/person/tree/1/person/2/facts', function(){
      genscrape({ generic: false })
        .on('error', function(err){
          expect(err).to.equal('gone');
          nock.cleanAll();
          nock('https://www.ancestry.com')
            .get(/\/family-tree\/person\/tree\/1\/person\/2\/content\/factsbody/)
            .reply(200, { html: {} });
          helpers.mockWindow('https://www.ancestry.com/family-tree/person/tree/1/person/2/facts', function(){
            genscrape({ generic: false })
              .on('noData', function(){ done(); })
              .on('error', done)
              .on('data', function(){ done(new Error('empty facts should be noData')); });
          });
        })
        .on('data', function(){ done(new Error('API error should not emit data')); });
    });
  });

  it('emits ancestry person HTTP errors', function(done){
    nock('https://www.ancestry.co.uk')
      .get(/factsbody/)
      .reply(500, 'fail');
    helpers.mockWindow('https://www.ancestry.co.uk/family-tree/person/tree/1/person/2/facts', function(){
      genscrape({ generic: false })
        .on('error', function(){ done(); })
        .on('data', function(){ done(new Error('HTTP error should not emit data')); });
    });
  });

  it('emits FamilySearch record HTTP errors', function(done){
    nock('https://www.familysearch.org')
      .get('/ark:/61903/1:1:TEST-ERR')
      .reply(500, 'fail');
    helpers.mockWindow('https://www.familysearch.org/ark:/61903/1:1:TEST-ERR', function(){
      genscrape({ generic: false })
        .on('error', function(){ done(); })
        .on('data', function(){ done(new Error('HTTP error should not emit data')); });
    });
  });

  it('emits FamilySearch ancestor HTTP errors', function(done){
    nock('https://www.familysearch.org')
      .get('/platform/tree/persons/ERR-1?relatives')
      .reply(500, 'fail');
    helpers.mockWindow('https://www.familysearch.org/tree/person/details/ERR-1', function(){
      genscrape({ generic: false })
        .on('error', function(){ done(); })
        .on('data', function(){ done(new Error('HTTP error should not emit data')); });
    });
  });

  it('emits findmypast tree API errors and empty relation objects', function(done){
    nock('http://tree.findmypast.com')
      .get(/\/api\/proxy\/get/)
      .reply(500, 'fail');
    helpers.mockWindow('http://tree.findmypast.com/#/tree/T1/12/pedigree', function(){
      genscrape({ generic: false })
        .on('error', function(){
          nock.cleanAll();
          nock('http://tree.findmypast.com')
            .get(/\/api\/proxy\/get/)
            .reply(200, {});
          helpers.mockWindow('http://tree.findmypast.com/#/tree/T1/12/pedigree', function(){
            genscrape({ generic: false })
              .on('noData', function(){ done(); })
              .on('error', done)
              .on('data', function(){ done(new Error('empty relations should be noData')); });
          });
        })
        .on('data', function(){ done(new Error('API error should not emit data')); });
    });
  });

  it('retries MyHeritage tree profiles in DF after an English failure', function(done){
    nock('https://www.myheritage.com')
      .get(/get-extended-card-content\.php/)
      .query(true)
      .reply(500, 'fail')
      .get(/get-extended-card-content\.php/)
      .query(true)
      .reply(200, {
        success: true,
        name: 'Jane Smith',
        firstName: 'Jane',
        lastName: 'Smith',
        gender: 'F',
        relatives: [],
        facts: []
      });

    helpers.mockWindow(
      'https://www.myheritage.com/family-trees/york/TREE123?rootIndividualID=1000001',
      function(){
        var received = false;
        genscrape({ generic: false })
          .on('data', function(gedx){
            if(received){
              return;
            }
            received = true;
            var person = gedx.getPersons().filter(function(p){ return p.getPrincipal(); })[0];
            expect(person.getNames()[0].getNameForms()[0].getFullText()).to.contain('Jane');
            done();
          })
          .on('error', done)
          .on('noData', function(){ done(new Error('DF retry should emit data')); });
      }
    );
  });

  it('emits noData when both MyHeritage tree language requests fail to return a profile', function(done){
    nock('https://www.myheritage.com')
      .get(/get-extended-card-content\.php/)
      .query(true)
      .reply(200, { success: false })
      .get(/get-extended-card-content\.php/)
      .query(true)
      .reply(200, { success: false });

    helpers.mockWindow(
      'https://www.myheritage.com/family-trees/york/TREE123?rootIndividualID=1000001',
      function(){
        genscrape({ generic: false })
          .on('noData', function(){ done(); })
          .on('data', function(){ done(new Error('unusable profiles should be noData')); })
          .on('error', done);
      }
    );
  });

  it('reads a WMGS detail page with cemetery, notes, and Last, First names', function(done){
    helpers.mockHtml(
      'http://data.wmgs.org/record_detail.htm',
      '<html><head><title>Individual Record Detail</title></head><body>' +
      '<table class="table">' +
      '<tr><td>Name</td><td>Smith, Jane (nee Jones)</td></tr>' +
      '<tr><td>Gender</td><td>Female</td></tr>' +
      '<tr><td>Dates</td><td>1850-1920</td></tr>' +
      '<tr><td>Cemetery</td><td>Oak Hill</td></tr>' +
      '<tr><td>Notes</td><td>Buried with family</td></tr>' +
      '</table></body></html>',
      function(){
        genscrape({ generic: false })
          .on('data', function(gedx){
            var person = gedx.getPersons()[0];
            expect(person.getGender().getType()).to.equal('http://gedcomx.org/Female');
            expect(person.getFacts().some(function(f){ return /Burial$/.test(f.getType()); })).to.equal(true);
            expect(person.getNotes()[0].getText()).to.contain('family');
            done();
          })
          .on('noData', function(){ done(new Error('expected WMGS data')); })
          .on('error', done);
      }
    );
  });

  it('reads a JewishGen heading without a strong surname tag', function(done){
    helpers.mockHtml(
      'https://www.jewishgen.org/search/jowbr-record.php?rec=J_TEST_2',
      '<html><body>' +
      '<div id="jowbr-heading">JOWBR</div>' +
      '<div class="record-name-block"><h2>SMITH, Jane</h2></div>' +
      '<table><tr><td>Gender</td><td>Female</td></tr>' +
      '<tr><td>Birth Date</td><td>1850</td></tr>' +
      '<tr><td>Death Date</td><td>1920</td></tr></table>' +
      '</body></html>',
      function(){
        genscrape({ generic: false })
          .on('data', function(gedx){
            var person = gedx.getPersons().filter(function(p){ return p.getPrincipal(); })[0];
            expect(person.getNames()[0].getNameForms()[0].getFullText()).to.contain('Jane');
            done();
          })
          .on('noData', function(){ done(new Error('expected JewishGen data')); })
          .on('error', done);
      }
    );
  });

  it('reads a Memorix death deed with a female deceased and remarks', function(done){
    helpers.mockHtml(
      'https://www.allegroningers.nl/zoeken-op-naam/deeds/bbbbbbbb-cccc-dddd-eeee-ffffffffffff',
      '<html><body><div id="pic-genealogy"><div class="tablerecord">' +
      '<h1>Overlijdensregister 1900</h1>' +
      '<ul class="registration-info-list">' +
      '<li><strong>Soort registratie:</strong> overlijdensakte</li>' +
      '<li><strong>Datum:</strong> 01-01-1900</li>' +
      '<li><strong>Plaats:</strong> Groningen</li>' +
      '</ul>' +
      '<p class="pic-diversen">Remarks: widow</p>' +
      '<ol><li class="female"><h2>Overledene</h2><person-data>' +
      '<a class="person">Jane Jansen (naaister)</a> geboren op 01-01-1850 te Groningen' +
      '</person-data></li>' +
      '<li class="male"><h2>Vader</h2><person-data><a class="person">John Jansen</a></person-data></li>' +
      '<li class="female"><h2>Moeder</h2><person-data><span class="person">Mary Jansen</span></person-data></li>' +
      '</ol><aside class="record-source">Source citation: Groninger Archieven</aside>' +
      '</div></div></body></html>',
      function(){
        genscrape({ generic: false })
          .on('data', function(gedx){
            var person = gedx.getPersons().filter(function(p){ return p.getPrincipal(); })[0];
            expect(person.getGender().getType()).to.equal('http://gedcomx.org/Female');
            expect(person.getFacts().some(function(f){ return /Death$/.test(f.getType()); })).to.equal(true);
            done();
          })
          .on('noData', function(){ done(new Error('expected death deed data')); })
          .on('error', done);
      }
    );
  });

  it('reads an Open Archives current-layout baptism without schema.org markup', function(done){
    helpers.mockHtml(
      'https://www.openarchieven.nl/elo:11111111-2222-3333-4444-555555555555',
      '<html><body>' +
      '<h1>Baptism Jane Jansen</h1>' +
      '<h4>Kind</h4><div><a>Jane Jansen</a></div>' +
      '<h4>Vader</h4><div><a>John Jansen</a></div>' +
      '<h4>Moeder</h4><div><a>Mary Jansen</a></div>' +
      '</body></html>',
      function(){
        genscrape({ generic: false })
          .on('data', function(gedx){
            expect(gedx.getPersons().length).to.be.at.least(1);
            done();
          })
          .on('noData', function(){ done(new Error('expected Open Archives current layout data')); })
          .on('error', done);
      }
    );
  });

  it('reads a thePeerage page without a URL hash using summary dates', function(done){
    helpers.mockHtml(
      'https://www.thepeerage.com/p91.htm',
      '<html><body><div class="itp" id="i91">' +
      '<h2>Jane Smith</h2>' +
      '<div class="sinfo">F, #91, b. 21 May 1772, d. 12 October 1863</div>' +
      '<div class="narr"><span class="fn">Jane</span> <span class="surname">Smith</span></div>' +
      '</div></body></html>',
      function(){
        genscrape({ generic: false })
          .on('data', function(gedx){
            var person = gedx.getPersons().filter(function(p){ return p.getPrincipal(); })[0];
            expect(person.getGender().getType()).to.equal('http://gedcomx.org/Female');
            expect(person.getFacts().some(function(f){ return /Birth$/.test(f.getType()); })).to.equal(true);
            done();
          })
          .on('noData', function(){ done(new Error('expected thePeerage data')); })
          .on('error', done);
      }
    );
  });

  it('reads a Digitalarkivet confirmation with a female gender code', function(done){
    helpers.mockHtml(
      'https://www.digitalarkivet.no/en/view/12/pk00000000000001',
      '<html><body><div class="left-view-column">' +
      '<h1>Person: Jane Smith</h1>' +
      '<div>Gender</div><div class="ssp-semibold">k</div>' +
      '<div>Given name</div><div class="ssp-semibold">Jane</div>' +
      '<div>Last name</div><div class="ssp-semibold">Smith</div>' +
      '</div></body></html>',
      function(){
        genscrape({ generic: false })
          .on('data', function(gedx){
            var person = gedx.getPersons()[0];
            expect(person.getNames().length).to.be.at.least(1);
            done();
          })
          .on('noData', function(){ done(new Error('expected Digitalarkivet data')); })
          .on('error', done);
      }
    );
  });

  it('reads a Newspapers.com clipping with an obituary heading', function(done){
    helpers.mockHtml(
      'https://www.newspapers.com/clip/123/obituary-for-jane-smith/',
      '<html><head><title>Obituary for Jane Smith - The Daily News</title>' +
      '<meta property="og:description" content="Obituary for Jane Smith from The Daily News dated Oct 10, 1916, page 14">' +
      '</head><body><h1>Obituary for Jane Smith</h1></body></html>',
      function(){
        genscrape({ generic: false })
          .on('data', function(gedx){
            var person = gedx.getPersons().filter(function(p){ return p.getPrincipal(); })[0];
            expect(person.getNames()[0].getNameForms()[0].getFullText()).to.contain('Jane Smith');
            done();
          })
          .on('noData', function(){ done(new Error('expected Newspapers.com data')); })
          .on('error', done);
      }
    );
  });

});
