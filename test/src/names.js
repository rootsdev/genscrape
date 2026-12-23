var expect = require('chai').expect,
    GedcomX = require('gedcomx-js');

require('../../src/lib/gedx-extensions');

describe('Name.createFromString', function(){

  it('keeps a quoted nickname as a Nickname part', function(){
    var name = GedcomX.Name.createFromString('John "Jack" Smith'),
        form = name.getNameForms()[0];
    expect(form.getFullText()).to.equal('John "Jack" Smith');
    expect(form.getPart('http://gedcomx.org/Given').getValue()).to.equal('John');
    expect(form.getPart('http://gedcomx.org/Surname').getValue()).to.equal('Smith');
    expect(form.getPart('http://gedcomx.org/Nickname').getValue()).to.equal('Jack');
  });

  it('files a leading-comma name as a surname', function(){
    var name = GedcomX.Name.createFromString(', Smith'),
        form = name.getNameForms()[0];
    expect(form.getPart('http://gedcomx.org/Given')).to.equal(undefined);
    expect(form.getPart('http://gedcomx.org/Surname').getValue()).to.equal('Smith');
  });

  it('still treats a single token as a given name', function(){
    var name = GedcomX.Name.createFromString('Xenia'),
        form = name.getNameForms()[0];
    expect(form.getPart('http://gedcomx.org/Given').getValue()).to.equal('Xenia');
    expect(form.getPart('http://gedcomx.org/Surname')).to.equal(undefined);
  });

  it('does not change createFromString suffix handling used by other scrapers', function(){
    var name = GedcomX.Name.createFromString('Sammy Davis, Jr.'),
        form = name.getNameForms()[0];
    expect(form.getPart('http://gedcomx.org/Given').getValue()).to.equal('Sammy Davis,');
    expect(form.getPart('http://gedcomx.org/Surname').getValue()).to.equal('Jr.');
  });

});
