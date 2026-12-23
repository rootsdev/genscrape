var nock = require('nock'),
    expect = require('chai').expect,
    helpers = require('../../testHelpers'),
    genscrape = require('../../../'),
    debug = require('debug')('genscrape:tests:familysearch-ancestor'),
    pagesDir = __dirname + '/../../data/familysearch-ancestor/pages',
    outputDir = __dirname + '/../../data/familysearch-ancestor/output';

describe('familysearch ancestor', function(){
  
  /**
   * In this crazy test we mock navigation in the tree by changing the URL hash.
   * We want to make sure that we accurately detect hash changes so that we
   * fetch data when in the ancestor view.
   */
  it('process data and respond to hash changes', function(done){
    
    nockSetup('K2HD-1TC');
    nockSetup('KJZ2-417');
      
    helpers.mockWindow('https://www.familysearch.org/tree/person/details/K2HD-1TC', function(){
      
      var dataEvents = 0,
          noDataEvents = 0,
          error;
        
      genscrape()
        .on('noData', function(){
          debug('noData');
          noDataEvents++;
          
          if(noDataEvents === 1){
            window.history.pushState(null, '', '/tree/person/details/KJZ2-417');
            debug(window.location.pathname);
          }
          
          else {
            throw new Error('Too many noData events. Expected 1; recieved ' + noDataEvents);
          }
        })
        .on('data', function(data){
          debug('data');
          dataEvents++;
          
          if(dataEvents === 1){
            expect(noDataEvents).to.equal(0);
            error = helpers.compareOrRecordOutput(data, outputDir + '/K2HD-1TC.json');
            window.history.pushState(null, '', '/tree/pedigree/KJZ2-417/landscape');
          }
          
          else if(dataEvents === 2){
            expect(noDataEvents).to.equal(1);
            error = error || helpers.compareOrRecordOutput(data, outputDir + '/KJZ2-417.json');
            done(error);
          }
          
          else {
            throw new Error('Too many data events. Expected 2; recieved ' + dataEvents);
          }
          
        })
        .on('error', done);
    });
  });
  
  it('attaches sources from the tree sources endpoint', function(done){
    nock('https://www.familysearch.org')
      .defaultReplyHeaders({
        'content-type': 'application/json'
      })
      .get('/platform/tree/persons/LQRG-321?relatives')
      .replyWithFile(200, pagesDir + '/LQRG-321.json');

    nock('https://www.familysearch.org')
      .defaultReplyHeaders({
        'content-type': 'application/json'
      })
      .get('/service/tree/links/sources/72P4-W69,72P4-9TN,QLY4-M1C?readExternalData=true')
      .replyWithFile(200, pagesDir + '/LQRG-321-sources.json');

    helpers.mockWindow('https://www.familysearch.org/en/tree/person/sources/LQRG-321', function(){
      genscrape()
        .on('data', function(data){
          done(helpers.compareOrRecordOutput(data, outputDir + '/LQRG-321.json'));
        })
        .on('error', done)
        .on('noData', function(){
          done(new Error('expected source data'));
        });
    });
  });

  it('bad http response', function(done){
    nock('https://api.familysearch.org')
      .defaultReplyHeaders({
        'content-type': 'application/json'
      })
      .get('/platform/tree/persons-with-relationships?persons&person=MMM')
      .reply(500);
    helpers.mockWindow('https://www.familysearch.org/tree/person/details/MMM', function(){
      genscrape()
      .on('error', function(e){
        expect(e).to.exist;
        done();
      });
    });
  });
  
});

/**
 * Configure nock to respond properly to requests
 * for the given person with test data
 */
function nockSetup(personId){
  debug('nock setup: ' + personId);
  nock('https://www.familysearch.org')
    .defaultReplyHeaders({
      'content-type': 'application/json'
    })
    .get('/platform/tree/persons/' + personId + '?relatives')
    .replyWithFile(200, pagesDir + '/' + personId + '.json');

  // Existing fixtures have no attached source ids, so the scraper falls back
  // to the platform sources endpoint. Keep those tests offline with an empty list.
  nock('https://www.familysearch.org')
    .defaultReplyHeaders({
      'content-type': 'application/json'
    })
    .get('/platform/tree/persons/' + personId + '/sources')
    .reply(200, { sources: [] });
}