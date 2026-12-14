// Google tag for Google Ads and Google Analytics 4. Loaded only when their IDs are set on the server.
// On the first page after a new sign-up it also reports the sign-up once (transaction_id stops double counting).
(function () {
  var me = document.currentScript;
  if (!me) return;
  var aw = me.getAttribute('data-aw') || '', ga = me.getAttribute('data-ga4') || '';
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = gtag;
  gtag('js', new Date());
  if (aw) gtag('config', aw);
  if (ga) gtag('config', ga);
  var id = me.getAttribute('data-signup-id');
  if (!id) return;
  var method = me.getAttribute('data-signup-method') || 'email';
  var label = me.getAttribute('data-signup-label') || '';
  var value = Number(me.getAttribute('data-signup-value')) || 0;
  if (ga) gtag('event', 'sign_up', { method: method, send_to: ga });
  if (aw && label) gtag('event', 'conversion', { send_to: aw + '/' + label, value: value, currency: 'NGN', transaction_id: id });
})();
