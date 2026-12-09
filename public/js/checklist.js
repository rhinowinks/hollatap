// Get-started journey: ticks steps, moves the "next up" panel along, remembers on this device.
(function () {
  var box = document.getElementById('getstarted');
  if (!box) return;
  var KEY = 'ht_steps';
  var store = {};
  try { store = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { store = {}; }
  var save = function () { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {} };
  if (store.hidden) { box.hidden = true; return; }
  var items = box.querySelectorAll('[data-step]');
  var LOCAL = ['qr', 'sig', 'ref']; // steps the server can't see; they tick when opened
  function refresh() {
    var done = 0, next = null;
    items.forEach(function (li) {
      var d = li.dataset.server === '1' || !!store[li.dataset.step];
      li.classList.toggle('done', d);
      if (d) done++; else if (!next) next = li.dataset.step;
    });
    items.forEach(function (li) { li.classList.toggle('current', li.dataset.step === next); });
    box.querySelectorAll('[data-panel]').forEach(function (p) { p.hidden = p.dataset.panel !== next; });
    document.getElementById('gs-count').textContent = done;
    document.getElementById('gs-fill').style.width = Math.round(100 * done / items.length) + '%';
    if (!next) box.hidden = true;
  }
  function tick(key) { if (LOCAL.indexOf(key) !== -1) { store[key] = 1; save(); } }
  items.forEach(function (li) { li.querySelector('a').addEventListener('click', function () { tick(li.dataset.step); }); });
  box.querySelectorAll('[data-step-cta]').forEach(function (b) {
    b.addEventListener('click', function () { tick(b.dataset.stepCta); if (b.tagName === 'BUTTON') setTimeout(refresh, 1600); });
  });
  document.getElementById('gs-hide').addEventListener('click', function () { store.hidden = 1; save(); box.hidden = true; });
  refresh();
})();
