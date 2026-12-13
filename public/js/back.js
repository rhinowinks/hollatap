// Back button: go back a page when the visitor came from inside HollaTap, otherwise to My cards.
document.querySelectorAll('[data-back]').forEach((a) => {
  a.addEventListener('click', (e) => {
    let same = false;
    try { same = !!document.referrer && new URL(document.referrer).origin === location.origin && new URL(document.referrer).pathname !== location.pathname; } catch (err) { same = false; }
    if (same && history.length > 1) { e.preventDefault(); history.back(); }
  });
});
