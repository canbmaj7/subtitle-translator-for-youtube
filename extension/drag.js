// Altyazıyı dikey sürükleme. Konum, oynatıcı yüksekliğinin yüzdesi olarak alttan ölçülür (0 = varsayılan yer).
(() => {
  const ns = (globalThis.YTR = globalThis.YTR || {});
  const THRESHOLD_PX = 5;
  const MAX_POS = 90;

  function normalizePosY(val) {
    const n = typeof val === 'number' ? val : NaN;
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.min(MAX_POS, Math.round(n * 10) / 10);
  }

  // startBottom: sürükleme başındaki alt boşluk (px), dy: aşağı doğru hareket (px)
  function posFromDrag(startBottom, dy, playerH, overlayH) {
    if (!(playerH > 0)) return 0;
    const px = Math.max(0, Math.min(startBottom - dy, playerH - overlayH));
    return normalizePosY((px / playerH) * 100);
  }

  // onClick: sürükleme olmadan tıklandı (kelime dışı); onDrop(pos): sürükleme bitti
  function attach(overlay, { onStart, onDrop, onClick }) {
    let drag = null, suppressClick = false;

    overlay.addEventListener('pointerdown', (e) => {
      suppressClick = false;
      if (e.button !== 0 || !overlay.parentElement) return;
      const p = overlay.parentElement.getBoundingClientRect();
      const o = overlay.getBoundingClientRect();
      drag = { y: e.clientY, bottom: p.bottom - o.bottom, playerH: p.height, overlayH: o.height, moved: false, pos: 0 };
    });
    // window'da dinlenir: hızlı harekette fare ilk olayda altyazının dışına çıkabilir
    window.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dy = e.clientY - drag.y;
      if (!drag.moved) {
        if (Math.abs(dy) < THRESHOLD_PX) return;
        drag.moved = true; // eşikten önce yakalama yapma: kelime tıklaması bozulur
        try { overlay.setPointerCapture(e.pointerId); } catch (_) {}
        overlay.classList.add('ytr-dragging');
        if (onStart) onStart();
      }
      track(e);
    });
    const track = (e) => {
      drag.pos = posFromDrag(drag.bottom, e.clientY - drag.y, drag.playerH, drag.overlayH);
      overlay.style.setProperty('--ytr-pos', drag.pos + '%');
    };
    const end = (e) => {
      if (!drag) return;
      if (drag.moved && e.type === 'pointerup') track(e); // son hareket olayı bırakma noktasından önce kalabilir
      const d = drag;
      drag = null;
      overlay.classList.remove('ytr-dragging');
      if (!d.moved) return;
      suppressClick = e.type === 'pointerup';
      onDrop(d.pos);
    };
    window.addEventListener('pointerup', end, true);
    window.addEventListener('pointercancel', end, true);
    overlay.addEventListener('click', (e) => {
      e.stopPropagation();
      if (suppressClick) { suppressClick = false; return; }
      onClick(e);
    });
    overlay.addEventListener('dblclick', (e) => e.stopPropagation());
    return { isDragging: () => Boolean(drag && drag.moved) };
  }

  ns.drag = { normalizePosY, posFromDrag, attach };
  if (typeof module !== 'undefined') module.exports = ns.drag;
})();
