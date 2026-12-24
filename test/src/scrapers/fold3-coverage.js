var expect = require('chai').expect,
    helpers = require('../../testHelpers'),
    genscrape = require('../../..');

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

function scrapeEvent(url, html, eventName, done, extra){
  helpers.mockHtml(url, html, function(){
    var emitter = genscrape({ generic: false });
    emitter.on(eventName, function(payload){
      try {
        if(extra) extra(payload);
        done();
      } catch(e) {
        done(e);
      }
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

function hydrate(payload){
  return '<script id="hydrate-data" type="application/json">' + JSON.stringify(payload) + '</script>';
}

function principal(gedx){
  return gedx.getPersons().filter(function(p){ return p.getPrincipal(); })[0] || gedx.getPersons()[0];
}

function fact(person, type){
  return (person.getFacts() || []).filter(function(f){ return f.getType() === type; })[0];
}

describe('fold3 remaining coverage', function(){

  it('reads memorial hydrate vitals, gender, gold star, and cemetery place', function(done){
    scrape(
      'https://www.fold3.com/memorial/42/jane-smith',
      '<html><body>' + hydrate({
        F3_COMPONENT_DATA: {
          memorialContent: {
            metadata: { id: { objectId: '42' } },
            elements: [
              null,
              { element: { type: 'full-name', value: 'Jane Smith' } },
              { element: { type: 'full-name', value: 'Janet Smith' } },
              { element: { type: 'gender', value: 'Female' } },
              { element: { type: 'date.birth', value: '1 Jan 1920' } },
              { element: { type: 'place.birth', value: 'York' } },
              { element: { type: 'date.death', value: '2 Feb 1944' } },
              { element: { type: 'place.death', value: 'France' } },
              { element: { type: 'date.burial', value: '3 Mar 1944' } },
              { element: { type: 'place.burial', value: 'Normandy American Cemetery' } },
              { element: { type: 'military.gold-star', value: 'yes' } },
              { element: { type: 'military.gold-star', value: 'no' } },
              { element: { type: 'place.military', value: 'Normandy American Cemetery' } },
              { element: { type: 'unknown', value: '   ' } },
              { element: { type: 'gender', value: '' } }
            ]
          }
        }
      }) + '</body></html>',
      done,
      function(gedx){
        var person = principal(gedx);
        expect(person.getGender().getType()).to.equal('http://gedcomx.org/Female');
        expect(fact(person, 'http://gedcomx.org/Birth').getDate().getOriginal()).to.equal('1 Jan 1920');
        expect(fact(person, 'http://gedcomx.org/Death').getPlace().getOriginal()).to.equal('France');
        expect(fact(person, 'http://gedcomx.org/Burial').getDate().getOriginal()).to.equal('3 Mar 1944');
        expect(fact(person, 'http://gedcomx.org/MilitaryAward').getValue()).to.equal('Gold Star');
      }
    );
  });

  it('falls back to the memorial DOM when hydrate JSON is invalid', function(done){
    scrape(
      'https://www.fold3.com/memorial/7/jane-smith',
      '<html><head><meta property="og:title" content="Jane Smith : PERSON - Fold3"></head><body>' +
      '<script id="hydrate-data">{bad</script>' +
      '<div class="StoryPageEventsSection">' +
      '<div class="StoryPageEvent"><h3 class="event-label"><span class="text-uppercase">Marriage</span></h3>' +
      '<div class="StoryPageFact"><div class="fact-value"><span class="text-uppercase">Marriage</span>' +
      '<span class="ms-1">- <span>1 June 1940</span></span></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div>York, England</div></div></div></div>' +
      '<div class="StoryPageEvent"><div class="StoryPageFact"></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><span class="text-uppercase">Death</span>' +
      '<span class="ms-1">- <span>1944</span></span></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div>Killed in Action</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div>France</div></div></div></div>' +
      '<div class="StoryPageEvent"><h3 class="event-label">Burial</h3>' +
      '<div class="StoryPageFact"><div class="fact-value"><div>Buried at:</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div>Normandy American Cemetery</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div>Colleville, France</div></div></div></div>' +
      '</div>' +
      '<div class="StoryPageEventsSection"><h2>Other Facts</h2>' +
      '<div class="StoryPageEvent">' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Also known as</div><div>Janie</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Maiden name</div><div>Jones</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Gender</div><div>F</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Father</div><div>John Smith</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Mother</div><div>Mary Smith</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Father</div><div>John Smith</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Son</div><div>Tom Smith</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Daughter</div><div>Ann Smith</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Child</div><div>Pat Smith</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Husband</div><div>Bob Jones</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Spouse</div><div>Bob Jones</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Partner</div><div>Sam Doe</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Place of residence</div><div>York</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">State of residence</div><div>Yorkshire</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Occupation</div><div>Nurse</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Religion</div><div>Church of England</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Race or ethnicity</div><div>White</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Unknown</div><div>skip</div></div></div>' +
      '<div class="StoryPageFact"></div>' +
      '</div></div></body></html>',
      done,
      function(gedx){
        var person = principal(gedx);
        expect(person.getNames().length).to.be.at.least(2);
        expect(fact(person, 'http://gedcomx.org/Marriage')).to.exist;
        expect(fact(person, 'http://gedcomx.org/Occupation').getValue()).to.equal('Nurse');
        expect(gedx.getPersons().length).to.be.at.least(6);
      }
    );
  });

  it('reads a memorial name from a plain heading and enlistment rank fallback', function(done){
    scrape(
      'https://www.fold3.com/memorial/8/john-smith',
      '<html><body><h1>John Smith</h1>' +
      '<div class="StoryPageEventsSection">' +
      '<div class="StoryPageEvent military-service-event">' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Rank</div><div>Sergeant</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Unit</div><div>1st Infantry</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Awards</div><div>Purple Heart, Bronze Star</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Place</div><div>England</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Place</div><div>France</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value">unlabeled</div></div>' +
      '</div></div>' +
      hydrate({ F3_COMPONENT_DATA: { content: { elements: 'nope' } } }) +
      '</body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.equal('John Smith');
      }
    );
  });

  it('uses casualty details and a cemetery military place when death and burial are missing', function(done){
    scrape(
      'https://www.fold3.com/memorial/9/john-smith',
      '<html><body>' + hydrate({
        F3_COMPONENT_DATA: {
          content: {
            elements: [
              { element: { type: 'full-name', value: 'John Smith' } },
              { element: { type: 'date.military.casualty', value: '8 Nov 1943' } },
              { element: { type: 'place.military.casualty', value: 'Italy' } },
              { element: { type: 'military.casualty.cause', value: 'Killed in Action' } },
              { element: { type: 'place.military', value: 'Sicily-Rome American Cemetery' } },
              { element: { type: 'military.rank.enlistment', value: 'Private' } },
              { element: { type: 'date.military.enlistment', value: '1942' } },
              { element: { type: 'place.military.enlistment', value: 'Houston' } }
            ]
          }
        }
      }) + '</body></html>',
      done,
      function(gedx){
        var person = principal(gedx);
        expect(fact(person, 'http://gedcomx.org/Death').getValue()).to.equal('Killed in Action');
        expect(fact(person, 'http://gedcomx.org/Burial').getPlace().getOriginal()).to.contain('Cemetery');
        expect(fact(person, 'http://gedcomx.org/MilitaryService').getValue()).to.contain('Private');
      }
    );
  });

  it('emits noData for a memorial with no name or facts', function(done){
    scrapeEvent(
      'https://www.fold3.com/memorial/10/unknown',
      '<html><body><p>No memorial</p></body></html>',
      'noData',
      done
    );
  });

  it('emits an error when memorial DOM parsing throws', function(done){
    helpers.mockHtml(
      'https://www.fold3.com/memorial/11/jane-smith',
      '<html><body><h1 class="page-title">Jane Smith</h1></body></html>',
      function(){
        document.querySelectorAll = function(){
          throw new Error('fold3 boom');
        };
        genscrape({ generic: false })
          .on('error', function(err){
            expect(err.message).to.equal('fold3 boom');
            done();
          })
          .on('data', function(){ done(new Error('throwing Fold3 scrape should not emit data')); });
      }
    );
  });

  it('reads an image page name from the title when index metadata is missing', function(done){
    scrape(
      'https://www.fold3.com/image/55/galt-john-minson',
      '<html><head><title>Galt, John Minson - Page 6 - US, Virginia - Fold3</title>' +
      '<meta property="og:title" content="Galt, John Minson - Page 6 - US, Virginia">' +
      '</head><body>' +
      hydrate({
        F3_COMPONENT_DATA: {
          imageData: { document: { metadata: 'nope' } },
          breadcrumbs: 'nope'
        }
      }) +
      '</body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.equal('Galt, John Minson');
      }
    );
  });

  it('adds a simple image name and source identifier when the page has no person name', function(done){
    scrape(
      'https://www.fold3.com/image/56/page-1',
      '<html><head><title>Muster Roll - Fold3</title></head><body>' +
      hydrate({
        F3_COMPONENT_DATA: {
          imageData: {
            metadata: { id: { objectId: '56' } },
            document: { parentTitle: 'Madonna', title: 'Page 1', metadata: [{ name: 'gender', value: 'unknown' }] }
          },
          breadcrumbs: [{ facetType: 'general.title.id', selectedFacet: { label: 'US Army Muster Rolls' } }]
        }
      }) +
      '</body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.equal('Madonna');
      }
    );
  });

  it('reads a memorial whose URL has no numeric id and a burial with repeated places', function(done){
    scrape(
      'https://www.fold3.com/memorial/jane-smith',
      '<html><body><h1>Jane Smith</h1>' +
      '<div class="StoryPageEventsSection">' +
      '<div class="StoryPageEvent"><h3 class="event-label">Burial</h3>' +
      '<div class="StoryPageFact"><div class="fact-value"><div>York</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div>York</div></div></div>' +
      '</div></div></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Jane');
        expect(fact(principal(gedx), 'http://gedcomx.org/Burial').getPlace().getOriginal()).to.equal('York');
      }
    );
  });

  it('reads memorial facts from hydrate content and falls back to the document title', function(done){
    scrape(
      'https://www.fold3.com/memorial/61/unknown',
      '<html><head><title>Unknown Soldier - Fold3</title></head><body>' +
      hydrate({
        F3_COMPONENT_DATA: {
          content: {
            metadata: { id: { objectId: '61' } },
            elements: [
              { element: { type: 'date.death', value: '1944' } }
            ]
          }
        }
      }) + '</body></html>',
      done,
      function(gedx){
        expect(gedx.toJSON().sourceDescriptions[0].titles[0].value).to.contain('Unknown Soldier');
        expect(fact(principal(gedx), 'http://gedcomx.org/Death').getDate().getOriginal()).to.equal('1944');
      }
    );
  });

  it('treats birth, casualty, conflict, rank, and award hydrate fields as memorial facts', function(done){
    var cases = [
      { type: 'date.birth', value: '1920' },
      { type: 'date.military.casualty', value: '1943' },
      { type: 'military.conflict', value: 'World War II' },
      { type: 'military.rank', value: 'Private' },
      { type: 'military.award', value: 'Purple Heart' }
    ];
    var remaining = cases.length;
    cases.forEach(function(item, index){
      scrape(
        'https://www.fold3.com/memorial/' + (70 + index) + '/unknown',
        '<html><body>' + hydrate({
          F3_COMPONENT_DATA: {
            memorialContent: {
              metadata: { id: { objectId: String(70 + index) } },
              elements: [{ element: item }]
            }
          }
        }) + '</body></html>',
        function(err){
          if(err) return done(err);
          remaining -= 1;
          if(!remaining) done();
        },
        function(gedx){
          expect(gedx.getPersons().length).to.equal(1);
        }
      );
    });
  });

  it('keeps the first military branch and conflict and reads a burial label with no place', function(done){
    scrape(
      'https://www.fold3.com/memorial/80/john-smith',
      '<html><body><h1>John Smith</h1>' +
      '<div class="StoryPageEventsSection">' +
      '<div class="StoryPageEvent military-service-event">' +
      '<h3><span itemprop="name">World War II</span></h3>' +
      '<span itemprop="worksFor">US Army</span>' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Branch</div><div>Navy</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><div class="text-uppercase">Conflict period</div><div>Korea</div></div></div>' +
      '<div class="StoryPageFact"><div class="fact-value"><span class="text-uppercase">Enlistment</span><span>1942</span></div></div>' +
      '</div>' +
      '<div class="StoryPageEvent"><h3 class="event-label">Burial</h3>' +
      '<div class="StoryPageFact"><div class="fact-value"><div>Buried at:</div></div></div>' +
      '</div></div>' +
      '<span itemprop="worksFor">US Army</span>' +
      '</body></html>',
      done,
      function(gedx){
        var service = fact(principal(gedx), 'http://gedcomx.org/MilitaryService');
        expect(service.getValue()).to.contain('Army');
        expect(service.getValue()).to.contain('World War II');
      }
    );
  });

  it('builds an image title from the parent title when the page title is missing', function(done){
    scrape(
      'https://www.fold3.com/image/81/page-1',
      '<html><body>' + hydrate({
        F3_COMPONENT_DATA: {
          imageData: {
            metadata: { id: { objectId: '81' } },
            document: { parentTitle: 'Jane Smith', metadata: [{ name: 'full-name', value: 'Jane Smith' }] }
          },
          breadcrumbs: [{ facetType: 'general.title.id', selectedFacet: { label: 'WWII Draft Cards' } }]
        }
      }) + '</body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Jane');
        expect(gedx.toJSON().sourceDescriptions[0].titles[0].value).to.contain('Jane Smith');
      }
    );
  });

  it('emits image source metadata when no person name can be read', function(done){
    scrape(
      'https://www.fold3.com/image/57/page-2',
      '<html><head><title>Untitled page - Fold3</title></head><body><p>Paywall</p></body></html>',
      done,
      function(gedx){
        expect(gedx.getPersons() || []).to.have.length(0);
        expect(gedx.toJSON().sourceDescriptions[0].identifiers.genscrape[0]).to.contain('fold3/image/57');
      }
    );
  });

});
