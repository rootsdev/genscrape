var expect = require('chai').expect,
    JSDOM = require('jsdom').JSDOM,
    generic = require('../../../src/generic'),
    structured = require('../../../src/generic/structured'),
    embeddedJson = require('../../../src/generic/embedded-json'),
    labelvalue = require('../../../src/generic/labelvalue'),
    narrative = require('../../../src/generic/narrative'),
    labels = require('../../../src/generic/labels');

function dom(html, url){
  return new JSDOM(html, { url: url || 'https://parish.example.com/person/123' }).window.document;
}

describe('generic extractor', function(){

  describe('labels', function(){
    it('maps multilingual labels and rejects unknown or overlong labels', function(){
      expect(labels.fieldForLabel('Date of Birth')).to.equal('birthDate');
      expect(labels.fieldForLabel('Geboortedatum')).to.equal('birthDate');
      expect(labels.fieldForLabel('not a field')).to.equal(null);
      expect(labels.fieldForLabel('')).to.equal(null);
      expect(labels.fieldForLabel(new Array(50).join('x'))).to.equal(null);
    });

    it('detects event types, gender, and nullish values', function(){
      expect(labels.eventTypeForText('Baptism')).to.equal('Baptism');
      expect(labels.eventTypeForText('unknown-event')).to.equal(null);
      expect(labels.genderForText('Female')).to.equal('Female');
      expect(labels.genderForText('Male')).to.equal('Male');
      expect(labels.genderForText('other')).to.equal(null);
      expect(labels.isNullish('unknown')).to.equal(true);
      expect(labels.isNullish('Boston')).to.equal(false);
    });
  });

  describe('structured', function(){
    it('reads a JSON-LD Person with relatives, gender, and places', function(){
      var document = dom(
        '<script type="application/ld+json">' + JSON.stringify({
          '@type': 'Person',
          '@id': '#p1',
          name: 'Jane Doe',
          givenName: 'Jane',
          familyName: 'Doe',
          gender: 'Female',
          birthDate: '1850-01-12',
          birthPlace: { name: 'Boston' },
          deathDate: '1920',
          deathPlace: { address: { addressLocality: 'Salem', addressRegion: 'MA', addressCountry: 'USA' } },
          homeLocation: 'Cambridge',
          jobTitle: 'Teacher',
          parent: { '@id': '#dad' },
          spouse: 'John Doe',
          children: [{ name: 'Ann Doe', gender: 'Female' }]
        }) + '</script>' +
        '<script type="application/ld+json">' + JSON.stringify({
          '@id': '#dad',
          '@type': 'Person',
          name: 'James Doe',
          gender: 'Male'
        }) + '</script>' +
        '<script type="application/ld+json">{not json</script>'
      );
      var result = structured.extract(document, 'https://parish.test/p/1', document.body);
      expect(result.strategy).to.equal('jsonld');
      expect(result.record.name.full).to.equal('Jane Doe');
      expect(result.record.gender).to.equal('Female');
      expect(result.record.events.Birth.place).to.equal('Boston');
      expect(result.record.events.Death.place).to.contain('Salem');
      expect(result.record.events.Residence.place).to.equal('Cambridge');
      expect(result.record.events.Occupation.value).to.equal('Teacher');
      expect(result.record.relatives.map(function(r){ return r.name; })).to.include('James Doe');
      expect(result.record.relatives.map(function(r){ return r.name; })).to.include('John Doe');
    });

    it('prefers the mainEntity person and reads microdata fallbacks', function(){
      var document = dom(
        '<script type="application/ld+json">' + JSON.stringify([
          { '@type': 'WebPage', mainEntity: { '@id': '#focus' } },
          { '@type': ['Person'], '@id': '#other', name: 'Other Person', birthDate: '1800' },
          { '@type': 'https://schema.org/Person', '@id': '#focus', name: 'Focus Person', gender: 'Male', birthPlace: 'York' }
        ]) + '</script>'
      );
      var jsonld = structured.extract(document, 'https://parish.test', document.body);
      expect(jsonld.record.name.full).to.equal('Focus Person');

      var micro = structured.extract(dom(
        '<div itemscope itemtype="https://schema.org/Person">' +
          '<meta itemprop="name" content="Meta Person">' +
          '<span itemprop="gender">woman</span>' +
          '<time itemprop="birthDate" datetime="1842-03-14">14 March 1842</time>' +
          '<a itemprop="url" href="https://parish.test/p">link</a>' +
          '<img itemprop="image" src="/p.jpg">' +
          '<span itemprop="parent" itemscope itemtype="https://schema.org/Person">' +
            '<span itemprop="givenName">John</span> <span itemprop="familyName">Meta</span>' +
          '</span>' +
          '<span itemprop="spouse">https://parish.test/spouse</span>' +
        '</div>'
      ), 'https://parish.test', null);
      expect(micro.strategy).to.equal('microdata');
      expect(micro.record.name.full).to.equal('Meta Person');
      expect(micro.record.gender).to.equal('Female');
      expect(micro.record.relatives[0].name).to.equal('John Meta');
    });

    it('returns null when no person is present', function(){
      expect(structured.extract(dom('<p>nothing</p>'), 'https://parish.test', null)).to.equal(null);
    });
  });

  describe('embedded json', function(){
    it('reads application/json, base64 json, and window state objects', function(){
      var payload = {
        firstName: 'Ada',
        lastName: 'Lovelace',
        gender: 'F',
        birth: '10 December 1815, London',
        death_date: '1852',
        cemetery_name: 'Church of St Mary Magdalene',
        cemetery_city: 'Hucknall',
        cemetery_country: 'England',
        father: { givenName: 'Lord', surname: 'Byron' },
        mother: 'Anne Isabella Milbanke',
        spouse: 'William King',
        children: ['Byron King', { name: 'Anne King' }]
      };
      var encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
      var document = dom(
        '<script type="application/ld+json">{"@type":"Person","name":"Ignore"}</script>' +
        '<script type="application/json">' + encoded + '</script>' +
        '<script>window.__INITIAL_STATE__ = ' + JSON.stringify({ person: payload }) + ';</script>' +
        '<script>not json</script>'
      );
      var result = embeddedJson.extract(document, 'https://parish.test', document.body);
      expect(result.strategy).to.equal('json');
      expect(result.record.name.given).to.equal('Ada');
      expect(result.record.gender).to.equal('Female');
      expect(result.record.events.Birth.date).to.contain('1815');
      expect(result.record.events.Burial.place).to.contain('Hucknall');
      expect(result.record.relatives.length).to.be.at.least(3);
    });

    it('returns null when scripts have no named person', function(){
      expect(embeddedJson.extract(dom('<script type="application/json">{"ok":true}</script>'), 'https://x', null)).to.equal(null);
    });
  });

  describe('labelvalue', function(){
    it('reads definition lists, class pairs, colon lines, and heading names', function(){
      var document = dom(
        '<html><head><title>Parish Register</title>' +
        '<meta property="og:title" content="Thomas Example"></head><body>' +
        '<h1>Thomas Example</h1>' +
        '<dl><dt>Birth date</dt><dd>14 March 1842</dd><dd>Sampleton</dd></dl>' +
        '<div class="label">Death date</div><div>1 January 1900</div>' +
        '<p>Occupation: Farmer</p>' +
        '<span>Father</span> John Example' +
        '</body></html>'
      );
      var result = labelvalue.extract(document, 'https://parish.example.com/p/1', document.body);
      expect(result.record.name.full).to.equal('Thomas Example');
      expect(result.record.events.Birth.date).to.contain('1842');
      expect(result.record.relatives[0].name).to.equal('John Example');
    });

    it('reads census household tables and relationship roles', function(){
      var document = dom(
        '<h1>Household</h1>' +
        '<table><thead><tr><th>Name</th><th>Relationship</th><th>Age</th><th>Gender</th></tr></thead>' +
        '<tbody>' +
        '<tr><td class="found"><strong>John Smith</strong><span class="sr-only">selected</span></td><td>Head</td><td>40</td><td>Male</td></tr>' +
        '<tr><td>Mary Smith</td><td>Wife</td><td>38</td><td>Female</td></tr>' +
        '<tr><td>Ann Smith</td><td>Daughter</td><td>10</td><td>Female</td></tr>' +
        '</tbody></table>' +
        '<p>Census year: 1880</p><p>Place: Boston</p>'
      );
      var result = labelvalue.extract(document, 'https://census.example.com', document.body);
      expect(result.record.name.full).to.equal('John Smith');
      expect(result.record.relatives.map(function(r){ return r.role; })).to.include('spouse');
      expect(result.record.relatives.map(function(r){ return r.role; })).to.include('child');
    });

    it('reads marriage parties, parents lists, event lines, and timeline lines', function(){
      var marriage = labelvalue.extract(dom(
        '<h2>John Smith</h2>' +
        '<p>Groom forename: John</p><p>Groom surname: Smith</p>' +
        '<p>Bride: Mary Jones</p>' +
        '<p>Marriage date: 1 June 1870</p>'
      ), 'https://parish.test/marriage', null);
      expect(marriage.record.gender).to.equal('Male');
      expect(marriage.record.relatives[0].name).to.contain('Mary');

      var lists = labelvalue.extract(dom(
        '<h1>Ann Example</h1>' +
        '<p>Parents</p><p>John Example</p><p>Mary Example</p>' +
        '<p>Children</p><p>Tom Example</p><p>Notes</p>' +
        '<p>Born 22 Feb 1732 - Boston</p>' +
        '<p>13 September 1863 birth: Langenburg, Germany</p>' +
        '<p>1 June 1870 marriage: York ♀ Mary Jones</p>' +
        '<p>2 May 1890 child birth: York ♂ Tom Example</p>'
      ), 'https://parish.test/ann', null);
      expect(lists.record.relatives.length).to.be.at.least(2);
    });

    it('uses record type, date, and place when that is all the page has', function(){
      var result = labelvalue.extract(dom(
        '<h1>Jane Doe</h1>' +
        '<p>Record type: Baptismal register</p><p>Date: 3 May 1801</p><p>Place: York</p>' +
        '<p>Church: St Mary</p><p>County: Yorkshire</p>'
      ), 'https://parish.test/jane', null);
      expect(result.record.events.Baptism.date).to.contain('1801');
    });
  });

  describe('narrative', function(){
    it('reads birth, parents, spouse, children, and pronoun gender', function(){
      var document = dom('<p>ignored</p>');
      var result = narrative.extract(document,
        'John Smith was born on 12 May 1850 at Boston. He was the son of Joseph and Ada Rodrigues. ' +
        'He married Mary Jones, on 1 June 1875 at Salem. Father of Ann Smith and Tom Smith. ' +
        'He lived in Boston. His later years were quiet.'
      );
      expect(result.record.events.Birth.date).to.contain('1850');
      expect(result.record.relatives.some(function(r){ return r.role === 'parent'; })).to.equal(true);
      expect(result.record.relatives.some(function(r){ return r.role === 'spouse'; })).to.equal(true);
      expect(result.record.relatives.some(function(r){ return r.role === 'child'; })).to.equal(true);
    });

    it('reads daughter-of, husband-of, baptism, death, and burial prose', function(){
      var result = narrative.extract(dom('<p></p>'),
        'Ann Smith was baptized on 2 June 1851 at York. She died on 3 March 1920. She was buried on 6 March 1920 at York. Daughter of John Smith and Mary Smith. Husband of later omitted.'
      );
      expect(result.record.events.Baptism.date).to.contain('1851');
      expect(result.record.events.Death.date).to.contain('1920');
      expect(result.record.gender).to.equal('Female');
    });

    it('reads abbreviated summaries and wife-of clauses', function(){
      var result = narrative.extract(dom('<p></p>'),
        'Mary Smith. F, b. 21 May 1772, d. 12 October 1863. Wife of John Smith. She lived with her family. Her children stayed nearby.'
      );
      expect(result.record.events.Birth.date).to.contain('1772');
      expect(result.record.gender).to.equal('Female');
    });

    it('returns null when prose has no genealogical substance', function(){
      expect(narrative.extract(dom('<p></p>'), 'Welcome to the parish website.')).to.equal(null);
    });
  });

  describe('extract and isUsable', function(){
    it('merges strategies, scopes multi-person pages by hash, and builds GEDCOM X', function(){
      var document = dom(
        '<html><head><title>Family page</title></head><body>' +
        '<div id="i91"><h2>John Smith</h2><p>Born 12 May 1850 in Boston</p><p>Wife of Mary Smith</p></div>' +
        '<div id="i92"><h2>Other Person</h2><p>Born 1 Jan 1800</p></div>' +
        '</body></html>',
        'https://parish.example.com/p10.htm#i91'
      );
      var result = generic.extract(document, 'https://parish.example.com/p10.htm?id=91#i91');
      expect(result).to.not.equal(null);
      expect(generic.isUsable(result.record)).to.equal(true);
      expect(result.gedx.getPersons().length).to.be.at.least(1);
    });

    it('builds given/surname names, marriage facts, and child relationships', function(){
      var document = dom(
        '<script type="application/ld+json">' + JSON.stringify({
          '@type': 'Person',
          givenName: 'Jane',
          familyName: 'Doe',
          gender: 'Female',
          spouse: 'John Doe',
          children: 'Ann Doe'
        }) + '</script>' +
        '<p>Marriage date: 1 June 1870</p><p>Marriage place: York</p>'
      );
      var result = generic.extract(document, 'https://parish.test/records/jane');
      expect(generic.isUsable(result.record)).to.equal(true);
      var principal = result.gedx.getPersons().filter(function(p){ return p.getPrincipal(); })[0];
      expect(principal.getNames()[0].getNameForms()[0].getPart('http://gedcomx.org/Given').getValue()).to.equal('Jane');
    });

    it('rejects records without a name or without events and relatives', function(){
      expect(generic.isUsable(null)).to.equal(false);
      expect(generic.isUsable({ name: {}, events: {}, relatives: [] })).to.equal(false);
      expect(generic.isUsable({ name: { full: 'Jane' }, events: {}, relatives: [] })).to.equal(false);
      expect(generic.extract(dom('<p>hello</p>'), 'https://parish.test/about')).to.equal(null);
    });

    it('uses path segments when the URL has no query id', function(){
      var document = dom('<h1>Thomas Example</h1><p>Born 14 March 1842</p><p>Father: John Example</p>');
      var result = generic.extract(document, 'https://www.parish.test/burials/thomas-example');
      expect(result.gedx.getPersons()[0].getId()).to.equal('thomas-example');
    });

    it('reads query ids, named anchors, and marriage facts on the couple', function(){
      var document = dom(
        '<a name="p2"></a><h1>Mary Jones</h1><p>Born 1 Jan 1850</p>' +
        '<a name="p3"></a><h1>Other Person</h1><p>Born 1 Jan 1800</p>'
      );
      var scoped = generic.extract(document, 'https://parish.test/page.htm?pid=mary#p2');
      expect(scoped.gedx.getPersons()[0].getId()).to.equal('mary');

      var marriage = generic.extract(dom(
        '<h1>John Smith</h1><p>Spouse: Mary Jones</p><p>Marriage date: 1 June 1870</p><p>Marriage place: York</p>'
      ), 'https://parish.test/records/john');
      expect(marriage.record.relatives.some(function(r){ return r.role === 'spouse'; })).to.equal(true);
    });
  });

});
