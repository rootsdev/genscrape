var setupTest = require('../../testHelpers').createTestRunner('newspapers');

describe('newspapers', function(){

  it('paywalled image page without a person name', setupTest(
    'milwaukee-journal-1916',
    'https://www.newspapers.com/image/1299486017/?article=dcfafc32-f281-41e3-90bd-e458dc0dab7d'
  ));

  it('clipping page with a person in the title', setupTest(
    'obituary-clip',
    'https://www.newspapers.com/clip/12345678/obituary-for-john-smith/'
  ));

});
