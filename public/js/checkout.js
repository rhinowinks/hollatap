// Checkout: the price follows the number of cards or staff straight away, without reloading the form.
(function () {
  var f = document.getElementById('checkout');
  var qty = document.getElementById('qty');
  if (!f || !qty) return;
  var d = f.dataset, kind = d.kind, unit = +d.unit, unit50 = +d.unit50, pct = +d.pct || 0, creditMax = +d.credit || 0;
  var min = +qty.min || 1, max = +qty.max || 500;
  var n = function (v) { return '₦' + Math.round(v).toLocaleString('en-NG'); };
  var set = function (id, v) { var el = document.getElementById(id); if (el) el.textContent = v; };
  function update() {
    var q = Math.max(min, Math.min(max, parseInt(qty.value, 10) || min));
    var base = kind === 'team' ? q * (q >= 50 ? unit50 : unit) : q * unit;
    var discount = Math.round(base * pct / 100);
    var credit = Math.min(creditMax, Math.max(0, base - discount - 100));
    var total = base - discount - credit;
    set('co-label', kind === 'team' ? 'HollaTap Teams, ' + q + ' staff, 1 year' : 'HollaTap NFC card × ' + q);
    set('co-base', n(base)); set('co-discount', '−' + n(discount)); set('co-credit', '−' + n(credit));
    set('co-total', n(total)); set('co-pay', n(total));
  }
  qty.addEventListener('input', update);
  qty.addEventListener('change', function () { qty.value = Math.max(min, Math.min(max, parseInt(qty.value, 10) || min)); update(); });
})();
