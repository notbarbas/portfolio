/* ==========================================================================
   JOAQUÍN NALIVAIKO — PORTFOLIO INTERACTIONS
   1. Interactive Before/After drag-reveal sliders (pointer + keyboard)
   2. Live spread indicator (001 / 033) via IntersectionObserver
   3. Contents drawer toggle & smooth jump navigation
   ========================================================================== */

(function () {
  'use strict';

  /* 1. Interactive Before / After Sliders */
  function initBeforeAfterSliders() {
    const sliders = document.querySelectorAll('.ba-compare');
    sliders.forEach((el) => {
      const initial = Number(el.dataset.initial || 50);
      setPos(el, initial);

      let dragging = false;

      function setPos(container, pct) {
        const clamped = Math.max(4, Math.min(96, pct));
        container.style.setProperty('--pos', clamped.toFixed(2) + '%');
        container.setAttribute('aria-valuenow', String(Math.round(clamped)));
      }

      function updateFromClientX(clientX) {
        const rect = el.getBoundingClientRect();
        if (!rect.width) return;
        const pct = ((clientX - rect.left) / rect.width) * 100;
        setPos(el, pct);
      }

      el.addEventListener('pointerdown', (e) => {
        dragging = true;
        el.setPointerCapture(e.pointerId);
        updateFromClientX(e.clientX);
      });

      el.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        updateFromClientX(e.clientX);
      });

      el.addEventListener('pointerup', (e) => {
        if (!dragging) return;
        dragging = false;
        try {
          el.releasePointerCapture(e.pointerId);
        } catch (_) {}
      });

      el.addEventListener('pointercancel', () => {
        dragging = false;
      });

      el.addEventListener('keydown', (e) => {
        const current = parseFloat(el.style.getPropertyValue('--pos')) || 50;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          setPos(el, current - 5);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          setPos(el, current + 5);
        }
      });
    });
  }

  /* 2. Contents Drawer */
  function initDrawer() {
    const openBtn = document.getElementById('tocOpenBtn');
    const closeBtn = document.getElementById('tocCloseBtn');
    const drawer = document.getElementById('tocDrawer');
    const backdrop = document.getElementById('tocBackdrop');

    if (!openBtn || !drawer || !backdrop) return;

    function openDrawer() {
      drawer.classList.add('is-open');
      backdrop.classList.add('is-open');
      drawer.setAttribute('aria-hidden', 'false');
      openBtn.setAttribute('aria-expanded', 'true');
    }

    function closeDrawer() {
      drawer.classList.remove('is-open');
      backdrop.classList.remove('is-open');
      drawer.setAttribute('aria-hidden', 'true');
      openBtn.setAttribute('aria-expanded', 'false');
    }

    openBtn.addEventListener('click', openDrawer);
    if (closeBtn) closeBtn.addEventListener('click', closeDrawer);
    backdrop.addEventListener('click', closeDrawer);

    drawer.querySelectorAll('a[href^="#"]').forEach((link) => {
      link.addEventListener('click', (e) => {
        closeDrawer();
        if (window.PortfolioBook && window.PortfolioBook.getMode() === 'book') {
          const href = link.getAttribute('href');
          if (href && href.length > 1) {
            e.preventDefault();
            window.PortfolioBook.goToSpreadId(href.slice(1));
          }
        }
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && drawer.classList.contains('is-open')) {
        closeDrawer();
      }
    });
  }

  /* 3. Live Spread Indicator */
  function initSpreadIndicator() {
    const indicator = document.getElementById('spreadIndicator');
    const spreads = Array.from(document.querySelectorAll('.spread[data-pages]'));
    if (!indicator || !spreads.length) return;
    const totalPagesStr = String(spreads.length * 2 - 1).padStart(3, '0');

    const ratios = new Map();

    const observer = new IntersectionObserver(
      (entries) => {
        if (window.PortfolioBook && window.PortfolioBook.getMode() === 'book') {
          return;
        }
        entries.forEach((entry) => {
          ratios.set(entry.target, entry.intersectionRatio);
        });
        let bestSpread = null;
        let bestRatio = -1;
        for (const [sp, ratio] of ratios.entries()) {
          if (ratio > bestRatio) {
            bestRatio = ratio;
            bestSpread = sp;
          }
        }
        if (bestSpread && bestRatio > 0) {
          indicator.textContent = bestSpread.dataset.pages + ' / ' + totalPagesStr;
        }
      },
      { threshold: [0, 0.2, 0.4, 0.6, 0.8, 1.0] }
    );

    spreads.forEach((sp) => observer.observe(sp));
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      initBeforeAfterSliders();
      initDrawer();
      initSpreadIndicator();
    });
  } else {
    initBeforeAfterSliders();
    initDrawer();
    initSpreadIndicator();
  }
})();
