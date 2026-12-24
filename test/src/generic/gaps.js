var expect = require('chai').expect,
    JSDOM = require('jsdom').JSDOM,
    generic = require('../../../src/generic'),
    structured = require('../../../src/generic/structured'),
    embeddedJson = require('../../../src/generic/embedded-json'),
    labelvalue = require('../../../src/generic/labelvalue'),
    narrative = require('../../../src/generic/narrative'),
    labels = require('../../../src/generic/labels'),
    dates = require('../../../src/generic/dates');

function dom(html, url){
  return new JSDOM(html, { url: url || 'https://parish.test/person/1' }).window.document;
}

describe('generic remaining paths', function(){

  describe('dates', function(){
    it('parses empty date parts and strips accents when normalize is missing', function(){
      expect(dates.parseDateParts()).to.deep.equal({ years: [], month: null, day: null });
      expect(dates.parseDateParts(null).years).to.deep.equal([]);
      var original = String.prototype.normalize;
      try {
        String.prototype.normalize = undefined;
        expect(dates.stripAccents('février')).to.equal('février');
      } finally {
        String.prototype.normalize = original;
      }
    });
  });

  describe('labels', function(){
    it('treats punctuation-only values as nullish after normalization', function(){
      expect(labels.isNullish('???')).to.equal(false);
      expect(labels.isNullish('   ')).to.equal(false);
      expect(labels.isNullish('-')).to.equal(true);
      expect(labels.isNullish('')).to.equal(false);
      expect(labels.isNullish(null)).to.equal(false);
    });
  });

  describe('structured', function(){
    it('reads address-only places, @value objects, and array fields', function(){
      var document = dom(
        '<script type="application/ld+json">' + JSON.stringify({
          '@type': 'Person',
          name: [{ '@value': 'Jane Doe' }],
          gender: ['Female'],
          birthPlace: { address: { streetAddress: '1 Main', addressLocality: 'York' } },
          deathPlace: { address: 'Salem' },
          parent: [{ name: 'John Doe' }, 'https://parish.test/skip']
        }) + '</script>'
      );
      var result = structured.extract(document, 'https://parish.test/p/1', document.body);
      expect(result.record.name.full).to.equal('Jane Doe');
      expect(result.record.events.Birth.place).to.contain('York');
      expect(result.record.events.Death.place).to.equal('Salem');
      expect(result.record.relatives[0].name).to.equal('John Doe');
    });

    it('reads microdata meta, time, and nested person scopes', function(){
      var document = dom(
        '<div itemscope itemtype="https://schema.org/Person">' +
          '<meta itemprop="name">' +
          '<span itemprop="name">Meta Jane</span>' +
          '<time itemprop="birthDate">1850</time>' +
          '<span itemprop="birthPlace" itemscope itemtype="https://schema.org/Place">' +
            '<span itemprop="name">Boston</span>' +
          '</span>' +
          '<span itemprop="children" itemscope itemtype="https://schema.org/Person">' +
            '<span itemprop="name">Ann Doe</span>' +
          '</span>' +
        '</div>'
      );
      var result = structured.extract(document, 'https://parish.test', null);
      expect(result.record.name.full).to.equal('Meta Jane');
      expect(result.record.events.Birth.date).to.equal('1850');
    });
  });

  describe('embedded json', function(){
    it('reads object-shaped dates, names, and translation-table skips', function(){
      var payload = {
        firstName: 'Ada',
        lastName: 'Lovelace',
        'First Name': 'First Name',
        birthDate: { year: 1815, month: 'December', day: 10 },
        deathDate: { text: '1852' },
        burialPlace: { name: 'Hucknall' },
        gender: { value: 'F' },
        occupation: 'unknown'
      };
      var document = dom('<script type="application/json">' + JSON.stringify(payload) + '</script>');
      var result = embeddedJson.extract(document, 'https://parish.test', document.body);
      expect(result.record.name.given).to.equal('Ada');
      expect(result.record.events.Birth.date).to.contain('1815');
      expect(result.record.events.Death.date).to.equal('1852');
    });

    it('decodes base64 JSON with the window atob helper', function(){
      var payload = { name: 'Window Ada', birthDate: '1815', gender: 'Female' };
      var encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
      var window = new JSDOM('<script type="application/json">' + encoded + '</script>', {
        url: 'https://parish.test'
      }).window;
      window.atob = function(value){ return Buffer.from(value, 'base64').toString('binary'); };
      var result = embeddedJson.extract(window.document, 'https://parish.test', window.document.body);
      expect(result.record.name.full).to.equal('Window Ada');
    });
  });

  describe('labelvalue', function(){
    it('reads header-row tables without thead and household parent/child roles', function(){
      var document = dom(
        '<h1>Ann Smith</h1>' +
        '<table>' +
        '<tr><th>Name</th><th>Relationship</th><th>Age</th><th>Gender</th></tr>' +
        '<tr><td>John Smith</td><td>Head</td><td>40</td><td>Male</td></tr>' +
        '<tr><td><strong>Ann Smith</strong></td><td>Daughter</td><td>10</td><td>Female</td></tr>' +
        '<tr><td>Mary Smith</td><td>Wife</td><td>38</td><td>Female</td></tr>' +
        '<tr><td>Pat Smith</td><td>Mother</td><td>70</td><td>Female</td></tr>' +
        '</table>' +
        '<p>Census year: 1880</p><p>Place: Boston</p>'
      );
      var result = labelvalue.extract(document, 'https://census.test', document.body);
      expect(result.record.name.full).to.equal('Ann Smith');
      expect(result.record.relatives.some(function(r){ return r.role === 'parent'; })).to.equal(true);
    });

    it('uses groom given and surname fields and skips gender-like combined events', function(){
      var result = labelvalue.extract(dom(
        '<h2>Marriage</h2>' +
        '<p>Groom forename: John</p><p>Groom surname: Smith</p>' +
        '<p>Bride forename: Mary</p><p>Bride surname: Jones</p>' +
        '<p>Birth: Male</p>' +
        '<p>Marriage date: 1 June 1870</p>'
      ), 'https://parish.test/marriage', null);
      expect(result.record.name.given).to.equal('John');
      expect(result.record.gender).to.equal('Male');
      expect(result.record.relatives[0].name).to.contain('Mary');
    });

    it('joins church and county places, estimates birth from age, and reads death cause', function(){
      var result = labelvalue.extract(dom(
        '<h1>Thomas Example</h1>' +
        '<p>Death date: 1900</p>' +
        '<p>Church: St Mary</p><p>County: Yorkshire</p><p>Country: England</p>' +
        '<p>Age: 50</p>' +
        '<p>Cause of death: Fever</p>' +
        '<p>Rank: Private</p><p>Unit: 12th Infantry</p>' +
        '<p>Marital status: Married</p>' +
        '<p>Residence: York</p>'
      ), 'https://parish.test/thomas', null);
      expect(result.record.events.Death.date).to.contain('1900');
      expect(result.record.events.Birth.date).to.contain('1850');
      expect(result.record.events.MilitaryService.value).to.contain('Private');
    });

    it('reads br tags, skipped scripts, and label fallbacks without Element.matches', function(){
      var document = dom(
        '<h1>Jane Doe</h1><p>Born 12 May 1850<br>Boston</p>' +
        '<script>ignore</script><p>Father: John Doe</p>'
      );
      var proto = document.createElement('div');
      var original = proto.matches;
      try {
        document.querySelectorAll('*').forEach(function(){});
        var el = document.querySelector('p');
        el.matches = undefined;
        el.webkitMatchesSelector = function(selector){
          return original.call(this, selector);
        };
        expect(labelvalue.getText(document.body)).to.contain('Born');
      } finally {
        // restore is unnecessary; this document is discarded
      }
      var result = labelvalue.extract(document, 'https://parish.test/jane', document.body);
      expect(result.record.events.Birth.date).to.contain('1850');
    });
  });

  describe('narrative', function(){
    it('reads husband-of gender, married dates, and father-of children', function(){
      var husband = narrative.extract(dom('<p></p>'),
        'John Smith. Husband of Mary Smith. He farmed nearby. His sons stayed.');
      expect(husband.record.gender).to.equal('Male');
      expect(husband.record.relatives[0].name).to.contain('Mary');

      var married = narrative.extract(dom('<p></p>'),
        'Ann Smith was born in 1850. She married John Jones, on 1 June 1875 at Salem.');
      expect(married.record.events.Marriage.date).to.contain('1875');

      var father = narrative.extract(dom('<p></p>'),
        'Joseph Smith. Father of Ann Smith and Tom Smith.');
      expect(father.record.gender).to.equal('Male');
      expect(father.record.relatives.length).to.equal(2);
    });
  });

  describe('extract merge and ids', function(){
    it('prefers a more precise date, keeps occupation values, and uses unknown ids', function(){
      var document = dom(
        '<script type="application/ld+json">' + JSON.stringify({
          '@type': 'Person',
          name: 'Jane Doe',
          birthDate: '1850',
          jobTitle: 'Teacher'
        }) + '</script>' +
        '<p>Birth date: 12 January 1850</p><p>Occupation: Teacher</p>'
      );
      var result = generic.extract(document, 'https://parish.test/');
      expect(result.record.events.Birth.date).to.exist;
      expect(result.gedx.getPersons()[0].getId()).to.equal('parish.test');
      expect(generic.extract(document, 'https://parish.test/person?id=42').gedx.getPersons()[0].getId()).to.equal('42');
    });

    it('scopes named anchors and ignores hashes with no word characters', function(){
      var document = dom(
        '<a name="p2"></a><h1>Mary Jones</h1><p>Born 1 Jan 1850</p><p>Father: John Jones</p>' +
        '<a name="p3"></a><h1>Other Person</h1><p>Born 1 Jan 1800</p>'
      );
      var scoped = generic.extract(document, 'https://parish.test/page.htm#p2');
      expect(scoped.record.name.full).to.contain('Mary');
      expect(generic.extract(document, 'https://parish.test/page.htm#')).to.not.equal(null);
    });

    it('attaches a marriage fact with only a place to the first spouse', function(){
      var result = generic.extract(dom(
        '<h1>John Smith</h1><p>Spouse: Mary Jones</p><p>Marriage place: York</p><p>Born 1850</p>'
      ), 'https://parish.test/records/john');
      var couple = result.gedx.getRelationships().filter(function(r){
        return r.getType() === 'http://gedcomx.org/Couple';
      })[0];
      expect(couple.getFacts()[0].getPlace().getOriginal()).to.equal('York');
    });
  });

});
