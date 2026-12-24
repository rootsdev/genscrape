var expect = require('chai').expect,
    JSDOM = require('jsdom').JSDOM,
    nock = require('nock'),
    fs = require('fs'),
    path = require('path'),
    helpers = require('../testHelpers'),
    utils = require('../../src/lib/utils'),
    ancestry = require('../../src/lib/ancestry'),
    HorizontalTable = require('../../src/lib/HorizontalTable'),
    VerticalTable = require('../../src/lib/VerticalTable'),
    findagraveName = require('../../src/lib/findagrave-name'),
    common = require('../../src/lib/load-scrapers-common'),
    GedcomX = require('gedcomx-js');

require('../../src/lib/gedx-extensions');

describe('lib helpers', function(){

  describe('utils extras', function(){
    it('formats the current date and handles empty hash, maybe, title case, find, and domain', function(){
      helpers.mockWindow('https://www.findmypast.co.uk/record', function(){
        expect(utils.getDateString()).to.match(/^\d{1,2} \w+ \d{4}$/);
        expect(utils.getHashParts()).to.deep.equal({});
        expect(utils.maybe(null)).to.deep.equal({});
        expect(utils.maybe('x')).to.equal('x');
        expect(utils.toTitleCase('jOHN sMITH')).to.equal('John Smith');
        expect(utils.find([1, 2, 3], function(n){ return n === 2; })).to.equal(2);
        expect(utils.find([1], function(){ return false; })).to.equal(undefined);
        expect(utils.getDomain()).to.equal('.co.uk');
      });
    });

    it('returns empty nickname and suffix results for non-strings', function(){
      expect(utils.extractNickname(null)).to.deep.equal({ name: '', nickname: '' });
      expect(utils.extractNameSuffix(undefined)).to.deep.equal({ name: '', suffix: '' });
      expect(utils.extractNameSuffix('')).to.deep.equal({ name: '', suffix: '' });
    });

    it('reports a throwing HTML success callback', function(done){
      helpers.mockWindow('https://api.example.com/page', function(){
        nock('https://api.example.com')
          .get('/throws.html')
          .reply(200, '<p>hi</p>');
        utils.getHTML('https://api.example.com/throws.html', function(err, html){
          if(!html){
            expect(err).to.exist;
            nock.cleanAll();
            done();
            return;
          }
          throw new Error('callback failed');
        });
      });
    });

    it('loads JSON and HTML, including headers, HTTP errors, parse errors, and network errors', function(done){
      helpers.mockWindow('https://api.example.com/page', function(){
        nock('https://api.example.com')
          .get('/ok.json')
          .reply(200, { ok: true })
          .get('/bad.json')
          .reply(200, 'not-json')
          .get('/missing.json')
          .reply(404, 'nope')
          .get('/ok.html')
          .reply(200, '<p>hi</p>')
          .get('/missing.html')
          .reply(500, 'fail')
          .get('/down.json')
          .replyWithError('boom')
          .get('/down.html')
          .replyWithError('boom');

        utils.getJSON('https://api.example.com/ok.json', { Accept: 'application/json', 'X-Test': '1' }, function(err, data){
          expect(err).to.equal(undefined);
          expect(data.ok).to.equal(true);
          utils.getJSON('https://api.example.com/bad.json', function(err){
            expect(err).to.exist;
            utils.getJSON('https://api.example.com/missing.json', function(err){
              expect(err).to.exist;
              utils.getHTML('https://api.example.com/ok.html', { Accept: 'text/html', 'X-Test': '1' }, function(err, html){
                expect(html).to.contain('hi');
                utils.getHTML('https://api.example.com/missing.html', function(err){
                  expect(err).to.exist;
                  utils.getJSON('https://api.example.com/down.json', function(err){
                    expect(err.message).to.equal('Network error');
                    utils.getHTML('https://api.example.com/down.html', function(err){
                      expect(err.message).to.equal('Network error');
                      nock.cleanAll();
                      done();
                    });
                  });
                });
              });
            });
          });
        });
      });
    });
  });

  describe('ancestry helpers', function(){
    it('builds country patterns and origin URLs', function(){
      helpers.mockWindow('https://www.ancestry.co.uk/family-tree', function(){
        expect(ancestry.urlPattern('https://www.ancestry.{tld}/x').test('https://www.ancestry.de/x')).to.equal(true);
        expect(ancestry.homepage()).to.equal('http://www.ancestry.co.uk');
        expect(ancestry.siteName()).to.equal('Ancestry.co.uk');
        expect(ancestry.originUrl()).to.equal('https://www.ancestry.co.uk');
        expect(ancestry.originUrl('https://example.com/x')).to.equal('https://example.com/x');
        expect(ancestry.originUrl('facts')).to.equal('https://www.ancestry.co.uk/facts');
        expect(ancestry.originUrl('/facts')).to.equal('https://www.ancestry.co.uk/facts');
      });
    });
  });

  describe('tables', function(){
    it('rejects invalid table mappers and handles missing tables', function(){
      var table = new JSDOM('<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>').window.document.querySelector('table');
      expect(function(){ new HorizontalTable(table, { labelMapper: 'nope' }); }).to.throw(/labelMapper/);
      expect(function(){ new VerticalTable(table, { labelMapper: 'nope' }); }).to.throw(/labelMapper/);
      expect(function(){ new VerticalTable(table, { valueMapper: 'nope' }); }).to.throw(/valueMapper/);
      expect(new HorizontalTable(table, null).hasData()).to.equal(true);
      expect(new HorizontalTable(null).hasData()).to.equal(false);
      expect(new VerticalTable(null).getRows()).to.deep.equal([]);
      var vertical = new VerticalTable(table);
      expect(vertical.getRows()[0].A.textContent).to.equal('1');
      var mapped = new VerticalTable(table, {
        labelMapper: function(label){ return label.toLowerCase(); },
        valueMapper: function(cell){ return cell.textContent; }
      });
      expect(mapped.getRows()[0].a).to.equal('1');
    });
  });

  describe('findagrave names', function(){
    it('parses a single given name and a maiden-only heading', function(){
      expect(findagraveName.parseDisplayName('Madonna')).to.deep.equal({
        given: 'Madonna',
        surname: '',
        suffix: '',
        maiden: ''
      });
      expect(findagraveName.parseDisplayName('Nichols', 'Nichols').given).to.equal('');
    });
  });

  describe('gedx extensions', function(){
    it('compares names and rejects invalid relationship types', function(){
      var gedx = GedcomX();
      var person = GedcomX.Person({ id: '1' }).addSimpleName('Jane Doe');
      gedx.addPerson(person);
      var same = GedcomX.Name.createFromString('Jane Doe');
      var other = GedcomX.Name.createFromString('John Doe');
      expect(person.hasName(same)).to.equal(true);
      expect(person.hasName(other)).to.equal(false);
      expect(same.matches(other)).to.equal(false);
      var emptyPerson = GedcomX.Person({ id: 'empty', names: [] });
      expect(emptyPerson.hasName(same)).to.equal(false);
      var differentParts = GedcomX.Name.createFromString('Jane');
      expect(same.getNameForms()[0].equals(differentParts.getNameForms()[0])).to.equal(false);
      var sameText = GedcomX.NameForm().setFullText('Jane Doe')
        .addPart({ type: 'http://gedcomx.org/Given', value: 'Jane' })
        .addPart({ type: 'http://gedcomx.org/Surname', value: 'Roe' });
      expect(same.getNameForms()[0].equals(sameText)).to.equal(false);
      var shorter = GedcomX.NameForm().setFullText('Jane Doe')
        .addPart({ type: 'http://gedcomx.org/Given', value: 'Jane' });
      expect(same.getNameForms()[0].equals(shorter)).to.equal(false);
      expect(same.getNameForms()[0].hasNamePart(GedcomX.NamePart({ type: 'http://gedcomx.org/Given', value: 'Jane' }))).to.equal(true);
      expect(same.getNameForms()[0].getParts()[0].equals(GedcomX.NamePart({ type: 'http://gedcomx.org/Surname', value: 'Doe' }))).to.equal(false);
      expect(gedx.findPersonByName(same).getId()).to.equal('1');
      expect(gedx.findPersonByName(other)).to.equal(undefined);

      var formA = same.getNameForms()[0];
      var formB = GedcomX.Name.createFromString('Jane Doe').getNameForms()[0];
      formB.setLang('fr');
      expect(formA.equals(formB)).to.equal(false);
      formB.setLang(formA.getLang());
      formB.setFullText('Other');
      expect(formA.equals(formB)).to.equal(false);

      var part = formA.getParts()[0];
      expect(formA.hasNamePart(GedcomX.NamePart({ type: 'http://gedcomx.org/Surname', value: 'Nope' }))).to.equal(false);
      expect(part.equals(GedcomX.NamePart({ type: part.getType(), value: 'Other' }))).to.equal(false);

      expect(function(){ gedx.addRelativeFromName(person, 'Kid', 'Sibling'); }).to.throw(/Invalid relationship/);
      gedx.updatePersonsID('', '2');
      gedx.updatePersonsID('1', '1');
      gedx.updatePersonsID('missing', '9');
      var child = gedx.addRelativeFromName(person, 'Ann Doe', 'Child');
      var parent = gedx.addRelativeFromName(person, 'Mary Doe', 'Parent');
      var spouse = gedx.addRelativeFromName(person, 'John Doe', 'Couple');
      expect(child.getNames()[0].getNameForms()[0].getFullText()).to.contain('Ann');
      expect(parent.getId()).to.exist;
      expect(spouse.getId()).to.exist;
      gedx.updatePersonsID('1', 'principal');
      expect(gedx.getPersons().filter(function(p){ return p.getId() === 'principal'; }).length).to.equal(1);
      var unnamed = GedcomX.Person();
      gedx.addPerson(unnamed);
      expect(unnamed.getId()).to.exist;
      var source = GedcomX.SourceDescription({ titles: [{ value: 'Test' }] });
      gedx.addSourceDescription(source);
      expect(source.getId()).to.exist;
    });

    it('computes full text from name parts when it is not set', function(){
      var form = GedcomX.NameForm().addPart({ type: 'http://gedcomx.org/Given', value: 'Jane' })
        .addPart({ type: 'http://gedcomx.org/Surname', value: 'Doe' });
      expect(form.getFullText()).to.equal('Jane Doe');
    });
  });

  describe('scraper loader helpers', function(){
    it('normalizes string metadata and skips non-function modules', function(){
      var registered = [];
      var wrap = common.wrapRegister(function(urls, scraper, metadata){
        registered.push(metadata);
      }, 'unknown-site');
      wrap([/x/], function(){}, 'custom-id');
      wrap([/x/], function(){}, { name: 'Named' });
      expect(registered[0].id).to.equal('custom-id');
      expect(registered[1].id).to.equal('unknown-site');
      expect(registered[1].name).to.equal('Named');
      common.registerModule(function(){}, 'skip.js', {});
    });

    it('loads scrapers through the webpack context helper', function(){
      var Module = require('module'),
          filename = path.join(__dirname, '../../src/lib/load-scrapers.webpack.js'),
          registered = [],
          mod = new Module(filename);
      mod.filename = filename;
      mod.paths = Module._nodeModulePaths(path.dirname(filename));
      mod.require = function(id){
        if(id === './load-scrapers-common'){
          return common;
        }
        return Module.prototype.require.call(mod, id);
      };
      // Webpack injects require.context; provide the same API so this loader can run in Node.
      mod._compile(
        'require.context = function(){\n' +
        '  var ctx = function(){\n' +
        '    return function(register){\n' +
        '      register([/https:\\/\\/example\\.test/], function(){});\n' +
        '    };\n' +
        '  };\n' +
        '  ctx.keys = function(){ return ["./b.js", "./a.js"]; };\n' +
        '  return ctx;\n' +
        '};\n' +
        fs.readFileSync(filename, 'utf8'),
        filename
      );
      mod.exports(function(urls, scraper, metadata){
        registered.push(metadata.id);
      });
      expect(registered).to.deep.equal(['a', 'b']);
      expect(mod.exports.SITE_NAMES.wikitree).to.equal('WikiTree');
    });
  });

});
