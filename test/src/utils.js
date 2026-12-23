var utils = require('../../src/lib/utils'),
    expect = require('chai').expect;

describe('utils', function(){
  
  describe('splitName', function(){
    
    it('returns two empty strings when name is falsey', function(){
      expect(utils.splitName()).to.deep.equal(['','']);
      expect(utils.splitName(null)).to.deep.equal(['','']);
      expect(utils.splitName(false)).to.deep.equal(['','']);
      expect(utils.splitName('')).to.deep.equal(['','']);
    });
    
    it('splits the name', function(){
      expect(utils.splitName('Foo Bar')).to.deep.equal(['Foo','Bar']);
      expect(utils.splitName('One')).to.deep.equal(['One']);
      expect(utils.splitName('one two three')).to.deep.equal(['one two','three']);
    });

    it('treats a blank given name with a leading comma as surname only', function(){
      expect(utils.splitName(', Smith')).to.deep.equal(['','Smith']);
      expect(utils.splitName(',Smith')).to.deep.equal(['','Smith']);
      expect(utils.splitName('  ,  Van Buren')).to.deep.equal(['','Van Buren']);
    });

    it('treats a trailing comma with no given name as surname only', function(){
      expect(utils.splitName('Smith,')).to.deep.equal(['','Smith']);
    });

    it('keeps the original split for names with trailing spaces', function(){
      expect(utils.splitName('Thomas York ')).to.deep.equal(['Thomas York', '']);
    });
    
  });

  describe('extractNickname', function(){

    it('extracts double-quoted nicknames', function(){
      expect(utils.extractNickname('John "Jack" Smith')).to.deep.equal({
        name: 'John Smith',
        nickname: 'Jack'
      });
    });

    it('extracts single-quoted nicknames', function(){
      expect(utils.extractNickname("John 'Jack' Smith")).to.deep.equal({
        name: 'John Smith',
        nickname: 'Jack'
      });
    });

    it('does not treat apostrophes inside a name as nicknames', function(){
      expect(utils.extractNickname("Patrick O'Brien")).to.deep.equal({
        name: "Patrick O'Brien",
        nickname: ''
      });
    });

  });
  
  it('urlPatternToRegex', function(){
    var regex = utils.urlPatternToRegex('https://familysearch.org/pal:/MM9.1.1/*');
    expect(regex.test('https://familysearch.org/pal:/MM9.1.1/MZ87-RG9')).to.be.true;
    expect(regex.test('https://familysearch.org/pal:/MM9.1.1/M47-RG9')).to.be.true;
    expect(regex.test('https://familysearch.org/pal/MM9.1.1/M47-RG9')).to.not.be.true;
  });
  
  it('getHashParts', function(){
    global.window = {
      location: {
        hash: '#foo=bar&top=done'
      }
    };
    expect(utils.getHashParts()).to.deep.equal({
      foo: 'bar',
      top: 'done'
    });
  });
  
  describe('getQueryParams', function(){
    
    it('no query string', function(){
      global.window = {
        location: {
          search: ''
        }
      };
      expect(utils.getQueryParams()).to.deep.equal({});
    });

    it('url without a query string', function(){
      expect(utils.getQueryParams('https://www.myheritage.com/family-trees/york/TREE123')).to.deep.equal({});
    });
    
    it('params', function(){
      global.window = {
        location: {
          search: '?foo=bar&fizz=buzz'
        }
      };
      expect(utils.getQueryParams()).to.deep.equal({
        foo: 'bar',
        fizz: 'buzz'
      });
    });
    
    it('duplicate params', function(){
      global.window = {
        location: {
          search: '?foo=bar&foo=buzz'
        }
      };
      expect(utils.getQueryParams()).to.deep.equal({
        foo: 'buzz'
      });
    });
    
  });
  
});