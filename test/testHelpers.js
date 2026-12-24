var debug = require('debug')('genscrape:tests:testHelpers'),
    JSDOM = require('jsdom').JSDOM,
    fs = require('fs'),
    genscrape = require('../'),
    nock = require('nock'),
    expect = require('chai').expect;

var originalDate = Date;

var helpers = module.exports = {

  /**
   * Setup a mock window object with
   * the specified location
   */
  mockWindow: function(location, callback){
    debug('mockWindow', location);
    env({
      html: '<html></html>',
      url: location,
      done: doneHandler(callback)
    });
  },

  /**
   * Creates a window and DOM from the
   * HTML at `filePath` with the url of `location`
   */
  mockDom: function(location, filePath, callback){
    debug('mockDom', location);
    env({
      file: filePath,
      url: location,
      done: doneHandler(callback)
    });
  },

  /**
   * Creates a window and DOM from an HTML string with the url of `location`
   */
  mockHtml: function(location, html, callback){
    debug('mockHtml', location);
    env({
      html: html,
      url: location,
      done: doneHandler(callback)
    });
  },

  /**
   * Setup a test runner that loads an HTML page, funs genscrape, then handles the output.
   *
   * @param {String} scraperName
   * @returns {Function} A function that can be called to setup a test. It takes
   * in 2 params: {String} testName, {String} url
   */
  createTestRunner: function(scraperName){
    debug(`createTestRunner ${scraperName}`);

    var pagesDir = __dirname + `/data/${scraperName}/pages`,
        outputDir = __dirname + `/data/${scraperName}/output`,
        runnerDebug = require('debug')(`genscrape:tests:${scraperName}`);

    return function(name, url){
      runnerDebug(`setup ${name}`);

      var inputFile = `${pagesDir}/${name}.html`,
          outputFile = `${outputDir}/${name}.json`;

      // Create and return the actual test method
      return function(done){
        runnerDebug(`test ${name}`);

        // Setup a mock browser window
        helpers.mockDom(url, inputFile, function(){
          runnerDebug('dom setup');

          // Run genscrape
          genscrape().on('data', function(data){

            // Test
            done(helpers.compareOrRecordOutput(data, outputFile));
          }).on('error', done);
        });
      };
    };
  },

  /**
   * Create a test runner for scrapers that make AJAX requests which must be
   * intercepted with nock.
   *
   * @param {Object} config
   * @param {String} config.scraperName
   * @param {String} config.domain
   * @param {Function} config.testName
   * @param {Function} config.windowPath
   * @param {Function} config.ajaxPath
   * @param {Function} config.ajaxPaths
   */
  createTestRunnerWithNock: function(config){
    debug(`createTestRunnerWithNock ${config.scraperName}`);

    var pagesDir = __dirname + `/data/${config.scraperName}/pages`,
        outputDir = __dirname + `/data/${config.scraperName}/output`,
        runnerDebug = require('debug')(`genscrape:tests:${config.scraperName}`);

    return function(treeId, personId){

      var args = arguments,
          testName = config.testName.apply(null, args),
          inputFile = `${pagesDir}/${testName}.json`,
          outputFile = `${outputDir}/${testName}.json`,
          windowPath = config.windowPath.apply(null, args),
          ajaxPath = null;
      // Only use ajaxPath if it is set
      if (typeof config.ajaxPath === 'function') {
        ajaxPath = config.ajaxPath.apply(null, args);
      }

      runnerDebug(`setup ${testName}`);

      // Create and return the actual test method
      return function(done){
        runnerDebug(`test ${testName}`);

        // Setup nock when the test runs so later cleanAll() calls cannot wipe
        // interceptors that were registered while mocha was loading files.
        if (ajaxPath) {
          nock(config.domain)
            .defaultReplyHeaders({
              'content-type': 'application/json'
            })
            .get(ajaxPath)
            .replyWithFile(200, inputFile);
        }

        if (config.ajaxPaths) {
          for (var i in config.ajaxPaths) {
            var ajaxConfig = config.ajaxPaths[i].apply(null, args);
            nock(config.domain)
              .defaultReplyHeaders({
                'content-type': ajaxConfig.type || 'application/json'
              })
              .get(ajaxConfig.path)
              .replyWithFile(200, `${pagesDir}/${ajaxConfig.file}`);
          }
        }

        // Setup a mock browser window
        helpers.mockWindow(`${config.domain}${windowPath}`, function(){
          runnerDebug('window setup');

          // Run genscrape
          genscrape().on('data', function(data){

            // Test
            done(helpers.compareOrRecordOutput(data, outputFile));
          }).on('error', done);
        });
      };
    };
  },

  /**
   * Save the output if recording or compare the output if we're not recording
   *
   * @param {GedcomX} output- The output of genscrape for the test that will
   * be recorded or compared to a previous recording.
   * @param {String} path - The location of the recording.
   * @returns {Error} - Returns an error, if there is one
   */
  compareOrRecordOutput: function(output, path){
    debug('compareOrRecordOutput');
    try {

      // If we're recording, save the output
      if(process.env.GENSCRAPE_RECORDING){
        debug(`recording ${path}`);
        fs.writeFileSync(path, JSON.stringify(output.toJSON(), null, 2));
      }

      // If we're not recording, compare the output to what we've previously recorded
      else {
        expect(output.toJSON()).to.deep.equal(JSON.parse(fs.readFileSync(path), {encoding: 'utf8'}));
      }
    } catch(e) {
      return e;
    }
  }
};

/**
 * Finish setting up the test environment after the JSDOM is ready
 *
 * @param {Function} callback
 * @returns {Function} The function that will be registered as the done handler.
 */
/**
 * Minimal stand-in for jsdom 9's removed `jsdom.env`: builds a window from
 * `html` or `file` at `url` without running page scripts, then calls `done`.
 */
function env(config){
  var dom;
  try {
    var html = config.file ? fs.readFileSync(config.file, 'utf8') : config.html;
    dom = new JSDOM(html, { url: config.url, pretendToBeVisual: true });
  } catch(e) {
    return setImmediate(function(){ config.done([e]); });
  }
  setImmediate(function(){ config.done(null, dom.window); });
}

function doneHandler(callback){
  return function(errors, window){
    if(errors){
      debug(errors);
    }
    global.window = window;
    global.document = window.document;
    callback(errors, window);
  };
}

/**
 * In testing, we want all generated dates to be the same so we mock
 * the date object. This date is 2013-04-17T06:50:42.678Z
 *
 * @returns {Date}
 */
function mockDate(time){
  return new originalDate(time || 1366181442678);
}

mockDate.UTC = originalDate.UTC.bind(originalDate);
mockDate.parse = originalDate.parse.bind(originalDate);
mockDate.prototype = originalDate.prototype;

beforeEach(function(){
  global.Date = mockDate;
  global.Date.now = originalDate.now;
  global.Date.UTC = originalDate.UTC.bind(originalDate);
  global.Date.parse = originalDate.parse.bind(originalDate);
});

afterEach(function(){

  if(global.window && global.window.close){
    debug('closing window');
    global.window.close();
    delete global.window;
  }

  global.Date = originalDate;
});
