var setupTest = require('../../testHelpers').createTestRunner('familytreenow'),
    helpers = require('../../testHelpers'),
    genscrape = require('../../..');

describe('familytreenow', function(){

  it('1940 census detail', setupTest(
    'john-smith-1940',
    'https://www.familytreenow.com/search/census/results?first=John&last=Smith&rid=asa'
  ));

  it('no data on records listing', function(done){
    var url = 'https://www.familytreenow.com/records/birth/adams/daniel',
        filePath = __dirname + '/../../data/familytreenow/pages/records-list.html';
    helpers.mockDom(url, filePath, function(){
      genscrape()
        .on('noData', function(){
          done();
        })
        .on('error', done)
        .on('data', function(){
          done(new Error('records listing should emit noData'));
        })
        .on('noMatch', function(){
          done(new Error('familytreenow listing should be handled by the familytreenow scraper'));
        });
    });
  });

});
