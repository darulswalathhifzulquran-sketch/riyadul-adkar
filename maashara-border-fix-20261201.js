/* Ma'ashara page art: preserve only the inner ornate border, enlarged to
 * the former outer border's footprint. The original Arabic remains pixels.
 */
(function () {
  'use strict';
  if (window.__riyadMaasharaInnerBorder) return;
  window.__riyadMaasharaInnerBorder = true;
  var originalFetch = window.fetch.bind(window);
  var target = /\/assets\/assets\/web_books\/maashara_page_0001\.jpg$/i;

  function imageUrl(input) {
    if (typeof input === 'string') return input;
    if (typeof URL !== 'undefined' && input instanceof URL) return input.href;
    return input && input.url ? input.url : '';
  }

  function renderInnerFrame(img) {
    var w = img.width, h = img.height;
    var out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    var g = out.getContext('2d');
    if (!g) return null;
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);

    // Source 1697 x 2400: crop to the INNER gold ornamental frame.
    g.drawImage(img,
      w * .057, h * .039, w * .886, h * .925,
      w * .019, h * .014, w * .962, h * .967);

    // Keep the original printed page number and attribution unchanged.
    g.drawImage(img,
      w * .453, h * .009, w * .094, h * .045,
      w * .453, h * .007, w * .094, h * .045);
    g.drawImage(img,
      w * .322, h * .939, w * .356, h * .047,
      w * .322, h * .938, w * .356, h * .047);
    return out;
  }

  window.fetch = function (input, init) {
    var url;
    try { url = new URL(imageUrl(input), document.baseURI); }
    catch (_) { return originalFetch(input, init); }
    if (!target.test(url.pathname)) return originalFetch(input, init);

    return originalFetch(input, init).then(async function (response) {
      if (!response.ok || typeof createImageBitmap !== 'function') return response;
      try {
        var originalImage = await createImageBitmap(await response.clone().blob());
        var canvas = renderInnerFrame(originalImage);
        if (originalImage.close) originalImage.close();
        if (!canvas) return response;
        var blob = await new Promise(function (resolve) {
          canvas.toBlob(resolve, 'image/jpeg', .97);
        });
        if (!blob) return response;
        return new Response(blob, {
          status: response.status,
          statusText: response.statusText,
          headers: {'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store'}
        });
      } catch (error) {
        console.warn('Maashara inner-frame layout unavailable:', error);
        return response;
      }
    });
  };
})();