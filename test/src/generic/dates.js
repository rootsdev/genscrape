var expect = require('chai').expect,
    dates = require('../../../src/generic/dates');

describe('generic dates', function(){

  it('finds dates in free text and returns null when none exist', function(){
    expect(dates.findDate('Born 12 January 1850 in Boston').text).to.equal('12 January 1850');
    expect(dates.findDate('')).to.equal(null);
    expect(dates.findDate('no date here')).to.equal(null);
  });

  it('splits date and place when the date is first, last, or missing', function(){
    expect(dates.splitDatePlace('12 Jan 1850 in London, England')).to.deep.equal({
      date: '12 Jan 1850',
      place: 'London, England'
    });
    expect(dates.splitDatePlace('London, 12 Jan 1850')).to.deep.equal({
      date: '12 Jan 1850',
      place: 'London'
    });
    expect(dates.splitDatePlace('Sampleton, Kent')).to.deep.equal({
      date: '',
      place: 'Sampleton, Kent'
    });
    expect(dates.splitDatePlace('')).to.deep.equal({ date: '', place: '' });
    expect(dates.splitDatePlace('1850')).to.deep.equal({ date: '1850', place: '' });
  });

  it('parses ISO, numeric, and month-name dates into parts', function(){
    expect(dates.parseDateParts('1850-01-12')).to.deep.equal({
      years: ['1850'],
      month: 1,
      day: 12
    });
    expect(dates.parseDateParts('12/01/1850')).to.deep.equal({
      years: ['1850'],
      month: 1,
      day: 12
    });
    expect(dates.parseDateParts('12 January 1850')).to.deep.equal({
      years: ['1850'],
      month: 1,
      day: 12
    });
    expect(dates.parseDateParts('January 12, 1850')).to.deep.equal({
      years: ['1850'],
      month: 1,
      day: 12
    });
    expect(dates.findDate('about 1850').text).to.match(/1850/);
    expect(dates.splitDatePlace('London, 12 Jan 1850').place).to.equal('London');
    expect(dates.splitDatePlace('1850, 123')).to.deep.equal({ date: '1850', place: '' });
  });

  it('strips accents from month names', function(){
    expect(dates.stripAccents('février')).to.equal('fevrier');
  });

});
