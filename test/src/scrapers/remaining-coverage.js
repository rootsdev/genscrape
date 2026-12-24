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

function fact(person, type){
  return (person.getFacts() || []).filter(function(f){ return f.getType() === type; })[0];
}

function irishTable(rows){
  return '<table id="result-details"><tbody>' + rows.map(function(row){
    return '<tr><td>' + row[0] + '</td><td>' + row[1] + '</td></tr>';
  }).join('') + '</tbody></table>';
}

describe('remaining uncovered statements', function(){

  afterEach(function(){
    nock.cleanAll();
  });

  it('maps household roles when the principal is a spouse or child', function(){
    var spouseDoc = new JSDOM(
      '<h1>Mary Smith</h1><table>' +
      '<tr><th>Name</th><th>Relationship</th><th>Age</th></tr>' +
      '<tr><td><strong>Mary Smith</strong></td><td>kone</td><td>38</td></tr>' +
      '<tr><td>John Smith</td><td>Head</td><td>40</td></tr>' +
      '<tr><td>Ann Smith</td><td>Daughter</td><td>10</td></tr>' +
      '<tr><td>Pat Neighbor</td><td>Roomer</td><td>22</td></tr>' +
      '</table><p>Census year: 1880</p>',
      { url: 'https://census.test' }
    ).window.document;
    var spouse = labelvalue.extract(spouseDoc, 'https://census.test', spouseDoc.body);
    expect(spouse.record.relatives.some(function(r){ return r.role === 'spouse'; })).to.equal(true);

    var childDoc = new JSDOM(
      '<h1>Ann Smith</h1><table>' +
      '<tr><th>Name</th><th>Relationship</th><th>Age</th></tr>' +
      '<tr><td><strong>Ann Smith</strong></td><td>Daughter</td><td>10</td></tr>' +
      '<tr><td>John Smith</td><td>Head</td><td>40</td></tr>' +
      '<tr><td>Mary Smith</td><td>Wife</td><td>38</td></tr>' +
      '<tr><td>Pat Neighbor</td><td>Roomer</td><td>22</td></tr>' +
      '</table><p>Census year: 1880</p>',
      { url: 'https://census.test' }
    ).window.document;
    var child = labelvalue.extract(childDoc, 'https://census.test', childDoc.body);
    expect(child.record.relatives.some(function(r){ return r.role === 'parent'; })).to.equal(true);
  });

  it('uses a combined groom name and an unranked place label', function(){
    var document = new JSDOM(
      '<h1>John Smith</h1>' +
      '<p>Groom: John Smith</p><p>Bride: Mary Jones</p>' +
      '<p>Marriage date: 1 June 1870</p><p>Hamlet: Salem</p>',
      { url: 'https://parish.test/marriage' }
    ).window.document;
    var result = labelvalue.extract(document, 'https://parish.test/marriage', null);
    expect(result.record.gender).to.equal('Male');
    expect(result.record.relatives[0].name).to.contain('Mary');
  });

  it('emits noData for Memorix people without a principal role and skips nameless people', function(done){
    scrapeEvent(
      'https://allefriezen.nl/zoeken/deeds/abc',
      '<html><body><div id="pic-genealogy">' +
      '<div class="person-data"><div class="person-role">Witness</div><div class="person-name">John Smith</div></div>' +
      '<div class="person-data"><div class="person-role">Vader</div></div>' +
      '</div></body></html>',
      'noData',
      done
    );
  });

  it('reads a Memorix baptism whose principal has no birth fact yet', function(done){
    scrape(
      'https://allegroningers.nl/zoeken/deeds/def',
      '<html><body><div id="pic-genealogy"><div class="tablerecord">' +
      '<h1>Doopregister 1850</h1>' +
      '<ul class="registration-info-list">' +
      '<li><strong>Soort registratie:</strong> doop</li>' +
      '<li><strong>Datum:</strong> 01-01-1850</li>' +
      '<li><strong>Plaats:</strong> Groningen</li>' +
      '</ul>' +
      '<ol><li><h2>Kind</h2><person-data><a class="person">Ann Smith</a></person-data></li></ol>' +
      '</div></div></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Ann');
      }
    );
  });

  it('skips Ancestry source cards without titles and deduplicates untitled URLs', function(done){
    var fixture = JSON.parse(fs.readFileSync(__dirname + '/../../data/ancestry-person/pages/70025770-30206952907.json', 'utf8'));
    var html = '<html><body><div id="factsSection">' + fixture.html.body + '</div>' +
      '<div id="sourcesSection">' +
      '<div class="factItemSource" id="si1"><h4></h4></div>' +
      '<div class="factItemSource" id="si2"><h4>Parish Register</h4></div>' +
      '<div class="factItemSource" id="si3"><h4>Parish Register</h4></div>' +
      '<input id="title2" value="Parish Register"><input id="viewRecordLink2" value="">' +
      '<input id="title3" value="Parish Register"><input id="viewRecordLink3" value="">' +
      '</div>' +
      '<script id="person-data">{"PersonSources":[{"Title":""},{"Title":"Card","ViewRecordUrl":""}]}</script>' +
      '</body></html>';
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
        .on('noData', function(){ done(new Error('ancestry sources should emit data')); });
    });
  });

  it('emits noData for an Archieven principal row without a name and skips incomplete rows', function(done){
    scrapeEvent(
      'https://www.archieven.nl/nl/zoeken?mivast=0&micode=TEST&minr=4',
      '<html><body><div class="mi_record"><div class="mi_detailstable">' +
      '<div class="mi_list_item"><div class="mi_label">Overledene</div><div class="mi_flexvalue"></div></div>' +
      '<div class="mi_list_item"><div class="mi_flexvalue">no label</div></div>' +
      '</div></div></body></html>',
      'noData',
      done
    );
  });

  it('reads an Archieven death without a death date or place', function(done){
    scrape(
      'https://www.archieven.nl/nl/zoeken?mivast=0&micode=TEST&minr=5',
      '<html><body><div class="mi_record"><div class="mi_detailstable">' +
      '<div class="mi_list_item"><div class="mi_label">Overledene</div><div class="mi_flexvalue">Jane Smith</div></div>' +
      '</div></div></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Jane');
      }
    );
  });

  it('skips CVWM additional-info clauses that are not relatives', function(done){
    scrape(
      'https://www.veterans.gc.ca/eng/remembrance/memorials/canadian-virtual-war-memorial/detail/13',
      '<html><body><div class="casualty"><h1>Private John Smith</h1></div>' +
      '<div class="casualty-profile"></div>' +
      '<div class="field--name-field-additional-information"><div class="field--item">Served overseas; Son of Mary Smith.</div></div>' +
      '</body></html>',
      done,
      function(gedx){
        expect(gedx.getPersons().length).to.be.at.least(2);
      }
    );
  });

  it('reads a Digitalarkivet census household item without a link', function(done){
    scrape(
      'https://www.digitalarkivet.no/en/census/person/pf01000000000002',
      '<html><body><h1>Person: 1 John Smith</h1>' +
      '<div class="left-view-column"><div>Family position</div><div class="ssp-semibold">hf</div></div>' +
      '<div id="accordion-persons"><div class="data-item"><h4>No link</h4></div></div>' +
      '</body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('John');
      }
    );
  });

  it('reads a Digitalarkivet father record with a mother, child, and nameless involved person', function(done){
    scrape(
      'https://www.digitalarkivet.no/en/view/1/pd00000000000077',
      '<html><body><div class="left-view-column">' +
      '<h1>Person: John Smith</h1>' +
      '<div>Role</div><div class="ssp-semibold">far</div>' +
      '<div>Given name</div><div class="ssp-semibold">John</div>' +
      '<div>Last name</div><div class="ssp-semibold">Smith</div>' +
      '<div class="data-item current"><h4><a href="/en/view/1/pd00000000000077">John Smith</a></h4>' +
      '<div>Role</div><div class="ssp-semibold">far</div><div>Name</div><div class="ssp-semibold">John Smith</div></div>' +
      '<div class="data-item"><h4><a href="/en/view/1/pd00000000000078">Mary Smith</a></h4>' +
      '<div>Role</div><div class="ssp-semibold">mor</div><div>Name</div><div class="ssp-semibold">Mary Smith</div></div>' +
      '<div class="data-item"><h4><a href="/en/view/1/pd00000000000079">Ann Smith</a></h4>' +
      '<div>Role</div><div class="ssp-semibold">barn</div><div>Name</div><div class="ssp-semibold">Ann Smith</div></div>' +
      '<div class="data-item"><h4><a href="/en/view/1/pd00000000000080"> </a></h4>' +
      '<div>Role</div><div class="ssp-semibold">barn</div><div>Name</div><div class="ssp-semibold"></div></div>' +
      '</div>' +
      '<div class="infobox"><div class="row"><div>Geographic area</div></div></div>' +
      '<span id="permanentId">pd00000000000077</span>' +
      '</body></html>',
      done,
      function(family){
        expect(family.getPersons().length).to.be.at.least(3);
      }
    );
  });

  it('reads a Digitalarkivet bride marriage and a month-day date with a year', function(done){
    scrape(
      'https://www.digitalarkivet.no/en/view/2/pv00000000000012',
      '<html><body><div class="left-view-column">' +
      '<h1>Person: Jane Smith</h1>' +
      '<div>Role</div><div class="ssp-semibold">brur</div>' +
      '<div>Given name</div><div class="ssp-semibold">Jane</div>' +
      '<div>Last name</div><div class="ssp-semibold">Smith</div>' +
      '<div>Marriage date</div><div class="ssp-semibold">06-01</div>' +
      '<div>Year</div><div class="ssp-semibold">1870</div>' +
      '</div></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getGender().getType()).to.equal('http://gedcomx.org/Female');
        expect(fact(principal(gedx), 'http://gedcomx.org/Marriage').getDate().getOriginal()).to.equal('1870-06-01');
      }
    );
  });

  it('falls back when FamilySearch platform sources fail and skips a missing person id path', function(done){
    var person = JSON.parse(fs.readFileSync(__dirname + '/../../data/familysearch-ancestor/pages/K2HD-1TC.json', 'utf8'));
    person.persons[0].sources = [];
    nock('https://www.familysearch.org')
      .get('/platform/tree/persons/K2HD-1TC?relatives')
      .reply(200, person)
      .get('/service/tree/links/sources/K2HD-1TC?readExternalData=true')
      .reply(500, 'fail')
      .get('/platform/tree/persons/K2HD-1TC/sources')
      .reply(500, 'fail');
    helpers.mockWindow('https://www.familysearch.org/tree/person/details/K2HD-1TC', function(){
      genscrape({ generic: false })
        .on('data', function(gedx){
          expect(gedx.getPersons().length).to.be.at.least(1);
          done();
        })
        .on('error', done)
        .on('noData', function(){ done(new Error('familysearch fallback should emit data')); });
    });
  });

  it('returns a FamilySearch person id from a short person path', function(done){
    scrapeEvent('https://www.familysearch.org/tree/person/K2HD-1TC', '<html></html>', 'error', done);
  });

  it('skips FamilySearch public JSON-LD people without names and empty date ranges', function(done){
    scrape(
      'https://ancestors.familysearch.org/en/XXXX-XXX/jane-smith',
      '<html><head><script type="application/ld+json">' + JSON.stringify({
        '@type': 'Person',
        name: 'Jane Smith',
        birthDate: '/',
        deathDate: '1850/1920'
      }) + '</script>' +
      '<script type="application/ld+json">' + JSON.stringify({ '@type': 'Person' }) + '</script>' +
      '</head><body></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Jane');
      }
    );
  });

  it('reads FamilyTreeNow household rows and a heading without a table', function(done){
    scrape(
      'https://www.familytreenow.com/records/people/id/abc?rid=12',
      '<html><head><title>John Smith</title></head><body>' +
      '<table><tr><td class="detail-label">Full Name</td><td>John Smith</td></tr>' +
      '<tr><td>Gender</td><td>M</td></tr></table>' +
      '<div><h2>Relatives</h2></div>' +
      '</body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getGender().getType()).to.equal('http://gedcomx.org/Male');
      }
    );
  });

  it('reads a Find a Grave memorial with no heading element and a nameless relative', function(done){
    scrape(
      'https://www.findagrave.com/memorial/9/unknown',
      '<html><body><div id="citationInfo">Find a Grave</div>' +
      '<div class="data-family"><div class="data-filled-user row"><div class="col-sm-6">' +
      '<b class="label-relation">Parents</b><ul><li><a href="/memorial/2/john">John</a></li></ul>' +
      '</div></div></div></body></html>',
      done,
      function(gedx){
        expect(gedx.getPersons().length).to.equal(1);
      }
    );
  });

  it('reads a modern Findmypast transcript from a heading table and a dash date', function(done){
    scrape(
      'https://www.findmypast.com/transcript',
      '<html><body>' +
      '<table><thead><tr data-testid="transcript-table-heading"><th>Transcript</th></tr></thead>' +
      '<tbody><tr><td>First name(s)</td><td>Jane</td></tr>' +
      '<tr><td>Last name</td><td>Smith</td></tr>' +
      '<tr><td>Birth year</td><td>-</td></tr>' +
      '<tr><td>Birth quarter</td><td>2</td></tr>' +
      '</tbody></table></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Jane');
      }
    );
  });

  it('emits noData for a FreeCEN household whose rows have no names', function(done){
    scrapeEvent(
      'https://www.freecen.org.uk/search_records/cccccccccccccccccccccccc',
      '<html><body>' +
      '<table><caption>location</caption><thead><tr><th>Census</th><th>County</th></tr></thead>' +
      '<tbody><tr><td>1881</td><td>Yorkshire (YKS)</td></tr></tbody></table>' +
      '<table><caption>each person</caption>' +
      '<thead><tr><th>Forenames</th><th>Surname</th><th>Relationship</th></tr></thead>' +
      '<tbody><tr><td></td><td></td><td>Head</td></tr><tr><td>Skip</td></tr></tbody></table>' +
      '</body></html>',
      'noData',
      done
    );
  });

  it('reads a FreeREG burial for a child', function(done){
    scrape(
      'https://www.freereg.org.uk/search_records/dddddddddddddddddddddddd',
      '<html><body><table id="results_detail_table"><caption>Burial entry</caption><tbody>' +
      '<tr><td>Burial person forename</td><td>Ann</td></tr>' +
      '<tr><td>Burial person surname</td><td>Smith</td></tr>' +
      '<tr><td>Relationship</td><td>daughter</td></tr>' +
      '<tr><td>Male relative forename</td><td>John</td></tr>' +
      '<tr><td>Relative surname</td><td>Smith</td></tr>' +
      '</tbody></table></body></html>',
      done,
      function(gedx){
        expect(gedx.getRelationships()[0].getType()).to.equal('http://gedcomx.org/ParentChild');
      }
    );
  });

  it('emits noData for a FreeREG burial without a person name', function(done){
    scrapeEvent(
      'https://www.freereg.org.uk/search_records/eeeeeeeeeeeeeeeeeeeeeeee',
      '<html><body><table id="results_detail_table"><caption>Burial entry</caption><tbody>' +
      '<tr><td>Burial date</td><td>1 Jan 1900</td></tr></tbody></table></body></html>',
      'noData',
      done
    );
  });

  it('emits noData for a FreeREG marriage without either spouse', function(done){
    scrapeEvent(
      'https://www.freereg.org.uk/search_records/ffffffffffffffffffffffff',
      '<html><body><table id="results_detail_table"><caption>Marriage entry</caption><tbody>' +
      '<tr><td>Marriage date</td><td>1 Jan 1870</td></tr></tbody></table></body></html>',
      'noData',
      done
    );
  });

  it('skips Gedbas child rows without person links and short fact rows', function(done){
    scrape(
      'https://gedbas.genealogy.net/person/show/13',
      '<html><body><div id="bodyContent"><h1>Jane Smith</h1>' +
      '<table id="events"><tbody><tr><td>Birth</td></tr></tbody></table>' +
      '<table id="spouses-and-children"><tbody>' +
      '<tr><td></td><td></td><td><ul><li>no link</li>' +
      '<li><a href="/other">Skip</a></li></ul></td></tr>' +
      '</tbody></table></div></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Jane');
      }
    );
  });

  it('skips Geneanet spouses without links and lifespan text interrupted by another link', function(done){
    scrape(
      'https://gw.geneanet.org/user?lang=en&n=smith&p=jane',
      '<html><body><div id="perso">' +
      '<h1 class="name"><a href="?lang=en&n=smith&p=jane&m=P">Jane</a> <a href="?lang=en&n=smith&p=jane&m=N">Smith</a></h1>' +
      '<h2>Spouses</h2><ul><li>no spouse link</li>' +
      '<li><a href="user?lang=en&n=jones&p=tom">Tom Jones</a> <a href="user?lang=en&n=other&p=x">Other</a> <bdo>1850-1920</bdo></li>' +
      '</ul></div></body></html>',
      done,
      function(gedx){
        expect(gedx.getPersons().length).to.be.at.least(2);
      }
    );
  });

  it('skips Geni facts without dates and family links without ids', function(done){
    scrape(
      'https://www.geni.com/people/Jane-Smith/1',
      '<html><body><h1 itemprop="name">Jane Smith</h1>' +
      '<table class="data_table">' +
      '<tr><td>Birthdate</td><td id="birth_date"></td></tr>' +
      '<tr><td>Immediate Family</td><td><p>Daughter of <a href="/people/John">John</a></p></td></tr>' +
      '</table></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Jane');
      }
    );
  });

  it('reads an Irish Genealogy civil death with an invalid day-month date', function(done){
    scrape(
      'https://www.irishgenealogy.ie/view/?record_id=death1',
      '<html><body><h3>Death record for Jane Smith on 01/13/1900</h3>' +
      irishTable([['Name', 'Jane Smith'], ['Date of Death', '01/13/1900'], ['Deceased Age at Death', '50']]) +
      '</body></html>',
      done,
      function(gedx){
        expect(fact(principal(gedx), 'http://gedcomx.org/Death')).to.exist;
      }
    );
  });

  it('reads an Irish Genealogy baptism with parents', function(done){
    scrape(
      'https://www.irishgenealogy.ie/view/?record_id=bap1',
      '<html><body><h3>Baptism record for Ann Smith on 01 January 1850</h3>' +
      irishTable([['Name', 'Ann Smith'], ['Father', 'John Smith'], ['Mother', 'Mary Smith']]) +
      '</body></html>',
      done,
      function(bap){
        expect(fact(principal(bap), 'http://gedcomx.org/Baptism')).to.exist;
      }
    );
  });

  it('emits noData for an Irish Genealogy death without a name', function(done){
    scrapeEvent(
      'https://www.irishgenealogy.ie/view/?record_id=empty-death',
      '<html><body><h3>Death record for Unknown</h3>' + irishTable([['Date of Death', '1900']]) + '</body></html>',
      'noData',
      done
    );
  });

  it('emits noData for Irish Genealogy marriage, baptism, burial, and church marriage without names', function(done){
    scrapeEvent(
      'https://www.irishgenealogy.ie/view/?record_id=m1',
      '<html><body><h3>Marriage record for Unknown</h3>' + irishTable([['Party 2 Name', 'Mary']]) + '</body></html>',
      'noData',
      function(err){
        if(err) return done(err);
        scrapeEvent(
          'https://www.irishgenealogy.ie/view/?record_id=b1',
          '<html><body><h3>Baptism record for Unknown</h3>' + irishTable([['Father', 'John']]) + '</body></html>',
          'noData',
          function(err2){
            if(err2) return done(err2);
            scrapeEvent(
              'https://www.irishgenealogy.ie/view/?record_id=u1',
              '<html><body><h3>Burial record for Unknown</h3>' + irishTable([['Age', '10']]) + '</body></html>',
              'noData',
              function(err3){
                if(err3) return done(err3);
                scrapeEvent(
                  'https://www.irishgenealogy.ie/view/?record_id=c1',
                  '<html><body><h3>Marriage record for Unknown on 01 January 1870</h3>' +
                  '<table id="result-details"><tbody><tr><td>Name</td><td></td></tr></tbody></table>' +
                  '</body></html>',
                  'noData',
                  done
                );
              }
            );
          }
        );
      }
    );
  });

  it('treats a hidden empty JewishGen content node as still loading', function(done){
    this.timeout(4000);
    scrapeEvent(
      'https://www.jewishgen.org/search/jowbr-record.php?rec=J_WAIT',
      '<html><body><div id="jowbr-content" style="display:none"></div></body></html>',
      'noData',
      done
    );
  });

  it('reads a Legacy place with only a country and no address object fields', function(done){
    scrape(
      'https://www.legacy.com/us/obituaries/name/jane-smith-obituary?id=8',
      '<html><head><title>Jane Smith Obituary</title></head><body>' +
      '<script type="application/ld+json">' + JSON.stringify({
        '@type': 'Person',
        name: 'Jane Smith',
        deathDate: '1920',
        deathPlace: { address: { addressCountry: 'USA' } }
      }) + '</script></body></html>',
      done,
      function(gedx){
        expect(fact(principal(gedx), 'http://gedcomx.org/Death').getPlace().getOriginal()).to.contain('USA');
      }
    );
  });

  it('emits MyHeritage person errors when the events tab request fails', function(done){
    nock('https://www.myheritage.com')
      .get('/FP/API/Profile/get-profile-tab-content.php')
      .query({ s: '2', siteID: '2', indID: '1', show: 'info', inCanvas: '1', getPart: 'main' })
      .reply(200, '<html><body>Jane</body></html>')
      .get('/FP/API/Profile/get-profile-tab-content.php')
      .query({ s: '2', siteID: '2', indID: '1', show: 'events', inCanvas: '0', getPart: 'tab' })
      .reply(500, 'fail');
    helpers.mockWindow('https://www.myheritage.com/site-family-tree-2/york#!profile-1-info', function(){
      genscrape({ generic: false })
        .on('error', function(){ done(); })
        .on('data', function(){ done(new Error('events tab error should not emit data')); });
    });
  });

  it('reads MyHeritage relatives and household tables, including existing people', function(done){
    scrape(
      'https://www.myheritage.com/research/record-1-88/',
      '<html><head><title>Record</title></head><body>' +
      '<div class="collection_title">Census</div>' +
      '<div class="record_title">John Smith</div>' +
      '<table class="recordFieldsTable"><tbody><tr><td>Gender</td><td>Male</td></tr></tbody></table>' +
      '<div class="recordFieldsTable"><div class="recordSectionTitle">Relatives</div>' +
      '<table><tr><td>Relation</td><td>Name</td><td>Birth</td><td>Death</td></tr>' +
      '<tr><td></td><td><a href="https://www.myheritage.com/research/record-1-1/skip">Skip</a></td><td></td><td></td></tr>' +
      '<tr><td>Wife</td><td><a href="https://www.myheritage.com/research/record-1-2/jane">Jane Smith</a></td><td>1850</td><td>1920</td></tr>' +
      '<tr><td>Son</td><td><a href="https://www.myheritage.com/research/record-1-3/tom">Tom Smith</a></td><td>1870</td><td></td></tr>' +
      '<tr><td>Mother</td><td><a href="https://www.myheritage.com/research/record-1-4/mary">Mary Smith</a></td><td></td><td>1900</td></tr>' +
      '<tr><td>Father</td><td><a href="https://www.myheritage.com/research/record-1-5/john">John Smith</a></td><td></td><td></td></tr>' +
      '</table></div>' +
      '<div class="recordSection"><table class="groupTable">' +
      '<tr><td>Relation to head</td><td>Name</td><td>Age</td></tr>' +
      '<tr><td>Wife</td><td><a href="https://www.myheritage.com/research/record-1-2/jane">Jane Smith</a></td><td>38</td></tr>' +
      '<tr><td>Roomer</td><td><a href="https://www.myheritage.com/research/record-1-9/pat">Pat Neighbor</a></td><td>22</td></tr>' +
      '</table></div></body></html>',
      done,
      function(gedx){
        expect(gedx.getPersons().length).to.be.at.least(4);
      }
    );
  });

  it('emits MyHeritage tree errors when both language requests fail', function(done){
    nock('https://www.myheritage.com')
      .get(/get-extended-card-content\.php/)
      .query(true)
      .times(2)
      .reply(500, 'fail');
    helpers.mockWindow(
      'https://www.myheritage.com/family-trees/york/TREE123?rootIndividualID=1',
      function(){
        genscrape({ generic: false })
          .on('error', function(){ done(); })
          .on('data', function(){ done(new Error('failed tree requests should not emit data')); })
          .on('noData', function(){ done(new Error('failed tree requests should emit error')); });
      }
    );
  });

  it('observes a successful MyHeritage tree fetch and a broken fetch body', function(done){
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
        window.fetch = function(input){
          var url = typeof input === 'string' ? input : input.url;
          if(/broken/.test(url)){
            return Promise.resolve({
              clone: function(){
                return { json: function(){ return Promise.reject(new Error('bad json')); } };
              }
            });
          }
          if(/throw-process/.test(url)){
            return Promise.resolve({
              clone: function(){
                return { json: function(){ return Promise.resolve({ success: true }); } };
              }
            });
          }
          return Promise.resolve({
            clone: function(){
              return {
                json: function(){
                  return Promise.resolve({
                    success: true,
                    name: 'Madonna',
                    firstName: 'Madonna',
                    lastName: '',
                    gender: 'F',
                    relatives: [],
                    relativeFamilies: [],
                    facts: []
                  });
                }
              };
            }
          });
        };
        var received = 0;
        genscrape({ generic: false })
          .on('data', function(){
            received++;
            if(received === 1){
              window.fetch('/FP/API/FamilyTree/get-extended-card-content.php?individualID=9');
              window.fetch({ url: '/FP/API/FamilyTree/get-extended-card-content.php?broken=1' });
              window.fetch('/FP/API/FamilyTree/get-extended-card-content.php?throw-process=1&individualID=8');
              setTimeout(function(){ done(); }, 50);
            }
          })
          .on('error', done);
      }
    );
  });

  it('reads a Newspapers.com clipping date from the description and a citation without bits', function(done){
    scrape(
      'https://www.newspapers.com/clip/123/jane-smith/',
      '<html><head><title>Obituary for Jane Smith</title>' +
      '<meta name="description" content="Jane Smith obituary published on April 17, 2013 page 4">' +
      '</head><body><h1>Obituary for Jane Smith</h1></body></html>',
      done,
      function(gedx){
        expect(principal(gedx)).to.exist;
      }
    );
  });

  it('reads an Open Archives current baptism with pico string names and meta fallbacks', function(done){
    scrape(
      'https://www.openarchieven.nl/elo:bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee',
      '<html><head><title>Baptism</title>' +
      '<meta name="description" content="Baptism, 2 January 1870, Utrecht">' +
      '</head><body>' +
      '<h4>Kind</h4>' +
      '<h4>Kind</h4><div><a>Ann Smith</a></div>' +
      '<h4>Vader</h4><div> </div>' +
      '<script id="pico">{bad</script>' +
      '</body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Ann');
      }
    );
  });

  it('reads Open Archives event dates from inline vars and a title date', function(done){
    scrape(
      'https://www.openarchieven.nl/elo:cccccccc-bbbb-cccc-dddd-eeeeeeeeeeee',
      '<html><head><title>Baptism on January 2, 1870</title></head><body>' +
      '<h4>Overledene</h4><div><span data-name="Jane Smith">Jane Smith</span></div>' +
      '<script>var bv_sourcedate = "2 January 1870"; var bv_eventplace = "Utrecht";</script>' +
      '<script id="pico">' + JSON.stringify({
        '@graph': [
          { '@type': 'PersonObservation', name: 'Jane Smith', givenName: 'Jane', familyName: 'Smith' },
          { '@type': 'Other' }
        ]
      }) + '</script>' +
      '</body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Jane');
      }
    );
  });

  it('skips Rodovid events without a colon and relatives without ids', function(done){
    scrape(
      'https://en.rodovid.org/wk/Person:14',
      '<html><body><div id="mw-content-text">' +
      '<table class="persondata"><tr><td class="fld">Full name (at birth)</td><td>Jane Smith</td></tr></table>' +
      '<p class="event">no colon here</p>' +
      '<p class="event">marriage: <a href="/wk/Other:1">Skip</a></p>' +
      '</div></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Jane');
      }
    );
  });

  it('skips thePeerage child links that cannot be resolved and narrative links that are not people', function(done){
    scrape(
      'https://www.thepeerage.com/p12.htm#i12',
      '<html><body><div class="itp" id="i12"><h2>Jane Smith</h2>' +
      '<div class="sinfo">F, #12</div>' +
      '<div class="narr">Jane Smith was born. See <a href="https://example.com/other">elsewhere</a>.</div>' +
      '<div class="fams"><h3>Family</h3><ul><li><a href="p99.htm#i99">Missing Child</a></li></ul></div>' +
      '</div></body></html>',
      done,
      function(gedx){
        expect(principal(gedx)).to.exist;
      }
    );
  });

  it('skips WieWasWie facts that have neither date nor place', function(done){
    scrape(
      'https://www.wiewaswie.nl/nl/detail/john',
      '<html><head><title>John Jansen</title></head><body>' +
      '<h1>John Jansen</h1>' +
      '<div class="subject--events--list"><div class="subject--event"><h3>Birth</h3></div></div>' +
      '</body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('John');
      }
    );
  });

  it('reads a WMGS surname-only name after stripping the matching surname', function(done){
    scrape(
      'http://data.wmgs.org/record_detail.htm',
      '<html><head><title>Individual Record Detail</title></head><body>' +
      '<table class="table">' +
      '<tr><td>Full name</td><td>Smith</td></tr>' +
      '<tr><td>Surname</td><td>Smith</td></tr>' +
      '<tr><td>Gender</td><td>Female</td></tr>' +
      '</table></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getGender().getType()).to.equal('http://gedcomx.org/Female');
      }
    );
  });

  it('reads a WMGS multi-token name when the explicit surname does not match the suffix', function(done){
    scrape(
      'http://data.wmgs.org/record_detail.htm',
      '<html><head><title>Individual Record Detail</title></head><body>' +
      '<table class="table">' +
      '<tr><td>Full name</td><td>John Adam Smith</td></tr>' +
      '<tr><td>Surname</td><td>Jones</td></tr>' +
      '</table></body></html>',
      done,
      function(second){
        expect(principal(second).getNames()[0].getNameForms()[0].getFullText()).to.contain('John');
      }
    );
  });

});
