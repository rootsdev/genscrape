var setupTest = require('../../testHelpers').createTestRunner('allegroningers');

describe('allegroningers', function(){

  it('birth deed', setupTest(
    'birth-jansen-1836',
    'https://www.allegroningers.nl/zoeken-op-naam/deeds/22b17cdc-e72d-41bd-e8e3-644763f3ada6?person=3bfc808d-5352-3ff5-9e67-01ec7efa2ca2'
  ));

});
