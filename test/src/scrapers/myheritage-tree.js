var nock = require('nock'),
    helpers = require('../../testHelpers'),
    genscrape = require('../../../'),
    pagesDir = __dirname + '/../../data/myheritage-tree/pages',
    outputDir = __dirname + '/../../data/myheritage-tree/output';

describe('myheritage tree', function(){

  afterEach(function(){
    nock.cleanAll();
  });

  it('basic family', function(done){
    nock('https://www.myheritage.com')
      .defaultReplyHeaders({
        'content-type': 'application/json'
      })
      .get(/\/FP\/API\/FamilyTree\/get-extended-card-content\.php/)
      .query(true)
      .replyWithFile(200, pagesDir + '/TREE123-1000001.json');

    helpers.mockWindow(
      'https://www.myheritage.com/family-trees/york/TREE123?rootIndividualID=1000001',
      function(){
        var received = false;
        genscrape()
          .on('data', function(data){
            if(received){
              return;
            }
            received = true;
            done(helpers.compareOrRecordOutput(data, outputDir + '/TREE123-1000001.json'));
          })
          .on('error', done)
          .on('noData', function(){
            done(new Error('expected tree data'));
          });
      }
    );
  });

  it('no data without a person id', function(done){
    helpers.mockWindow('https://www.myheritage.com/family-trees/york/TREE123', function(){
      genscrape()
        .on('noData', function(){
          done();
        })
        .on('data', function(){
          done(new Error('no data should be emitted'));
        })
        .on('error', done);
    });
  });

});
