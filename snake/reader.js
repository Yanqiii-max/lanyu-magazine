(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const TOTAL = 48, RATIO = 540 / 780;
  const pageUrl = n => `./assets/pages/page-${String(n).padStart(2, '0')}.webp`;
  const thumbUrl = n => `./assets/thumbs/page-${String(n).padStart(2, '0')}.webp`;
  const clamp = n => Math.min(TOTAL - 1, Math.max(0, Math.round(n) || 0));

  const safePage = value => /^\d+$/.test(value || '') && Number.isSafeInteger(+value) && +value > 0 ? +value : 0;
  function linkedPage(fromHash=false) {
    const url = new URL(location.href);
    const query = safePage(url.searchParams.get('p'));
    const fragment = url.hash.slice(1);
    const hash = safePage(new URLSearchParams(fragment).get('page')) || safePage(fragment);
    return clamp(((fromHash ? hash || query : query || hash) || 1) - 1);
  }
  const firstOfPair = index => index && index < TOTAL - 1 ? index - (index + 1) % 2 : index;
  const shareURL = (page=1) => {
    const url = new URL(location.protocol === 'file:' ? document.querySelector('[property="og:url"]').content : location.href);
    url.search = ''; url.hash = '';
    if (page > 1) url.searchParams.set('p',String(page));
    return url.href;
  };
  function remember(index) {
    const url = new URL(location.href);
    if (index) url.searchParams.set('p',String(index+1)); else url.searchParams.delete('p');
    if (/^#(?:page=)?\d+$/.test(url.hash)) url.hash = '';
    if (location.href !== url.href) try { history.replaceState(history.state,'',url.href); } catch {}
  }
  const initialPage = linkedPage();
  let current = initialPage, flip, busy = false, zoomIndex = current, zoomScale = 1, toastTimer;
  let ready = false, chosen = null, inPortrait = null;
  // Retain the selected right leaf when resizing a spread or opening its page link.
  function reportPage(index) {
    if (!ready) return;
    const portrait = flip.getOrientation() === 'portrait';
    if (inPortrait !== null && inPortrait !== portrait) {
      inPortrait = portrait;
      if (portrait && index !== current) {
        flip.turnToPage(current);
        return;
      }
    }
    inPortrait = portrait;
    const target = chosen === null ? current : chosen;
    updateUI(!portrait && firstOfPair(target) === index ? target : index);
  }
  const highRes = new Map();
  const nodes = Array.from({length: TOTAL}, (_, i) => {
    const page = document.createElement('div');
    page.className = 'page';
    page.dataset.page = String(i + 1);
    page.dataset.density = i === 0 || i === TOTAL - 1 ? 'hard' : 'soft';
    const img = document.createElement('img');
    img.src = i === current ? pageUrl(i + 1) : thumbUrl(i + 1);
    img.alt = `灵蛇护宝，第 ${i + 1} 页${i === 0 ? '，封面' : i === TOTAL - 1 ? '，封底' : ''}`;
    img.draggable = false;
    img.decoding = 'async';
    page.append(img);
    $('book').append(page);
    return page;
  });
  function toast(message) {
    clearTimeout(toastTimer);
    $('toast').textContent = message;
    $('toast').classList.add('visible');
    toastTimer = setTimeout(() => $('toast').classList.remove('visible'), 2600);
  }
  function ensurePage(index) {
    if (index < 0 || index >= TOTAL) return Promise.resolve();
    if (highRes.has(index)) return highRes.get(index);
    const task = new Promise(resolve => {
      const preload = new Image();
      preload.onload = () => {
        document.querySelectorAll(`.page[data-page="${index + 1}"] img`).forEach(img => { img.src = pageUrl(index + 1); });
        resolve(true);
      };
      preload.onerror = () => { highRes.delete(index); resolve(false); };
      preload.src = pageUrl(index + 1);
    });
    highRes.set(index, task);
    return task;
  }
  function preloadAround(index) {
    for (let i = index - 2; i <= index + 5; i++) ensurePage(i);
  }
  function centerBook() {
    if (!flip) return;
    const duo = flip.getOrientation() === 'landscape';
    const width = flip.getBoundsRect().pageWidth;
    const offset = duo && !busy ? (current === 0 ? -width / 2 : current === TOTAL - 1 ? width / 2 : 0) : 0;
    $('book').style.transform = `translateX(${offset}px)`;
    $('hint').textContent = duo ? '拖动书页边角，或点击箭头翻阅' : '左右滑动书页，或点击箭头翻阅';
  }
  function updateUI(index) {
    current = clamp(index);
    $('pageInput').value = String(current + 1);
    $('progress').value = String(current + 1);
    $('progress').style.setProperty('--progress', `${current / (TOTAL - 1) * 100}%`);
    $('previous').disabled = current === 0;
    $('next').disabled = current >= TOTAL - 1;
    document.querySelectorAll('.thumbnail').forEach((el, i) => {
      el.classList.toggle('active', i === current);
      el.setAttribute('aria-current', i === current ? 'page' : 'false');
    });

    const start = (flip?.getOrientation()==='landscape' ? firstOfPair(current) : current) + 1;
    const end = start > 1 && start < TOTAL && flip?.getOrientation()==='landscape' ? start + 1 : start;
    $('pageAnnouncement').textContent = start === end ? `第 ${start} 页，共 48 页` : `第 ${start} 至 ${end} 页，共 48 页`;
    remember(current);
    preloadAround(current);
    centerBook();
  }
  async function goTo(index) {
    if (!flip || busy) return;
    index = clamp(index);
    const results = await Promise.all([ensurePage(index), ensurePage(index + 1)]);
    if (results.some(r => r === false)) toast('图片加载较慢，可稍后再次翻阅');
    chosen = index;
    flip.turnToPage(index);
    chosen = null;
  }
  async function turn(direction) {
    if (!flip || busy || (direction < 0 && current === 0) || (direction > 0 && current >= TOTAL - 1)) return;
    const step = flip.getOrientation() === 'landscape' ? 2 : 1;
    const target = clamp((step === 2 ? firstOfPair(current) : current) + direction * step);
    await Promise.all([ensurePage(target), ensurePage(target + 1)]);
    if (busy) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      direction > 0 ? flip.turnToNextPage() : flip.turnToPrevPage();
    } else {
      direction > 0 ? flip.flipNext('bottom') : flip.flipPrev('bottom');
    }
  }
  $('previous').addEventListener('click', () => turn(-1));
  $('next').addEventListener('click', () => turn(1));
  $('pageInput').addEventListener('change', event => goTo(Number(event.target.value) - 1));
  $('pageInput').addEventListener('keydown', event => { if (event.key === 'Enter') { goTo(Number(event.target.value) - 1); event.target.blur(); } });
  $('progress').addEventListener('input', event => { $('pageInput').value = event.target.value; });
  $('progress').addEventListener('change', event => goTo(Number(event.target.value) - 1));
  window.addEventListener('hashchange', () => goTo(linkedPage(true)));
  window.addEventListener('popstate', () => { if (!location.hash && current !== linkedPage()) goTo(linkedPage()); });
  const grid = document.createDocumentFragment();
  for (let i = 0; i < TOTAL; i++) {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'thumbnail';
    btn.setAttribute('aria-label', `跳转到第 ${i + 1} 页`);
    const img = document.createElement('img');
    img.src = thumbUrl(i + 1); img.alt = ''; img.loading = 'lazy'; img.width = 180; img.height = 260;
    const label = document.createElement('span');
    label.textContent = i === 0 ? '01 · 封面' : i === TOTAL - 1 ? '48 · 封底' : String(i + 1).padStart(2, '0');
    btn.append(img, label);
    btn.addEventListener('click', async () => { await goTo(i); $('gallery').close(); });
    grid.append(btn);
  }
  $('pageGrid').append(grid);
  $('browse').addEventListener('click', () => {
    $('gallery').showModal();
    document.querySelector('.thumbnail.active')?.scrollIntoView({block: 'center'});
  });
  document.querySelectorAll('[data-close]').forEach(btn => btn.addEventListener('click', () => $(btn.dataset.close).close()));
  document.querySelectorAll('dialog').forEach(dialog => dialog.addEventListener('click', event => {
    if (event.target === dialog) {
      const r = dialog.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
    }
  }));
  function resizeZoom() {
    const area = $('zoomScroll');
    const baseWidth = Math.min(area.clientWidth - 40, (area.clientHeight - 40) * RATIO);
    $('zoomImage').style.width = `${Math.max(150, baseWidth) * zoomScale}px`;
    $('zoomLevel').textContent = `${Math.round(zoomScale * 100)}%`;
    $('zoomOut').disabled = zoomScale <= 1;
    $('zoomIn').disabled = zoomScale >= 3;
  }
  function showZoomPage(index) {
    zoomIndex = clamp(index);
    const img = $('zoomImage');
    img.src = pageUrl(zoomIndex + 1);
    img.alt = `灵蛇护宝第 ${zoomIndex + 1} 页放大图`;
    $('zoomPage').textContent = `${zoomIndex + 1} / 48`;
    $('zoomPrevious').disabled = zoomIndex === 0;
    $('zoomNext').disabled = zoomIndex === TOTAL - 1;
    $('zoomScroll').scrollTo(0, 0);
    resizeZoom();
  }
  $('zoom').addEventListener('click', () => {
    zoomScale = 1; $('zoomDialog').showModal(); showZoomPage(current);
  });
  $('zoomIn').addEventListener('click', () => { zoomScale = Math.min(3, zoomScale + .5); resizeZoom(); });
  $('zoomOut').addEventListener('click', () => { zoomScale = Math.max(1, zoomScale - .5); resizeZoom(); });
  $('zoomPrevious').addEventListener('click', () => showZoomPage(zoomIndex - 1));
  $('zoomNext').addEventListener('click', () => showZoomPage(zoomIndex + 1));
  $('zoomDialog').addEventListener('close', () => goTo(zoomIndex));
  $('zoomImage').addEventListener('error', () => toast('该页图片加载失败，请重新打开查看'));
  $('fullscreen').addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if ($('reader').requestFullscreen) await $('reader').requestFullscreen();
      else toast('此浏览器不支持全屏，可横屏翻阅');
    } catch { toast('此浏览器暂时无法进入全屏'); }
  });
  document.addEventListener('fullscreenchange', () => {
    $('fullscreen').querySelector('span').textContent = document.fullscreenElement ? '退出全屏' : '全屏';
    requestAnimationFrame(() => { flip?.update(); centerBook(); });
  });
  const magazineLink = () => shareURL();
  $('share').addEventListener('click', () => {
    $('shareLink').value = magazineLink(); $('shareDialog').showModal();
  });
  async function copyLink(link) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(link);
    } catch {
      const field = $('shareLink'); field.value = link; field.focus(); field.select();
      if (!document.execCommand('copy')) { toast('请长按链接复制'); return; }
    }
    $('shareDialog').close(); toast('链接已复制，可以分享给朋友了');
  }
  $('copyLink').addEventListener('click', () => copyLink(magazineLink()));
  $('copyPageLink').addEventListener('click', () => copyLink(shareURL(current+1)));
  document.addEventListener('keydown', event => {
    if (document.querySelector('dialog[open]') || ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName)) return;
    if (['ArrowRight', 'PageDown', ' '].includes(event.key)) { event.preventDefault(); turn(1); }
    if (['ArrowLeft', 'PageUp'].includes(event.key)) { event.preventDefault(); turn(-1); }
    if (event.key === 'Home') { event.preventDefault(); goTo(0); }
    if (event.key === 'End') { event.preventDefault(); goTo(TOTAL - 1); }
  });
  new ResizeObserver(() => { requestAnimationFrame(() => { flip?.update(); centerBook(); if ($('zoomDialog').open) resizeZoom(); }); }).observe($('stage'));
  async function initialize() {
    if (!window.St?.PageFlip) {
      $('loading').textContent = '翻页组件加载失败，请刷新后重试';
      return;
    }
    await Promise.all([ensurePage(current), ensurePage(current + 1)]);
    flip = new St.PageFlip($('book'), {
      width: 540, height: 780, size: 'stretch', minWidth: 390, maxWidth: 650,
      minHeight: 100, maxHeight: 940, autoSize: false, usePortrait: true, showCover: true,
      startPage: current, flippingTime: 850, drawShadow: true, maxShadowOpacity: .35,
      mobileScrollSupport: true, useMouseEvents: true, swipeDistance: 25,
      showPageCorners: true, disableFlipByClick: false
    });
    flip.on('flip', event => reportPage(event.data));
    flip.on('changeState', event => { busy = event.data === 'flipping' || event.data === 'user_fold'; centerBook(); });
    flip.on('changeOrientation', () => reportPage(flip.getCurrentPageIndex()));
    flip.on('init', event => {
      ready = true; inPortrait = flip.getOrientation()==='portrait';
      flip.turnToPage(initialPage);
      $('book').classList.add('ready'); $('loading').hidden = true; updateUI(initialPage);
    });
    flip.loadFromHTML(nodes);
    // Expose the reader to assistive testing and keep the bundled library entirely local.
    window.magazine = {goTo, get currentPage() { return current + 1; }, get orientation() { return flip.getOrientation(); }};
  }
  initialize().catch(() => { $('loading').textContent = '画册暂时无法打开，请刷新后重试'; });
})();
