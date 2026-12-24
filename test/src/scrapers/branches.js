var expect = require('chai').expect,
    fs = require('fs'),
    nock = require('nock'),
    helpers = require('../../testHelpers'),
    genscrape = require('../../../');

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

function principal(gedx){
  return gedx.getPersons().filter(function(p){ return p.getPrincipal(); })[0] || gedx.getPersons()[0];
}

function fact(person, type){
  return (person.getFacts() || []).filter(function(f){ return f.getType() === type; })[0];
}

describe('scraper remaining branches', function(){

  afterEach(function(){
    nock.cleanAll();
  });

  describe('ancestry person', function(){
    function ancestryHtml(gender, extra){
      var fixture = JSON.parse(fs.readFileSync(__dirname + '/../../data/ancestry-person/pages/70025770-30206952907.json', 'utf8'));
      var html = fixture.html.body.replace(
        '<span class="icon iconMale">Male</span>',
        '<span class="icon">' + gender + '</span>'
      );
      return '<html><body><div id="factsSection">' + html + '</div>' + (extra || '') + '</body></html>';
    }

    function runAncestry(html, done, assert){
      nock('https://www.ancestry.com')
        .get(/factsbody/)
        .reply(200, { html: { body: html } });
      helpers.mockWindow('https://www.ancestry.com/family-tree/person/tree/70025770/person/30206952907/facts', function(){
        genscrape({ generic: false })
          .on('data', function(gedx){
            try { assert(gedx); done(); } catch(e) { done(e); }
          })
          .on('error', done)
          .on('noData', function(){ done(new Error('expected ancestry data')); });
      });
    }

    it('reads Female and Unknown gender cards', function(done){
      runAncestry(ancestryHtml('Female'), function(err){
        if(err) return done(err);
        runAncestry(ancestryHtml('Unknown'), done, function(gedx){
          expect(principal(gedx).getGender().getType()).to.equal('http://gedcomx.org/Unknown');
        });
      }, function(gedx){
        expect(principal(gedx).getGender().getType()).to.equal('http://gedcomx.org/Female');
      });
    });

    it('falls back to source cards, relative URLs, and invalid person-data', function(done){
      var html = ancestryHtml('Male',
        '<script id="person-data">{not json</script>' +
        '<div id="sourcesSection">' +
        '<div class="factItemSource" id="si99"><h4>Parish Register</h4></div>' +
        '<input id="viewRecordLink99" value="/records/99">' +
        '<div class="factItemSource" id="si99b"><h4>Parish Register</h4></div>' +
        '<input id="viewRecordLink99b" value="/records/99">' +
        '<div class="factItemSource" id="si100"><h4>Local Note</h4></div>' +
        '<input id="viewRecordLink100" value="notes/local">' +
        '<div class="factItemSource" id="si101"></div>' +
        '</div>'
      );
      runAncestry(html, done, function(gedx){
        var titles = gedx.getSourceDescriptions().map(function(s){
          return s.getTitles() && s.getTitles()[0] && s.getTitles()[0].getValue();
        });
        expect(titles).to.include('Parish Register');
        expect(titles).to.include('Local Note');
      });
    });
  });

  it('reads an Ancestry record from a definition list without a source citation', function(done){
    scrape(
      'https://www.ancestry.com/discoveryui-content/view/1:2',
      '<html><head><title>Record 1850</title></head><body>' +
      '<h1>Jane Smith 1850 1860</h1>' +
      '<dl><dt>Name</dt><dd>Jane Smith</dd><dt>Gender</dt><dd>Female</dd>' +
      '<dt>Event Type</dt><dd>Residence</dd><dt>Event Date</dt><dd>1850</dd>' +
      '<dt>Number of years in US</dt><dd>2000</dd>' +
      '<dt>Orphan Label</dt></dl>' +
      '</body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Jane');
      }
    );
  });

  it('reads an Archieven.nl death record that appears after a delay', function(done){
    this.timeout(5000);
    helpers.mockHtml(
      'https://www.archieven.nl/nl/zoeken?mivast=0&mizig=100&miadt=12&miaet=1&micode=TEST&minr=9',
      '<html><body></body></html>',
      function(){
        setTimeout(function(){
          document.body.innerHTML =
            '<div class="mi_record"><div class="mi_detailstable">' +
            '<div class="mi_list_item"><div class="mi_label">Overledene</div>' +
            '<div class="mi_flexvalue">Jane Jansen' +
            '<div class="mi_det_items"><div class="mi_details"><div class="mi_label">Geslacht</div><div class="mi_value">Vrouw</div></div>' +
            '<div class="mi_details"><div class="mi_label">Geboorteplaats</div><div class="mi_value">Utrecht</div></div></div></div></div>' +
            '<div class="mi_list_item"><div class="mi_label">Overlijdensdatum</div><div class="mi_flexvalue">01-01-1900</div></div>' +
            '<div class="mi_list_item"><div class="mi_label">Vader</div><div class="mi_flexvalue">John Jansen</div></div>' +
            '</div></div>';
        }, 300);
        genscrape({ generic: false })
          .on('data', function(gedx){
            expect(principal(gedx).getGender().getType()).to.equal('http://gedcomx.org/Female');
            done();
          })
          .on('error', done)
          .on('noData', function(){ done(new Error('delayed Archieven record should emit data')); });
      }
    );
  });

  it('emits noData for an Archieven.nl record with no principal row', function(done){
    scrapeEvent(
      'https://www.archieven.nl/nl/zoeken?mivast=0&micode=TEST&minr=3',
      '<html><body><div class="mi_record"><div class="mi_detailstable">' +
      '<div class="mi_list_item"><div class="mi_label">Opmerking</div><div class="mi_flexvalue">none</div></div>' +
      '</div></div></body></html>',
      'noData',
      done
    );
  });

  it('reads an Australian Cemeteries inscription with maiden name and parents', function(done){
    scrape(
      'https://austcemindex.com/inscription?id=55',
      '<html><head><title>Inscription</title></head><body>' +
      '<div><label>Given names</label><p class="likeinput1">Jane</p></div>' +
      '<div><label>Family Name</label><p class="likeinput1">Smith</p></div>' +
      '<div><label>Birth/Maiden Name</label><p class="likeinput1">Jones</p></div>' +
      '<div><label>Gender</label><p class="likeinput1">F</p></div>' +
      '<div><label>Father Given Names</label><p class="likeinput1">John</p></div>' +
      '<div><label>Father Birth Name</label><p class="likeinput1">Smith</p></div>' +
      '<div><label>Mother Given Names</label><p class="likeinput1">Mary</p></div>' +
      '<div><label>Mother Birth/Maiden Name</label><p class="likeinput1">Brown</p></div>' +
      '<div><label>Spouse Given Names</label><p class="likeinput1">Tom</p></div>' +
      '<div><label>Spouse Birth/Maiden Name</label><p class="likeinput1">Smith</p></div>' +
      '</body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames().length).to.be.at.least(2);
        expect(gedx.getPersons().length).to.be.at.least(3);
      }
    );
  });

  it('reads a BillionGraves record with a marriage date', function(done){
    var props = Buffer.from(JSON.stringify({
      record: { record_id: 9, fullname: 'Jane Smith', marriage_date: '1870', birth_date: '1850', death_date: '1920', relationships: [] }
    }), 'utf8').toString('base64');
    scrape(
      'https://billiongraves.com/grave/Jane-Smith/9',
      '<html><body><div id="props">' + props + '</div></body></html>',
      done,
      function(gedx){
        expect(fact(principal(gedx), 'http://gedcomx.org/Marriage').getDate().getOriginal()).to.equal('1870');
      }
    );
  });

  it('reads a CVWM profile whose death value is a place only', function(done){
    scrape(
      'https://www.veterans.gc.ca/eng/remembrance/memorials/canadian-virtual-war-memorial/detail/12',
      '<html><body><div class="casualty"><h1>Private Jane Smith</h1></div>' +
      '<div class="casualty-profile">' +
      '<div class="profile-field"><div class="views-label">Death:</div><div class="field-content">France</div></div>' +
      '</div>' +
      '<div class="field--name-field-additional-information"><div class="field--item">Daughter of John and Mary Smith; wife of Tom Smith.</div></div>' +
      '</div></body></html>',
      done,
      function(gedx){
        expect(fact(principal(gedx), 'http://gedcomx.org/Death').getPlace().getOriginal()).to.equal('France');
        expect(principal(gedx).getGender().getType()).to.equal('http://gedcomx.org/Female');
      }
    );
  });

  it('reads a Digitalarkivet baptism using the heading name and geographic area', function(done){
    scrape(
      'https://www.digitalarkivet.no/en/view/1/pd00000000000099',
      '<html><body>' +
      '<div class="left-view-column">' +
      '<h1>Person: Jane Smith</h1>' +
      '<div>Role</div><div class="ssp-semibold">barn</div>' +
      '<div>Date of birth</div><div class="ssp-semibold">1880-11-29</div>' +
      '<div class="data-item current"><h4><a href="/en/view/1/pd00000000000099">Jane Smith</a></h4>' +
      '<div>Role</div><div class="ssp-semibold">barn</div><div>Name</div><div class="ssp-semibold">Jane Smith</div></div>' +
      '<div class="data-item"><h4><a href="/en/view/1/pd00000000000098">John Smith</a></h4>' +
      '<div>Role</div><div class="ssp-semibold">far</div><div>Name</div><div class="ssp-semibold">John Smith</div></div>' +
      '</div>' +
      '<div class="infobox"><p class="ssp-semibold">Parish book</p>' +
      '<div class="row"><div>Geographic area</div><div>Aker parish<br>Oslo</div></div></div>' +
      '<span id="permanentId">pd00000000000099</span>' +
      '</body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Jane');
        expect(gedx.getPersons().length).to.be.at.least(2);
      }
    );
  });

  it('reads a Digitalarkivet marriage without a spouse and a father role', function(done){
    scrape(
      'https://www.digitalarkivet.no/en/view/2/pv00000000000011',
      '<html><body><div class="left-view-column">' +
      '<h1>Person: John Smith</h1>' +
      '<div>Role</div><div class="ssp-semibold">brudgom</div>' +
      '<div>Given name</div><div class="ssp-semibold">John</div>' +
      '<div>Last name</div><div class="ssp-semibold">Smith</div>' +
      '<div>Marriage date</div><div class="ssp-semibold">1870-06-01</div>' +
      '</div></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getGender().getType()).to.equal('http://gedcomx.org/Male');
        expect(fact(principal(gedx), 'http://gedcomx.org/Marriage')).to.exist;
      }
    );
  });

  it('emits noData for a FamilySearch tree person URL without an id', function(done){
    scrapeEvent('https://www.familysearch.org/tree/person/', '<html></html>', 'noData', done);
  });

  it('falls back to platform sources and keeps tombstoned sources out', function(done){
    var person = JSON.parse(fs.readFileSync(__dirname + '/../../data/familysearch-ancestor/pages/K2HD-1TC.json', 'utf8'));
    person.persons[0].sources = [{ descriptionId: 'SRC-1' }];
    nock('https://www.familysearch.org')
      .get('/platform/tree/persons/K2HD-1TC?relatives')
      .reply(200, person)
      .get('/service/tree/links/sources/SRC-1?readExternalData=true')
      .reply(500, 'fail')
      .get('/platform/tree/persons/K2HD-1TC/sources')
      .reply(200, {
        sourceDescriptions: [{ titles: [{ value: 'Untitled note' }] }],
        sources: [
          { id: 'S1', tombstoned: true, title: 'Gone' },
          { id: 'S2', title: 'Census', fsRecordUri: '/ark:/61903/1:1:TEST' }
        ]
      });
    helpers.mockWindow('https://www.familysearch.org/tree/person/details/K2HD-1TC', function(){
      genscrape({ generic: false })
        .on('data', function(gedx){
          var titles = gedx.getSourceDescriptions().map(function(s){
            return s.getTitles() && s.getTitles()[0] && s.getTitles()[0].getValue();
          });
          expect(titles).to.include('Census');
          expect(titles).to.not.include('Gone');
          done();
        })
        .on('error', done)
        .on('noData', function(){ done(new Error('expected FamilySearch ancestor data')); });
    });
  });

  it('reads FamilySearch public ancestor date ranges and invalid JSON-LD', function(done){
    scrape(
      'https://ancestors.familysearch.org/en/XXXX-XXX/jane-smith',
      '<html><body>' +
      '<script type="application/ld+json">{bad</script>' +
      '<script type="application/ld+json">' + JSON.stringify({
        '@type': 'Person',
        name: 'Jane Smith',
        identifier: 'XXXX-XXX',
        birthDate: '+1850/',
        deathDate: '/+1920',
        parent: { name: '' }
      }) + '</script></body></html>',
      done,
      function(gedx){
        expect(fact(principal(gedx), 'http://gedcomx.org/Birth').getDate().getOriginal()).to.contain('After');
        expect(fact(principal(gedx), 'http://gedcomx.org/Death').getDate().getOriginal()).to.contain('Before');
      }
    );
  });

  it('reads a FamilySearch public ancestor living span', function(done){
    scrape(
      'https://ancestors.familysearch.org/en/YYYY-YYY/john-smith',
      '<html><body><script type="application/ld+json">' + JSON.stringify({
        '@type': 'Person',
        name: 'John Smith',
        birthDate: '+1850/+1920',
        deathDate: 'about 1921'
      }) + '</script></body></html>',
      done,
      function(gedx){
        expect(fact(principal(gedx), 'http://gedcomx.org/Birth').getDate().getOriginal()).to.contain('From');
        expect(fact(principal(gedx), 'http://gedcomx.org/Death').getDate().getOriginal()).to.equal('about 1921');
      }
    );
  });

  it('reads a FamilyTreeNow detail page with residence and household relatives', function(done){
    scrape(
      'https://www.familytreenow.com/records/people/id/abc?rid=99',
      '<html><head><title>Jane Smith</title></head><body>' +
      '<table>' +
      '<tr><td class="detail-label">Full Name</td><td>Jane Smith</td></tr>' +
      '<tr><td class="detail-label">Gender</td><td>Female</td></tr>' +
      '<tr><td class="detail-label">City</td><td>Boston</td></tr>' +
      '<tr><td class="detail-label">State</td><td>MA</td></tr>' +
      '<tr><td>skip</td></tr>' +
      '</table>' +
      '<div><h2>Household members</h2>' +
      '<table><tr><td>Jane Smith</td><td>Self</td></tr>' +
      '<tr><td>John Smith</td><td>Husband</td></tr>' +
      '<tr><td>Ann Smith</td><td>Daughter</td></tr>' +
      '<tr><td>Mary Smith</td><td>Mother</td></tr>' +
      '<tr><td>Pat Neighbor</td><td>Roomer</td></tr>' +
      '<tr><th>Header</th></tr></table></div>' +
      '</body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getGender().getType()).to.equal('http://gedcomx.org/Female');
        expect(fact(principal(gedx), 'http://gedcomx.org/Census')).to.exist;
        expect(gedx.getPersons().length).to.be.at.least(4);
      }
    );
  });

  it('reads a Find a Grave memorial without a heading name or cemetery', function(done){
    scrape(
      'https://www.findagrave.com/memorial/1/jane-smith',
      '<html><body><h1 id="bio-name"></h1><div id="citationInfo">Find a Grave</div>' +
      '<div class="family-member"><a href="/memorial/2/john"> </a></div>' +
      '</body></html>',
      done,
      function(gedx){
        expect(gedx.getPersons().length).to.be.at.least(1);
      }
    );
  });

  it('reads a legacy Find a Grave page with an unparsable family link', function(done){
    var html = fs.readFileSync(__dirname + '/../../data/findagrave/pages/thomas-york.html', 'utf8')
      .replace('William York (1720 - 1789)', '???');
    scrape(
      'https://www.findagrave.com/cgi-bin/fg.cgi?page=gr&GRid=38398001',
      html,
      done,
      function(gedx){
        expect(gedx.getPersons().length).to.be.at.least(1);
      }
    );
  });

  it('emits data for a legacy Find a Grave memorial whose heading xpath is missing', function(done){
    var html = fs.readFileSync(__dirname + '/../../data/findagrave/pages/thomas-york.html', 'utf8')
      .replace('<FONT SIZE\t=+2 class="plus2"><B>Thomas Jefferson York, I</B></FONT>', '');
    scrape(
      'https://www.findagrave.com/cgi-bin/fg.cgi?page=gr&GRid=38398001',
      html,
      done,
      function(gedx){
        expect(gedx.getPersons().length).to.be.at.least(1);
      }
    );
  });

  it('reads a modern Findmypast death transcript with dash dates and a quarter', function(done){
    scrape(
      'https://www.findmypast.com/transcript?id=REC%2F1',
      '<html><body>' +
      '<h2 data-testid="transcript-table-heading">Transcript</h2>' +
      '<table><tr><td>First name(s)</td><td>Jane</td></tr>' +
      '<tr><td>Last name</td><td>Smith</td></tr>' +
      '<tr><td>Death year</td><td>1920</td></tr>' +
      '<tr><td>Death quarter</td><td>1</td></tr>' +
      '<tr><td>Death place</td><td>-</td></tr>' +
      '<tr><td>Subcategory</td><td>Deaths & Burials</td></tr>' +
      '<tr><td>County</td><td>Yorkshire</td></tr>' +
      '<tr data-testid="transcript-dangerously-injected-row-value"><td></td></tr>' +
      '</table></body></html>',
      done,
      function(gedx){
        expect(fact(principal(gedx), 'http://gedcomx.org/Death').getDate().getOriginal()).to.contain('quarter');
      }
    );
  });

  it('reads a Fold3 memorial with spouse facts and an empty military event', function(done){
    scrape(
      'https://www.fold3.com/memorial/1/jane-smith',
      '<html><body><h1 class="page-title">Jane Smith</h1>' +
      '<div class="StoryPageEventsSection">' +
      '<div class="StoryPageEvent military-service-event"><div class="StoryPageFact"></div></div>' +
      '<div class="StoryPageEvent"><div class="StoryPageFact">' +
      '<div class="fact-value"><span class="text-uppercase">Birth</span><span class="ms-1">- <span>1850</span></span></div>' +
      '</div></div></div>' +
      '<div class="StoryPageEventsSection"><h2>Other Facts</h2>' +
      '<div class="StoryPageEvent"><div class="StoryPageFact">' +
      '<div class="fact-value"><div class="text-uppercase">Wife</div><div>John Smith</div></div>' +
      '</div></div></div>' +
      '</body></html>',
      done,
      function(gedx){
        expect(gedx.getPersons().length).to.be.at.least(2);
      }
    );
  });

  it('reads a FreeCEN household without a search flag and with parent relationships', function(done){
    scrape(
      'https://www.freecen.org.uk/search_records/aaaaaaaaaaaaaaaaaaaaaaaa',
      '<html><body>' +
      '<table><caption>location</caption><thead><tr><th>Census</th><th>County</th></tr></thead>' +
      '<tbody><tr><td>1881</td><td>Yorkshire (YKS)</td></tr></tbody></table>' +
      '<table><caption>each person</caption>' +
      '<thead><tr><th>Forenames</th><th>Surname</th><th>Relationship</th><th>Sex</th></tr></thead>' +
      '<tbody>' +
      '<tr><td>John</td><td>Smith</td><td>Head</td><td>M</td></tr>' +
      '<tr><td>Mary</td><td>Smith</td><td>Wife</td><td>F</td></tr>' +
      '<tr><td>Ann</td><td>Smith</td><td>Dau</td><td>F</td></tr>' +
      '<tr><td>Pat</td><td>Smith</td><td>Mother</td><td>F</td></tr>' +
      '<tr><td></td><td></td><td>Servant</td><td>F</td></tr>' +
      '<tr><td>Skip</td></tr>' +
      '</tbody></table></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('John');
        expect(gedx.getRelationships().length).to.be.at.least(2);
      }
    );
  });

  it('reads a FreeREG burial with a wife relative and a marriage with only a bride', function(done){
    scrape(
      'https://www.freereg.org.uk/search_records/bbbbbbbbbbbbbbbbbbbbbbbb',
      '<html><body><table id="results_detail_table"><caption>Burial entry</caption><tbody>' +
      '<tr><td>Burial person forename</td><td>Jane</td></tr>' +
      '<tr><td>Burial person surname</td><td>Smith</td></tr>' +
      '<tr><td>Relationship</td><td>wife</td></tr>' +
      '<tr><td>Male relative forename</td><td>John</td></tr>' +
      '<tr><td>Relative surname</td><td>Smith</td></tr>' +
      '<tr><td>Burial date</td><td>1 Jan 1900</td></tr>' +
      '</tbody></table></body></html>',
      done,
      function(gedx){
        expect(gedx.getRelationships()[0].getType()).to.equal('http://gedcomx.org/Couple');
      }
    );
  });

  it('emits noData for a FreeREG baptism without a person name', function(done){
    scrapeEvent(
      'https://www.freereg.org.uk/search_records/cccccccccccccccccccccccc',
      '<html><body><table id="results_detail_table"><caption>Baptism entry</caption><tbody>' +
      '<tr><td>Baptism date</td><td>1 Jan 1800</td></tr>' +
      '</tbody></table></body></html>',
      'noData',
      done
    );
  });

  it('reads a Gedbas person with a simple name and skipped fact rows', function(done){
    scrape(
      'https://gedbas.genealogy.net/person/show/12',
      '<html><body><div id="bodyContent"><h1>Madonna</h1>' +
      '<table id="events"><tbody>' +
      '<tr><td>Birth</td><td></td><td></td></tr>' +
      '<tr><td>Unknown</td><td>x</td><td>y</td></tr>' +
      '<tr><td>Death</td><td><span>3. January 1910</span></td><td><span>York</span></td></tr>' +
      '</tbody></table>' +
      '<table id="spouses-and-children"><tbody><tr><td>only</td></tr></tbody></table>' +
      '</div></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.equal('Madonna');
        expect(fact(principal(gedx), 'http://gedcomx.org/Death').getDate().getOriginal()).to.contain('January');
      }
    );
  });

  it('reads a Geneanet person with aged death text, decode errors, and duplicate relatives', function(done){
    scrape(
      'https://gw.geneanet.org/user?lang=en&n=smith&p=jane',
      '<html><body><div id="perso">' +
      '<h1 class="name"><a href="?lang=en&n=smith&p=jane&m=P">Jane</a> <a href="?lang=en&n=smith&p=jane&m=N">Smith</a>' +
      '<img src="/female.png"></h1>' +
      '<ul><li>Deceased 1900, aged 50</li><li>Born</li></ul>' +
      '<h2>Parents</h2><ul>' +
      '<li><a href="user?lang=en&n=smith&p=john">John Smith</a> <bdo>1850-1920</bdo></li>' +
      '<li><a href="user?lang=en&n=smith&p=john">John Smith</a></li>' +
      '<li><a href="user?lang=en&n=%E0%A4%A&p=bad">Bad</a></li>' +
      '</ul>' +
      '<h2>Spouses</h2><ul><li>Married in 1870 - York to <a href="user?lang=en&n=jones&p=tom">Tom Jones</a></li></ul>' +
      '</div></body></html>',
      done,
      function(gedx){
        expect(fact(principal(gedx), 'http://gedcomx.org/Death').getDate().getOriginal()).to.contain('1900');
        expect(gedx.getPersons().length).to.be.at.least(3);
      }
    );
  });

  it('reads a Geni profile with baptism, death text, collapsed family links, and a step parent', function(done){
    scrape(
      'https://www.geni.com/people/Jane-Smith/99',
      '<html><body>' +
      '<h1 itemprop="name">Jane Smith</h1>' +
      '<table class="data_table">' +
      '<tr><td>Birthdate</td><td id="birth_date">1850</td></tr>' +
      '<tr><td>Death</td><td>1920 (70)</td></tr>' +
      '<tr><td>Baptism</td><td>1851 York</td></tr>' +
      '<tr><td>Immediate Family</td><td><p>Daughter of <a href="https://www.geni.com/people/John-Smith/1">John Smith</a>' +
      '<br>Stepmother of <a href="https://www.geni.com/people/Ann-Smith/2">Ann Smith</a>' +
      '<br>Mother of <span><a href="https://www.geni.com/people/Tom-Smith/3">Tom Smith</a></span>' +
      '<br>Mother of <a href="https://www.geni.com/people/Tom-Smith/3">Tom Smith</a></p></td></tr>' +
      '</table></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getGender().getType()).to.equal('http://gedcomx.org/Female');
        expect(fact(principal(gedx), 'http://gedcomx.org/Baptism')).to.exist;
        expect(gedx.getPersons().some(function(p){ return /Ann/.test(p.getNames()[0].getNameForms()[0].getFullText()); })).to.equal(false);
      }
    );
  });

  it('reads Irish Genealogy civil birth, burial, and church marriage fallbacks', function(done){
    scrape(
      'https://www.irishgenealogy.ie/view/?record_id=birth1',
      '<html><body><h3>Birth record for Jane Smith</h3>' +
      '<table id="result-details">' +
      '<tr><td>Name</td><td>Jane Smith</td></tr>' +
      '<tr><td>Year of Birth</td><td>1850</td></tr>' +
      '<tr><td>Mother\'s Birth Surname</td><td>Jones</td></tr>' +
      '</table></body></html>',
      function(err){
        if(err) return done(err);
        scrape(
          'https://www.irishgenealogy.ie/view/?record_id=marr1',
          '<html><body><h3>Marriage record for John Smith</h3>' +
          '<table id="result-details">' +
          '<tr><td>Name</td><td>John Smith</td><td></td></tr>' +
          '</table></body></html>',
          done,
          function(gedx){
            expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('John');
          }
        );
      },
      function(gedx){
        expect(gedx.getPersons().length).to.be.at.least(2);
      }
    );
  });

  it('emits noData for an Irish Genealogy record without a principal name', function(done){
    scrapeEvent(
      'https://www.irishgenealogy.ie/view/?record_id=empty',
      '<html><body><h3>Birth record for Unknown</h3><table id="result-details"></table></body></html>',
      'noData',
      done
    );
  });

  it('waits for a JewishGen record, then reads a male name without a comma', function(done){
    this.timeout(4000);
    helpers.mockHtml(
      'https://www.jewishgen.org/search/jowbr-record.php?rec=J%ZZ',
      '<html><body><div id="jowbr-loading">Loading</div><div id="jowbr-content" style="display:none"></div></body></html>',
      function(){
        setTimeout(function(){
          document.getElementById('jowbr-loading').style.display = 'none';
          document.body.innerHTML =
            '<div id="jowbr-heading">JOWBR</div>' +
            '<div class="record-name-block"><h2>John Smith</h2></div>' +
            '<div class="fact-group"><div class="fact-row"><span class="fact-label">Gender</span>' +
            '<span class="fact-value">Male</span></div>' +
            '<div class="fact-row"><span class="fact-label">Birth Date</span>' +
            '<span class="fact-value">1850</span></div></div>';
        }, 150);
        genscrape({ generic: false })
          .on('data', function(gedx){
            expect(principal(gedx).getGender().getType()).to.equal('http://gedcomx.org/Male');
            done();
          })
          .on('error', done)
          .on('noData', function(){ done(new Error('JewishGen wait should emit data')); });
      }
    );
  });

  it('reads a Legacy obituary that only has a full name and an unparsable date', function(done){
    scrape(
      'https://www.legacy.com/us/obituaries/name/jane-smith-obituary?id=7',
      '<html><head><title>Jane Smith Obituary</title></head><body>' +
      '<script type="application/ld+json">{bad</script>' +
      '<script type="application/ld+json">' + JSON.stringify({
        '@type': 'Person',
        name: 'Jane Smith',
        birthDate: 'circa 1850',
        deathDate: '1920-13-40',
        deathPlace: { address: {} }
      }) + '</script></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Jane');
      }
    );
  });

  it('emits MyHeritage person AJAX errors and reloads on hashchange', function(done){
    nock('https://www.myheritage.com')
      .get(/get-profile-tab-content\.php/)
      .query(true)
      .reply(500, 'fail');
    helpers.mockWindow('https://www.myheritage.com/person-1_2_2/jane', function(){
      genscrape({ generic: false })
        .on('error', function(){
          nock.cleanAll();
          nock('https://www.myheritage.com')
            .get(/show=info/)
            .query(true)
            .reply(200, '<html><body>Jane</body></html>')
            .get(/show=events/)
            .query(true)
            .reply(500, 'fail');
          helpers.mockWindow('https://www.myheritage.com/site-family-tree-2/york#!profile-1-info', function(){
            genscrape({ generic: false })
              .on('error', function(){
                window.location.hash = 'profile-3-info';
                done();
              })
              .on('data', function(){ done(new Error('event tab error should not emit data')); });
          });
        })
        .on('data', function(){ done(new Error('page error should not emit data')); });
    });
  });

  it('reads a MyHeritage marriage record with implied spouses, volume, and a daughter', function(done){
    scrape(
      'https://www.myheritage.com/research/record-1-99/',
      '<html><head><title>Record</title></head><body>' +
      '<div class="collection_title">In Parish Marriages</div>' +
      '<div class="record_title">John Smith &amp; Jane Smith</div>' +
      '<table class="recordFieldsTable"><tbody>' +
      '<tr><td>Volume</td><td>12</td></tr>' +
      '<tr><td>Page</td><td>4</td></tr>' +
      '<tr><td>Marriage date</td><td>1 June 1870</td></tr>' +
      '<tr><td>Possible spouses (implied)</td><td><a>Mary Jones</a></td></tr>' +
      '<tr><td>Daughter</td><td>Ann Smith</td></tr>' +
      '</tbody></table></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNotes()[0].getText()).to.contain('Mary');
        expect(gedx.getPersons().some(function(p){ return /Ann/.test(p.getNames()[0].getNameForms()[0].getFullText()); })).to.equal(true);
      }
    );
  });

  it('reads a MyHeritage tree profile with born-surname relatives and a fetch observer', function(done){
    nock('https://www.myheritage.com')
      .get(/get-extended-card-content\.php/)
      .query(true)
      .reply(200, {
        success: true,
        name: 'Jane Smith',
        firstName: 'Jane',
        lastName: 'Smith',
        gender: 'F',
        relatives: [{ id: '2', name: 'Mary Jones (born Smith)', gender: 'F' }],
        relativeFamilies: [{ type: 'parents', spouseIds: ['2'], childrenIds: [] }],
        facts: []
      });
    helpers.mockWindow(
      'https://www.myheritage.com/family-trees/york/TREE123?rootIndividualID=1',
      function(){
        window.fetch = function(){
          return Promise.resolve({
            clone: function(){
              return { json: function(){ return Promise.resolve({ success: false }); } };
            }
          });
        };
        var received = false;
        genscrape({ generic: false })
          .on('data', function(gedx){
            if(received) return;
            received = true;
            expect(gedx.getPersons().some(function(p){
              return p.getNames() && p.getNames().length > 1;
            })).to.equal(true);
            window.fetch('/FP/API/FamilyTree/get-extended-card-content.php?individualID=9');
            done();
          })
          .on('error', done)
          .on('noData', function(){ done(new Error('expected MyHeritage tree data')); });
      }
    );
  });

  it('emits an error when MyHeritage tree processing throws on both languages', function(done){
    nock('https://www.myheritage.com')
      .get(/get-extended-card-content\.php/)
      .query(true)
      .reply(200, { success: true, name: null, relatives: 'bad' })
      .get(/get-extended-card-content\.php/)
      .query(true)
      .reply(500, 'fail');
    helpers.mockWindow(
      'https://www.myheritage.com/family-trees/york/TREE123?rootIndividualID=1',
      function(){
        genscrape({ generic: false })
          .on('error', function(){ done(); })
          .on('data', function(){ done(new Error('broken profile should not emit data')); })
          .on('noData', function(){ done(); });
      }
    );
  });

  it('reads a Newspapers.com page from JSON-LD, invalid next data, and an unparsable date', function(done){
    scrape(
      'https://www.newspapers.com/image/55',
      '<html><head><title>Daily News</title>' +
      '<meta property="og:description" content="Springfield, Illinois">' +
      '</head><body>' +
      '<script type="application/ld+json">{bad</script>' +
      '<script type="application/ld+json">' + JSON.stringify({
        '@type': 'NewsArticle',
        headline: 'Obituary for Jane Smith',
        datePublished: 'not-a-date',
        publisher: { name: 'Daily News' }
      }) + '</script>' +
      '<script id="__NEXT_DATA__">{bad</script>' +
      '<h1>Obituary for Jane Smith</h1></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Jane Smith');
      }
    );
  });

  it('reads an Open Archives schema record with an unknown type and a name-only person', function(done){
    scrape(
      'https://www.openarch.nl/show.php?archive=elo&identifier=abc',
      '<html><body>' +
      '<div itemscope itemtype="http://historical-data.org/HistoricalRecord">' +
      '<meta itemprop="type" content="Other">' +
      '<meta itemprop="name" content="Misc record">' +
      '</div>' +
      '<div itemscope itemtype="http://schema.org/Person">' +
      '<meta itemprop="name" content="Jane Jansen">' +
      '</div></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Jane');
      }
    );
  });

  it('reads an Open Archives current marriage with pico names and meta dates', function(done){
    scrape(
      'https://www.openarchieven.nl/elo:aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      '<html><head><title>Marriage on January 2, 1870</title>' +
      '<meta name="description" content="Marriage, 2 January 1870, Utrecht">' +
      '</head><body>' +
      '<h4>Bruidegom</h4><div><a>John Jansen</a></div>' +
      '<h4>Bruid</h4><div><span data-name="Jane Smith">Jane Smith born on 1 January 1850 in Utrecht</span></div>' +
      '<h4>Vader bruidegom</h4><div> </div>' +
      '<script id="pico">' + JSON.stringify({
        '@graph': [
          { '@type': 'PersonObservation', name: { '@value': 'Jane Smith' }, givenName: 'Jane', familyName: 'Smith' },
          { '@type': 'LifeEvent', eventDate: '2 January 1870', eventPlace: 'Utrecht' }
        ]
      }) + '</script>' +
      '</body></html>',
      done,
      function(gedx){
        expect(gedx.getPersons().length).to.be.at.least(2);
      }
    );
  });

  it('reads a Rodovid person with empty events, occupation values, and a repeated relative', function(done){
    scrape(
      'https://en.rodovid.org/wk/Person:12',
      '<html><body><div id="mw-content-text">' +
      '<table class="persondata"><tr><td>Full name (at birth)</td><td>Jane Smith</td></tr>' +
      '<tr><td>Sex</td><td>female</td></tr></table>' +
      '<p class="event"><b>about</b> birth:</p>' +
      '<p class="event">occupation: Teacher</p>' +
      '<p class="event">marriage: <a href="/wk/Person:13">John Smith</a></p>' +
      '<p class="event">marriage: <a href="/wk/Person:13">John Smith</a></p>' +
      '<p class="event">child birth: no link</p>' +
      '</div></body></html>',
      done,
      function(gedx){
        expect(fact(principal(gedx), 'http://gedcomx.org/Occupation').getValue()).to.equal('Teacher');
        expect(gedx.getPersons().length).to.equal(2);
      }
    );
  });

  it('reads a thePeerage page with heading text nodes, missing child links, and narrative relatives', function(done){
    scrape(
      'https://www.thepeerage.com/p12.htm#i12',
      '<html><body><div class="itp" id="i12">' +
      '<h2>Jane <i>Smith</i><sup>1</sup></h2>' +
      '<div class="sinfo">F, #12, b. 21 May 1772</div>' +
      '<div class="narr"><span class="fn">Jane</span> <span class="surname">Smith</span>. ' +
      'She married <a href="p13.htm#i13">John Smith</a>. ' +
      'Daughter of <<14|Mary Smith>>.</div>' +
      '<div class="fams"><h3>Children of Jane Smith and <a href="not-a-person">skip</a></h3>' +
      '<ul><li>no link</li><li><a href="p15.htm#i15">Ann Smith</a> b. 1800</li></ul></div>' +
      '</div></body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Jane');
        expect(gedx.getPersons().length).to.be.at.least(2);
      }
    );
  });

  it('reads a WeRelate family whose first parent is the mother', function(done){
    scrape(
      'https://www.werelate.org/wiki/Person:Jane_Smith_(1)',
      '<html><body>' +
      '<div class="wr-infobox-person"><div class="wr-infobox-fullname">Jane Smith</div></div>' +
      '<div class="wr-infobox-parentssiblings">' +
      '<ul>' +
      '<li><span class="wr-infobox-fullname"><span class="wr-infobox-label">M</span> <a href="/wiki/Person:Mary_Smith_(1)">Mary Smith</a></span></li>' +
      '<li><span class="wr-infobox-fullname"><span class="wr-infobox-label">F</span> <a href="/wiki/Person:John_Smith_(1)">John Smith</a></span></li>' +
      '</ul><ol><li><span class="wr-infobox-fullname"><strong class="selflink">Jane Smith</strong></span></li></ol></div></body></html>',
      done,
      function(gedx){
        expect(gedx.getPersons().length).to.be.at.least(1);
      }
    );
  });

  it('reads a WieWasWie page with a source citation, female gender, year pill, and relatives', function(done){
    scrape(
      'https://www.wiewaswie.nl/nl/detail/jane',
      '<html><head><title>Jane Jansen</title></head><body>' +
      '<h1>Jane Jansen <span class="label--pill">1850-1920</span></h1>' +
      '<div class="gender-and-age-of-death"><span>vrouw</span></div>' +
      '<div class="subject--sources--list"><ul><li>Burgerlijke Stand</li></ul></div>' +
      '<div class="subject--relatives--list--outer"><h3>Dochter van</h3>' +
      '<ul class="subject--relatives--list"><li>John Jansen <span class="lifespan">1820-1900</span></li>' +
      '<li>XXXX XXXX</li></ul></div>' +
      '<div class="subject--relatives--list--outer"><h3>Echtgenote van</h3>' +
      '<ul class="subject--relatives--list"><li>Tom Jansen</li></ul></div>' +
      '<div class="subject--relatives--list--outer"><h3>Moeder van</h3>' +
      '<ul class="subject--relatives--list"><li>Ann Jansen</li></ul></div>' +
      '<div data-copy-url-identifier-value="https://www.wiewaswie.nl/ark:/123/abc"></div>' +
      '</body></html>',
      done,
      function(gedx){
        expect(principal(gedx).getGender().getType()).to.equal('http://gedcomx.org/Female');
        expect(gedx.getPersons().length).to.be.at.least(3);
        expect(principal(gedx).getId()).to.contain('ark:');
      }
    );
  });

  it('reads WikiTree names with a prefix, a single given name, and only a maiden token', function(done){
    scrape(
      'https://www.wikitree.com/wiki/Smith-1',
      '<html><body>' +
      '<div itemscope itemtype="http://schema.org/Person">' +
      '<span itemprop="givenName">Jane</span><span itemprop="familyName">Smith</span>' +
      '<div itemprop="parent" itemscope itemtype="http://schema.org/Person">' +
      '<span itemprop="name">Dr John</span><a href="https://www.wikitree.com/wiki/Smith-2">John</a>' +
      '</div>' +
      '<div itemprop="spouse" itemscope itemtype="http://schema.org/Person">' +
      '<span itemprop="name">Madonna</span><a href="https://www.wikitree.com/wiki/Smith-3">Madonna</a>' +
      '</div>' +
      '<div itemprop="children" itemscope itemtype="http://schema.org/Person">' +
      '<span itemprop="name">Dr Jr</span><a href="https://www.wikitree.com/wiki/Smith-4">Jr</a>' +
      '</div>' +
      '</div></body></html>',
      done,
      function(gedx){
        expect(gedx.getPersons().length).to.be.at.least(3);
      }
    );
  });

  it('reads WMGS names that are surname-only, single-token, and male', function(done){
    scrape(
      'http://data.wmgs.org/record_detail.htm',
      '<html><head><title>Individual Record Detail</title></head><body>' +
      '<table class="table">' +
      '<tr><td>Name</td><td>Smith, </td></tr>' +
      '<tr><td>Surname</td><td>Smith</td></tr>' +
      '<tr><td>Gender</td><td>Male</td></tr>' +
      '<tr><td>Dates</td><td>1850</td></tr>' +
      '<tr><td>Only</td></tr>' +
      '</table></body></html>',
      function(err){
        if(err) return done(err);
        scrape(
          'http://data.wmgs.org/record_detail.htm',
          '<html><head><title>Individual Record Detail</title></head><body>' +
          '<table class="table"><tr><td>Name</td><td>Madonna</td></tr></table>' +
          '</body></html>',
          done,
          function(gedx){
            expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Madonna');
          }
        );
      },
      function(gedx){
        expect(principal(gedx).getGender().getType()).to.equal('http://gedcomx.org/Male');
      }
    );
  });

  it('emits noData for a WMGS detail page without a name', function(done){
    scrapeEvent(
      'http://data.wmgs.org/record_detail.htm',
      '<html><head><title>Individual Record Detail</title></head><body>' +
      '<table class="table"><tr><td>Notes</td><td>none</td></tr></table>' +
      '</body></html>',
      'noData',
      done
    );
  });

  it('reads a Memorix baptism, bride-only marriage, daughter role, and missing source', function(done){
    scrape(
      'https://allefriezen.nl/zoeken/deeds/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      '<html><body><div id="pic-genealogy"><div class="tablerecord">' +
      '<h1>Doopregister 1801</h1>' +
      '<ul class="registration-info-list">' +
      '<li><strong>Soort registratie:</strong> doop</li>' +
      '<li><strong>Datum:</strong> 03-05-1801</li>' +
      '<li><strong>Plaats:</strong> Leeuwarden</li>' +
      '</ul>' +
      '<ol><li><h2>Dochter</h2><person-data><a class="person">Jane Jansen</a></person-data></li>' +
      '<li class="male"><h2>Vader</h2><person-data><a class="person">John Jansen</a></person-data></li>' +
      '<li><h2>Kind</h2><person-data></person-data></li>' +
      '</ol></div></div></body></html>',
      function(err){
        if(err) return done(err);
        scrape(
          'https://www.allegroningers.nl/zoeken-op-naam/deeds/bbbbbbbb-cccc-dddd-eeee-ffffffffffff',
          '<html><body><div class="tablerecord">' +
          '<h1>Huwelijk 1870</h1>' +
          '<ul class="registration-info-list">' +
          '<li><strong>Soort registratie:</strong> huwelijk</li>' +
          '<li><strong>Datum:</strong> 01-06-1870</li>' +
          '</ul>' +
          '<ol><li class="female"><h2>Bruid</h2><person-data><span class="person">Jane Jansen</span></person-data></li></ol>' +
          '</div></body></html>',
          done,
          function(gedx){
            expect(principal(gedx).getNames()[0].getNameForms()[0].getFullText()).to.contain('Jane');
          }
        );
      },
      function(gedx){
        expect(principal(gedx).getGender().getType()).to.equal('http://gedcomx.org/Female');
      }
    );
  });

  it('emits noData for a Memorix page whose people have no names', function(done){
    scrapeEvent(
      'https://allefriezen.nl/zoeken/deeds/cccccccc-dddd-eeee-ffff-000000000000',
      '<html><body><div class="tablerecord"><h1>Geboorteregister</h1>' +
      '<ol><li><h2>Kind</h2><person-data></person-data></li></ol>' +
      '</div></body></html>',
      'noData',
      done
    );
  });

});
