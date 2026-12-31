/* ==========================================================================
   JOAQUÍN NALIVAIKO — FLEXIBLE DIAGONAL PAPER-CURL BOOK ENGINE
   True Sutherland-Hodgman diagonal corner-fold geometry, 2-circle spine
   constraint, orientation-preserving 2D rigid back-face projection (zero
   mirroring), soft viscous 2D spring-damper tip physics, organic lifted
   parabolic turn arcs, crease-aligned cylindrical paper-roll lighting &
   cast shadows, real live hover dog-ear curl, multi-page riffle cascade,
   and procedural Web Audio paper-turn sound. 100% pure GPU DOM/CSS,
   file:// & HTTP safe, zero external dependencies.
   ========================================================================== */

(function () {
  'use strict';

  const BREAKPOINT = 820;
  const MAX_EDGE_PX = 14;

  // Soft matte 170gsm paper 2D spring-damper tuning (normalized book units)
  const SPRING_SETTLE_K = 128;
  const SPRING_SETTLE_C = 19.2;
  const SPRING_HOVER_K = 115;
  const SPRING_HOVER_C = 18.0;
  const SPRING_DRAG_K = 245;
  const SPRING_DRAG_C = 27.5;
  const FLICK_VEL_U = 1.05; // normalized half-spreads per second

  const isES =
    document.documentElement.dataset.lang === 'es' ||
    (document.documentElement.lang || '').toLowerCase().startsWith('es');

  const COPY = isES
    ? {
        prevLabel: 'Página anterior',
        nextLabel: 'Página siguiente',
        hint: 'Arrastra una esquina, haz clic en el borde o presiona → para pasar página',
        backIndicator: 'Final',
        soundOn: 'Activar sonido de papel',
        soundOff: 'Silenciar sonido de papel',
        backEyebrow: 'PORTAFOLIO 2026',
        backEdition: 'BUENOS AIRES · EDICIÓN 01',
        backRole: 'Arquitectura, IA e Ingeniería de Producción',
        backReturn: 'Volver a la portada ↺',
        backColophon: 'Compuesto en Inter Tight · Monografía cuadrada 420×210mm',
        cvHref: './cv-es.html',
        pdfHref: './exports/Joaquin_Nalivaiko_Portfolio_2026_ES.pdf',
        pdfLabel: 'Descargar PDF',
      }
    : {
        prevLabel: 'Previous spread',
        nextLabel: 'Next spread',
        hint: 'Drag a corner, click page edge, or press → to flip',
        backIndicator: 'Back',
        soundOn: 'Enable paper sound',
        soundOff: 'Mute paper sound',
        backEyebrow: 'PORTFOLIO 2026',
        backEdition: 'BUENOS AIRES · EDITION 01',
        backRole: 'Architecture, AI & Production Engineering',
        backReturn: 'Return to Cover ↺',
        backColophon: 'Set in Inter Tight · 420×210mm Square Monograph',
        cvHref: './cv-en.html',
        pdfHref: './exports/Joaquin_Nalivaiko_Portfolio_2026_EN.pdf',
        pdfLabel: 'Download PDF',
      };

  /* ------------------------------------------------------------------------
     Procedural Web Audio Paper-Turn Synthesizer
     ------------------------------------------------------------------------ */
  const PaperAudio = (function () {
    let ctx = null;
    let noiseBuffer = null;
    let enabled = true;
    let lastPlayTime = 0;

    try {
      const saved = window.localStorage.getItem('jn_portfolio_sound');
      if (saved === 'off') enabled = false;
    } catch (_) {}

    function ensureContext() {
      if (!enabled) return null;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!ctx) {
        try {
          ctx = new AudioCtx();
          const len = Math.floor(ctx.sampleRate * 0.36);
          noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
          const data = noiseBuffer.getChannelData(0);
          let lastOut = 0;
          for (let i = 0; i < len; i++) {
            const white = Math.random() * 2 - 1;
            lastOut = (lastOut + 0.08 * white) / 1.08;
            data[i] = lastOut * 2.4 + white * 0.25;
          }
        } catch (_) {
          ctx = null;
          return null;
        }
      }
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }

    function playTurn(intensity, isCascade) {
      if (!enabled) return;
      const nowMs = performance.now();
      const minGap = isCascade ? 62 : 95;
      if (nowMs - lastPlayTime < minGap) return;
      lastPlayTime = nowMs;

      const audioCtx = ensureContext();
      if (!audioCtx || !noiseBuffer) return;

      const clamped = Math.max(0.25, Math.min(1.0, intensity || 0.6));
      const now = audioCtx.currentTime;
      const dur = isCascade ? 0.17 : 0.25;

      const src = audioCtx.createBufferSource();
      src.buffer = noiseBuffer;

      const filter = audioCtx.createBiquadFilter();
      filter.type = 'bandpass';
      const baseFreq = 920 + clamped * 680;
      filter.frequency.setValueAtTime(baseFreq * 0.85, now);
      filter.frequency.exponentialRampToValueAtTime(baseFreq * 1.25, now + dur * 0.45);
      filter.frequency.exponentialRampToValueAtTime(baseFreq * 0.72, now + dur);
      filter.Q.value = 1.35;

      const gain = audioCtx.createGain();
      const peak = (isCascade ? 0.034 : 0.055) * clamped;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.028);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(audioCtx.destination);

      src.start(now);
      src.stop(now + dur + 0.02);
    }

    return {
      unlock: ensureContext,
      playTurn,
      isEnabled: () => enabled,
      toggle() {
        enabled = !enabled;
        try {
          window.localStorage.setItem('jn_portfolio_sound', enabled ? 'on' : 'off');
        } catch (_) {}
        if (enabled) ensureContext();
        return enabled;
      },
    };
  })();

  /* ------------------------------------------------------------------------
     Exact Geometry & Sutherland-Hodgman Fold Math
     ------------------------------------------------------------------------ */
  function clampTipToSpine(px, py, W, H, Cy) {
    const r1 = W;
    const r2 = Math.hypot(W, H);
    const otherY = H - Cy;
    let x = px;
    let y = py;

    for (let iter = 0; iter < 2; iter++) {
      // Circle 1: spine corner at (0, Cy), radius W
      const dx1 = x;
      const dy1 = y - Cy;
      const d1 = Math.hypot(dx1, dy1);
      if (d1 > r1 && d1 > 1e-6) {
        const s = r1 / d1;
        x = dx1 * s;
        y = Cy + dy1 * s;
      }

      // Circle 2: opposite spine corner at (0, H - Cy), radius hypot(W, H)
      const dx2 = x;
      const dy2 = y - otherY;
      const d2 = Math.hypot(dx2, dy2);
      if (d2 > r2 && d2 > 1e-6) {
        const s = r2 / d2;
        x = dx2 * s;
        y = otherY + dy2 * s;
      }
    }

    return { x, y };
  }

  function clipPolygonHalfPlane(poly, nx, ny, d0, keepPositive) {
    const out = [];
    const n = poly.length;
    if (n < 3) return out;

    const EPS = 1e-5;
    for (let i = 0; i < n; i++) {
      const A = poly[i];
      const B = poly[(i + 1) % n];
      const fa = A.x * nx + A.y * ny - d0;
      const fb = B.x * nx + B.y * ny - d0;
      const inA = keepPositive ? fa >= -EPS : fa <= EPS;
      const inB = keepPositive ? fb >= -EPS : fb <= EPS;

      if (inA && inB) {
        out.push(B);
      } else if (inA && !inB) {
        const denom = fa - fb;
        if (Math.abs(denom) > 1e-9) {
          const t = fa / denom;
          out.push({ x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t });
        }
      } else if (!inA && inB) {
        const denom = fa - fb;
        if (Math.abs(denom) > 1e-9) {
          const t = fa / denom;
          out.push({ x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t });
        }
        out.push(B);
      }
    }
    return out;
  }

  function toCssPolygon(pts) {
    if (!pts || pts.length < 3) return 'polygon(0px 0px, 0px 0px, 0px 0px)';
    let str = 'polygon(';
    for (let i = 0; i < pts.length; i++) {
      if (i > 0) str += ', ';
      str += `${pts[i].x.toFixed(2)}px ${pts[i].y.toFixed(2)}px`;
    }
    str += ')';
    return str;
  }

  /**
   * Computes CSS linear-gradient angle (rad) and crease offset (px along gradient line)
   * for a box of size (W, H) given a unit direction vector (vx, vy) in box local coords
   * and a point (px, py) on the fold crease in box local coords.
   */
  function creaseGradientParams(W, H, vx, vy, px, py) {
    const angleRad = Math.atan2(vx, -vy);
    const gradLen = Math.abs(W * vx) + Math.abs(H * vy);
    const creasePos = (px - W * 0.5) * vx + (py - H * 0.5) * vy + gradLen * 0.5;
    return { angleRad, creasePos, gradLen };
  }

  function buildFlapRollGradient(W, H, vx, vy, mxLocal, myLocal, strength) {
    if (strength <= 0.005) return '';
    const { angleRad, creasePos } = creaseGradientParams(W, H, vx, vy, mxLocal, myLocal);
    const rollW = 28 + 38 * strength;
    const c0 = creasePos;
    const c1 = c0 + rollW * 0.22;
    const c2 = c0 + rollW * 0.48;
    const c3 = c0 + rollW * 0.88;
    const c4 = c0 + rollW * 1.42;

    return (
      `linear-gradient(${angleRad.toFixed(4)}rad, ` +
      `rgba(0,0,0,0) ${(c0 - 1.5).toFixed(1)}px, ` +
      `rgba(0,0,0,${(0.17 * strength).toFixed(3)}) ${c0.toFixed(1)}px, ` +
      `rgba(0,0,0,${(0.03 * strength).toFixed(3)}) ${c1.toFixed(1)}px, ` +
      `rgba(255,255,255,${(0.46 * strength).toFixed(3)}) ${c2.toFixed(1)}px, ` +
      `rgba(0,0,0,${(0.048 * strength).toFixed(3)}) ${c3.toFixed(1)}px, ` +
      `rgba(0,0,0,0) ${c4.toFixed(1)}px)`
    );
  }

  function buildFlatCreaseGradient(W, H, vx, vy, mxLocal, myLocal, strength) {
    if (strength <= 0.005) return '';
    const { angleRad, creasePos } = creaseGradientParams(W, H, vx, vy, mxLocal, myLocal);
    const shadowW = 22 + 54 * strength;
    const c0 = creasePos;
    const c1 = c0 + shadowW * 0.34;
    const c2 = c0 + shadowW;

    return (
      `linear-gradient(${angleRad.toFixed(4)}rad, ` +
      `rgba(0,0,0,0) ${(c0 - 1.5).toFixed(1)}px, ` +
      `rgba(0,0,0,${(0.145 * strength).toFixed(3)}) ${c0.toFixed(1)}px, ` +
      `rgba(0,0,0,${(0.052 * strength).toFixed(3)}) ${c1.toFixed(1)}px, ` +
      `rgba(0,0,0,0) ${c2.toFixed(1)}px)`
    );
  }

  function buildCastShadowGradient(W, H, vx, vy, mxLocal, myLocal, strength) {
    if (strength <= 0.005) return '';
    const { angleRad, creasePos } = creaseGradientParams(W, H, vx, vy, mxLocal, myLocal);
    const castW = 36 + 72 * strength;
    const c0 = creasePos;
    const c1 = c0 + castW * 0.32;
    const c2 = c0 + castW;

    return (
      `linear-gradient(${angleRad.toFixed(4)}rad, ` +
      `rgba(0,0,0,0) ${(c0 - 2).toFixed(1)}px, ` +
      `rgba(0,0,0,${(0.24 * strength).toFixed(3)}) ${c0.toFixed(1)}px, ` +
      `rgba(0,0,0,${(0.105 * strength).toFixed(3)}) ${c1.toFixed(1)}px, ` +
      `rgba(0,0,0,0) ${c2.toFixed(1)}px)`
    );
  }

  /* ------------------------------------------------------------------------
     Core Book Engine State
     ------------------------------------------------------------------------ */
  const stageMain = document.querySelector('.portfolio-stage');
  const spreads = Array.from(document.querySelectorAll('.portfolio-stage > .spread'));
  if (!stageMain || spreads.length < 2) {
    return;
  }

  const TOTAL_LEAVES = spreads.length;
  const LAST_LEAF = TOTAL_LEAVES - 1;
  const TOTAL_PAGES_STR = String(TOTAL_LEAVES * 2 - 1).padStart(3, '0');

  const spreadIdToState = new Map();
  spreads.forEach((sp, idx) => {
    if (sp.id) spreadIdToState.set(sp.id, idx);
  });

  // Record original DOM parents for instant lossless restoreToSpreads()
  const originalNodes = [];
  const coverPlate = spreads[0].querySelector('.cover-plate');
  if (coverPlate) {
    originalNodes.push({ node: coverPlate, parent: spreads[0] });
  }
  for (let i = 1; i < spreads.length; i++) {
    const pages = spreads[i].querySelectorAll(':scope > .page');
    pages.forEach((pg) => {
      originalNodes.push({ node: pg, parent: spreads[i] });
    });
  }

  let mode = 'scroll'; // 'book' | 'scroll'
  let userPreferredMode = null;
  let currentState = 0; // 0 = Closed Front Cover, 1..(TOTAL_LEAVES-1) = Open Spreads, TOTAL_LEAVES = Back Cover
  let hasFlippedOnce = false;
  let rafId = null;
  let lastFrameTime = 0;
  let cascadeTimers = [];

  // Book dimensions cache (W = single page width, H = page height)
  let pageW = 560;
  let pageH = 560;

  // Physics state per leaf (0..LAST_LEAF)
  const leaves = [];
  for (let i = 0; i < TOTAL_LEAVES; i++) {
    leaves.push({
      index: i,
      // 'flat-right' | 'flat-left' | 'turning-fwd' | 'turning-bwd'
      side: 'flat-right',
      // 0 = completely on right, 1 = completely on left
      progress: 0,
      // Anchor corner y ratio (0 = top corner, 1 = bottom corner)
      anchorYRatio: 1,
      // Current tip in normalized book coords (u = px/W in [-1, 1], v = py/H)
      u: 1,
      v: 1,
      vu: 0,
      vv: 0,
      // Target tip when hovering or dragging
      targetU: 1,
      targetV: 1,
      // Programmatic arc animation state
      anim: null,
      isDragging: false,
      isPeeking: false,
      // DOM refs
      frontFace: null,
      backFace: null,
      frontShade: null,
      backShade: null,
      lastFold: null,
    });
  }

  // Hover peek & drag state
  let peekLeafIdx = -1;
  let dragState = null;

  // Book DOM references
  let bookStage = null;
  let bookSizer = null;
  let bookScene = null;
  let bookBody = null;
  let deskShadow = null;
  let edgesLeft = null;
  let edgesRight = null;
  let castLeft = null;
  let castRight = null;
  let prevBtn = null;
  let nextBtn = null;
  let hintEl = null;

  function measureBook() {
    if (!bookSizer) return;
    const w = bookSizer.clientWidth;
    const h = bookSizer.clientHeight;
    if (w > 40 && h > 40) {
      pageW = w * 0.5;
      pageH = h;
    }
  }

  function buildBackCoverNode() {
    const back = document.createElement('div');
    back.className = 'back-cover';
    back.innerHTML = `
      <div class="back-cover__top">
        <span>${COPY.backEyebrow}</span>
        <span>${COPY.backEdition}</span>
      </div>
      <div class="back-cover__center">
        <div class="back-cover__name">Joaquín Nalivaiko</div>
        <div class="back-cover__role">${COPY.backRole}</div>
        <div class="back-cover__links">
          <a href="mailto:nalivaikojoaquin@gmail.com">nalivaikojoaquin@gmail.com</a>
          <a href="https://linkedin.com/in/nalivaiko" target="_blank" rel="noopener noreferrer">linkedin.com/in/nalivaiko</a>
          <a href="https://fouronestudio.com" target="_blank" rel="noopener noreferrer">fouronestudio.com</a>
          <a href="${COPY.cvHref}">Curriculum Vitae &rarr;</a>
          <a href="${COPY.pdfHref}" download>${COPY.pdfLabel} &darr;</a>
        </div>
        <button type="button" class="back-cover__return-btn">${COPY.backReturn}</button>
      </div>
      <div class="back-cover__bottom">
        <span>${COPY.backColophon}</span>
        <span>&copy; 2026</span>
      </div>
    `;
    const returnBtn = back.querySelector('.back-cover__return-btn');
    if (returnBtn) {
      returnBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        PaperAudio.unlock();
        goToState(0);
      });
    }
    return back;
  }

  function buildBookShell() {
    if (bookStage) return;

    bookStage = document.createElement('div');
    bookStage.className = 'book-stage';
    bookStage.id = 'bookStage';
    bookStage.setAttribute('aria-label', isES ? 'Libro interactivo del portafolio' : 'Interactive portfolio book');

    prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'book-chevron book-chevron--prev';
    prevBtn.setAttribute('aria-label', COPY.prevLabel);
    prevBtn.innerHTML = '<span aria-hidden="true">&#8249;</span>';
    prevBtn.addEventListener('click', () => {
      PaperAudio.unlock();
      prev();
    });

    nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'book-chevron book-chevron--next';
    nextBtn.setAttribute('aria-label', COPY.nextLabel);
    nextBtn.innerHTML = '<span aria-hidden="true">&#8250;</span>';
    nextBtn.addEventListener('click', () => {
      PaperAudio.unlock();
      next();
    });

    bookSizer = document.createElement('div');
    bookSizer.className = 'book-sizer';
    bookSizer.id = 'bookSizer';

    bookScene = document.createElement('div');
    bookScene.className = 'book-scene';
    bookScene.id = 'bookScene';

    bookBody = document.createElement('div');
    bookBody.className = 'book-body';
    bookBody.id = 'bookBody';

    deskShadow = document.createElement('div');
    deskShadow.className = 'book-desk-shadow';

    edgesLeft = document.createElement('div');
    edgesLeft.className = 'book-edges book-edges--left';

    edgesRight = document.createElement('div');
    edgesRight.className = 'book-edges book-edges--right';

    castLeft = document.createElement('div');
    castLeft.className = 'book-cast-shadow book-cast-shadow--left';

    castRight = document.createElement('div');
    castRight.className = 'book-cast-shadow book-cast-shadow--right';

    bookBody.appendChild(deskShadow);
    bookBody.appendChild(edgesLeft);
    bookBody.appendChild(edgesRight);
    bookBody.appendChild(castLeft);
    bookBody.appendChild(castRight);

    // Two independent face layers per leaf directly inside .book-body
    for (let i = 0; i < TOTAL_LEAVES; i++) {
      const front = document.createElement('div');
      front.className = 'curl-face curl-face--front';
      front.dataset.leaf = String(i);
      front.dataset.face = 'front';
      const frontShade = document.createElement('div');
      frontShade.className = 'curl-shade';
      front.appendChild(frontShade);

      const back = document.createElement('div');
      back.className = 'curl-face curl-face--back';
      back.dataset.leaf = String(i);
      back.dataset.face = 'back';
      const backShade = document.createElement('div');
      backShade.className = 'curl-shade';
      back.appendChild(backShade);

      // The gutter shade is printed on the paper, so it travels with each face
      // through a turn. The outer faces of the two covers have none.
      if (i > 0) front.classList.add('has-gutter');
      if (i < LAST_LEAF) back.classList.add('has-gutter');

      bookBody.appendChild(front);
      bookBody.appendChild(back);

      leaves[i].frontFace = front;
      leaves[i].backFace = back;
      leaves[i].frontShade = frontShade;
      leaves[i].backShade = backShade;
    }

    // Back cover on last leaf back
    const backCoverNode = buildBackCoverNode();
    leaves[LAST_LEAF].backFace.insertBefore(backCoverNode, leaves[LAST_LEAF].backShade);

    bookScene.appendChild(bookBody);
    bookSizer.appendChild(bookScene);

    hintEl = document.createElement('div');
    hintEl.className = 'book-hint';
    hintEl.id = 'bookHint';
    hintEl.textContent = COPY.hint;

    bookStage.appendChild(prevBtn);
    bookStage.appendChild(bookSizer);
    bookStage.appendChild(nextBtn);
    bookStage.appendChild(hintEl);

    stageMain.parentNode.insertBefore(bookStage, stageMain);

    bindBookPointerEvents();
  }

  function mountPagesIntoBook() {
    buildBookShell();

    if (coverPlate) {
      leaves[0].frontFace.insertBefore(coverPlate, leaves[0].frontShade);
    }

    for (let s = 1; s < spreads.length; s++) {
      const leftPage = spreads[s].querySelector(':scope > .page--left, :scope > .page--bleed-left');
      const rightPage = spreads[s].querySelector(':scope > .page--right, :scope > .page--bleed-right');

      if (leftPage) {
        leaves[s - 1].backFace.insertBefore(leftPage, leaves[s - 1].backShade);
      }
      if (rightPage) {
        leaves[s].frontFace.insertBefore(rightPage, leaves[s].frontShade);
      }
    }
  }

  function restoreToSpreads() {
    cancelCascade();
    dragState = null;
    clearPeek();
    stopLoop();

    for (let i = 0; i < originalNodes.length; i++) {
      const { node, parent } = originalNodes[i];
      if (node.parentNode !== parent) {
        parent.appendChild(node);
      }
    }
  }

  /* ------------------------------------------------------------------------
     Leaf State Helpers & Programmatic Lifted Arc Driver
     ------------------------------------------------------------------------ */
  function setLeafFlat(lf, onLeft) {
    lf.side = onLeft ? 'flat-left' : 'flat-right';
    lf.progress = onLeft ? 1 : 0;
    lf.u = onLeft ? -1 : 1;
    lf.v = lf.anchorYRatio;
    lf.targetU = lf.u;
    lf.targetV = lf.v;
    lf.vu = 0;
    lf.vv = 0;
    lf.anim = null;
    lf.isDragging = false;
    lf.isPeeking = false;
    lf.lastFold = null;
  }

  function launchArcTurn(leafIdx, toLeft, anchorYRatio, opts) {
    const lf = leaves[leafIdx];
    const isCascade = Boolean(opts && opts.isCascade);
    const customDuration = opts && opts.duration;

    // Determine fold direction: if leaf is already mid-turn, keep its active side;
    // otherwise start a new turn in the requested direction
    if (lf.side === 'flat-right') {
      if (!toLeft) {
        setLeafFlat(lf, false);
        return;
      }
      lf.side = 'turning-fwd';
      lf.anchorYRatio = anchorYRatio;
      lf.u = 1;
      lf.v = anchorYRatio;
    } else if (lf.side === 'flat-left') {
      if (toLeft) {
        setLeafFlat(lf, true);
        return;
      }
      lf.side = 'turning-bwd';
      lf.anchorYRatio = anchorYRatio;
      lf.u = -1;
      lf.v = anchorYRatio;
    }

    const destU = toLeft ? -1 : 1;
    const destV = lf.anchorYRatio;
    const remaining = Math.abs(destU - lf.u) * 0.5; // 0..1
    const baseDur = customDuration || (isCascade ? 0.46 : 0.56);
    const duration = Math.max(0.22, baseDur * (0.45 + 0.55 * remaining));

    // Organic lifted diagonal curve amplitude (peaks mid-turn)
    const arcAmp = remaining > 0.3 ? (isCascade ? 0.2 : 0.23) : 0.12 * remaining;

    lf.isDragging = false;
    lf.isPeeking = false;
    lf.anim = {
      toLeft,
      fromU: lf.u,
      fromV: lf.v,
      toU: destU,
      toV: destV,
      t: 0,
      duration,
      arcAmp,
    };
  }

  function isLeafCommittedLeft(lf) {
    if (lf.side === 'flat-left') return true;
    if (lf.side === 'flat-right') return false;
    if (lf.anim) return lf.anim.toLeft;
    if (lf.isPeeking) return lf.side === 'turning-bwd';
    return lf.progress >= 0.5;
  }

  function clearPeek() {
    if (peekLeafIdx === -1) return;
    const lf = leaves[peekLeafIdx];
    peekLeafIdx = -1;
    if (!lf || lf.isDragging || lf.anim) return;
    lf.isPeeking = false;
    if (lf.side === 'turning-fwd') {
      lf.targetU = 1;
      lf.targetV = lf.anchorYRatio;
    } else if (lf.side === 'turning-bwd') {
      lf.targetU = -1;
      lf.targetV = lf.anchorYRatio;
    }
  }

  /* ------------------------------------------------------------------------
     Physics & Rendering Loop
     ------------------------------------------------------------------------ */
  function startLoop() {
    if (rafId !== null) return;
    lastFrameTime = performance.now();
    rafId = requestAnimationFrame(tick);
  }

  function stopLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function isAnimating() {
    if (cascadeTimers.length > 0 || dragState !== null) return true;
    for (let i = 0; i < TOTAL_LEAVES; i++) {
      const lf = leaves[i];
      if (lf.side === 'turning-fwd' || lf.side === 'turning-bwd') {
        if (lf.anim || lf.isDragging) return true;
        const speed = Math.hypot(lf.vu, lf.vv);
        const distTgt = Math.hypot(lf.targetU - lf.u, lf.targetV - lf.v);
        if (speed > 0.02 || distTgt > 0.004) return true;
      }
    }
    return false;
  }

  function easeInOutSine(t) {
    return 0.5 - 0.5 * Math.cos(Math.PI * t);
  }

  function tick(now) {
    rafId = null;
    if (mode !== 'book') return;

    const dt = Math.min(0.032, Math.max(0.004, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    measureBook();

    let stillMoving = false;

    for (let i = 0; i < TOTAL_LEAVES; i++) {
      const lf = leaves[i];
      if (lf.side === 'flat-right' || lf.side === 'flat-left') continue;

      let k = SPRING_SETTLE_K;
      let c = SPRING_SETTLE_C;

      if (lf.isDragging) {
        k = SPRING_DRAG_K;
        c = SPRING_DRAG_C;
        stillMoving = true;
      } else if (lf.anim) {
        const a = lf.anim;
        a.t = Math.min(1, a.t + dt / a.duration);
        const e = easeInOutSine(a.t);
        const arcSign = lf.anchorYRatio === 1 ? -1 : 1;
        const arcLift = arcSign * a.arcAmp * Math.sin(Math.PI * e);
        lf.targetU = a.fromU + (a.toU - a.fromU) * e;
        lf.targetV = a.fromV + (a.toV - a.fromV) * e + arcLift;
        stillMoving = true;
      } else if (lf.isPeeking) {
        k = SPRING_HOVER_K;
        c = SPRING_HOVER_C;
      }

      // Soft viscous 2D spring-damper integration
      const au = k * (lf.targetU - lf.u) - c * lf.vu;
      const av = k * (lf.targetV - lf.v) - c * lf.vv;
      lf.vu += au * dt;
      lf.vv += av * dt;
      lf.u += lf.vu * dt;
      lf.v += lf.vv * dt;

      // Apply exact 2-circle spine constraint in pixel space
      const Cy = lf.anchorYRatio * pageH;
      const clamped = clampTipToSpine(lf.u * pageW, lf.v * pageH, pageW, pageH, Cy);
      lf.u = clamped.x / pageW;
      lf.v = clamped.y / pageH;

      // Progress 0 (right) -> 1 (left)
      lf.progress = Math.max(0, Math.min(1, (1 - lf.u) * 0.5));

      // Check settle / completion
      if (!lf.isDragging) {
        const distToTarget = Math.hypot(lf.targetU - lf.u, lf.targetV - lf.v);
        const speed = Math.hypot(lf.vu, lf.vv);

        if (lf.anim) {
          if (lf.anim.t >= 1 && distToTarget < 0.004 && speed < 0.04) {
            setLeafFlat(lf, lf.anim.toLeft);
          } else {
            stillMoving = true;
          }
        } else if (lf.isPeeking) {
          if (distToTarget > 0.002 || speed > 0.015) {
            stillMoving = true;
          } else {
            lf.u = lf.targetU;
            lf.v = lf.targetV;
            lf.vu = 0;
            lf.vv = 0;
          }
        } else {
          // Returning flat after hover leave
          const homeLeft = lf.side === 'turning-bwd';
          const homeU = homeLeft ? -1 : 1;
          const distHome = Math.hypot(homeU - lf.u, lf.anchorYRatio - lf.v);
          if (distHome < 0.004 && speed < 0.04) {
            setLeafFlat(lf, homeLeft);
          } else {
            stillMoving = true;
          }
        }
      }
    }

    renderBookFrame();

    if (stillMoving || cascadeTimers.length > 0 || dragState !== null) {
      rafId = requestAnimationFrame(tick);
    }
  }

  function renderBookFrame() {
    if (!bookBody) return;
    measureBook();

    const W = pageW;
    const H = pageH;
    const rightRect = [
      { x: 0, y: 0 },
      { x: W, y: 0 },
      { x: W, y: H },
      { x: 0, y: H },
    ];
    const leftRect = [
      { x: -W, y: 0 },
      { x: 0, y: 0 },
      { x: 0, y: H },
      { x: -W, y: H },
    ];

    // 1. Continuous book centering (-25% front cover -> 0% open -> +25% back cover)
    const tOpen = leaves[0].progress;
    const tClose = leaves[LAST_LEAF].progress;
    const centerOffset = -25 * (1 - tOpen) + 25 * tClose;
    bookBody.style.transform = `translate3d(${centerOffset.toFixed(3)}%, 0, 0)`;

    // 2. Dynamic desk shadow matching resting footprint (no premature empty box on cover peel)
    const leftFootprint = Math.min(1, Math.max(0, (tOpen - 0.72) / 0.28));
    const rightFootprint = Math.min(1, Math.max(0, 1 - Math.max(0, (tClose - 0.72) / 0.28)));
    const leftPct = 50 * (1 - leftFootprint);
    const rightPct = 50 + 50 * rightFootprint;
    const widthPct = Math.max(0, rightPct - leftPct);
    deskShadow.style.left = `${leftPct.toFixed(2)}%`;
    deskShadow.style.width = `${widthPct.toFixed(2)}%`;

    // 3. Determine top-most resting flat leaves on each stack for buried-leaf culling
    let topFlatRight = -1;
    let topFlatLeft = -1;
    for (let i = 0; i < TOTAL_LEAVES; i++) {
      if (leaves[i].side === 'flat-right' && topFlatRight === -1) {
        topFlatRight = i;
      }
      if (leaves[i].side === 'flat-left') {
        topFlatLeft = i;
      }
    }

    let flippedSum = 0;
    let bestRightCast = null;
    let bestLeftCast = null;

    for (let i = 0; i < TOTAL_LEAVES; i++) {
      const lf = leaves[i];
      flippedSum += lf.progress;

      const front = lf.frontFace;
      const back = lf.backFace;

      if (lf.side === 'flat-right') {
        const isVisible = i === topFlatRight;
        front.classList.remove('is-active');
        back.classList.remove('is-active');

        front.style.visibility = isVisible ? 'visible' : 'hidden';
        front.style.zIndex = String(10 + (LAST_LEAF - i));
        front.style.transform = 'translate3d(0px, 0px, 0)';
        front.style.clipPath = 'none';
        front.style.filter = '';
        front.style.pointerEvents = isVisible ? 'auto' : 'none';
        lf.frontShade.style.background = '';

        back.style.visibility = 'hidden';
        back.style.pointerEvents = 'none';
        back.style.clipPath = 'none';
        back.style.filter = '';
        lf.backShade.style.background = '';
        lf.lastFold = null;
        continue;
      }

      if (lf.side === 'flat-left') {
        const isVisible = i === topFlatLeft;
        front.classList.remove('is-active');
        back.classList.remove('is-active');

        front.style.visibility = 'hidden';
        front.style.pointerEvents = 'none';
        front.style.clipPath = 'none';
        front.style.filter = '';
        lf.frontShade.style.background = '';

        back.style.visibility = isVisible ? 'visible' : 'hidden';
        back.style.zIndex = String(10 + i);
        back.style.transform = `translate3d(${(-W).toFixed(2)}px, 0px, 0)`;
        back.style.clipPath = 'none';
        back.style.filter = '';
        back.style.pointerEvents = isVisible ? 'auto' : 'none';
        lf.backShade.style.background = '';
        lf.lastFold = null;
        continue;
      }

      // Active diagonal corner-fold!
      const isFwd = lf.side === 'turning-fwd';
      const Cy = lf.anchorYRatio * H;
      const Cx = isFwd ? W : -W;
      const px = lf.u * W;
      const py = lf.v * H;

      const dx = Cx - px;
      const dy = Cy - py;
      const dist = Math.hypot(dx, dy);

      // Tiny epsilon flat guard (< 0.75px from anchor)
      if (dist < 0.75) {
        if (isFwd) {
          front.style.visibility = 'visible';
          front.style.zIndex = String(60 - i);
          front.style.transform = 'translate3d(0px, 0px, 0)';
          front.style.clipPath = 'none';
          front.style.filter = '';
          front.style.pointerEvents = 'auto';
          lf.frontShade.style.background = '';

          back.style.visibility = 'hidden';
          back.style.pointerEvents = 'none';
        } else {
          back.style.visibility = 'visible';
          back.style.zIndex = String(45 + i);
          back.style.transform = `translate3d(${(-W).toFixed(2)}px, 0px, 0)`;
          back.style.clipPath = 'none';
          back.style.filter = '';
          back.style.pointerEvents = 'auto';
          lf.backShade.style.background = '';

          front.style.visibility = 'hidden';
          front.style.pointerEvents = 'none';
        }
        lf.lastFold = null;
        continue;
      }

      const nx = dx / dist;
      const ny = dy / dist;
      const mx = (Cx + px) * 0.5;
      const my = (Cy + py) * 0.5;
      const d0 = mx * nx + my * ny;

      // Proper 2D rotation angle (det = +1, zero mirroring!)
      const phi = Math.atan2(2 * nx * ny, 2 * nx * nx - 1);

      // Smooth fold lighting strength peaking mid-turn, zero at flat rest
      const sinP = Math.sin(Math.PI * lf.progress);
      const strength = Math.pow(Math.max(0, sinP), 0.72);
      const dropAlpha = (0.19 * strength).toFixed(3);
      const dropBlur = (6 + 14 * strength).toFixed(1);
      const flapFilter =
        strength > 0.02
          ? `drop-shadow(0px ${(3 + 6 * strength).toFixed(1)}px ${dropBlur}px rgba(0,0,0,${dropAlpha}))`
          : '';

      front.classList.add('is-active');
      back.classList.add('is-active');

      if (isFwd) {
        // FORWARD TURN: front stays flat on right (clipped to f <= 0), back is turned-over flap (f >= 0)
        const polyFlat = clipPolygonHalfPlane(rightRect, nx, ny, d0, false);
        const polyPeeled = clipPolygonHalfPlane(rightRect, nx, ny, d0, true);

        // Front (flat remaining portion on right)
        if (polyFlat.length >= 3) {
          const frontClip = toCssPolygon(polyFlat);
          front.style.visibility = 'visible';
          front.style.zIndex = String(60 - i);
          front.style.transform = 'translate3d(0px, 0px, 0)';
          front.style.clipPath = frontClip;
          front.style.filter = '';
          front.style.pointerEvents = 'none';
          const flatGrad = buildFlatCreaseGradient(W, H, -nx, -ny, mx, my, strength);
          lf.frontShade.style.background = flatGrad;
        } else {
          front.style.visibility = 'hidden';
          front.style.pointerEvents = 'none';
        }

        // Back (turned-over flap)
        if (polyPeeled.length >= 3) {
          const polyBack = polyPeeled.map((pt) => ({ x: W - pt.x, y: pt.y }));
          const backClip = toCssPolygon(polyBack);

          // Reflect (W, 0) across fold line L -> exact origin T of back face
          const fTopRight = W * nx - d0;
          const Tx = W - 2 * fTopRight * nx;
          const Ty = -2 * fTopRight * ny;
          const backTransform = `translate3d(${Tx.toFixed(2)}px, ${Ty.toFixed(2)}px, 0) rotate(${phi.toFixed(5)}rad)`;

          back.style.visibility = 'visible';
          back.style.zIndex = String(70 + i);
          back.style.transform = backTransform;
          back.style.clipPath = backClip;
          back.style.filter = flapFilter;
          back.style.pointerEvents = 'none';

          // Crease roll highlight in back-face local coords: M_back = (W - mx, my), normal into flap = (-nx, ny)
          lf.backShade.style.background = buildFlapRollGradient(W, H, -nx, ny, W - mx, my, strength);

          lf.lastFold = {
            index: i,
            side: lf.side,
            progress: Number(lf.progress.toFixed(4)),
            px: Number(px.toFixed(2)),
            py: Number(py.toFixed(2)),
            phiDeg: Number(((phi * 180) / Math.PI).toFixed(2)),
            Tx: Number(Tx.toFixed(2)),
            Ty: Number(Ty.toFixed(2)),
            frontClip: polyFlat.length >= 3 ? toCssPolygon(polyFlat) : 'none',
            backClip,
            backTransform,
          };
        } else {
          back.style.visibility = 'hidden';
          back.style.pointerEvents = 'none';
          lf.lastFold = null;
        }

        // Cast shadow onto revealed right page (f > 0, normal = (nx, ny), local M = (mx, my))
        if (!bestRightCast || strength > bestRightCast.strength) {
          bestRightCast = { vx: nx, vy: ny, mxLocal: mx, myLocal: my, strength };
        }
      } else {
        // BACKWARD TURN: back stays flat on left (clipped to f <= 0), front is turned-over flap (f >= 0)
        const polyFlat = clipPolygonHalfPlane(leftRect, nx, ny, d0, false);
        const polyPeeled = clipPolygonHalfPlane(leftRect, nx, ny, d0, true);

        // Back (flat remaining portion on left)
        if (polyFlat.length >= 3) {
          const polyBackFlat = polyFlat.map((pt) => ({ x: pt.x + W, y: pt.y }));
          const backClip = toCssPolygon(polyBackFlat);
          back.style.visibility = 'visible';
          back.style.zIndex = String(45 + i);
          back.style.transform = `translate3d(${(-W).toFixed(2)}px, 0px, 0)`;
          back.style.clipPath = backClip;
          back.style.filter = '';
          back.style.pointerEvents = 'none';
          const flatGrad = buildFlatCreaseGradient(W, H, -nx, -ny, mx + W, my, strength);
          lf.backShade.style.background = flatGrad;
        } else {
          back.style.visibility = 'hidden';
          back.style.pointerEvents = 'none';
        }

        // Front (turned-over flap)
        if (polyPeeled.length >= 3) {
          const polyFront = polyPeeled.map((pt) => ({ x: -pt.x, y: pt.y }));
          const frontClip = toCssPolygon(polyFront);

          // Reflect (0, 0) across fold line L -> exact origin T of front face
          const Tx = 2 * d0 * nx;
          const Ty = 2 * d0 * ny;
          const frontTransform = `translate3d(${Tx.toFixed(2)}px, ${Ty.toFixed(2)}px, 0) rotate(${phi.toFixed(5)}rad)`;

          front.style.visibility = 'visible';
          front.style.zIndex = String(85 - i);
          front.style.transform = frontTransform;
          front.style.clipPath = frontClip;
          front.style.filter = flapFilter;
          front.style.pointerEvents = 'none';

          // Crease roll highlight in front-face local coords: M_front = (-mx, my), normal into flap = (-nx, ny)
          lf.frontShade.style.background = buildFlapRollGradient(W, H, -nx, ny, -mx, my, strength);

          lf.lastFold = {
            index: i,
            side: lf.side,
            progress: Number(lf.progress.toFixed(4)),
            px: Number(px.toFixed(2)),
            py: Number(py.toFixed(2)),
            phiDeg: Number(((phi * 180) / Math.PI).toFixed(2)),
            Tx: Number(Tx.toFixed(2)),
            Ty: Number(Ty.toFixed(2)),
            frontClip,
            backClip: polyFlat.length >= 3 ? toCssPolygon(polyFlat.map((pt) => ({ x: pt.x + W, y: pt.y }))) : 'none',
            frontTransform,
          };
        } else {
          front.style.visibility = 'hidden';
          front.style.pointerEvents = 'none';
          lf.lastFold = null;
        }

        // Cast shadow onto revealed left page (f > 0, normal = (nx, ny), local M = (mx + W, my))
        if (!bestLeftCast || strength > bestLeftCast.strength) {
          bestLeftCast = { vx: nx, vy: ny, mxLocal: mx + W, myLocal: my, strength };
        }
      }
    }

    // 4. Dynamic paper-edge stacks, fading in with the desk footprint under them
    const leftEdgePx = (flippedSum / TOTAL_LEAVES) * MAX_EDGE_PX;
    const rightEdgePx = ((TOTAL_LEAVES - flippedSum) / TOTAL_LEAVES) * MAX_EDGE_PX;
    edgesLeft.style.width = `${leftEdgePx.toFixed(2)}px`;
    edgesLeft.style.opacity = (Math.min(1, leftEdgePx / 0.8) * leftFootprint).toFixed(3);
    edgesRight.style.width = `${rightEdgePx.toFixed(2)}px`;
    edgesRight.style.opacity = (Math.min(1, rightEdgePx / 0.8) * rightFootprint).toFixed(3);

    // 5. Underneath revealed-page diagonal cast shadows
    if (bestRightCast && bestRightCast.strength > 0.01) {
      castRight.style.background = buildCastShadowGradient(
        W,
        H,
        bestRightCast.vx,
        bestRightCast.vy,
        bestRightCast.mxLocal,
        bestRightCast.myLocal,
        bestRightCast.strength
      );
      castRight.style.opacity = '1';
    } else {
      castRight.style.opacity = '0';
      castRight.style.background = '';
    }

    if (bestLeftCast && bestLeftCast.strength > 0.01) {
      castLeft.style.background = buildCastShadowGradient(
        W,
        H,
        bestLeftCast.vx,
        bestLeftCast.vy,
        bestLeftCast.mxLocal,
        bestLeftCast.myLocal,
        bestLeftCast.strength
      );
      castLeft.style.opacity = '1';
    } else {
      castLeft.style.opacity = '0';
      castLeft.style.background = '';
    }
  }

  /* ------------------------------------------------------------------------
     Navigation, Riffle Cascade & UI Sync
     ------------------------------------------------------------------------ */
  function cancelCascade() {
    while (cascadeTimers.length) {
      clearTimeout(cascadeTimers.pop());
    }
  }

  function markFirstFlip() {
    if (hasFlippedOnce) return;
    hasFlippedOnce = true;
    if (hintEl) hintEl.classList.add('is-hidden');
  }

  function formatStateIndicator(st) {
    if (st <= 0) return `001 / ${TOTAL_PAGES_STR}`;
    if (st >= TOTAL_LEAVES) return COPY.backIndicator;
    const pL = String(st * 2).padStart(3, '0');
    const pR = String(st * 2 + 1).padStart(3, '0');
    return `${pL}–${pR} / ${TOTAL_PAGES_STR}`;
  }

  function syncUI() {
    const indicator = document.getElementById('spreadIndicator');
    if (indicator && mode === 'book') {
      indicator.textContent = formatStateIndicator(currentState);
    }
    if (prevBtn) {
      prevBtn.disabled = currentState <= 0;
      prevBtn.classList.toggle('is-disabled', currentState <= 0);
    }
    if (nextBtn) {
      nextBtn.disabled = currentState >= TOTAL_LEAVES;
      nextBtn.classList.toggle('is-disabled', currentState >= TOTAL_LEAVES);
    }
  }

  function reconcileInterruptions() {
    cancelCascade();
    clearPeek();
    let actualLeft = 0;
    for (let i = 0; i < TOTAL_LEAVES; i++) {
      if (isLeafCommittedLeft(leaves[i])) actualLeft++;
    }
    for (let i = 0; i < TOTAL_LEAVES; i++) {
      const shouldBeLeft = i < actualLeft;
      const lf = leaves[i];
      if (lf.side === 'turning-fwd' || lf.side === 'turning-bwd') {
        launchArcTurn(i, shouldBeLeft, lf.anchorYRatio, { duration: 0.34, isCascade: true });
      }
    }
    currentState = actualLeft;
    syncUI();
    return actualLeft;
  }

  function goToState(targetState, opts) {
    const clamped = Math.max(0, Math.min(TOTAL_LEAVES, Math.round(targetState)));
    const immediate = opts && opts.immediate;

    cancelCascade();
    clearPeek();
    dragState = null;

    if (immediate) {
      currentState = clamped;
      for (let i = 0; i < TOTAL_LEAVES; i++) {
        setLeafFlat(leaves[i], i < clamped);
      }
      syncUI();
      renderBookFrame();
      return;
    }

    // Reconcile actual turned leaf count so mid-cascade interruptions never leave stuck leaves
    let actualLeft = 0;
    for (let i = 0; i < TOTAL_LEAVES; i++) {
      if (isLeafCommittedLeft(leaves[i])) actualLeft++;
    }
    const lo = Math.min(actualLeft, clamped);
    const hi = Math.max(actualLeft, clamped);
    for (let i = 0; i < TOTAL_LEAVES; i++) {
      if (i < lo && leaves[i].side !== 'flat-left') {
        launchArcTurn(i, true, leaves[i].anchorYRatio, { duration: 0.32, isCascade: true });
      } else if (i >= hi && leaves[i].side !== 'flat-right') {
        launchArcTurn(i, false, leaves[i].anchorYRatio, { duration: 0.32, isCascade: true });
      }
    }

    if (clamped === actualLeft) {
      currentState = clamped;
      syncUI();
      startLoop();
      return;
    }

    markFirstFlip();
    const prevState = actualLeft;
    currentState = clamped;
    syncUI();

    const forward = clamped > prevState;
    const count = Math.abs(clamped - prevState);

    if (count === 1) {
      const idx = forward ? prevState : clamped;
      const anchorY = opts && typeof opts.anchorYRatio === 'number' ? opts.anchorYRatio : 1;
      launchArcTurn(idx, forward, anchorY, { isCascade: false });
      PaperAudio.playTurn(0.7, false);
      startLoop();
      return;
    }

    // Fluid sequential soft-curled riffle cascade!
    const stepMs = count <= 3 ? 165 : count <= 6 ? 135 : 95;
    for (let step = 0; step < count; step++) {
      const leafIdx = forward ? prevState + step : prevState - 1 - step;
      const timerId = setTimeout(() => {
        const pos = cascadeTimers.indexOf(timerId);
        if (pos !== -1) cascadeTimers.splice(pos, 1);

        launchArcTurn(leafIdx, forward, 1, { isCascade: true });
        PaperAudio.playTurn(0.55, true);
        startLoop();
      }, step * stepMs);
      cascadeTimers.push(timerId);
    }
    startLoop();
  }

  function goToSpreadId(id) {
    if (!id) return false;
    const cleanId = id.replace(/^#/, '');
    if (!spreadIdToState.has(cleanId)) return false;
    const targetState = spreadIdToState.get(cleanId);
    if (mode === 'book') {
      goToState(targetState);
    } else {
      const el = document.getElementById(cleanId);
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }
    return true;
  }

  function next() {
    if (currentState < TOTAL_LEAVES) goToState(currentState + 1);
  }

  function prev() {
    if (currentState > 0) goToState(currentState - 1);
  }

  /* ------------------------------------------------------------------------
     Tactile Pointer Interaction (Live Hover Dog-Ear, Drag, Flick, Click)
     ------------------------------------------------------------------------ */
  function isInteractiveTarget(target) {
    if (!target || !target.closest) return false;
    return Boolean(
      target.closest(
        '.ba-compare, a, button, input, textarea, select, .web-nav, .toc-drawer, .toc-backdrop, .book-chevron'
      )
    );
  }

  function getBookPointer(clientX, clientY) {
    const rect = bookBody.getBoundingClientRect();
    const W = rect.width * 0.5 || pageW;
    const H = rect.height || pageH;
    // Book coords: spine at x = 0, left page [-W, 0], right page [0, W], y in [0, H]
    const bx = clientX - (rect.left + W);
    const by = clientY - rect.top;
    const relX = (clientX - rect.left) / (rect.width || 1);
    const relY = ((clientY - rect.top) / (H || 1)) * 2 - 1; // -1 top .. +1 bottom
    return { bx, by, W, H, relX, relY: Math.max(-1, Math.min(1, relY)) };
  }

  function bindBookPointerEvents() {
    // A native image drag would steal the gesture on full-bleed pages
    bookScene.addEventListener('dragstart', (e) => {
      if (mode === 'book') e.preventDefault();
    });

    bookScene.addEventListener('pointerdown', (e) => {
      if (mode !== 'book') return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (isInteractiveTarget(e.target)) return;

      PaperAudio.unlock();

      if (cascadeTimers.length > 0) {
        reconcileInterruptions();
      }

      const { bx, by, W, H, relX, relY } = getBookPointer(e.clientX, e.clientY);

      let leafIdx = -1;
      let dir = 0; // +1 forward (right->left), -1 backward (left->right)

      if (currentState === 0) {
        if (relX >= 0.48 && relX <= 1.04) {
          leafIdx = 0;
          dir = 1;
        }
      } else if (currentState === TOTAL_LEAVES) {
        if (relX >= -0.04 && relX <= 0.52) {
          leafIdx = LAST_LEAF;
          dir = -1;
        }
      } else {
        if (relX >= 0.56 && relX <= 1.04 && currentState < TOTAL_LEAVES) {
          leafIdx = currentState;
          dir = 1;
        } else if (relX >= -0.04 && relX <= 0.44 && currentState > 0) {
          leafIdx = currentState - 1;
          dir = -1;
        }
      }

      if (leafIdx < 0) return;

      cancelCascade();
      const lf = leaves[leafIdx];

      // Preserve anchor corner if already peeking this leaf
      const anchorYRatio =
        peekLeafIdx === leafIdx ? lf.anchorYRatio : relY >= 0 ? 1 : 0;

      if (peekLeafIdx !== -1 && peekLeafIdx !== leafIdx) {
        clearPeek();
      }
      peekLeafIdx = -1;

      if (lf.side === 'flat-right' || lf.side === 'flat-left') {
        lf.side = dir === 1 ? 'turning-fwd' : 'turning-bwd';
        lf.anchorYRatio = anchorYRatio;
        lf.u = dir === 1 ? 1 : -1;
        lf.v = anchorYRatio;
        lf.vu = 0;
        lf.vv = 0;
      }

      lf.anim = null;
      lf.isPeeking = false;
      lf.isDragging = true;

      // Remember grab offset from anchor corner so dragging mid-edge feels organic
      const Cy = anchorYRatio * H;
      const Cx = dir === 1 ? W : -W;
      const midEdgeBlend = Math.max(0, 1 - Math.abs(relY) / 0.55); // 1 at middle, 0 near corner

      dragState = {
        pointerId: e.pointerId,
        leafIdx,
        dir,
        anchorYRatio,
        startX: e.clientX,
        startY: e.clientY,
        startBx: bx,
        startBy: by,
        grabOffsetX: Cx - bx,
        grabOffsetY: Cy - by,
        midEdgeBlend,
        movedDist: 0,
      };

      lf.targetU = lf.u;
      lf.targetV = lf.v;

      try {
        bookScene.setPointerCapture(e.pointerId);
      } catch (_) {}

      bookScene.classList.add('is-dragging');
      startLoop();
    });

    bookScene.addEventListener('pointermove', (e) => {
      if (mode !== 'book') return;

      if (dragState && e.pointerId === dragState.pointerId) {
        const lf = leaves[dragState.leafIdx];
        const { bx, by, W, H } = getBookPointer(e.clientX, e.clientY);

        const dxTotal = e.clientX - dragState.startX;
        const dyTotal = e.clientY - dragState.startY;
        dragState.movedDist = Math.max(dragState.movedDist, Math.hypot(dxTotal, dyTotal));
        if (dragState.movedDist > 20) {
          markFirstFlip();
        }

        // Map pointer directly to tip position, gently blending out grabOffset as user pulls across
        const pullFrac = Math.min(1, dragState.movedDist / (W * 0.45));
        const rawPx = bx + dragState.grabOffsetX * (1 - pullFrac * 0.72);
        let rawPy = by + dragState.grabOffsetY * (1 - pullFrac * 0.65);

        // Even horizontal mid-edge drags get a subtle organic diagonal corner lift
        const estProgress = Math.max(0, Math.min(1, (1 - rawPx / W) * 0.5));
        if (dragState.midEdgeBlend > 0.05) {
          const liftSign = dragState.anchorYRatio === 1 ? -1 : 1;
          rawPy += liftSign * 0.14 * H * Math.sin(Math.PI * estProgress) * dragState.midEdgeBlend;
        }

        const Cy = dragState.anchorYRatio * H;
        const clamped = clampTipToSpine(rawPx, rawPy, W, H, Cy);
        lf.targetU = clamped.x / W;
        lf.targetV = clamped.y / H;

        startLoop();
        return;
      }

      // Live Hover Dog-Ear Curl (mouse only, idle, non-interactive target)
      if (e.pointerType !== 'mouse' || cascadeTimers.length > 0) return;
      if (isInteractiveTarget(e.target)) {
        if (peekLeafIdx !== -1) {
          clearPeek();
          startLoop();
        }
        return;
      }

      const { bx, by, W, H } = getBookPointer(e.clientX, e.clientY);
      const CORNER_RADIUS = 148;

      let nextPeek = -1;
      let nextAnchorY = 1;
      let isFwdPeek = true;

      if (currentState < TOTAL_LEAVES) {
        const dBR = Math.hypot(bx - W, by - H);
        const dTR = Math.hypot(bx - W, by - 0);
        const nearRightEdge = bx >= W * 0.86 && bx <= W * 1.03 && by >= -10 && by <= H + 10;
        if (dBR <= CORNER_RADIUS) {
          nextPeek = currentState;
          nextAnchorY = 1;
          isFwdPeek = true;
        } else if (dTR <= CORNER_RADIUS) {
          nextPeek = currentState;
          nextAnchorY = 0;
          isFwdPeek = true;
        } else if (nearRightEdge) {
          nextPeek = currentState;
          nextAnchorY = by >= H * 0.5 ? 1 : 0;
          isFwdPeek = true;
        }
      }

      if (nextPeek === -1 && currentState > 0) {
        const dBL = Math.hypot(bx - -W, by - H);
        const dTL = Math.hypot(bx - -W, by - 0);
        const nearLeftEdge = bx <= -W * 0.86 && bx >= -W * 1.03 && by >= -10 && by <= H + 10;
        if (dBL <= CORNER_RADIUS) {
          nextPeek = currentState - 1;
          nextAnchorY = 1;
          isFwdPeek = false;
        } else if (dTL <= CORNER_RADIUS) {
          nextPeek = currentState - 1;
          nextAnchorY = 0;
          isFwdPeek = false;
        } else if (nearLeftEdge) {
          nextPeek = currentState - 1;
          nextAnchorY = by >= H * 0.5 ? 1 : 0;
          isFwdPeek = false;
        }
      }

      if (nextPeek === -1) {
        if (peekLeafIdx !== -1) {
          clearPeek();
          startLoop();
        }
        return;
      }

      const lf = leaves[nextPeek];
      if (lf.anim || lf.isDragging) return;

      if (peekLeafIdx !== nextPeek) {
        clearPeek();
        peekLeafIdx = nextPeek;
        lf.side = isFwdPeek ? 'turning-fwd' : 'turning-bwd';
        lf.anchorYRatio = nextAnchorY;
        lf.u = isFwdPeek ? 1 : -1;
        lf.v = nextAnchorY;
        lf.vu = 0;
        lf.vv = 0;
      } else if (lf.anchorYRatio !== nextAnchorY && lf.progress < 0.04) {
        lf.anchorYRatio = nextAnchorY;
        lf.v = nextAnchorY;
      }

      lf.isPeeking = true;
      const peekDx = Math.min(72, W * 0.14);
      const peekDy = Math.min(46, H * 0.095);
      const targetPx = isFwdPeek ? W - peekDx : -W + peekDx;
      const targetPy = lf.anchorYRatio === 1 ? H - peekDy : peekDy;
      const clamped = clampTipToSpine(targetPx, targetPy, W, H, lf.anchorYRatio * H);
      lf.targetU = clamped.x / W;
      lf.targetV = clamped.y / H;

      startLoop();
    });

    function finishDrag(e) {
      if (!dragState || (e && e.pointerId !== dragState.pointerId)) return;

      const ds = dragState;
      dragState = null;
      bookScene.classList.remove('is-dragging');

      try {
        if (e) bookScene.releasePointerCapture(e.pointerId);
      } catch (_) {}

      const lf = leaves[ds.leafIdx];
      lf.isDragging = false;

      // Quick click turn (< 6px drag) -> graceful organic diagonal arc turn
      if (ds.movedDist < 6) {
        markFirstFlip();
        if (ds.dir === 1) {
          currentState = ds.leafIdx + 1;
          launchArcTurn(ds.leafIdx, true, ds.anchorYRatio, { isCascade: false });
        } else {
          currentState = ds.leafIdx;
          launchArcTurn(ds.leafIdx, false, ds.anchorYRatio, { isCascade: false });
        }
        PaperAudio.playTurn(0.7, false);
        syncUI();
        startLoop();
        return;
      }

      // Drag / flick momentum decision
      if (ds.dir === 1) {
        const commitForward = lf.progress >= 0.36 || lf.vu < -FLICK_VEL_U;
        if (commitForward) {
          markFirstFlip();
          currentState = ds.leafIdx + 1;
          launchArcTurn(ds.leafIdx, true, ds.anchorYRatio, { isCascade: false });
          PaperAudio.playTurn(Math.min(1, 0.45 + Math.abs(lf.vu) * 0.35), false);
        } else {
          launchArcTurn(ds.leafIdx, false, ds.anchorYRatio, { duration: 0.36, isCascade: false });
        }
      } else {
        const commitBackward = lf.progress <= 0.64 || lf.vu > FLICK_VEL_U;
        if (commitBackward) {
          markFirstFlip();
          currentState = ds.leafIdx;
          launchArcTurn(ds.leafIdx, false, ds.anchorYRatio, { isCascade: false });
          PaperAudio.playTurn(Math.min(1, 0.45 + Math.abs(lf.vu) * 0.35), false);
        } else {
          launchArcTurn(ds.leafIdx, true, ds.anchorYRatio, { duration: 0.36, isCascade: false });
        }
      }

      syncUI();
      startLoop();
    }

    bookScene.addEventListener('pointerup', finishDrag);
    bookScene.addEventListener('pointercancel', finishDrag);
    bookScene.addEventListener('pointerleave', () => {
      if (!dragState && peekLeafIdx !== -1) {
        clearPeek();
        startLoop();
      }
    });
  }

  /* ------------------------------------------------------------------------
     Anchor Interception (TOC links, Nav Brand, Drawer links) & Keyboard
     ------------------------------------------------------------------------ */
  function initGlobalHandlers() {
    document.addEventListener('click', (e) => {
      if (mode !== 'book') return;
      const link = e.target.closest('a[href^="#"]');
      if (!link) return;
      const href = link.getAttribute('href');
      if (!href || href.length < 2) return;
      const id = href.slice(1);
      if (spreadIdToState.has(id)) {
        e.preventDefault();
        PaperAudio.unlock();
        goToSpreadId(id);
      }
    });

    document.addEventListener('keydown', (e) => {
      if (mode !== 'book') return;
      const active = document.activeElement;
      if (
        active &&
        (active.closest('.ba-compare') ||
          active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT')
      ) {
        return;
      }

      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        PaperAudio.unlock();
        next();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        PaperAudio.unlock();
        prev();
      } else if (e.key === 'Home') {
        e.preventDefault();
        PaperAudio.unlock();
        goToState(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        PaperAudio.unlock();
        goToState(TOTAL_LEAVES);
      }
    });

    // Print safety: restore untouched spreads before print, return after print
    let wasBookBeforePrint = false;
    window.addEventListener('beforeprint', () => {
      if (mode === 'book') {
        wasBookBeforePrint = true;
        setMode('scroll', { silentPref: true });
      }
    });
    window.addEventListener('afterprint', () => {
      if (wasBookBeforePrint) {
        wasBookBeforePrint = false;
        if (window.innerWidth >= BREAKPOINT) {
          setMode('book', { silentPref: true });
        }
      }
    });

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (window.innerWidth < BREAKPOINT && mode === 'book') {
          setMode('scroll', { silentPref: true });
        } else if (
          window.innerWidth >= BREAKPOINT &&
          mode === 'scroll' &&
          userPreferredMode !== 'scroll' &&
          !isScrollQueryForced()
        ) {
          setMode('book', { silentPref: true });
        } else if (mode === 'book') {
          measureBook();
          renderBookFrame();
        }
      }, 120);
    });
  }

  /* ------------------------------------------------------------------------
     Mode Switching & Nav Controls
     ------------------------------------------------------------------------ */
  function isScrollQueryForced() {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('view') === 'scroll';
    } catch (_) {
      return false;
    }
  }

  function syncNavControls() {
    const modeBtns = document.querySelectorAll('[data-view-mode]');
    modeBtns.forEach((btn) => {
      const isActive = btn.dataset.viewMode === mode;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });

    const soundBtn = document.getElementById('soundToggleBtn');
    if (soundBtn) {
      const on = PaperAudio.isEnabled();
      soundBtn.classList.toggle('is-muted', !on);
      soundBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      soundBtn.setAttribute('aria-label', on ? COPY.soundOff : COPY.soundOn);
      soundBtn.setAttribute('title', on ? COPY.soundOff : COPY.soundOn);
      soundBtn.style.display = mode === 'book' ? '' : 'none';
    }
  }

  function setMode(nextMode, opts) {
    const targetMode = nextMode === 'book' && window.innerWidth >= BREAKPOINT ? 'book' : 'scroll';
    if (!opts || !opts.silentPref) {
      userPreferredMode = targetMode;
    }

    if (targetMode === mode) {
      syncNavControls();
      return mode;
    }

    mode = targetMode;

    if (mode === 'book') {
      mountPagesIntoBook();
      document.body.classList.add('is-book-mode');
      if (bookStage) bookStage.hidden = false;
      measureBook();
      goToState(currentState, { immediate: true });
      syncUI();
    } else {
      document.body.classList.remove('is-book-mode');
      if (bookStage) bookStage.hidden = true;
      restoreToSpreads();
    }

    syncNavControls();
    return mode;
  }

  function bindNavControls() {
    document.querySelectorAll('[data-view-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setMode(btn.dataset.viewMode);
      });
    });

    const soundBtn = document.getElementById('soundToggleBtn');
    if (soundBtn) {
      soundBtn.addEventListener('click', () => {
        PaperAudio.toggle();
        syncNavControls();
      });
    }
  }

  /* ------------------------------------------------------------------------
     Public API & Initialization
     ------------------------------------------------------------------------ */
  window.PortfolioBook = {
    goToState: (st, opts) => goToState(st, opts),
    goToSpreadId: (id) => goToSpreadId(id),
    getState: () => currentState,
    getMode: () => mode,
    setMode: (m) => setMode(m),
    next,
    prev,
    toggleSound: () => {
      const state = PaperAudio.toggle();
      syncNavControls();
      return state;
    },
    isAnimating,
    getLeafAngles: () =>
      leaves.map((l) => ({
        angle: Number((l.progress * 180).toFixed(2)),
        targetAngle: isLeafCommittedLeft(l) ? 180 : 0,
      })),
    getFoldDebug: () => ({
      state: currentState,
      width: pageW,
      height: pageH,
      activeLeaves: leaves
        .filter((l) => l.side === 'turning-fwd' || l.side === 'turning-bwd')
        .map((l) => ({
          index: l.index,
          side: l.side,
          progress: Number(l.progress.toFixed(4)),
          u: Number(l.u.toFixed(4)),
          v: Number(l.v.toFixed(4)),
          fold: l.lastFold,
        })),
    }),
  };

  function init() {
    bindNavControls();
    initGlobalHandlers();

    const shouldStartBook = window.innerWidth >= BREAKPOINT && !isScrollQueryForced();
    if (shouldStartBook) {
      setMode('book', { silentPref: true });
    } else {
      syncNavControls();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
