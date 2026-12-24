#!/usr/bin/env node
/**
 * Build the source-driven GenScrape documentation site into `_site/`.
 *
 * Reads package.json, scraper header comments, genscrape.getSupportedSites(),
 * generic extractor sources, docs/gedcomx-model.md, CONTRIBUTING.md, a real
 * fixture, and git tags. No network services are required.
 */

var fs = require('fs'),
    path = require('path'),
    { execSync } = require('child_process'),
    { JSDOM } = require('jsdom');

var ROOT = path.join(__dirname, '..');
var OUT = path.join(ROOT, '_site');
var SRC_DOCS = path.join(ROOT, 'docs-src');
var ASSETS = path.join(ROOT, 'assets');
var GITHUB = 'https://github.com/rootsdev/genscrape';
var PAGES = 'https://rootsdev.github.io/genscrape/';

function read(file){
  return fs.readFileSync(path.join(ROOT, file), 'utf8');
}

function escapeHtml(value){
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function copyDir(from, to){
  fs.mkdirSync(to, { recursive: true });
  fs.readdirSync(from).forEach(function(name){
    var src = path.join(from, name);
    var dest = path.join(to, name);
    if(fs.statSync(src).isDirectory()){
      copyDir(src, dest);
    } else {
      fs.copyFileSync(src, dest);
    }
  });
}

function rmDir(dir){
  if(!fs.existsSync(dir)) return;
  fs.readdirSync(dir).forEach(function(name){
    var full = path.join(dir, name);
    if(fs.statSync(full).isDirectory()) rmDir(full);
    else fs.unlinkSync(full);
  });
  fs.rmdirSync(dir);
}

function git(args){
  try {
    return execSync('git ' + args, { cwd: ROOT, encoding: 'utf8' }).trim();
  } catch (e) {
    return '';
  }
}

function loadGenscrape(){
  var dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://example.invalid/'
  });
  global.window = dom.window;
  global.document = dom.window.document;
  var mainPath = require.resolve('../src/main.js');
  delete require.cache[mainPath];
  return require('../src/main.js');
}

function parseHeader(source, file){
  var match = source.match(/^\/\*\*([\s\S]*?)\*\//);
  if(!match){
    throw new Error(file + ' is missing a top-of-file JSDoc header');
  }
  var body = match[1];
  function tag(name){
    var re = new RegExp('@' + name + '\\s+([^\\n]+)');
    var found = body.match(re);
    return found ? found[1].trim() : '';
  }
  var header = {
    site: tag('site'),
    url: tag('url'),
    pages: tag('pages'),
    description: tag('description')
  };
  ['site', 'url', 'pages', 'description'].forEach(function(key){
    if(!header[key]){
      throw new Error(file + ' header is missing @' + key);
    }
  });
  return header;
}

function extractJsDoc(source){
  var blocks = [];
  var re = /\/\*\*([\s\S]*?)\*\//g;
  var match;
  while((match = re.exec(source))){
    var text = match[1]
      .split('\n')
      .map(function(line){ return line.replace(/^\s*\*\s?/, ''); })
      .join('\n')
      .trim();
    text = text.split('\n').filter(function(line){
      return !/^@(param|returns|return|type)\b/.test(line.trim());
    }).join('\n').trim();
    if(text) blocks.push(text);
  }
  return blocks;
}

function extractLeadingComments(source){
  var lines = source.split('\n');
  var notes = [];
  var i = 0;
  if(lines[0] && lines[0].indexOf('#!') === 0) i = 1;
  // Skip a structured header if present; remaining nearby comments still count.
  if(lines[i] && /^\/\*\*/.test(lines[i])){
    while(i < lines.length && !/\*\//.test(lines[i])) i++;
    i++;
  }
  for(; i < Math.min(lines.length, 40); i++){
    var line = lines[i].trim();
    if(!line) continue;
    if(line.indexOf('//') === 0){
      notes.push(line.replace(/^\/\/\s?/, ''));
      continue;
    }
    if(line.indexOf('/*') === 0){
      notes.push(line.replace(/^\/\*+\s?/, '').replace(/\*\/$/, '').trim());
      continue;
    }
    if(/^var |^const |^let |^module\.exports|^function /.test(line)) break;
  }
  return notes.filter(Boolean);
}

function inlineMarkdown(text){
  var html = escapeHtml(text);
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
  return html;
}

function isBlockStart(line){
  return /^```/.test(line) ||
    /^\|.+\|$/.test(line) ||
    /^(#{1,4})\s+/.test(line) ||
    /^[-*]\s+/.test(line) ||
    /^\d+\.\s+/.test(line);
}

function renderMarkdown(md){
  var lines = md.replace(/\r\n/g, '\n').split('\n');
  var html = [];
  var i = 0;
  function flushParagraph(buf){
    if(buf.length){
      html.push('<p>' + inlineMarkdown(buf.join(' ')) + '</p>');
      buf.length = 0;
    }
  }
  function readList(marker){
    var items = [];
    while(i < lines.length){
      var current = lines[i];
      if(!current.trim()){
        var next = lines[i + 1] || '';
        if(marker === 'ul' ? /^[-*]\s+/.test(next) : /^\d+\.\s+/.test(next) || /^\s{2,}/.test(next) || /^```/.test(next.trim())){
          i++;
          continue;
        }
        break;
      }
      var itemMatch = marker === 'ul' ? current.match(/^[-*]\s+(.*)$/) : current.match(/^\d+\.\s+(.*)$/);
      if(itemMatch){
        items.push(itemMatch[1]);
        i++;
        continue;
      }
      if(items.length && (/^\s{2,}/.test(current) || /^```/.test(current.trim()) || (!isBlockStart(current) && current.trim()))){
        items[items.length - 1] += '\n' + current.replace(/^\s{0,3}/, '');
        i++;
        continue;
      }
      break;
    }
    var tag = marker === 'ul' ? 'ul' : 'ol';
    html.push('<' + tag + '>' + items.map(function(item){
      if(item.indexOf('```') !== -1){
        var parts = item.split(/```/);
        var rendered = inlineMarkdown(parts[0].replace(/\n/g, ' '));
        for(var p = 1; p < parts.length; p++){
          if(p % 2 === 1){
            var code = parts[p].replace(/^[a-zA-Z0-9_-]*\n/, '');
            rendered += codeBlock(code.replace(/\n$/, ''), '');
          } else if(parts[p].trim()){
            rendered += '<p>' + inlineMarkdown(parts[p].replace(/\n/g, ' ')) + '</p>';
          }
        }
        return '<li>' + rendered + '</li>';
      }
      return '<li>' + inlineMarkdown(item.replace(/\n/g, ' ')) + '</li>';
    }).join('') + '</' + tag + '>');
  }
  var para = [];
  while(i < lines.length){
    var line = lines[i];
    if(/^```/.test(line.trim()) && line.trim().indexOf('```') === 0){
      flushParagraph(para);
      var lang = line.trim().slice(3).trim();
      var code = [];
      i++;
      while(i < lines.length && lines[i].trim() !== '```'){
        code.push(lines[i]);
        i++;
      }
      html.push(codeBlock(code.join('\n'), lang));
      i++;
      continue;
    }
    if(/^\|.+\|$/.test(line) && i + 1 < lines.length && /^\|?\s*-+/.test(lines[i + 1])){
      flushParagraph(para);
      var rows = [];
      while(i < lines.length && /^\|/.test(lines[i])){
        rows.push(lines[i]);
        i++;
      }
      html.push(renderTable(rows));
      continue;
    }
    var heading = line.match(/^(#{1,4})\s+(.*)$/);
    if(heading){
      flushParagraph(para);
      var level = heading[1].length;
      html.push('<h' + level + '>' + inlineMarkdown(heading[2]) + '</h' + level + '>');
      i++;
      continue;
    }
    if(/^[-*]\s+/.test(line)){
      flushParagraph(para);
      readList('ul');
      continue;
    }
    if(/^\d+\.\s+/.test(line)){
      flushParagraph(para);
      readList('ol');
      continue;
    }
    if(!line.trim()){
      flushParagraph(para);
      i++;
      continue;
    }
    para.push(line.trim());
    i++;
  }
  flushParagraph(para);
  return html.join('\n');
}

function renderTable(rows){
  var parsed = rows
    .filter(function(row, index){ return index !== 1; })
    .map(function(row){
      return row.replace(/^\|/, '').replace(/\|$/, '').split('|').map(function(cell){
        return cell.trim();
      });
    });
  var head = parsed[0] || [];
  var body = parsed.slice(1);
  var html = '<table><thead><tr>' + head.map(function(cell){
    return '<th>' + inlineMarkdown(cell) + '</th>';
  }).join('') + '</tr></thead><tbody>';
  body.forEach(function(row){
    html += '<tr>' + row.map(function(cell){
      return '<td>' + inlineMarkdown(cell) + '</td>';
    }).join('') + '</tr>';
  });
  return html + '</tbody></table>';
}

function codeBlock(code, lang){
  return '<div class="code-block"><button class="copy-btn" type="button">Copy</button><pre><code' +
    (lang ? ' class="language-' + escapeHtml(lang) + '"' : '') + '>' +
    escapeHtml(code) + '</code></pre></div>';
}

function collectScrapers(sites){
  var dir = path.join(ROOT, 'src/scrapers');
  var files = fs.readdirSync(dir).filter(function(file){ return /\.js$/.test(file); }).sort();
  var byId = {};
  sites.forEach(function(site){ byId[site.id] = site; });

  return files.map(function(file){
    var id = file.replace(/\.js$/, '');
    var source = fs.readFileSync(path.join(dir, file), 'utf8');
    var header = parseHeader(source, 'src/scrapers/' + file);
    var runtime = byId[id] || {};
    return {
      id: id,
      file: 'src/scrapers/' + file,
      site: header.site,
      url: header.url,
      pages: header.pages,
      description: header.description,
      notes: extractLeadingComments(source),
      patterns: runtime.patterns || [],
      runtimeName: runtime.name || header.site
    };
  });
}

function collectGeneric(){
  var indexSource = read('src/generic/index.js');
  var orderMatch = indexSource.match(/\[(structured,\s*embeddedJson,\s*labelvalue,\s*narrative)\]/);
  var order = orderMatch ? orderMatch[1].split(',').map(function(s){ return s.trim(); }) : [];
  var files = {
    structured: 'src/generic/structured.js',
    embeddedJson: 'src/generic/embedded-json.js',
    labelvalue: 'src/generic/labelvalue.js',
    narrative: 'src/generic/narrative.js'
  };
  return order.map(function(key, index){
    var file = files[key];
    var source = read(file);
    var docs = extractJsDoc(source)[0] || extractLeadingComments(source).join(' ');
    return {
      order: index + 1,
      key: key,
      file: file,
      docs: docs
    };
  });
}

function pickFixture(){
  var preferred = [
    'test/data/findagrave-new/output/ronald-reagan.json',
    'test/data/findagrave/output/ronald-reagan.json'
  ];
  for(var i = 0; i < preferred.length; i++){
    if(fs.existsSync(path.join(ROOT, preferred[i]))){
      return preferred[i];
    }
  }
  var found = [];
  function walk(dir){
    fs.readdirSync(dir).forEach(function(name){
      var full = path.join(dir, name);
      if(fs.statSync(full).isDirectory()) walk(full);
      else if(/\/output\/.+\.json$/.test(full.replace(/\\/g, '/'))) found.push(path.relative(ROOT, full));
    });
  }
  walk(path.join(ROOT, 'test/data'));
  if(!found.length) throw new Error('No fixture JSON found under test/data/*/output/');
  return found.sort()[0];
}

function versionParts(tag){
  return tag.replace(/^v/i, '').split('.').map(function(part){
    var n = parseInt(part, 10);
    return isNaN(n) ? 0 : n;
  });
}

function compareTagsDesc(a, b){
  var pa = versionParts(a);
  var pb = versionParts(b);
  var len = Math.max(pa.length, pb.length);
  for(var i = 0; i < len; i++){
    var da = pa[i] || 0;
    var db = pb[i] || 0;
    if(db !== da) return db - da;
  }
  return a < b ? 1 : a > b ? -1 : 0;
}

function collectChangelog(){
  var tags = git('tag --sort=-v:refname').split('\n').filter(Boolean).sort(compareTagsDesc);
  var releases = tags.map(function(tag, index){
    var prev = tags[index + 1];
    var range = prev ? prev + '..' + tag : tag;
    var date = git('log -1 --format=%cs ' + tag);
    var log = git('log --pretty=format:%h%x09%s ' + range);
    var commits = log ? log.split('\n').map(function(line){
      var parts = line.split('\t');
      return { hash: parts[0], subject: parts.slice(1).join('\t') };
    }) : [];
    return { tag: tag, date: date, commits: commits, unreleased: false };
  });

  var latest = null;
  tags.some(function(tag){
    try {
      execSync('git merge-base --is-ancestor ' + tag + ' HEAD', { cwd: ROOT, stdio: 'ignore' });
      latest = tag;
      return true;
    } catch (e) {
      return false;
    }
  });

  if(latest){
    var extra = git('log --pretty=format:%h%x09%s ' + latest + '..HEAD');
    if(extra){
      releases.unshift({
        tag: 'Unreleased',
        date: git('log -1 --format=%cs HEAD'),
        commits: extra.split('\n').map(function(line){
          var parts = line.split('\t');
          return { hash: parts[0], subject: parts.slice(1).join('\t') };
        }),
        unreleased: true
      });
    }
  }
  return releases;
}

function section(id, kicker, title, body){
  return '<section class="section" id="' + id + '">' +
    '<div class="kicker">' + escapeHtml(kicker) + '</div>' +
    '<h2>' + title + '</h2>' + body + '</section>';
}

function renderSites(scrapers){
  var cards = scrapers.map(function(scraper){
    var search = [scraper.site, scraper.id, scraper.pages, scraper.description, scraper.url]
      .concat(scraper.patterns).join(' ').toLowerCase();
    var patterns = scraper.patterns.map(function(pattern){
      return '<li>' + escapeHtml(pattern) + '</li>';
    }).join('');
    var notes = scraper.notes.length
      ? '<p class="muted">' + escapeHtml(scraper.notes.join(' ')) + '</p>'
      : '';
    return '<article class="card site-card" data-search="' + escapeHtml(search) + '">' +
      '<h3>' + escapeHtml(scraper.site) + '</h3>' +
      '<div class="id">' + escapeHtml(scraper.id) + ' · ' + escapeHtml(scraper.pages) + '</div>' +
      '<p>' + escapeHtml(scraper.description) + '</p>' +
      '<p><a href="' + escapeHtml(scraper.url) + '">' + escapeHtml(scraper.url) + '</a></p>' +
      notes +
      '<ul>' + patterns + '</ul>' +
      '<p><a href="' + GITHUB + '/blob/master/' + scraper.file + '">Source on GitHub ↗</a></p>' +
      '</article>';
  }).join('\n');

  return '<p>This directory is generated from the header comment in each <code>src/scrapers/*.js</code> file, combined with the live URL patterns from <code>genscrape.getSupportedSites()</code>.</p>' +
    '<div class="site-toolbar"><input id="site-search" type="search" placeholder="Search sites, ids, page types, or URL patterns" aria-label="Search supported sites"><div class="site-count" id="site-count"></div></div>' +
    '<div class="site-grid">' + cards + '</div>' +
    '<p class="muted">Pages that do not match a dedicated scraper are handled by the generic extractor.</p>';
}

function renderChangelog(releases){
  if(!releases.length){
    return '<p>No git tags were found. The Pages workflow checks out full history so tagged releases can be listed here.</p>';
  }
  return '<div class="changelog">' + releases.map(function(release){
    var title = release.unreleased
      ? 'Unreleased'
      : '<a href="' + GITHUB + '/releases/tag/' + encodeURIComponent(release.tag) + '">' + escapeHtml(release.tag) + '</a>';
    var tagLink = release.unreleased ? '' : ' · <a href="' + GITHUB + '/tree/' + encodeURIComponent(release.tag) + '">tag</a>';
    var items = release.commits.map(function(commit){
      return '<li><a href="' + GITHUB + '/commit/' + commit.hash + '"><code>' + escapeHtml(commit.hash) + '</code></a> ' +
        escapeHtml(commit.subject) + '</li>';
    }).join('');
    return '<article><h3>' + title + '</h3><time>' + escapeHtml(release.date || '') + tagLink + '</time><ul>' +
      (items || '<li>No commits recorded for this range.</li>') + '</ul></article>';
  }).join('') + '</div>';
}

function buildHtml(ctx){
  var pkg = ctx.pkg;
  var scraperCount = ctx.scrapers.length;
  var generic = ctx.generic.map(function(strategy){
    return '<article class="card"><h3>' + strategy.order + '. ' + escapeHtml(strategy.key) + '</h3>' +
      '<p>' + escapeHtml(strategy.docs.replace(/\s+/g, ' ')) + '</p>' +
      '<p><a href="' + GITHUB + '/blob/master/' + strategy.file + '">' + escapeHtml(strategy.file) + '</a></p></article>';
  }).join('');

  var mainDocs = ctx.mainDocs.map(function(block){
    return '<p>' + escapeHtml(block.replace(/\s+/g, ' ')) + '</p>';
  }).join('');

  var utilsDocs = ctx.utilsDocs.slice(0, 8).map(function(block){
    return '<li>' + escapeHtml(block.replace(/\s+/g, ' ')) + '</li>';
  }).join('');

  var hello = section('hello-there', '01 HELLO THERE', 'Good stories start with a connection.',
    '<p>Genealogy websites hold pieces of our past. GenScrape helps bring those pieces into a structured format you can work with.</p>' +
    '<div class="cards">' +
      '<article class="card"><h3>Gather from the web</h3><p>Extract person data from genealogy websites.</p></article>' +
      '<article class="card"><h3>Made for extensions</h3><p>A JavaScript library designed for use in a browser extension.</p></article>' +
      '<article class="card"><h3>Keep it connected</h3><p>Get structured genealogy data in GEDCOM X format.</p></article>' +
    '</div>' +
    '<div class="note"><img src="assets/scrappy-mascot-512.png" alt=""><div><strong>A little note from Scrappy</strong><p>This is your friendly starting point. The sections below are generated from the GenScrape source so they stay in step with the library.</p></div></div>'
  );

  var gettingStarted = section('getting-started', '02 GETTING STARTED', 'Let’s plant the first seed.',
    '<p>Install the package, or load the browser bundle from a CDN. Pin CDN links to a specific version in production.</p>' +
    '<h3>npm</h3>' + codeBlock('npm install genscrape', 'bash') +
    '<h3>CDN</h3>' + codeBlock('<script src="https://unpkg.com/genscrape@' + pkg.version + '/dist/genscrape.min.js"></script>', 'html') +
    '<h3>First scrape</h3>' +
    '<p>Load GenScrape on a supported person or record page, then listen for events. The library matches the current URL, runs the right scraper, and emits GEDCOM X.</p>' +
    codeBlock("genscrape().on('data', function(data){\n  console.log(data);\n}).on('noMatch', function(){\n  console.log('No person found on this page');\n});", 'js') +
    '<p>Current package: <code>' + escapeHtml(pkg.name) + '@' + escapeHtml(pkg.version) + '</code> · license ' + escapeHtml(pkg.license) + '.</p>'
  );

  var using = section('using-genscrape', '03 USING GENSCRAPE', 'From a page to a piece of history.',
    '<p>Scraping is sometimes asynchronous, so GenScrape uses an EventEmitter interface.</p>' +
    mainDocs +
    '<h3>Events</h3>' +
    '<ul>' +
      '<li><code>data</code> — a GEDCOM X document was scraped. Generic results also pass <code>{ generic: true, strategy }</code>.</li>' +
      '<li><code>noMatch</code> — no scraper matched and the generic extractor could not find a usable person.</li>' +
      '<li><code>noData</code> — a scraper matched the URL but found no person data.</li>' +
      '<li><code>error</code> — a scraper threw or an AJAX request failed.</li>' +
    '</ul>' +
    '<h3>Supported sites API</h3>' +
    codeBlock("genscrape.getSupportedSites();\n// [{ id: 'wikitree', name: 'WikiTree', patterns: ['...'] }, ...]", 'js') +
    '<h3>Register a scraper</h3>' +
    codeBlock("genscrape.register(urls, scraper, { id: 'example', name: 'Example' });", 'js') +
    '<h3>Generic extractor</h3>' +
    '<p>When no scraper matches, GenScrape reads the page with the strategies in <code>src/generic/</code>, in this order:</p>' +
    '<div class="cards">' + generic + '</div>' +
    codeBlock("genscrape({ generic: false }).on('noMatch', function(){ /* unsupported site */ });", 'js') +
    '<h3>Shared utilities</h3><ul>' + utilsDocs + '</ul>'
  );

  var lazy = section('lazy-loading', '04 LAZY-LOADING', 'Keep the first paint light.',
    '<p>A production widget can stay tiny and load <code>genscrape.js</code> only after a visitor clicks. <a href="https://recordseek.com/">RecordSeek</a> is a real-world example of an embeddable genealogy button; its <a href="https://recordseek.com/developers/">Developer Kit</a> shows how a host page can add that button with a small script. The pattern below keeps the same idea for GenScrape itself: zero upfront bundle cost for visitors who never click, and a single in-flight download if they do.</p>' +
    codeBlock(
      "var genscrapeLoader;\n" +
      "function loadGenscrape(){\n" +
      "  if(window.genscrape) return Promise.resolve(window.genscrape);\n" +
      "  if(genscrapeLoader) return genscrapeLoader;\n" +
      "  genscrapeLoader = new Promise(function(resolve, reject){\n" +
      "    var script = document.createElement('script');\n" +
      "    script.src = 'https://unpkg.com/genscrape@" + pkg.version + "/dist/genscrape.min.js';\n" +
      "    script.onload = function(){ resolve(window.genscrape); };\n" +
      "    script.onerror = reject;\n" +
      "    document.head.appendChild(script);\n" +
      "  });\n" +
      "  return genscrapeLoader;\n" +
      "}\n\n" +
      "document.getElementById('scrape-btn').addEventListener('click', function(){\n" +
      "  var finished = false;\n" +
      "  var timer = setTimeout(function(){\n" +
      "    if(!finished) console.warn('GenScrape timed out');\n" +
      "  }, 8000);\n" +
      "  loadGenscrape().then(function(genscrape){\n" +
      "    genscrape()\n" +
      "      .on('data', function(data, meta){ finished = true; clearTimeout(timer); console.log(data, meta); })\n" +
      "      .on('noMatch', function(){ finished = true; clearTimeout(timer); })\n" +
      "      .on('noData', function(){ finished = true; clearTimeout(timer); })\n" +
      "      .on('error', function(err){ finished = true; clearTimeout(timer); console.error(err); });\n" +
      "  });\n" +
      "});",
      'js'
    ) +
    '<p>The loader Promise is cached, so later clicks reuse the same download. Handle <code>data</code>, <code>noMatch</code>, <code>noData</code>, and <code>error</code>, and keep a timeout so the widget can recover if a page never answers.</p>'
  );

  var sites = section('supported-sites', '05 SUPPORTED SITES', 'Many branches. One place to begin.', renderSites(ctx.scrapers));

  var data = section('understanding-your-data', '06 UNDERSTANDING YOUR DATA', 'A little structure for your story.',
    '<div class="prose">' + renderMarkdown(ctx.gedcomx) + '</div>' +
    '<h3>Example output</h3>' +
    '<p>This JSON is the recorded fixture <code>' + escapeHtml(ctx.fixturePath) + '</code>.</p>' +
    codeBlock(ctx.fixtureJson, 'json')
  );

  var trouble = section('troubleshooting', '07 TROUBLESHOOTING', 'Caught in a web? We’ve got a thread.',
    '<h3>SPA navigation and repeated events</h3>' +
    '<p>On one-page apps such as the FamilySearch Family Tree and findmypast trees, browsing from person to person can emit multiple <code>noData</code> and <code>data</code> events. Listen for every event instead of assuming a single result.</p>' +
    '<h3>Paywalled or login-only pages</h3>' +
    '<p>Some scrapers can still read titles, breadcrumbs, or public metadata. If the page hides the person record, expect <code>noData</code> or a thinner document.</p>' +
    '<h3>Generic extractor fallback</h3>' +
    '<p>Unsupported sites go through the generic extractor. Results are less complete than a dedicated scraper. Pass <code>{ generic: false }</code> if you want <code>noMatch</code> instead.</p>' +
    '<h3>Request a new scraper</h3>' +
    '<p>Open a <a href="' + GITHUB + '/issues/new?template=new-scraper.yml">New Scraper Request</a>. Include sample record URLs and whether the site is paywalled. Never post passwords in a public issue.</p>'
  );

  var changelog = section('changelog', '08 CHANGELOG', 'What changed, release by release.',
    '<p>This changelog is generated from git tags and the commits between them.</p>' +
    renderChangelog(ctx.changelog)
  );

  var contributing = section('contributing', '09 CONTRIBUTING', 'There’s room in this tree for you.',
    '<div class="prose">' + renderMarkdown(ctx.contributing) + '</div>' +
    '<p>Read <a href="' + GITHUB + '/blob/master/CONTRIBUTING.md">CONTRIBUTING.md</a> on GitHub, or request a site with the <a href="' + GITHUB + '/issues/new?template=new-scraper.yml">New Scraper Request</a> form.</p>' +
    '<h3>Credits</h3>' +
    '<p>GenScrape was created by Justin York (<a href="https://github.com/justincy">@justincy</a>) and is maintained by Dōvy Paukstys (<a href="https://github.com/dovy">@dovy</a>).</p>'
  );

  return '<!doctype html>\n<html lang="en">\n<head>\n' +
    '<meta charset="utf-8">\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    '<title>GenScrape Docs · A little spider. A lot of family history.</title>\n' +
    '<meta name="description" content="GenScrape documentation: install, usage, lazy-loading, supported sites, GEDCOM X, changelog, and contributing.">\n' +
    '<link rel="canonical" href="' + PAGES + '">\n' +
    '<link rel="icon" href="assets/favicon.png">\n' +
    '<link rel="apple-touch-icon" href="assets/apple-touch-icon.png">\n' +
    '<link rel="preconnect" href="https://fonts.googleapis.com">\n' +
    '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n' +
    '<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;600;700&family=JetBrains+Mono:wght@400;600&family=Manrope:wght@700;800&display=swap" rel="stylesheet">\n' +
    '<link rel="stylesheet" href="styles.css">\n' +
    '</head>\n<body>\n' +
    '<a class="skip" href="#hello-there">Skip to content</a>\n' +
    '<header class="nav">\n' +
      '<a class="brand" href="#top"><img src="assets/favicon.png" alt=""> GenScrape. <span>Documentation</span></a>\n' +
      '<button class="nav-toggle" type="button">Menu</button>\n' +
      '<nav class="nav-links"><a href="#getting-started">Get started</a><a href="#supported-sites">Sites</a><a href="#changelog">Changelog</a></nav>\n' +
      '<nav class="nav-right"><a href="' + GITHUB + '">GitHub ↗</a></nav>\n' +
    '</header>\n' +
    '<section class="hero" id="top">\n' +
      '<div class="hero-inner">\n' +
        '<div>\n' +
          '<div class="badge">FAMILY HISTORY, MEET YOUR HELPER</div>\n' +
          '<h1>A little spider.<br>A lot of <span class="underline">family history.<svg viewBox="0 0 300 12" aria-hidden="true"><path d="M2 8 C 60 2, 120 12, 180 6 S 260 2, 298 8" fill="none" stroke="#f39c3d" stroke-width="4" stroke-linecap="round"/></svg></span></h1>\n' +
          '<p class="lead">Meet GenScrape. A JavaScript library that helps you gather genealogy data from websites — so you can focus on the stories that connect us.</p>\n' +
          '<div class="cta-row"><a class="btn btn-primary" href="#getting-started">Let’s get started →</a><a class="btn btn-ghost" href="' + GITHUB + '">Explore on GitHub ↗</a></div>\n' +
          '<div class="pills"><span class="pill">Open source · MIT</span><span class="pill">Made for genealogy</span><span class="pill">' + scraperCount + ' scrapers + generic fallback</span><span class="pill">v' + escapeHtml(pkg.version) + '</span></div>\n' +
        '</div>\n' +
        '<div class="mascot-wrap">\n' +
          '<span class="spark a"></span><span class="spark b"></span><span class="spark c"></span>\n' +
          '<div class="mascot-circle"><picture><source srcset="assets/scrappy-mascot.webp" type="image/webp"><img src="assets/scrappy-mascot-512.png" alt="Scrappy, the GenScrape spider mascot"></picture></div>\n' +
          '<div class="speech"><strong>Hi, I’m Scrappy!</strong> Your family-history sidekick.</div>\n' +
        '</div>\n' +
      '</div>\n' +
    '</section>\n' +
    '<div class="docs">\n' +
      '<aside class="sidebar"><h2>IN THIS GUIDE</h2>' +
        '<a href="#hello-there">Hello there</a>' +
        '<a href="#getting-started">Getting started</a>' +
        '<a href="#using-genscrape">Using GenScrape</a>' +
        '<a href="#lazy-loading">Lazy-loading</a>' +
        '<a href="#supported-sites">Supported sites</a>' +
        '<a href="#understanding-your-data">Understanding your data</a>' +
        '<a href="#troubleshooting">Troubleshooting</a>' +
        '<a href="#changelog">Changelog</a>' +
        '<a href="#contributing">Contributing</a>' +
      '</aside>\n' +
      '<main>' + hello + gettingStarted + using + lazy + sites + data + trouble + changelog + contributing + '</main>\n' +
    '</div>\n' +
    '<footer class="footer"><div>GenScrape was created by Justin York (<a href="https://github.com/justincy">@justincy</a>) and is maintained by Dōvy Paukstys (<a href="https://github.com/dovy">@dovy</a>).</div><div>MIT License · <a href="' + GITHUB + '">rootsdev/genscrape</a></div></footer>\n' +
    '<script src="app.js"></script>\n' +
    '</body>\n</html>\n';
}

function verify(html, scrapers){
  var required = [
    'hello-there', 'getting-started', 'using-genscrape', 'lazy-loading',
    'supported-sites', 'understanding-your-data', 'troubleshooting',
    'changelog', 'contributing'
  ];
  required.forEach(function(id){
    if(html.indexOf('id="' + id + '"') === -1){
      throw new Error('Generated HTML is missing section #' + id);
    }
  });
  if(html.indexOf(scrapers.length + ' scrapers + generic fallback') === -1){
    throw new Error('Generated HTML is missing the live scraper count');
  }
  scrapers.forEach(function(scraper){
    if(html.indexOf(scraper.site) === -1){
      throw new Error('Generated HTML is missing scraper ' + scraper.id);
    }
  });

  var refs = [];
  html.replace(/(?:src|href)="([^"]+)"/g, function(_, url){
    refs.push(url);
    return _;
  });
  refs.forEach(function(url){
    if(/^(https?:|mailto:|#)/.test(url)) return;
    var file = path.join(OUT, url.split('#')[0]);
    if(!fs.existsSync(file)){
      throw new Error('Broken asset path: ' + url);
    }
  });
}

function main(){
  var pkg = JSON.parse(read('package.json'));
  var genscrape = loadGenscrape();
  var sites = genscrape.getSupportedSites();
  var scrapers = collectScrapers(sites);
  if(scrapers.length !== sites.length){
    console.warn('Scraper file count (' + scrapers.length + ') differs from getSupportedSites() (' + sites.length + ')');
  }
  var fixturePath = pickFixture();
  var fixtureJson = JSON.stringify(JSON.parse(read(fixturePath)), null, 2);
  var ctx = {
    pkg: pkg,
    scrapers: scrapers,
    generic: collectGeneric(),
    mainDocs: extractJsDoc(read('src/main.js')),
    utilsDocs: extractJsDoc(read('src/lib/utils.js')),
    gedcomx: read('docs/gedcomx-model.md'),
    contributing: read('CONTRIBUTING.md'),
    fixturePath: fixturePath,
    fixtureJson: fixtureJson,
    changelog: collectChangelog()
  };

  rmDir(OUT);
  fs.mkdirSync(OUT, { recursive: true });
  copyDir(ASSETS, path.join(OUT, 'assets'));
  fs.copyFileSync(path.join(SRC_DOCS, 'styles.css'), path.join(OUT, 'styles.css'));
  fs.copyFileSync(path.join(SRC_DOCS, 'app.js'), path.join(OUT, 'app.js'));
  fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
  var html = buildHtml(ctx);
  fs.writeFileSync(path.join(OUT, 'index.html'), html);
  verify(html, scrapers);
  console.log('Wrote docs site to _site/ (' + scrapers.length + ' scrapers, v' + pkg.version + ')');
}

main();
