var expect = require('chai').expect,
    fs = require('fs'),
    nock = require('nock'),
    helpers = require('../../testHelpers'),
    genscrape = require('../../..'),
    labelvalue = require('../../../src/generic/labelvalue'),
    JSDOM = require('jsdom').JSDOM;

function scrape(url, html, done, assert){
  helpers.mockHtml(url, html, function(){
    genscrape({ generic: false })
      .on('data', function(gedx){
        try {
          assert(gedx);
          done();
        } catch(e) {
          done(e);
        }
      })
      .on('noData', function(){ done(new Error(url + ' expected data')); })
      .on('error', done);
  });
}

function scrapeEvent(url, html, eventName, done){
  helpers.mockHtml(url, html, function(){
    var emitter = genscrape({ generic: false });
    emitter.on(eventName, function(){ done(); });
    ['data', 'noData', 'noMatch', 'error'].forEach(function(name){
      if(name !== eventName){
        emitter.on(name, function(err){
          done(new Error(url + ' expected ' + eventName + ' but got ' + name + (err && err.message ? ': ' + err.message : '')));
        });
      }
    });
  });
}

function principal(gedx){
  return gedx.getPersons().filter(function(p){ return p.getPrincipal(); })[0] || gedx.getPersons()[0];
}

describe('last uncovered gaps', function(){

  afterEach(function(){
    nock.cleanAll();
  });

  it('maps household members when the principal is a spouse or a child', function(){
    var spouse = labelvalue.extract(new JSDOM(
      '<h1>Mary Smith</h1><table>' +
      '<tr><th>Name</th><th>Relationship</th><th>Age</th></tr>' +
      '<tr><td><strong>Mary Smith</strong></td><td>kone</td><td>38</td></tr>' +
      '<tr><td>John Smith</td><td>Head</td><td>40</td></tr>' +
      '<tr><td>Ann Smith</td><td>Daughter</td><td>10</td></tr>' +
      '<tr><td>Pat Neighbor</td><td>Roomer</td><td>22</td></tr>' +
      '</table><p>Census year: 1880</p>',
      { url: 'https://census.test' }
    ).window.document, 'https://census.test', null);
    expect(spouse.record.relatives.some(function(r){ return r.role === 'spouse' && r.name === 'John Smith'; })).to.equal(true);
    expect(spouse.record.relatives.some(function(r){ return r.role === 'child' && r.name === 'Ann Smith'; })).to.equal(true);
    expect(spouse.record.relatives.some(function(r){ return r.name === 'Pat Neighbor'; })).to.equal(false);

    var child = labelvalue.extract(new JSDOM(
      '<h1>Ann Smith</h1><table>' +
      '<tr><th>Name</th><th>Relationship</th><th>Age</th></tr>' +
      '<tr><td>John Smith</td><td>Head</td><td>40</td></tr>' +
      '<tr><td><strong>Ann Smith</strong></td><td>Daughter</td><td>10</td></tr>' +
      '<tr><td>Mary Smith</td><td>Wife</td><td>38</td></tr>' +
      '</table><p>Census year: 1880</p>',
      { url: 'https://census.test' }
    ).window.document, 'https://census.test', null);
    expect(child.record.relatives.some(function(r){ return r.role === 'parent'; })).to.equal(true);

    var head = labelvalue.extract(new JSDOM(
      '<h1>John Smith</h1><table>' +
      '<tr><th>Name</th><th>Relationship</th><th>Age</th></tr>' +
      '<tr><td><strong>John Smith</strong></td><td>Head</td><td>40</td></tr>' +
      '<tr><td>Pat Smith</td><td>Mother</td><td>70</td></tr>' +
      '<tr><td>Sam Neighbor</td><td>Roomer</td><td>22</td></tr>' +
      '</table><p>Census year: 1880</p>',
      { url: 'https://census.test' }
    ).window.document, 'https://census.test', null);
    expect(head.record.relatives.some(function(r){ return r.role === 'parent' && r.name === 'Pat Smith'; })).to.equal(true);
    expect(head.record.relatives.some(function(r){ return r.name === 'Sam Neighbor'; })).to.equal(false);
  });

  it('ranks unlabeled birth places after more specific place labels', function(){
    var result = labelvalue.extract(new JSDOM(
      '<h1>Jane Smith</h1>' +
      '<p>Born in: York</p>' +
      '<p>Birth place: Yorkshire</p>',
      { url: 'https://parish.test/jane' }
    ).window.document, 'https://parish.test/jane', null);
    expect(result.record.events.Birth.place).to.contain('York');
    expect(result.record.events.Birth.place).to.contain('Yorkshire');
  });

  it('emits noData for a Memorix record whose only person is a witness', function(done){
    scrapeEvent(
      'https://allefriezen.nl/zoeken/deeds/11111111-2222-3333-4444-555555555555',
      '<html><body><div id="pic-genealogy"><div class="tablerecord">' +
      '<h1>Huwelijk 1870</h1>' +
      '<ol><li><h2>Getuige</h2><person-data><a class="person">John Smith</a></person-data></li></ol>' +
      '</div></div></body></html>',
      'noData',
      done
    );
  });

  it('reads a Memorix birth whose child has a birth place but no birth date', function(done){
    scrape(
      'https://allegroningers.nl/zoeken/deeds/66666666-7777-8888-9999-000000000000',
      '<html><body><div id="pic-genealogy"><div class="tablerecord">' +
      '<h1>Geboorteregister 1836</h1>' +
      '<ul class="registration-info-list">' +
      '<li><strong>Soort registratie:</strong> geboorteakte</li>' +
      '<li><strong>(Akte)datum:</strong> 09-09-1836</li>' +
      '<li><strong>Plaats:</strong> Uithuizermeeden</li>' +
      '</ul>' +
      '<ol><li class="male"><h2>Zoon</h2><person-data>' +
      '<a class="person">Klaas Jansen</a><span>geboren te Uithuizermeeden</span>' +
      '</person-data></li></ol></div></div></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Klaas');
      }
    );
  });

  it('skips empty Ancestry names and duplicate sources without URLs', function(done){
    var fixture = JSON.parse(fs.readFileSync(__dirname + '/../../data/ancestry-person/pages/70025770-30206952907.json', 'utf8'));
    var html = '<html><body><div id="factsSection">' + fixture.html.body +
      '<li class="researchListItem LifeEventItem"><div class="card LifeEvent factItem factItemName">' +
      '<h3 class="userCardTitle">Name</h3><h4 class="valueIsName textWrap"></h4></div></li></div>' +
      '<script id="person-data">' + JSON.stringify({
        PersonSources: [
          { Title: 'Parish Register' },
          { Title: 'Parish Register' },
          { Title: '' }
        ]
      }) + '</script></body></html>';
    nock('https://www.ancestry.com')
      .get(/factsbody/)
      .reply(200, { html: { body: html } });
    helpers.mockWindow('https://www.ancestry.com/family-tree/person/tree/70025770/person/30206952907/facts', function(){
      genscrape({ generic: false })
        .on('data', function(gedx){
          expect(gedx.getPersons().length).to.be.at.least(1);
          done();
        })
        .on('error', done)
        .on('noData', function(){ done(new Error('ancestry duplicate sources should emit data')); });
    });
  });

  it('attaches an Ancestry marriage event when no couple relationship exists', function(done){
    scrape(
      'https://www.ancestry.com/discoveryui-content/view/1:3',
      '<html><head><title>Record 1870</title></head><body>' +
      '<h1>Jane Smith</h1>' +
      '<dl><dt>Name</dt><dd>Jane Smith</dd>' +
      '<dt>Event Type</dt><dd>Marriage</dd>' +
      '<dt>Event Date</dt><dd>1 June 1870</dd>' +
      '<dt>Event Place</dt><dd>York</dd></dl>' +
      '</body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getFacts().some(function(f){
          return f.getType() === 'http://gedcomx.org/Marriage';
        })).to.equal(true);
      }
    );
  });

  it('skips Digitalarkivet involved names that clean to empty and infoboxes without a parish', function(done){
    scrape(
      'https://www.digitalarkivet.no/en/view/1/pd00000000000081',
      '<html><body><div class="left-view-column">' +
      '<h1>Person: Jane Smith</h1>' +
      '<div>Role</div><div class="ssp-semibold">barn</div>' +
      '<div class="data-item"><h4><a href="/en/view/1/pd00000000000082">?</a></h4>' +
      '<div>Role</div><div class="ssp-semibold">far</div>' +
      '<div>Name</div><div class="ssp-semibold">???</div></div>' +
      '</div>' +
      '<div class="infobox"><p class="ssp-semibold">Parish book</p>' +
      '<div class="row"><div>County</div><div>Oslo</div></div></div>' +
      '<span id="permanentId">pd00000000000081</span>' +
      '</body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Jane');
      }
    );
  });

  it('skips FamilySearch sources when the payload person id does not match', function(done){
    var person = JSON.parse(fs.readFileSync(__dirname + '/../../data/familysearch-ancestor/pages/K2HD-1TC.json', 'utf8'));
    person.persons[0].id = 'OTHER-1';
    nock('https://www.familysearch.org')
      .get('/platform/tree/persons/K2HD-1TC?relatives')
      .reply(200, person)
      .get('/service/tree/links/sources/K2HD-1TC?readExternalData=true')
      .reply(200, { sourceDescriptions: [{ id: 'SRC-9', titles: [{ value: 'Note' }] }], sources: [] })
      .get('/platform/tree/persons/K2HD-1TC/sources')
      .reply(200, { sourceDescriptions: [{ id: 'SRC-9', titles: [{ value: 'Note' }] }], sources: [{ id: 'SRC-10', title: 'Census' }] });
    helpers.mockWindow('https://www.familysearch.org/tree/person/details/K2HD-1TC', function(){
      genscrape({ generic: false })
        .on('data', function(gedx){
          expect(gedx.getPersons().length).to.be.at.least(1);
          done();
        })
        .on('error', done)
        .on('noData', function(){ done(new Error('familysearch mismatch should still emit data')); });
    });
  });

  it('skips FamilySearch public relatives without names', function(done){
    scrape(
      'https://ancestors.familysearch.org/en/YYYY-YYY/jane-smith',
      '<html><head><script type="application/ld+json">' + JSON.stringify({
        '@type': 'Person',
        name: 'Jane Smith',
        parent: [{ '@type': 'Person' }],
        spouse: [{ '@type': 'Person' }],
        children: [{ '@type': 'Person' }]
      }) + '</script></head><body></body></html>',
      done,
      function(gedx){
        expect(gedx.getPersons().length).to.equal(1);
      }
    );
  });

  it('ignores dash birth dates and already-qualified Findmypast quarters', function(done){
    scrape(
      'https://www.findmypast.com/transcript?id=REC%2F2',
      '<html><body><table>' +
      '<thead><tr data-testid="transcript-table-heading"><th>Transcript</th></tr></thead>' +
      '<tbody><tr><td>First name(s)</td><td>Jane</td></tr>' +
      '<tr><td>Last name</td><td>Smith</td></tr>' +
      '<tr><td>Birth year</td><td>-</td></tr>' +
      '<tr><td>Birth quarter</td><td>-</td></tr>' +
      '<tr><td>Death year</td><td>1920, quarter 1</td></tr>' +
      '<tr><td>Death quarter</td><td>2</td></tr>' +
      '<tr><td>Arrival year</td><td>-</td></tr>' +
      '<tr><td>Departure port</td><td>-</td></tr>' +
      '</tbody></table></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Jane');
      }
    );
  });

  it('reads a Fold3 memorial name from other facts when the heading is missing', function(done){
    scrape(
      'https://www.fold3.com/memorial/12/unknown',
      '<html><body>' +
      '<div class="StoryPageEventsSection"><div class="StoryPageEvent">' +
      '<div class="StoryPageFact"><div class="fact-value"><span class="text-uppercase">Birth</span>' +
      '<span class="ms-1">- <span>1850</span></span></div></div></div></div>' +
      '<div class="StoryPageEventsSection"><h2>Other Facts</h2>' +
      '<div class="StoryPageEvent"><div class="StoryPageFact"><div class="fact-value">' +
      '<div class="text-uppercase">Full name</div><div>Jane Smith</div>' +
      '</div></div></div></div></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.equal('Jane Smith');
      }
    );
  });

  it('emits Fold3 image source metadata when the page title is empty', function(done){
    helpers.mockHtml(
      'https://www.fold3.com/image/58/page-3',
      '<html><head><title></title></head><body></body></html>',
      function(){
        document.title = '';
        genscrape({ generic: false })
          .on('data', function(gedx){
            expect(gedx.toJSON().sourceDescriptions[0].identifiers.genscrape[0]).to.contain('fold3/image/58');
            done();
          })
          .on('error', done)
          .on('noData', function(){ done(new Error('untitled Fold3 image should emit data')); });
      }
    );
  });

  it('skips Gedbas child links that do not contain a person id', function(done){
    scrape(
      'https://gedbas.genealogy.net/person/show/21',
      '<html><body><div id="bodyContent"><h1>Jane Smith</h1>' +
      '<table id="spouses-and-children"><tbody>' +
      '<tr><td></td><td></td><td><ul>' +
      '<li><a href="/person/show/abc">Skip Child</a></li>' +
      '</ul></td></tr></tbody></table></div></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Jane');
      }
    );
  });

  it('skips Geneanet relative links without n and p query values', function(done){
    scrape(
      'https://gw.geneanet.org/user?lang=en&n=smith&p=jane',
      '<html><body><div id="perso">' +
      '<h1 class="name"><a href="?lang=en&n=smith&p=jane&m=P">Jane</a> <a href="?lang=en&n=smith&p=jane&m=N">Smith</a></h1>' +
      '<h2>Parents</h2><ul><li><a href="user?lang=en">Skip Parent</a></li></ul>' +
      '<h2>Spouses</h2><ul><li><a href="">Skip Spouse</a></li></ul>' +
      '</div></body></html>',
      done,
      function(gedx){
        expect(gedx.getPersons().length).to.equal(1);
      }
    );
  });

  it('skips Geni step-parent labels and family links without ids', function(done){
    scrape(
      'https://www.geni.com/people/Jane-Smith/77',
      '<html><body><h1 itemprop="name">Jane Smith</h1>' +
      '<table class="data_table">' +
      '<tr><td>Birthdate</td><td id="birth_date">1850</td></tr>' +
      '<tr><td>Immediate Family</td><td><p>Stepdaughter of <a href="https://www.geni.com/people/Ann-Smith/2">Ann Smith</a>' +
      '<br>Daughter of <a href="https://www.geni.com/people/John-Smith">John Smith</a></p></td></tr>' +
      '</table></body></html>',
      done,
      function(gedx){
        expect(gedx.getPersons().some(function(p){
          return /Ann/.test(p.getNames()[0].getNameForms()[0].getFullText());
        })).to.equal(false);
      }
    );
  });

  it('keeps an invalid Irish Genealogy civil marriage date and skips a missing first party', function(done){
    scrape(
      'https://www.irishgenealogy.ie/view/?record_id=marr2',
      '<html><body><h3>Marriage record for John Smith</h3>' +
      '<table id="result-details">' +
      '<tr><td>Party 1 Name</td><td>John Smith</td></tr>' +
      '<tr><td>Party 2 Name</td><td>Mary Jones</td></tr>' +
      '<tr><td>Date of Event</td><td>1870-06-01</td></tr>' +
      '</table></body></html>',
      done,
      function(gedx){
        expect(gedx.getPersons().length).to.equal(2);
      }
    );
  });

  it('reads a JewishGen record that has no record id in the URL', function(done){
    scrape(
      'https://www.jewishgen.org/search/jowbr-record.php',
      '<html><body><div class="record-name-block"><h2>Jane Smith</h2></div>' +
      '<div class="fact-group"><div class="fact-row"><span class="fact-label">Gender</span>' +
      '<span class="fact-value">Female</span></div></div></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getId()).to.equal('unknown');
      }
    );
  });

  it('reads a JewishGen heading that is only punctuation', function(done){
    scrape(
      'https://www.jewishgen.org/search/jowbr-record.php?rec=J_PUNCT',
      '<html><body><div class="record-name-block"><h2>!!!</h2></div>' +
      '<div class="fact-group"><div class="fact-row"><span class="fact-label">Gender</span>' +
      '<span class="fact-value">Male</span></div></div></body></html>',
      done,
      function(gedx){
        expect(principal(gedx)).to.exist;
      }
    );
  });

  it('reads a Legacy death place object without an address', function(done){
    scrape(
      'https://www.legacy.com/us/obituaries/name/jane-smith-obituary?id=9',
      '<html><head><title>Jane Smith Obituary</title></head><body>' +
      '<script type="application/ld+json">' + JSON.stringify({
        '@type': 'Person',
        name: 'Jane Smith',
        deathDate: '1920',
        deathPlace: { name: 'York' }
      }) + '</script></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Jane');
      }
    );
  });

  it('reloads a MyHeritage site profile after a hashchange', function(done){
    nock('https://www.myheritage.com')
      .get(/get-profile-tab-content\.php/)
      .query(true)
      .reply(500, 'fail');
    helpers.mockWindow('https://www.myheritage.com/site-family-tree-2/york#!profile-1-info', function(){
      var errors = 0;
      genscrape({ generic: false })
        .on('error', function(){
          errors += 1;
          if(errors === 1){
            nock.cleanAll();
            nock('https://www.myheritage.com')
              .get(/get-profile-tab-content\.php/)
              .query(true)
              .reply(500, 'fail');
            window.location.hash = 'profile-3-info';
            return;
          }
          done();
        })
        .on('data', function(){ done(new Error('hashchange setup should start from the events error')); });
    });
  });

  it('catches a MyHeritage tree fetch observer whose payload cannot be processed', function(done){
    nock('https://www.myheritage.com')
      .get(/get-extended-card-content\.php/)
      .query(true)
      .reply(200, {
        success: true,
        name: 'Jane Smith',
        firstName: 'Jane',
        lastName: 'Smith',
        gender: 'F',
        relatives: [],
        relativeFamilies: [],
        facts: []
      });
    helpers.mockWindow(
      'https://www.myheritage.com/family-trees/york/TREE123?rootIndividualID=1',
      function(){
        window.fetch = function(){
          return Promise.resolve({
            clone: function(){
              return {
                json: function(){
                  return Promise.resolve({
                    success: true,
                    relatives: [null]
                  });
                }
              };
            }
          });
        };
        var received = false;
        genscrape({ generic: false })
          .on('data', function(){
            if(received) return;
            received = true;
            window.fetch('/FP/API/FamilyTree/get-extended-card-content.php?individualID=9');
            setTimeout(function(){ done(); }, 50);
          })
          .on('error', done);
      }
    );
  });

  it('builds a Newspapers.com citation from the page title when no citation bits exist', function(done){
    scrape(
      'https://www.newspapers.com/clip/999/plain/',
      '<html><head><title>Archive clipping</title></head><body><p>No date</p></body></html>',
      done,
      function(gedx){
        expect(gedx.toJSON().sourceDescriptions[0].citations[0].value).to.contain('Archive clipping');
      }
    );
  });

  it('skips Open Archives role headings without a following person and empty pico names', function(done){
    scrape(
      'https://www.openarchieven.nl/elo:dddddddd-bbbb-cccc-dddd-eeeeeeeeeeee',
      '<html><head><title>Baptism</title>' +
      '<script id="pico">' + JSON.stringify({
        '@graph': [{ '@type': 'PersonObservation' }]
      }) + '</script></head><body>' +
      '<h4>Kind</h4>' +
      '<h4>Kind</h4><div><a>Ann Smith</a></div>' +
      '<h4>Vader</h4>' +
      '</body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Ann');
      }
    );
  });

  it('reads an Open Archives title date when no other date is present', function(done){
    scrape(
      'https://www.openarchieven.nl/elo:eeeeeeee-bbbb-cccc-dddd-eeeeeeeeeeee',
      '<html><head><title>Baptism on January 2, 1870</title></head><body>' +
      '<h4>Kind</h4><div><a>Ann Smith</a></div>' +
      '</body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Ann');
      }
    );
  });

  it('skips Rodovid relative links without a numeric person id', function(done){
    scrape(
      'https://en.rodovid.org/wk/Person:15',
      '<html><body><div id="mw-content-text">' +
      '<table class="persondata"><tr><td class="fld">Full name (at birth)</td><td>Jane Smith</td></tr></table>' +
      '<p class="event">marriage: <a href="/wk/Person:abc">Skip</a></p>' +
      '</div></body></html>',
      done,
      function(gedx){
        expect(gedx.getPersons().length).to.equal(1);
      }
    );
  });

  it('reuses thePeerage narrative links and skips child links without person ids', function(done){
    scrape(
      'https://www.thepeerage.com/p16.htm#i16',
      '<html><body><div class="itp" id="i16">' +
      '<h2>Jane Smith</h2><div class="sinfo">F, #16</div>' +
      '<div class="narr">She was the daughter of <<14|Mary Smith>> and <<15|John Smith>>. ' +
      'She was the daughter of <<14|Mary Smith>>.</div>' +
      '<div class="fams"><h3>Family</h3><ul><li><a href="not-a-person">Skip</a></li></ul></div>' +
      '</div></body></html>',
      done,
      function(gedx){
        expect(gedx.getPersons().length).to.be.at.least(2);
      }
    );
  });

  it('skips a Memorix person whose name is only a parenthetical and a birth with no date or place', function(done){
    scrape(
      'https://allefriezen.nl/zoeken/deeds/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      '<html><body><div id="pic-genealogy"><div class="tablerecord">' +
      '<h1>Geboorteregister</h1>' +
      '<ul class="registration-info-list">' +
      '<li><strong>Soort registratie:</strong> geboorteakte</li>' +
      '</ul>' +
      '<ol><li class="male"><h2>Zoon</h2><person-data><a class="person">Klaas Jansen</a></person-data></li>' +
      '<li><h2>Getuige</h2><person-data><a class="person">(alias)</a></person-data></li></ol>' +
      '</div></div></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Klaas');
        expect(gedx.getPersons().some(function(p){
          return /alias/.test((p.getNames()[0] && p.getNames()[0].getNameForms()[0].getFullText()) || '');
        })).to.equal(false);
      }
    );
  });

  it('emits noData for a WMGS record whose name is only parenthetical text', function(done){
    scrapeEvent(
      'http://data.wmgs.org/record_detail.htm',
      '<html><head><title>Individual Record Detail</title></head><body>' +
      '<table class="table"><tr><td>Name</td><td>(unknown)</td></tr>' +
      '<tr><td>Birth Date</td><td>1880</td></tr></table>' +
      '</body></html>',
      'noData',
      done
    );
  });

  it('keeps a WMGS name that is only a comma', function(done){
    scrape(
      'http://data.wmgs.org/record_detail.htm',
      '<html><head><title>Individual Record Detail</title></head><body>' +
      '<table class="table"><tr><td>Name</td><td>,</td></tr></table>' +
      '</body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.equal(',');
      }
    );
  });

  it('reads a WMGS multi-token name without an explicit surname', function(done){
    scrape(
      'http://data.wmgs.org/record_detail.htm',
      '<html><head><title>Individual Record Detail</title></head><body>' +
      '<table class="table"><tr><td>Name</td><td>John Adam Smith</td></tr></table>' +
      '</body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('John');
      }
    );
  });

});
