// Grows the quote widget's frame to fit its content, as on shipguy.com.
// Only listens to the widget's own origin (read from the frame's data-origin).
(function () {
  var f = document.querySelector('iframe.quote-widget');
  if (!f) return;
  var origin = f.getAttribute('data-origin');
  window.addEventListener('message', function (e) {
    if (e.origin !== origin) return;
    var d = e.data, h = null;
    if (typeof d === 'number') h = d;
    else if (d && typeof d === 'object') h = d.height || d.frameHeight || d.iframeHeight || (d.data && d.data.height);
    h = parseInt(h, 10);
    if (h && h > 200 && h < 4000) f.style.height = h + 'px';
  }, false);
})();
