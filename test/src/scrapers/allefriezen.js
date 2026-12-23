var setupTest = require('../../testHelpers').createTestRunner('allefriezen');

describe('allefriezen', function(){

  it('marriage deed', setupTest(
    'marriage-jansen-1860',
    'https://allefriezen.nl/zoeken/deeds/753681ac-fa1e-b0fd-f46b-3487b2d39f4a?person=b2234151-3110-599b-4574-cfb255a23f1b'
  ));

});
