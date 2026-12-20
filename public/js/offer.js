// Home page founding-offer countdown. The deadline comes from the server (config.pricing.foundingEnds).
(function () {
  var el = document.querySelector('.ho-count[data-ends]');
  if (!el) return;
  var end = new Date(el.getAttribute('data-ends')).getTime();
  function tick() {
    var ms = end - Date.now();
    if (ms <= 0) { el.textContent = 'Offer closed'; return; }
    var d = Math.floor(ms / 86400000); ms -= d * 86400000;
    var h = Math.floor(ms / 3600000); ms -= h * 3600000;
    var m = Math.floor(ms / 60000);
    el.textContent = 'Ends ' + (el.getAttribute('data-label') || '') + ' - ' + d + 'd ' + h + 'h ' + m + 'm left';
  }
  tick();
  setInterval(tick, 30000);
})();
