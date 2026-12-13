// Counts taps on card buttons and share buttons (no personal data). See /api/t.
(function () {
  var me = document.currentScript;
  if (!me) return;
  var card = me.getAttribute('data-card'), token = me.getAttribute('data-csrf');
  if (!card || !token) return;
  function send(kind) {
    try {
      fetch('/api/t', { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'x-csrf-token': token }, body: JSON.stringify({ k: kind, c: card }) });
    } catch (e) { /* ignore */ }
  }
  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-t]') : null;
    if (el) send(el.getAttribute('data-t'));
  }, true);
})();
