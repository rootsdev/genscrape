var setupTest = require('../../testHelpers').createTestRunner('jewishgen'),
    helpers = require('../../testHelpers'),
    genscrape = require('../../..'),
    expect = require('chai').expect,
    path = require('path');

describe('jewishgen', function(){

  it('J_AUSTRIA_0000622 Berta Goldstein', setupTest(
    'J_AUSTRIA_0000622',
    'https://www.jewishgen.org/search/jowbr-record.php?rec=J_AUSTRIA_0000622'
  ));

  it('rich JOWBR record with optional fields', setupTest(
    'J_GERMANY_0002258',
    'https://www.jewishgen.org/search/jowbr-record.php?rec=J_GERMANY_0002258'
  ));

  it('plain name without a comma and alternate vital labels', setupTest(
    'plain-name',
    'http://jewishgen.org/search/jowbr-record.php?rec=J_AUSTRIA_0000622'
  ));

  it('maiden name and other surnames', setupTest(
    'maiden-name',
    'https://jewishgen.org/search/jowbr-record.php?rec=J_GERMANY_0002258'
  ));

  describe('URL pattern matching', function(){
    var matching = [
      'https://www.jewishgen.org/search/jowbr-record.php?rec=J_AUSTRIA_0000622',
      'http://www.jewishgen.org/search/jowbr-record.php?rec=J_AUSTRIA_0000622',
      'https://jewishgen.org/search/jowbr-record.php?rec=J_AUSTRIA_0000622',
      'http://jewishgen.org/search/jowbr-record.php?rec=J_AUSTRIA_0000622',
      'https://www.jewishgen.org/search/jowbr-record.php'
    ];

    matching.forEach(function(url){
      it('matches ' + url, function(done){
        helpers.mockWindow(url, function(){
          genscrape({ generic: false })
            .on('noData', function(){
              done();
            })
            .on('data', function(){
              done();
            })
            .on('noMatch', function(){
              done(new Error('expected JewishGen URL to match: ' + url));
            })
            .on('error', done);
        });
      });
    });

    it('does not match other JewishGen pages', function(done){
      helpers.mockWindow('https://www.jewishgen.org/databases/Cemetery/', function(){
        genscrape({ generic: false })
          .on('noMatch', function(){
            done();
          })
          .on('data', function(){
            done(new Error('cemetery index should not match the JOWBR record scraper'));
          })
          .on('noData', function(){
            done(new Error('cemetery index should not be handled by the JewishGen scraper'));
          })
          .on('error', done);
      });
    });
  });

  it('reads the record id from the page when the query string is gone', function(done){
    var url = 'https://www.jewishgen.org/search/jowbr-record.php',
        filePath = path.join(__dirname, '..', '..', 'data', 'jewishgen', 'pages', 'J_AUSTRIA_0000622.html');
    helpers.mockDom(url, filePath, function(){
      genscrape()
        .on('data', function(gedx){
          var person = gedx.getPersons().filter(function(p){ return p.getPrincipal(); })[0];
          expect(person.getId()).to.equal('J_AUSTRIA_0000622');
          expect(person.toJSON().identifiers.genscrape[0]).to.equal('genscrape://jewishgen/J_AUSTRIA_0000622');
          done();
        })
        .on('error', done)
        .on('noData', function(){
          done(new Error('expected data after the live site strips the query string'));
        });
    });
  });

  it('emits noData when the record never finishes loading', function(done){
    this.timeout(4000);
    var url = 'https://www.jewishgen.org/search/jowbr-record.php?rec=J_AUSTRIA_0000622',
        filePath = path.join(__dirname, '..', '..', 'data', 'jewishgen', 'pages', 'loading.html');
    helpers.mockDom(url, filePath, function(){
      genscrape()
        .on('noData', function(){
          done();
        })
        .on('error', done)
        .on('data', function(){
          done(new Error('loading page should emit noData'));
        })
        .on('noMatch', function(){
          done(new Error('JOWBR loading page should be handled by the jewishgen scraper'));
        });
    });
  });

});
