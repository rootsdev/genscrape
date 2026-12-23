var setupTest = require('../../testHelpers').createTestRunner('austcemindex');

describe('austcemindex', function(){

  it('inscription with burial details', setupTest(
    'inscription-1',
    'https://austcemindex.com/inscription?id=1'
  ));

  it('inscription with spouse', setupTest(
    'inscription-2',
    'https://austcemindex.com/inscription?id=2'
  ));

});
