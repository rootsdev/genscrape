var setupTest = require('../../testHelpers').createTestRunner('wmgs'),
    helpers = require('../../testHelpers'),
    genscrape = require('../../..');

describe('wmgs', function(){

  it('black-monument-10104', setupTest(
    'black-monument-10104',
    'http://data.wmgs.org/BlackMonumentCompany/FMPro?-db=BlackMonumentCompany&-op=eq&Serial=10104&-lop=and&-recid=22910&-format=record_detail.htm&-lay=Listing&-find'
  ));

  it('church-ada-burgess', setupTest(
    'church-ada-burgess',
    'http://data.wmgs.org/ChurchRecords/FMPro?-db=ChurchRecords&Surname=Burgess&-lop=and&-recid=12990&-format=record_detail.htm&-lay=web&-find'
  ));

  it('label-variations', setupTest(
    'label-variations',
    'http://data.wmgs.org/Newspapers/FMPro?-db=Newspapers&-recid=42&-format=record_detail.htm&-lay=web&-find'
  ));

  it('last-first-marker', setupTest(
    'last-first-marker',
    'http://data.wmgs.org/Veterans/FMPro?-db=Veterans&-recid=77&-format=record_detail.htm&-lay=web&-find'
  ));

  it('no data on search form', function(done){
    var url = 'http://data.wmgs.org/BlackMonumentCompany/FMPro?-db=BlackMonumentCompany&-format=search.htm&-lay=Listing&-view',
        filePath = __dirname + '/../../data/wmgs/pages/search-form.html';
    helpers.mockDom(url, filePath, function(){
      genscrape()
        .on('noData', function(){
          done();
        })
        .on('error', done)
        .on('data', function(){
          done(new Error('search form should emit noData'));
        })
        .on('noMatch', function(){
          done(new Error('wmgs search form should be handled by the wmgs scraper'));
        });
    });
  });

  it('no data on index page', function(done){
    var url = 'http://data.wmgs.org/',
        filePath = __dirname + '/../../data/wmgs/pages/index.html';
    helpers.mockDom(url, filePath, function(){
      genscrape()
        .on('noData', function(){
          done();
        })
        .on('error', done)
        .on('data', function(){
          done(new Error('index page should emit noData'));
        })
        .on('noMatch', function(){
          done(new Error('wmgs index page should be handled by the wmgs scraper'));
        });
    });
  });

});
