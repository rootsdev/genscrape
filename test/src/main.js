var expect = require('chai').expect,
    path = require('path'),
    helpers = require('../testHelpers'),
    genscrape = require('../../');

    
describe('main', function(){
  
  it('emit a noMatch event', function(done){
    helpers.mockWindow('http://foobar.com', function(){
      genscrape().on('noMatch', function(){
        expect(true).to.be.true;
        done();
      });
    });
  });
  
  it('fall back to the generic extractor on unsupported sites', function(done){
    var file = path.join(__dirname, '..', 'data', 'generic', 'record.html');
    helpers.mockDom('http://parish.example.com/burials/1234', file, function(){
      genscrape().on('data', function(gedx, meta){
        expect(meta.generic).to.be.true;
        var person = gedx.getPersons().filter(function(p){ return p.getPrincipal(); })[0];
        expect(person.getNames()[0].getNameForms()[0].getFullText()).to.equal('Thomas Example');
        var burial = person.getFacts().filter(function(f){ return /Burial$/.test(f.getType()); })[0];
        expect(burial.getDate().getOriginal()).to.equal('14 March 1842');
        expect(burial.getPlace().getOriginal()).to.contain('Sampleton');
        done();
      }).on('noMatch', function(){
        done(new Error('expected generic data'));
      });
    });
  });
  
  it('emit noMatch when generic is disabled', function(done){
    var file = path.join(__dirname, '..', 'data', 'generic', 'record.html');
    helpers.mockDom('http://parish.example.com/burials/1234', file, function(){
      genscrape({ generic: false }).on('noMatch', function(){
        done();
      });
    });
  });

  it('lists supported sites for programmatic access', function(){
    var sites = genscrape.getSupportedSites();
    expect(sites).to.be.an('array');
    expect(sites.length).to.equal(40);
    expect(genscrape.sites).to.deep.equal(sites);

    var ids = sites.map(function(site){ return site.id; });
    expect(ids).to.include('findagrave');
    expect(ids).to.include('findagrave-new');
    expect(ids).to.include('wikitree');
    expect(ids).to.include('myheritage-person');
    expect(ids).to.include('newspapers');
    expect(ids).to.include('wiewaswie');
    expect(ids).to.include('allefriezen');
    expect(ids).to.include('allegroningers');
    expect(ids).to.include('austcemindex');
    expect(ids).to.include('familytreenow');
    expect(ids).to.include('jewishgen');
    expect(ids).to.include('fold3');
    expect(sites.filter(function(site){ return site.id === 'myheritage-person'; })[0].patterns.length).to.equal(2);

    sites.forEach(function(site){
      expect(site.id).to.be.a('string').and.not.empty;
      expect(site.name).to.be.a('string').and.not.empty;
      expect(site.patterns).to.be.an('array').and.not.empty;
    });
  });

  it('keeps register(urls, scraper) backwards compatible', function(){
    var urls = [/https:\/\/example\.test\/person\/\d+/];
    var scraper = function(){};
    var before = genscrape._scrapers.length;

    genscrape.register(urls, scraper);
    var added = genscrape._scrapers[genscrape._scrapers.length - 1];
    expect(genscrape._scrapers.length).to.equal(before + 1);
    expect(added.urls).to.equal(urls);
    expect(added.scraper).to.equal(scraper);

    genscrape._scrapers.pop();
  });

  it('accepts an optional site id or metadata object in register', function(){
    var urls = [/https:\/\/example\.test\/meta\/\d+/];
    var scraper = function(){};

    genscrape.register(urls, scraper, 'example-site');
    expect(genscrape._scrapers[genscrape._scrapers.length - 1].id).to.equal('example-site');
    genscrape._scrapers.pop();

    genscrape.register(urls, scraper, { id: 'example-meta', name: 'Example Site' });
    var added = genscrape._scrapers[genscrape._scrapers.length - 1];
    expect(added.id).to.equal('example-meta');
    expect(added.name).to.equal('Example Site');
    genscrape._scrapers.pop();
  });

  it('ignores invalid register arguments and non-object metadata', function(){
    var before = genscrape._scrapers.length;
    genscrape.register('not-an-array', function(){});
    genscrape.register([/x/], 'not-a-function');
    expect(genscrape._scrapers.length).to.equal(before);

    genscrape.register([/https:\/\/example\.test\/num\/\d+/], function(){}, 12);
    var added = genscrape._scrapers[genscrape._scrapers.length - 1];
    expect(added.id).to.equal(undefined);
    genscrape._scrapers.pop();
  });

  it('emits error when a matched scraper throws', function(done){
    genscrape.register([/https:\/\/throw\.test\//], function(){
      throw new Error('scraper boom');
    }, 'throw-site');
    helpers.mockWindow('https://throw.test/', function(){
      genscrape({ generic: false })
        .on('error', function(err){
          expect(err.message).to.equal('scraper boom');
          genscrape._scrapers.pop();
          done();
        })
        .on('data', function(){
          genscrape._scrapers.pop();
          done(new Error('throwing scraper should not emit data'));
        });
    });
  });

  it('emits noMatch when the generic extractor throws', function(done){
    helpers.mockWindow('http://generic-throw.test/page', function(){
      var original = window.document.querySelectorAll;
      window.document.querySelectorAll = function(){
        throw new Error('generic boom');
      };
      genscrape()
        .on('noMatch', function(){
          window.document.querySelectorAll = original;
          done();
        })
        .on('data', function(){
          window.document.querySelectorAll = original;
          done(new Error('generic throw should not emit data'));
        });
    });
  });
  
});
