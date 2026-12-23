var setupTest = require('../../testHelpers').createTestRunner('wiewaswie');

describe('wiewaswie', function(){

  it('english person page', setupTest(
    'pieter-jansen',
    'https://www.wiewaswie.nl/en/person/ark:37283/bbbhk7gx'
  ));

  it('dutch person page', setupTest(
    'pieter-jansen-nl',
    'https://www.wiewaswie.nl/nl/person/ark:37283/bbbhk7gx'
  ));

});
