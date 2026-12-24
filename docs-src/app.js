(function () {
  var nav = document.querySelector('.nav');
  var toggle = document.querySelector('.nav-toggle');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      nav.classList.toggle('open');
    });
    nav.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', function () {
        nav.classList.remove('open');
      });
    });
  }

  document.querySelectorAll('.copy-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var block = btn.closest('.code-block');
      var text = block ? block.querySelector('code').innerText : '';
      navigator.clipboard.writeText(text).then(function () {
        btn.textContent = 'Copied';
        setTimeout(function () { btn.textContent = 'Copy'; }, 1400);
      }).catch(function () {
        btn.textContent = 'Copy failed';
      });
    });
  });

  var search = document.getElementById('site-search');
  var cards = Array.prototype.slice.call(document.querySelectorAll('.site-card'));
  var count = document.getElementById('site-count');
  function filterSites() {
    var q = (search && search.value || '').trim().toLowerCase();
    var shown = 0;
    cards.forEach(function (card) {
      var hay = card.getAttribute('data-search') || '';
      var match = !q || hay.indexOf(q) !== -1;
      card.classList.toggle('hidden', !match);
      if (match) shown += 1;
    });
    if (count) {
      count.textContent = shown
        ? shown + ' of ' + cards.length + ' scrapers'
        : 'No scrapers match that search';
    }
  }
  if (search) {
    search.addEventListener('input', filterSites);
    filterSites();
  }

  var links = Array.prototype.slice.call(document.querySelectorAll('.sidebar a'));
  var sections = links.map(function (link) {
    return document.querySelector(link.getAttribute('href'));
  }).filter(Boolean);

  function setActive() {
    var current = sections[0];
    sections.forEach(function (section) {
      if (section.getBoundingClientRect().top < 140) current = section;
    });
    links.forEach(function (link) {
      link.classList.toggle('active', current && link.getAttribute('href') === '#' + current.id);
    });
  }
  window.addEventListener('scroll', setActive, { passive: true });
  setActive();
})();
