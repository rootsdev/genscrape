var expect = require('chai').expect,
    JSDOM = require('jsdom').JSDOM,
    findagraveName = require('../../src/lib/findagrave-name');

require('../../src/lib/gedx-extensions');

describe('findagrave name parsing', function(){

  it('splits "Thomas York , Sr" into given, surname, and suffix', function(){
    var parsed = findagraveName.parseDisplayName('Thomas York , Sr');
    expect(parsed).to.deep.equal({
      given: 'Thomas',
      surname: 'York',
      suffix: 'Sr',
      maiden: ''
    });
  });

  it('keeps an italic maiden name out of the given name', function(){
    var parsed = findagraveName.parseDisplayName('Vera Davis', 'Nichols');
    expect(parsed.given).to.equal('Vera');
    expect(parsed.surname).to.equal('Davis');
    expect(parsed.maiden).to.equal('Nichols');
  });

  it('keeps a middle name when an italic maiden name is present', function(){
    var parsed = findagraveName.parseDisplayName('Dora Ellen Denison', 'Nichols');
    expect(parsed.given).to.equal('Dora Ellen');
    expect(parsed.surname).to.equal('Denison');
    expect(parsed.maiden).to.equal('Nichols');
  });

  it('reads italic maiden names from the memorial heading', function(){
    var dom = new JSDOM('<h1 id="bio-name">Vera <i>Nichols</i> Davis <span class="icon-famous"></span></h1>');
    var heading = findagraveName.readHeading(dom.window.document.getElementById('bio-name'));
    expect(heading).to.deep.equal({
      nameText: 'Vera Davis',
      maiden: 'Nichols'
    });
  });

  it('emits a BirthName after the married name', function(){
    var names = findagraveName.namesFromHeading('Vera Davis', 'Nichols');
    expect(names).to.have.length(2);
    expect(names[0].getNameForms()[0].getPart('http://gedcomx.org/Surname').getValue()).to.equal('Davis');
    expect(names[1].getType()).to.equal('http://gedcomx.org/BirthName');
    expect(names[1].getNameForms()[0].getPart('http://gedcomx.org/Surname').getValue()).to.equal('Nichols');
  });

});
