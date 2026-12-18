(function () {
  'use strict';

  var root = document.documentElement;
  var reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  var desktopQuery = window.matchMedia('(min-width: 961px)');
  var systemThemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
  var finePointerQuery = window.matchMedia('(hover: hover) and (pointer: fine)');

  var resizeCallbacks = [];
  var revealPendingElements = function () {};

  function onIdle(fn) {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(fn, { timeout: 1200 });
    } else {
      window.setTimeout(fn, 450);
    }
  }

  /* ------------------------------------------------------------
   * Shared Toast & Modal Page Lock Helpers
   * ------------------------------------------------------------ */
  var toastEl = document.getElementById('md-toast');
  var toastTextEl = toastEl && toastEl.querySelector('.md-toast-text');
  var toastTimer = 0;

  function showToast(message) {
    if (!toastEl || !toastTextEl) return;
    clearTimeout(toastTimer);
    toastTextEl.textContent = message;
    toastEl.classList.add('is-visible');
    toastTimer = window.setTimeout(function () {
      toastEl.classList.remove('is-visible');
    }, 2200);
  }

  function lockPage() {
    var prevOverflow = root.style.overflow;
    var prevFocus = document.activeElement;
    root.style.overflow = 'hidden';
    var inerted = Array.prototype.map.call(
      document.querySelectorAll('.wrapper, .theme-toggle, #back-to-top, .skip-link'),
      function (el) {
        var entry = { el: el, inert: el.inert };
        el.inert = true;
        return entry;
      }
    );
    return function unlock() {
      root.style.overflow = prevOverflow;
      inerted.forEach(function (entry) { entry.el.inert = entry.inert; });
      if (prevFocus && prevFocus.isConnected) prevFocus.focus({ preventScroll: true });
    };
  }

  /* ------------------------------------------------------------
   * 1. Unified Scroll, Reading Progress, Back-to-Top & Nav Rail
   *    (Single rAF loop, zero getBoundingClientRect() during scroll)
   * ------------------------------------------------------------ */
  var scheduleMeasure = function () {};
  (function initViewportSync() {
    var progressBar = document.querySelector('.reading-progress-bar');
    var btt = document.getElementById('back-to-top');
    var nav = document.querySelector('.profile-nav');
    var navGroup = nav && nav.querySelector('.nav-group');
    var indicator = nav && nav.querySelector('.nav-indicator');
    var mainSection = document.querySelector('section');

    var sectionItems = nav
      ? Array.prototype.slice.call(nav.querySelectorAll('a[href^="#"]'))
          .map(function (link) {
            var id = link.getAttribute('href').slice(1);
            return { id: id, link: link, target: document.getElementById(id), top: 0, bottom: 0, navY: 0, navSy: 1 };
          })
          .filter(function (item) { return item.target; })
      : [];

    var viewH = window.innerHeight;
    var docH = document.documentElement.scrollHeight;
    var maxScroll = Math.max(0, docH - viewH);
    var lastBttHidden = null;
    var lastActiveLink = null;
    var lastGroupActive = null;
    var bottomIntentId = window.location.hash ? window.location.hash.slice(1) : '';
    var sawBottom = false;
    var scrollPending = false;
    var measurePending = false;

    function measure() {
      measurePending = false;
      var scrollY = window.scrollY;
      viewH = window.innerHeight;
      docH = document.documentElement.scrollHeight;
      maxScroll = Math.max(0, docH - viewH);

      var navTop = (nav && desktopQuery.matches) ? nav.getBoundingClientRect().top : 0;
      sectionItems.forEach(function (item) {
        var r = item.target.getBoundingClientRect();
        item.top = r.top + scrollY;
        item.bottom = r.bottom + scrollY;
        if (indicator && desktopQuery.matches) {
          var lr = item.link.getBoundingClientRect();
          item.navY = lr.top - navTop + 5;
          item.navSy = Math.max(12, lr.height - 10) / 24;
        }
      });

      syncScroll(true);
    }

    function syncScroll(forceIndicator) {
      scrollPending = false;
      var scrollY = window.scrollY;

      /* Progress bar + circular Back-to-Top ring */
      var ratio = maxScroll > 0 ? Math.min(1, Math.max(0, scrollY / maxScroll)) : 0;
      var progressVal = ratio.toFixed(4);
      if (progressBar) progressBar.style.transform = 'scaleX(' + progressVal + ')';
      if (btt) {
        btt.style.setProperty('--scroll-progress', progressVal);
        var bttHidden = scrollY < 240;
        if (bttHidden !== lastBttHidden) {
          lastBttHidden = bttHidden;
          btt.classList.toggle('hidden', bttHidden);
          btt.tabIndex = bttHidden ? -1 : 0;
          document.body.classList.toggle('fab-collapsed', bttHidden);
        }
      }

      /* Active nav section + synchronous hairline indicator */
      if (!sectionItems.length) return;
      var marker = scrollY + Math.min(240, viewH * 0.3);
      var active = sectionItems[0];
      for (var i = 0; i < sectionItems.length; i++) {
        if (sectionItems[i].top <= marker) active = sectionItems[i];
      }

      var atBottom = scrollY + viewH >= docH - 4;
      if (atBottom) {
        sawBottom = true;
        var preferredId = bottomIntentId || window.location.hash.slice(1);
        var preferred = null;
        if (preferredId) {
          for (var j = 0; j < sectionItems.length; j++) {
            if (sectionItems[j].id === preferredId) { preferred = sectionItems[j]; break; }
          }
        }
        if (preferred && (preferred.bottom - scrollY) > 0 && (preferred.top - scrollY) < viewH) {
          active = preferred;
        } else {
          active = sectionItems[sectionItems.length - 1];
        }
      } else if (sawBottom) {
        sawBottom = false;
        bottomIntentId = '';
      }

      if (active.link !== lastActiveLink) {
        if (lastActiveLink) lastActiveLink.removeAttribute('aria-current');
        active.link.setAttribute('aria-current', 'location');
        lastActiveLink = active.link;

        if (navGroup) {
          var groupActive = active.link.closest('.nav-group') === navGroup;
          if (groupActive !== lastGroupActive) {
            lastGroupActive = groupActive;
            navGroup.classList.toggle('is-active', groupActive);
          }
        }
        forceIndicator = true;
      }

      if (indicator && forceIndicator) {
        if (!desktopQuery.matches) {
          indicator.style.opacity = '0';
        } else {
          indicator.style.setProperty('--nav-y', active.navY.toFixed(1) + 'px');
          indicator.style.setProperty('--nav-sy', active.navSy.toFixed(4));
          indicator.style.opacity = '1';
        }
      }
    }

    function scheduleScroll() {
      if (scrollPending) return;
      scrollPending = true;
      window.requestAnimationFrame(function () { syncScroll(false); });
    }

    scheduleMeasure = function () {
      if (measurePending) return;
      measurePending = true;
      window.requestAnimationFrame(measure);
    };

    if (btt) {
      btt.addEventListener('click', function () {
        window.scrollTo({ top: 0, behavior: reducedMotionQuery.matches ? 'auto' : 'smooth' });
      });
    }

    if (nav) {
      nav.addEventListener('click', function (e) {
        if (!(e.target instanceof Element)) return;
        var link = e.target.closest('a[href^="#"]');
        if (!link) return;
        var id = link.getAttribute('href').slice(1);
        bottomIntentId = id;
        sawBottom = false;
        revealPendingElements();

        var target = document.getElementById(id);
        if (target && !reducedMotionQuery.matches) {
          var heading = target.matches('h2, h3') ? target : target.querySelector('.pub-group-title, h2, h3');
          if (heading) {
            heading.classList.remove('anchor-highlight');
            void heading.offsetWidth;
            heading.classList.add('anchor-highlight');
            heading.addEventListener('animationend', function () {
              heading.classList.remove('anchor-highlight');
            }, { once: true });
          }
        }
      });
    }

    window.addEventListener('scroll', scheduleScroll, { passive: true });
    window.addEventListener('resize', function () {
      scheduleMeasure();
      resizeCallbacks.forEach(function (cb) { cb(); });
    }, { passive: true });
    window.addEventListener('hashchange', function () {
      bottomIntentId = window.location.hash ? window.location.hash.slice(1) : '';
      sawBottom = false;
      scheduleScroll();
    });
    window.addEventListener('load', scheduleMeasure, { once: true });

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(scheduleMeasure);
    }
    if (mainSection && typeof ResizeObserver === 'function') {
      new ResizeObserver(scheduleMeasure).observe(mainSection);
    }

    measure();
  }());

  /* ------------------------------------------------------------
   * 2. Theme Toggle (Desktop Circular VT / Mobile Smooth Cross-Fade)
   * ------------------------------------------------------------ */
  (function initThemeToggle() {
    var button = document.getElementById('theme-toggle');
    if (!button) return;

    var themeColorMeta = document.getElementById('theme-color-meta');
    var srLabel = button.querySelector('.sr-only');
    var fadeTimer = 0;

    function isDark() {
      var theme = root.dataset.theme;
      return theme ? theme === 'dark' : systemThemeQuery.matches;
    }

    function syncUI() {
      var dark = isDark();
      root.style.colorScheme = dark ? 'dark' : 'light';
      button.setAttribute('aria-pressed', String(dark));
      button.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
      if (srLabel) srLabel.textContent = dark ? 'Light mode' : 'Dark mode';
      if (themeColorMeta) themeColorMeta.setAttribute('content', dark ? '#141413' : '#faf9f5');
    }

    function applyTheme(next) {
      root.dataset.theme = next;
      try { localStorage.setItem('theme', next); } catch (e) { /* Ignore storage errors. */ }
      syncUI();
    }

    syncUI();
    systemThemeQuery.addEventListener('change', syncUI);

    button.addEventListener('click', function () {
      var next = isDark() ? 'light' : 'dark';
      var useViewTransition = desktopQuery.matches
        && finePointerQuery.matches
        && !reducedMotionQuery.matches
        && typeof document.startViewTransition === 'function';

      if (useViewTransition) {
        var rect = button.getBoundingClientRect();
        var x = rect.left + rect.width / 2;
        var y = rect.top + rect.height / 2;
        var radius = Math.hypot(
          Math.max(x, window.innerWidth - x),
          Math.max(y, window.innerHeight - y)
        );

        var transition = document.startViewTransition(function () { applyTheme(next); });
        transition.ready.then(function () {
          root.animate(
            {
              clipPath: [
                'circle(0px at ' + x + 'px ' + y + 'px)',
                'circle(' + radius + 'px at ' + x + 'px ' + y + 'px)'
              ]
            },
            { duration: 420, easing: 'cubic-bezier(.22, 1, .36, 1)', pseudoElement: '::view-transition-new(root)' }
          );
        }).catch(function () { /* Ignore interrupted transitions. */ });
        return;
      }

      clearTimeout(fadeTimer);
      if (!reducedMotionQuery.matches) root.classList.add('theme-fade');
      applyTheme(next);
      if (!reducedMotionQuery.matches) {
        fadeTimer = window.setTimeout(function () { root.classList.remove('theme-fade'); }, 250);
      }
    });
  }());

  /* ------------------------------------------------------------
   * 3. One-Click Email Copy + Envelope -> Check Morph
   * ------------------------------------------------------------ */
  (function initEmailCopy() {
    var link = document.querySelector('.email-link[data-email]');
    if (!link) return;
    var resetTimer = 0;

    function markCopied(email) {
      clearTimeout(resetTimer);
      link.classList.add('is-copied');
      showToast('Copied ' + email);
      resetTimer = window.setTimeout(function () { link.classList.remove('is-copied'); }, 1800);
    }

    function fallbackCopy(text) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      return ok;
    }

    link.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var email = link.getAttribute('data-email');
      if (!email) return;
      e.preventDefault();

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(email)
          .then(function () { markCopied(email); })
          .catch(function () {
            if (fallbackCopy(email)) markCopied(email);
            else window.location.href = 'mailto:' + email;
          });
      } else if (fallbackCopy(email)) {
        markCopied(email);
      } else {
        window.location.href = 'mailto:' + email;
      }
    });
  }());

  /* ------------------------------------------------------------
   * 4. WeChat Modal (Interruptible Shared-Element WAAPI Motion)
   * ------------------------------------------------------------ */
  (function initWeChatModal() {
    var trigger = document.querySelector('.wechat-link');
    var modal = document.getElementById('wechat-modal');
    if (!trigger || !modal) return;

    var closeBtn = modal.querySelector('.md-modal-close');
    var card = modal.querySelector('.md-modal-card');
    var scrim = modal.querySelector('.md-modal-scrim');
    var animation = null;
    var unlockPage = null;
    var state = 'closed';
    var dx = 0, dy = 0, sx = 0.1, sy = 0.1;

    function geometry() {
      var icon = trigger.getBoundingClientRect();
      var bounds = card.getBoundingClientRect();
      dx = icon.left + icon.width / 2 - (bounds.left + bounds.width / 2);
      dy = icon.top + icon.height / 2 - (bounds.top + bounds.height / 2);
      sx = icon.width / bounds.width;
      sy = icon.height / bounds.height;
    }

    function shape(x, y, w, h) {
      return 'translate(' + x + 'px,' + y + 'px) scale(' + w + ',' + h + ')';
    }

    function play(frames, duration, easing, done) {
      if (animation) animation.cancel();
      animation = null;
      if (reducedMotionQuery.matches || !card.animate) { done(); return; }
      animation = card.animate(frames, { duration: duration, easing: easing, fill: 'both' });
      var current = animation;
      current.onfinish = function () {
        if (animation !== current) return;
        done();
        current.cancel();
        animation = null;
      };
    }

    function finishClose() {
      modal.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      modal.classList.remove('md-open', 'md-closing', 'md-anchor-left');
      modal.style.removeProperty('--md-modal-left');
      modal.style.removeProperty('--md-modal-top');
      scrim.style.removeProperty('transition-duration');
      state = 'closed';
      if (unlockPage) { unlockPage(); unlockPage = null; }
    }

    function open() {
      if (state !== 'closed') return;
      trigger.setAttribute('aria-expanded', 'true');
      modal.hidden = false;
      unlockPage = lockPage();

      if (desktopQuery.matches) {
        var iconBounds = trigger.getBoundingClientRect();
        var cardBounds = card.getBoundingClientRect();
        var left = Math.min(Math.max(24, iconBounds.right + 16), window.innerWidth - cardBounds.width - 24);
        var top = Math.min(Math.max(24, iconBounds.top + (iconBounds.height - cardBounds.height) / 2), window.innerHeight - cardBounds.height - 24);
        modal.style.setProperty('--md-modal-left', left + 'px');
        modal.style.setProperty('--md-modal-top', top + 'px');
        modal.classList.add('md-anchor-left');
      }

      modal.classList.add('md-open');
      geometry();
      state = 'opening';
      closeBtn.focus({ preventScroll: true });
      play([
        { transform: shape(dx, dy, sx, sy), opacity: 0, borderRadius: '50%' },
        { transform: shape(0, 0, 1, 1), opacity: 1, borderRadius: '22px' }
      ], 440, 'cubic-bezier(.16, 1, .3, 1)', function () { state = 'open'; });
    }

    function close() {
      if (state === 'closed' || state === 'closing') return;
      if (state === 'opening' && animation) {
        var current = animation;
        var elapsed = Number(current.currentTime) || 0;
        if (elapsed <= 1) { current.cancel(); animation = null; finishClose(); return; }
        scrim.style.setProperty('transition-duration', Math.max(80, Math.round(elapsed)) + 'ms');
        state = 'closing';
        modal.classList.remove('md-open');
        modal.classList.add('md-closing');
        current.onfinish = function () {
          if (animation !== current) return;
          finishClose();
          current.cancel();
          animation = null;
        };
        try { current.reverse(); return; } catch (e) { current.cancel(); animation = null; }
      }

      var style = getComputedStyle(card);
      var start = { transform: style.transform, opacity: style.opacity, borderRadius: style.borderRadius };
      if (state === 'open') geometry();
      state = 'closing';
      scrim.style.setProperty('transition-duration', '260ms');
      modal.classList.remove('md-open');
      modal.classList.add('md-closing');
      play([start, { transform: shape(dx, dy, sx, sy), opacity: 0, borderRadius: '50%' }],
        260, 'cubic-bezier(.3, 0, .2, 1)', finishClose);
    }

    trigger.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      open();
    });
    modal.addEventListener('pointerdown', function (e) { if (e.target === scrim) close(); });
    modal.addEventListener('click', function (e) {
      if (e.target instanceof Element && e.target.closest('[data-md-modal-close]')) close();
    });
    document.addEventListener('keydown', function (e) {
      if (state === 'closed') return;
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      if (e.key === 'Tab') { e.preventDefault(); closeBtn.focus({ preventScroll: true }); }
    });
  }());

  /* ------------------------------------------------------------
   * 5. Publication Figure Lightbox
   * ------------------------------------------------------------ */
  (function initFigureLightbox() {
    var teasers = document.querySelectorAll('.publications .pub-row img.teaser');
    var modal = document.getElementById('figure-modal');
    if (!modal || !teasers.length) return;

    var imgEl = modal.querySelector('.md-lightbox-img');
    var captionEl = modal.querySelector('.md-lightbox-caption');
    var closeBtn = modal.querySelector('.md-modal-close');
    var scrim = modal.querySelector('.md-modal-scrim');
    var isOpen = false;
    var isClosing = false;
    var flipAnim = null;
    var closeTimer = 0;
    var triggerRef = null;
    var unlockPage = null;

    function computeFlip(fromRect, toRect) {
      if (!fromRect.width || !toRect.width || !fromRect.height || !toRect.height) return null;
      var dx = (fromRect.left + fromRect.width / 2) - (toRect.left + toRect.width / 2);
      var dy = (fromRect.top + fromRect.height / 2) - (toRect.top + toRect.height / 2);
      return 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) scale('
        + (fromRect.width / toRect.width).toFixed(4) + ','
        + (fromRect.height / toRect.height).toFixed(4) + ')';
    }

    function openFigure(triggerImg) {
      if (isOpen) return;
      clearTimeout(closeTimer);
      if (flipAnim) { flipAnim.cancel(); flipAnim = null; }

      triggerRef = triggerImg;
      var fromRect = triggerImg.getBoundingClientRect();
      var row = triggerImg.closest('.pub-row');
      var titleEl = row && row.querySelector('.title');
      var caption = titleEl ? titleEl.textContent.trim().replace(/\s+/g, ' ') : (triggerImg.alt || '');

      imgEl.src = triggerImg.currentSrc || triggerImg.src;
      imgEl.alt = triggerImg.alt || caption;
      captionEl.textContent = caption;
      modal.hidden = false;
      unlockPage = lockPage();
      isOpen = true;
      isClosing = false;

      var runFlip = function () {
        var inverted = computeFlip(fromRect, imgEl.getBoundingClientRect());
        modal.classList.add('md-open');
        closeBtn.focus({ preventScroll: true });
        if (!reducedMotionQuery.matches && inverted && imgEl.animate) {
          flipAnim = imgEl.animate(
            [{ transform: inverted, opacity: 0.7 }, { transform: 'translate(0,0) scale(1,1)', opacity: 1 }],
            { duration: 420, easing: 'cubic-bezier(.16, 1, .3, 1)' }
          );
          flipAnim.onfinish = function () { flipAnim = null; };
        }
      };

      if (imgEl.complete && imgEl.naturalWidth > 0) window.requestAnimationFrame(runFlip);
      else {
        imgEl.addEventListener('load', runFlip, { once: true });
        imgEl.addEventListener('error', runFlip, { once: true });
      }
    }

    function finishClose() {
      modal.hidden = true;
      modal.classList.remove('md-open');
      isOpen = false;
      isClosing = false;
      if (unlockPage) { unlockPage(); unlockPage = null; }
    }

    function closeFigure() {
      if (!isOpen || isClosing) return;
      isClosing = true;
      if (flipAnim) { flipAnim.cancel(); flipAnim = null; }

      var fromRect = triggerRef && triggerRef.isConnected ? triggerRef.getBoundingClientRect() : null;
      var inverted = fromRect ? computeFlip(fromRect, imgEl.getBoundingClientRect()) : null;
      modal.classList.remove('md-open');

      if (!reducedMotionQuery.matches && inverted && imgEl.animate) {
        flipAnim = imgEl.animate(
          [{ transform: 'translate(0,0) scale(1,1)', opacity: 1 }, { transform: inverted, opacity: 0 }],
          { duration: 260, easing: 'cubic-bezier(.3, 0, .2, 1)', fill: 'forwards' }
        );
        flipAnim.onfinish = function () {
          if (flipAnim) { flipAnim.cancel(); flipAnim = null; }
          finishClose();
        };
      } else if (reducedMotionQuery.matches) {
        finishClose();
      } else {
        closeTimer = window.setTimeout(finishClose, 220);
      }
    }

    Array.prototype.forEach.call(teasers, function (img) {
      img.setAttribute('tabindex', '0');
      img.setAttribute('role', 'button');
      img.setAttribute('aria-label', 'Enlarge figure: ' + (img.alt || 'publication diagram'));
      img.addEventListener('click', function () { openFigure(img); });
      img.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openFigure(img); }
      });
    });

    modal.addEventListener('pointerdown', function (e) { if (e.target === scrim) closeFigure(); });
    modal.addEventListener('click', function (e) {
      if (e.target instanceof Element && e.target.closest('[data-md-modal-close]')) closeFigure();
    });
    document.addEventListener('keydown', function (e) {
      if (!isOpen) return;
      if (e.key === 'Escape') { e.preventDefault(); closeFigure(); }
      if (e.key === 'Tab') { e.preventDefault(); closeBtn.focus({ preventScroll: true }); }
    });
  }());

  /* ------------------------------------------------------------
   * 6. News Edge Fades + Smooth Expand / Collapse
   * ------------------------------------------------------------ */
  (function initNewsControl() {
    var newsScroll = document.querySelector('.news-scroll');
    var newsFrame = newsScroll && newsScroll.closest('.news-frame');
    if (!newsScroll || !newsFrame) return;

    var toggle = document.getElementById('news-toggle');
    var toggleLabel = toggle && toggle.querySelector('.news-toggle-label');
    var items = newsScroll.querySelectorAll('li');
    var isExpanded = false;
    var transitionTimer = 0;
    var previewCount = 5;
    var previewHeight = -1;
    var sizePending = false;

    // Fit complete entries even when the text reflows after fonts load.
    // Batched in rAF and guarded against unchanged values to avoid ResizeObserver loops.
    function sizePreview() {
      sizePending = false;
      previewCount = window.matchMedia('(max-width: 640px)').matches ? 3 : 5;
      var last = items[Math.min(previewCount, items.length) - 1];
      if (last) {
        var h = last.offsetTop + last.offsetHeight;
        if (h !== previewHeight) {
          previewHeight = h;
          newsScroll.style.setProperty('--news-preview-height', h + 'px');
        }
      }
      syncNewsFades();
    }

    function scheduleSizePreview() {
      if (sizePending) return;
      sizePending = true;
      window.requestAnimationFrame(sizePreview);
    }

    /* Newly revealed entries drift in with a short stagger when expanding */
    function staggerHiddenItems() {
      for (var i = previewCount; i < items.length; i++) {
        var item = items[i];
        item.style.animationDelay = Math.min((i - previewCount) * 22, 300) + 'ms';
        item.classList.add('news-enter');
      }
    }

    function clearStagger() {
      for (var i = 0; i < items.length; i++) {
        items[i].classList.remove('news-enter');
        items[i].style.removeProperty('animation-delay');
      }
    }

    function syncNewsFades() {
      if (isExpanded) { newsFrame.classList.add('at-top', 'at-bottom'); return; }
      newsFrame.classList.toggle('at-top', newsScroll.scrollTop < 4);
      newsFrame.classList.toggle(
        'at-bottom',
        newsScroll.scrollTop + newsScroll.clientHeight >= newsScroll.scrollHeight - 4
      );
    }

    function updateLabel() {
      if (!toggle || !toggleLabel) return;
      toggle.setAttribute('aria-expanded', String(isExpanded));
      toggleLabel.textContent = isExpanded ? 'Show less' : 'Show all (' + items.length + ')';
    }

    if (toggle) {
      updateLabel();
      toggle.addEventListener('click', function () {
        clearTimeout(transitionTimer);
        isExpanded = !isExpanded;
        updateLabel();

        if (reducedMotionQuery.matches) {
          newsFrame.classList.remove('is-toggling');
          newsFrame.classList.toggle('is-expanded', isExpanded);
          newsScroll.style.maxHeight = isExpanded ? 'none' : '';
          if (!isExpanded) newsScroll.scrollTop = 0;
          syncNewsFades();
          scheduleMeasure();
          return;
        }

        newsScroll.style.maxHeight = newsScroll.clientHeight + 'px';
        newsFrame.classList.toggle('is-expanded', isExpanded);
        newsFrame.classList.add('is-toggling');
        if (isExpanded) staggerHiddenItems(); else clearStagger();
        void newsScroll.offsetHeight;
        newsScroll.style.maxHeight = isExpanded ? newsScroll.scrollHeight + 'px' : '';
        if (!isExpanded) newsScroll.scrollTo({ top: 0, behavior: 'smooth' });
        transitionTimer = window.setTimeout(function () {
          newsFrame.classList.remove('is-toggling');
          if (isExpanded) newsScroll.style.maxHeight = 'none';
          clearStagger();
          syncNewsFades();
          scheduleMeasure();
        }, 760);
      });
    }

    newsScroll.addEventListener('scroll', syncNewsFades, { passive: true });
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(scheduleSizePreview).observe(newsScroll.querySelector('ul'));
    } else {
      resizeCallbacks.push(scheduleSizePreview);
    }
    sizePreview();
  }());

  /* ------------------------------------------------------------
   * 7. Event-Delegated Mercury Sliding Hover Glide (Fine Pointer)
   * ------------------------------------------------------------ */
  (function initHoverGlide() {
    if (!finePointerQuery.matches || reducedMotionQuery.matches) return;

    var lists = document.querySelectorAll(
      '.news-scroll ul, .publications ol.bibliography, .publications .pub-mini-list, .editorial-list'
    );

    Array.prototype.forEach.call(lists, function (list) {
      if (!list.querySelector(':scope > li')) return;
      var pill = document.createElement('span');
      pill.className = 'glide-pill';
      pill.setAttribute('aria-hidden', 'true');
      list.insertBefore(pill, list.firstChild);
      list.classList.add('has-glide');

      var activeItem = null;
      var entered = false;

      function moveTo(item, instant) {
        activeItem = item;
        var y = item.offsetTop;
        var h = item.offsetHeight;
        if (instant) {
          pill.style.transition = 'opacity 180ms cubic-bezier(.2, 0, 0, 1)';
          pill.style.height = h + 'px';
          pill.style.transform = 'translate3d(0, ' + y + 'px, 0)';
          void pill.offsetTop;
          pill.style.transition = '';
        } else {
          pill.style.height = h + 'px';
          pill.style.transform = 'translate3d(0, ' + y + 'px, 0)';
        }
        pill.style.opacity = '1';
      }

      list.addEventListener('pointerover', function (e) {
        if ((e.pointerType && e.pointerType !== 'mouse') || !(e.target instanceof Element)) return;
        var item = e.target.closest('li');
        if (!item || item.parentElement !== list || item === activeItem) return;
        var first = !entered;
        entered = true;
        moveTo(item, first);
      });

      list.addEventListener('pointerleave', function () {
        activeItem = null;
        entered = false;
        pill.style.opacity = '0';
      });

      resizeCallbacks.push(function () { if (activeItem) moveTo(activeItem, true); });
    });
  }());

  /* ------------------------------------------------------------
   * 8. Cached-Rect rAF Magnetic Micro-Pull (Fine Pointer)
   * ------------------------------------------------------------ */
  (function initMagneticControls() {
    if (!finePointerQuery.matches || reducedMotionQuery.matches) return;

    var targets = document.querySelectorAll('.social-icons a, .theme-toggle, #back-to-top');
    var MAX = 2.8;
    var STRENGTH = 0.2;

    Array.prototype.forEach.call(targets, function (el) {
      var rect = null;
      var raf = 0;
      var nextX = 0;
      var nextY = 0;

      function flush() {
        raf = 0;
        el.style.setProperty('--mag-x', nextX.toFixed(2) + 'px');
        el.style.setProperty('--mag-y', nextY.toFixed(2) + 'px');
      }

      el.addEventListener('pointerenter', function (e) {
        if (e.pointerType && e.pointerType !== 'mouse') return;
        rect = el.getBoundingClientRect();
      });

      el.addEventListener('pointermove', function (e) {
        if (e.pointerType && e.pointerType !== 'mouse') return;
        if (!rect || !rect.width || !rect.height) rect = el.getBoundingClientRect();
        nextX = Math.max(-MAX, Math.min(MAX, (e.clientX - (rect.left + rect.width / 2)) * STRENGTH));
        nextY = Math.max(-MAX, Math.min(MAX, (e.clientY - (rect.top + rect.height / 2)) * STRENGTH));
        el.classList.add('is-magnet');
        if (!raf) raf = window.requestAnimationFrame(flush);
      });

      function reset() {
        rect = null;
        if (raf) { window.cancelAnimationFrame(raf); raf = 0; }
        el.classList.remove('is-magnet');
        el.style.removeProperty('--mag-x');
        el.style.removeProperty('--mag-y');
      }

      el.addEventListener('pointerleave', reset);
      el.addEventListener('pointercancel', reset);
    });
  }());

  /* ------------------------------------------------------------
   * 9. Batched Below-the-Fold Scroll Reveal (Zero Layout Thrash)
   * ------------------------------------------------------------ */
  (function initScrollReveal() {
    if (reducedMotionQuery.matches || !('IntersectionObserver' in window)) return;

    var candidates = document.querySelectorAll(
      '.publications .pub-row, .publications .pub-mini-list, #experience, .exp-list > li, #services, .service-list > li'
    );
    var thresholdY = window.innerHeight * 0.96;

    /* Pass 1: Read all rects before any DOM writes */
    var pending = [];
    Array.prototype.forEach.call(candidates, function (el) {
      if (el.getBoundingClientRect().top > thresholdY) pending.push(el);
    });
    if (!pending.length) return;

    /* Pass 2: Apply pending class in one batch */
    pending.forEach(function (el) { el.classList.add('reveal-pending'); });

    function finishReveal(el, delayMs) {
      if (!el.classList.contains('reveal-pending')) return;
      el.style.setProperty('--reveal-delay', delayMs + 'ms');
      el.classList.add('is-revealed');
      window.setTimeout(function () {
        el.classList.remove('reveal-pending', 'is-revealed');
        el.style.removeProperty('--reveal-delay');
      }, 640 + delayMs);
    }

    var io = new IntersectionObserver(function (entries) {
      var batchIdx = 0;
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        io.unobserve(entry.target);
        finishReveal(entry.target, Math.min(batchIdx, 3) * 45);
        batchIdx += 1;
      });
    }, { rootMargin: '0px 0px -24px 0px', threshold: 0.02 });

    pending.forEach(function (el) { io.observe(el); });

    revealPendingElements = function () {
      pending.forEach(function (el) { io.unobserve(el); finishReveal(el, 0); });
    };
  }());

  /* ------------------------------------------------------------
   * 10. GitHub Stars (Instant Session Cache + Idle Network Refresh)
   * ------------------------------------------------------------ */
  (function initGitHubStars() {
    var CACHE_KEY = 'gh_stars_v1';
    var CACHE_TTL = 15 * 60 * 1000;
    var nodes = document.querySelectorAll('.star-count[data-repo]');
    if (!nodes.length) return;

    var repoGroups = new Map();
    Array.prototype.forEach.call(nodes, function (el) {
      var repo = el.getAttribute('data-repo');
      if (!repo) return;
      if (!repoGroups.has(repo)) repoGroups.set(repo, []);
      repoGroups.get(repo).push(el);
    });

    function applyCount(repo, count) {
      var targets = repoGroups.get(repo);
      if (!targets) return;
      var formatted = Number(count || 0).toLocaleString('en-US');
      targets.forEach(function (el) { el.textContent = formatted; });
    }

    var cache = {};
    try { cache = JSON.parse(sessionStorage.getItem(CACHE_KEY) || '{}') || {}; } catch (e) { cache = {}; }

    var now = Date.now();
    var staleRepos = [];
    repoGroups.forEach(function (_, repo) {
      var entry = cache[repo];
      if (entry && typeof entry.count === 'number' && (now - entry.ts) < CACHE_TTL) {
        applyCount(repo, entry.count);
      } else {
        staleRepos.push(repo);
      }
    });

    if (!staleRepos.length) return;
    onIdle(function () {
      staleRepos.forEach(function (repo) {
        fetch('https://api.github.com/repos/' + repo)
          .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error(String(r.status))); })
          .then(function (d) {
            var count = d.stargazers_count || 0;
            applyCount(repo, count);
            cache[repo] = { count: count, ts: Date.now() };
            try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch (e) { /* Ignore quota. */ }
          })
          .catch(function () { /* Keep embedded fallback count. */ });
      });
    });
  }());

  /* ------------------------------------------------------------
   * 11. Deferred Third-Party Widgets (ClustrMaps & Baidu Analytics)
   * ------------------------------------------------------------ */
  (function initThirdParty() {
    /* ClustrMaps: load only when scrolled near footer */
    var mapBox = document.querySelector('.visitor-map[data-clustrmaps]');
    if (mapBox) {
      var mapLoaded = false;
      var loadMap = function () {
        if (mapLoaded) return;
        mapLoaded = true;
        var s = document.createElement('script');
        s.id = 'clustrmaps';
        s.async = true;
        s.src = mapBox.getAttribute('data-clustrmaps');
        mapBox.appendChild(s);
      };
      if ('IntersectionObserver' in window) {
        var io = new IntersectionObserver(function (entries) {
          if (entries.some(function (e) { return e.isIntersecting; })) {
            io.disconnect();
            loadMap();
          }
        }, { rootMargin: '200px' });
        io.observe(mapBox);
      } else {
        window.addEventListener('load', loadMap, { once: true });
      }
    }

    /* Baidu Tongji: defer until after page load & idle so first paint is never blocked */
    window.addEventListener('load', function () {
      onIdle(function () {
        window._hmt = window._hmt || [];
        var hm = document.createElement('script');
        hm.async = true;
        hm.src = 'https://hm.baidu.com/hm.js?8bb4117336e563b369026cb2d7fc4018';
        document.head.appendChild(hm);
      });
    }, { once: true });
  }());
}());
