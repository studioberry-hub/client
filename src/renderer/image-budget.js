// Держит в памяти страницы ограниченное число декодированных чужих картинок.
// Свои файлы uc.localhost не трогаем: они и так маленькие и нужны каркасу.
(function () {
  var CAP = 96;
  var trimTimer = 0;
  var trimming = false;

  function remote(img) {
    var src = img.getAttribute('src') || '';
    if (!src) src = img.getAttribute('data-uc-src') || '';
    if (!src || src.indexOf('data:') === 0 || src.indexOf('blob:') === 0) return false;
    if (src.indexOf('uc.localhost') !== -1) return false;
    return src.indexOf('http://') === 0 || src.indexOf('https://') === 0 || src.indexOf('//') === 0;
  }

  // Лицо аккаунта в шапке и селекторе не прячем: слот и так 32px, а uc-held
  // оставляет серый квадрат, пока чаты держат защиту от вспышки broken image.
  function pinned(img) {
    if (img.dataset.ucKeep === '1') return true;
    // Картинки ленты чата не выгружаем: иначе при скролле вложения пропадают и высота прыгает.
    return Boolean(img.closest && img.closest('#cv2-feed'));
  }

  function drop(img) {
    if (img.dataset.ucHold === '1' || pinned(img)) return;
    var src = img.getAttribute('src');
    if (!src || !remote(img)) return;
    var box = img.getBoundingClientRect();
    if (box.height > 8 && !img.style.minHeight) img.style.minHeight = Math.round(box.height) + 'px';
    if (box.width > 8 && !img.style.minWidth) img.style.minWidth = Math.round(box.width) + 'px';
    img.classList.remove('is-on');
    img.classList.add('uc-held');
    img.setAttribute('data-uc-src', src);
    img.dataset.ucHold = '1';
    img.removeAttribute('src');
    img.dataset.ucHold = '';
  }

  function restore(img) {
    if (pinned(img)) return;
    var saved = img.getAttribute('data-uc-src');
    if (!saved || img.getAttribute('src')) return;
    img.classList.remove('is-on');
    img.classList.add('uc-held');
    img.onload = function () {
      img.classList.add('is-on');
      img.classList.remove('uc-held');
    };
    img.onerror = function () {
      img.classList.remove('is-on');
      img.removeAttribute('src');
    };
    img.setAttribute('src', saved);
  }

  function trim() {
    trimTimer = 0;
    if (trimming) return;
    trimming = true;
    try {
      var imgs = document.querySelectorAll('img[src]');
      var decoded = [];
      for (var i = 0; i < imgs.length; i++) {
        if (remote(imgs[i])) decoded.push(imgs[i]);
      }
      var extra = decoded.length - CAP;
      // Сначала снимаем дальние. Геометрию читаем только пока есть лишние картинки.
      for (var j = decoded.length - 1; j >= 0 && extra > 0; j--) {
        var img = decoded[j];
        if (img.dataset.ucSeen === '1') continue;
        drop(img);
        extra -= 1;
      }
      for (var k = 0; k < decoded.length && extra > 0; k++) {
        if (decoded[k].dataset.ucSeen === '1') continue;
        drop(decoded[k]);
        extra -= 1;
      }
    } finally {
      trimming = false;
    }
  }

  function scheduleTrim() {
    if (trimTimer || trimming) return;
    trimTimer = window.setTimeout(trim, 180);
  }

  var io = new IntersectionObserver(function (entries) {
    for (var i = 0; i < entries.length; i++) {
      var img = entries[i].target;
      img.dataset.ucSeen = entries[i].isIntersecting ? '1' : '';
      if (entries[i].isIntersecting) restore(img);
      else drop(img);
    }
    scheduleTrim();
  }, { rootMargin: '480px' });

  function watch(img) {
    if (!img || img.tagName !== 'IMG' || img.dataset.ucWatch === '1') return;
    if (pinned(img)) return;
    if (!remote(img) && !img.getAttribute('data-uc-src')) return;
    img.dataset.ucWatch = '1';
    io.observe(img);
  }

  function scan(node) {
    if (!node || node.nodeType !== 1) return;
    if (node.tagName === 'IMG') watch(node);
    if (node.querySelectorAll) {
      var list = node.querySelectorAll('img');
      for (var i = 0; i < list.length; i++) watch(list[i]);
    }
  }

  var mo = new MutationObserver(function (records) {
    var added = false;
    for (var i = 0; i < records.length; i++) {
      var nodes = records[i].addedNodes;
      for (var j = 0; j < nodes.length; j++) {
        scan(nodes[j]);
        added = true;
      }
      if (records[i].type === 'attributes' && records[i].target && records[i].target.tagName === 'IMG') {
        // Свой же сброс src не должен снова запускать обход всех картинок.
        if (records[i].target.dataset.ucHold === '1') continue;
        watch(records[i].target);
        added = true;
      }
    }
    if (added) scheduleTrim();
  });

  function boot() {
    // Ленту чата не бюджетируем: выгрузка src при скролле прячет уже показанные вложения.
    scan(document.body);
    mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
