(function () {
  'use strict';

  var reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  var desktopQuery = window.matchMedia('(min-width: 961px)');
  var systemThemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
  var finePointerQuery = window.matchMedia('(hover: hover) and (pointer: fine)');

  var revealPendingElements = function () {};

  /* ------------------------------------------------------------
   * Shared Toast Notification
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

  /* ------------------------------------------------------------
   * 1. Reading Progress Hairline + Back-to-Top Circular Ring
   * ------------------------------------------------------------ */
  var scheduleReadingProgress = function () {};
  (function initReadingProgress() {
    var bar = document.querySelector('.reading-progress-bar');
    var btt = document.getElementById('back-to-top');
    if (!bar && !btt) return;

    var pending = false;
    function update() {
      pending = false;
      var maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      var ratio = maxScroll > 0 ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0;
      var value = ratio.toFixed(4);
      if (bar) bar.style.transform = 'scaleX(' + value + ')';
      if (btt) btt.style.setProperty('--scroll-progress', value);
    }

    function schedule() {
      if (pending) return;
      pending = true;
      window.requestAnimationFrame(update);
    }

    scheduleReadingProgress = schedule;
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    update();
  }());

  /* ------------------------------------------------------------
   * 2. Theme Toggle (View Transitions Circular Reveal + Fallback)
   * ------------------------------------------------------------ */
  (function initThemeToggle() {
    var root = document.documentElement;
    var button = document.getElementById('theme-toggle');
    if (!button) return;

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
      var sr = button.querySelector('.sr-only');
      if (sr) sr.textContent = dark ? 'Light mode' : 'Dark mode';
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

      if (!reducedMotionQuery.matches && typeof document.startViewTransition === 'function') {
        var rect = button.getBoundingClientRect();
        var x = rect.left + rect.width / 2;
        var y = rect.top + rect.height / 2;
        var radius = Math.hypot(
          Math.max(x, window.innerWidth - x),
          Math.max(y, window.innerHeight - y)
        );

        var transition = document.startViewTransition(function () {
          applyTheme(next);
        });

        transition.ready.then(function () {
          root.animate(
            {
              clipPath: [
                'circle(0px at ' + x + 'px ' + y + 'px)',
                'circle(' + radius + 'px at ' + x + 'px ' + y + 'px)'
              ]
            },
            {
              duration: 420,
              easing: 'cubic-bezier(.22, 1, .36, 1)',
              pseudoElement: '::view-transition-new(root)'
            }
          );
        }).catch(function () { /* Ignore interrupted transitions. */ });
        return;
      }

      clearTimeout(fadeTimer);
      if (!reducedMotionQuery.matches) root.classList.add('theme-fade');
      applyTheme(next);
      if (!reducedMotionQuery.matches) {
        fadeTimer = window.setTimeout(function () {
          root.classList.remove('theme-fade');
        }, 280);
      }
    });
  }());

  /* ------------------------------------------------------------
   * 3. Native Back-to-Top FAB
   * ------------------------------------------------------------ */
  (function initBackToTop() {
    var btt = document.getElementById('back-to-top');
    if (!btt) return;

    var ticking = false;
    function syncVisibility() {
      ticking = false;
      var hidden = window.scrollY < 240;
      btt.classList.toggle('hidden', hidden);
      btt.tabIndex = hidden ? -1 : 0;
      document.body.classList.toggle('fab-collapsed', hidden);
    }

    function onScroll() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(syncVisibility);
    }

    btt.addEventListener('click', function () {
      window.scrollTo({
        top: 0,
        behavior: reducedMotionQuery.matches ? 'auto' : 'smooth'
      });
    });

    window.addEventListener('scroll', onScroll, { passive: true });
    syncVisibility();
  }());

  /* ------------------------------------------------------------
   * 4. One-Click Email Copy + Smooth Envelope -> Check Morph
   * ------------------------------------------------------------ */
  (function initEmailCopy() {
    var link = document.querySelector('.email-link[data-email]');
    if (!link) return;

    var resetTimer = 0;

    function markCopied(email) {
      clearTimeout(resetTimer);
      link.classList.add('is-copied');
      showToast('Copied ' + email);
      resetTimer = window.setTimeout(function () {
        link.classList.remove('is-copied');
      }, 1800);
    }

    function fallbackCopy(text) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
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
        navigator.clipboard.writeText(email).then(function () {
          markCopied(email);
        }).catch(function () {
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
   * 5. WeChat Modal (Shared-Element WAAPI Motion)
   * ------------------------------------------------------------ */
  (function initWeChatModal() {
    var trigger = document.querySelector('.wechat-link');
    var modal = document.getElementById('wechat-modal');
    if (!trigger || !modal) return;

    var closeBtn = modal.querySelector('.md-modal-close');
    var card = modal.querySelector('.md-modal-card');
    var scrim = modal.querySelector('.md-modal-scrim');
    var animation = null;
    var state = 'closed';
    var lastFocus;
    var oldOverflow;
    var background = [];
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

    function snapshot() {
      var style = getComputedStyle(card);
      return { transform: style.transform, opacity: style.opacity, borderRadius: style.borderRadius };
    }

    function play(frames, duration, easing, done) {
      if (animation) animation.cancel();
      animation = null;
      if (reducedMotionQuery.matches || !card.animate) {
        done();
        return;
      }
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
      document.documentElement.style.overflow = oldOverflow;
      background.forEach(function (item) { item.element.inert = item.inert; });
      background = [];
      state = 'closed';
      if (lastFocus && lastFocus.isConnected) lastFocus.focus({ preventScroll: true });
    }

    function open() {
      if (state !== 'closed') return;
      lastFocus = document.activeElement;
      oldOverflow = document.documentElement.style.overflow;
      trigger.setAttribute('aria-expanded', 'true');
      modal.hidden = false;
      document.documentElement.style.overflow = 'hidden';
      getComputedStyle(card).opacity;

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
      background = Array.prototype.map.call(
        document.querySelectorAll('.wrapper, .theme-toggle, #back-to-top, .skip-link'),
        function (element) {
          var item = { element: element, inert: element.inert };
          element.inert = true;
          return item;
        }
      );

      state = 'opening';
      closeBtn.focus({ preventScroll: true });
      play([
        { transform: shape(dx, dy, sx, sy), opacity: 0, borderRadius: '50%' },
        { transform: shape(0, 0, 1, 1), opacity: 1, borderRadius: '22px' }
      ], 440, 'cubic-bezier(.16, 1, .3, 1)', function () { state = 'open'; });
    }

    function reverseOpening() {
      var current = animation;
      if (!current) return false;
      var currentTime = Number(current.currentTime) || 0;
      if (currentTime <= 1) {
        current.cancel();
        animation = null;
        finishClose();
        return true;
      }
      scrim.style.setProperty('transition-duration', Math.max(80, Math.round(currentTime)) + 'ms');
      state = 'closing';
      modal.classList.remove('md-open');
      modal.classList.add('md-closing');
      current.onfinish = function () {
        if (animation !== current) return;
        finishClose();
        current.cancel();
        animation = null;
      };
      try {
        current.reverse();
        return true;
      } catch (e) {
        current.cancel();
        animation = null;
        return false;
      }
    }

    function close() {
      if (state === 'closed' || state === 'closing') return;
      if (state === 'opening' && reverseOpening()) return;
      var start = snapshot();
      if (state === 'open') geometry();
      state = 'closing';
      scrim.style.setProperty('transition-duration', '260ms');
      modal.classList.remove('md-open');
      modal.classList.add('md-closing');
      play([
        start,
        { transform: shape(dx, dy, sx, sy), opacity: 0, borderRadius: '50%' }
      ], 260, 'cubic-bezier(.3, 0, .2, 1)', finishClose);
    }

    trigger.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      open();
    });

    modal.addEventListener('pointerdown', function (e) {
      if (e.target === scrim) close();
    });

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
   * 6. Silky FLIP Publication Figure Lightbox
   * ------------------------------------------------------------ */
  (function initFigureLightbox() {
    var modal = document.getElementById('figure-modal');
    if (!modal) return;

    var imgEl = modal.querySelector('.md-lightbox-img');
    var captionEl = modal.querySelector('.md-lightbox-caption');
    var closeBtn = modal.querySelector('.md-modal-close');
    var scrim = modal.querySelector('.md-modal-scrim');
    var isOpen = false;
    var isClosing = false;
    var flipAnim = null;
    var closeTimer = 0;
    var lastFocus = null;
    var oldOverflow = '';
    var background = [];

    function computeFlip(fromRect, toRect) {
      if (!fromRect.width || !toRect.width || !fromRect.height || !toRect.height) return null;
      var dx = (fromRect.left + fromRect.width / 2) - (toRect.left + toRect.width / 2);
      var dy = (fromRect.top + fromRect.height / 2) - (toRect.top + toRect.height / 2);
      var sx = fromRect.width / toRect.width;
      var sy = fromRect.height / toRect.height;
      return 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) scale(' + sx.toFixed(4) + ',' + sy.toFixed(4) + ')';
    }

    function openFigure(triggerImg) {
      if (isOpen) return;
      clearTimeout(closeTimer);
      if (flipAnim) { flipAnim.cancel(); flipAnim = null; }

      lastFocus = triggerImg;
      oldOverflow = document.documentElement.style.overflow;
      var fromRect = triggerImg.getBoundingClientRect();

      var row = triggerImg.closest('.pub-row');
      var titleEl = row && row.querySelector('.title');
      var caption = titleEl ? titleEl.textContent.trim().replace(/\s+/g, ' ') : (triggerImg.alt || '');

      imgEl.src = triggerImg.currentSrc || triggerImg.src;
      imgEl.alt = triggerImg.alt || caption;
      captionEl.textContent = caption;

      modal.hidden = false;
      document.documentElement.style.overflow = 'hidden';

      background = Array.prototype.map.call(
        document.querySelectorAll('.wrapper, .theme-toggle, #back-to-top, .skip-link'),
        function (element) {
          var item = { element: element, inert: element.inert };
          element.inert = true;
          return item;
        }
      );

      isOpen = true;
      isClosing = false;

      var runFlip = function () {
        var toRect = imgEl.getBoundingClientRect();
        var inverted = computeFlip(fromRect, toRect);
        modal.classList.add('md-open');
        closeBtn.focus({ preventScroll: true });

        if (!reducedMotionQuery.matches && inverted && imgEl.animate) {
          flipAnim = imgEl.animate(
            [
              { transform: inverted, opacity: 0.7 },
              { transform: 'translate(0,0) scale(1,1)', opacity: 1 }
            ],
            { duration: 420, easing: 'cubic-bezier(.16, 1, .3, 1)' }
          );
          flipAnim.onfinish = function () { flipAnim = null; };
        }
      };

      if (imgEl.complete && imgEl.naturalWidth > 0) {
        window.requestAnimationFrame(runFlip);
      } else {
        imgEl.addEventListener('load', runFlip, { once: true });
        imgEl.addEventListener('error', runFlip, { once: true });
      }
    }

    function finishClose() {
      modal.hidden = true;
      modal.classList.remove('md-open');
      document.documentElement.style.overflow = oldOverflow;
      background.forEach(function (item) { item.element.inert = item.inert; });
      background = [];
      isOpen = false;
      isClosing = false;
      if (lastFocus && lastFocus.isConnected) lastFocus.focus({ preventScroll: true });
    }

    function closeFigure() {
      if (!isOpen || isClosing) return;
      isClosing = true;
      if (flipAnim) { flipAnim.cancel(); flipAnim = null; }

      var fromRect = lastFocus && lastFocus.isConnected ? lastFocus.getBoundingClientRect() : null;
      var toRect = imgEl.getBoundingClientRect();
      var inverted = fromRect ? computeFlip(fromRect, toRect) : null;

      modal.classList.remove('md-open');

      if (!reducedMotionQuery.matches && inverted && imgEl.animate) {
        flipAnim = imgEl.animate(
          [
            { transform: 'translate(0,0) scale(1,1)', opacity: 1 },
            { transform: inverted, opacity: 0 }
          ],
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

    var teasers = document.querySelectorAll('.publications .pub-row img.teaser');
    Array.prototype.forEach.call(teasers, function (img) {
      img.setAttribute('tabindex', '0');
      img.setAttribute('role', 'button');
      img.setAttribute('aria-label', 'Enlarge figure: ' + (img.alt || 'publication diagram'));
      img.addEventListener('click', function () { openFigure(img); });
      img.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openFigure(img);
        }
      });
    });

    modal.addEventListener('pointerdown', function (e) {
      if (e.target === scrim) closeFigure();
    });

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
   * 7. GitHub Star Counts (Deduplicated & Session-Cached)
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
    repoGroups.forEach(function (_, repo) {
      var entry = cache[repo];
      if (entry && typeof entry.count === 'number' && (now - entry.ts) < CACHE_TTL) {
        applyCount(repo, entry.count);
        return;
      }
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
  }());

  /* ------------------------------------------------------------
   * 8. Teaser Image Fade-In (Zero Pop-In)
   * ------------------------------------------------------------ */
  (function initTeaserMedia() {
    var teaserImages = document.querySelectorAll('.pub-row img.teaser');
    Array.prototype.forEach.call(teaserImages, function (img) {
      var reveal = function () {
        window.requestAnimationFrame(function () {
          img.classList.add('md-image-ready');
        });
      };
      if (img.complete) reveal();
      else {
        img.addEventListener('load', reveal, { once: true });
        img.addEventListener('error', reveal, { once: true });
      }
    });
  }());

  /* ------------------------------------------------------------
   * 9. Silky Hairline Nav Indicator & Scroll Sync
   * ------------------------------------------------------------ */
  (function initProfileNav() {
    var nav = document.querySelector('.profile-nav');
    if (!nav) return;

    var navGroup = nav.querySelector('.nav-group');
    var indicator = nav.querySelector('.nav-indicator');
    var indicatorPending = false;

    function updateIndicator() {
      indicatorPending = false;
      if (!indicator || !desktopQuery.matches) {
        if (indicator) indicator.style.opacity = '0';
        return;
      }
      var activeLink = nav.querySelector('a[aria-current="location"]');
      if (!activeLink) {
        indicator.style.opacity = '0';
        return;
      }
      var navRect = nav.getBoundingClientRect();
      var linkRect = activeLink.getBoundingClientRect();
      var pad = 5;
      var y = linkRect.top - navRect.top + pad;
      var h = Math.max(12, linkRect.height - pad * 2);
      indicator.style.setProperty('--nav-y', y.toFixed(1) + 'px');
      indicator.style.setProperty('--nav-sy', (h / 24).toFixed(4));
      indicator.style.opacity = '1';
    }

    function scheduleIndicator() {
      if (indicatorPending) return;
      indicatorPending = true;
      window.requestAnimationFrame(updateIndicator);
    }

    var sectionLinks = Array.prototype.slice.call(nav.querySelectorAll('a[href^="#"]'));
    var sectionItems = sectionLinks.map(function (link) {
      var id = link.getAttribute('href').slice(1);
      return { id: id, link: link, target: document.getElementById(id) };
    }).filter(function (item) { return item.target; });

    var navPending = false;
    var bottomIntentId = window.location.hash ? window.location.hash.slice(1) : '';
    var sawBottom = false;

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

    function syncSectionNav() {
      navPending = false;
      if (!sectionItems.length) return;

      var marker = window.scrollY + Math.min(144, window.innerHeight * 0.24);
      var active = sectionItems[0];
      sectionItems.forEach(function (item) {
        if (item.target.getBoundingClientRect().top + window.scrollY <= marker) {
          active = item;
        }
      });

      var atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4;
      if (atBottom) {
        sawBottom = true;
        var preferredId = bottomIntentId || window.location.hash.slice(1);
        var preferredItem = preferredId && sectionItems.filter(function (item) {
          return item.id === preferredId;
        })[0];

        if (preferredItem) {
          var bounds = preferredItem.target.getBoundingClientRect();
          active = (bounds.bottom > 0 && bounds.top < window.innerHeight)
            ? preferredItem
            : sectionItems[sectionItems.length - 1];
        } else {
          active = sectionItems[sectionItems.length - 1];
        }
      } else if (sawBottom) {
        sawBottom = false;
        bottomIntentId = '';
      }

      sectionItems.forEach(function (item) {
        if (item.link === active.link) item.link.setAttribute('aria-current', 'location');
        else item.link.removeAttribute('aria-current');
      });

      if (navGroup) {
        navGroup.classList.toggle('is-active', active.link.closest('.nav-group') === navGroup);
      }

      scheduleIndicator();
    }

    function scheduleSectionNav() {
      if (navPending) return;
      navPending = true;
      window.requestAnimationFrame(syncSectionNav);
    }

    window.addEventListener('scroll', scheduleSectionNav, { passive: true });
    window.addEventListener('resize', function () {
      scheduleSectionNav();
      scheduleIndicator();
    }, { passive: true });
    window.addEventListener('hashchange', function () {
      bottomIntentId = window.location.hash ? window.location.hash.slice(1) : '';
      sawBottom = false;
      scheduleSectionNav();
    });

    scheduleSectionNav();
  }());

  /* ------------------------------------------------------------
   * 10. News Scroll Edge Fades + Smooth Expand / Collapse
   * ------------------------------------------------------------ */
  (function initNewsControl() {
    var newsScroll = document.querySelector('.news-scroll');
    var newsFrame = newsScroll && newsScroll.closest('.news-frame');
    if (!newsScroll || !newsFrame) return;

    var toggle = document.getElementById('news-toggle');
    var toggleLabel = toggle && toggle.querySelector('.news-toggle-label');
    var itemCount = newsScroll.querySelectorAll('li').length;
    var isExpanded = false;
    var transitionTimer = 0;

    function compactHeight() {
      return window.innerWidth <= 640 ? 320 : 286;
    }

    function syncNewsFades() {
      if (isExpanded) {
        newsFrame.classList.add('at-top', 'at-bottom');
        return;
      }
      newsFrame.classList.toggle('at-top', newsScroll.scrollTop < 4);
      newsFrame.classList.toggle(
        'at-bottom',
        newsScroll.scrollTop + newsScroll.clientHeight >= newsScroll.scrollHeight - 4
      );
    }

    function updateLabel() {
      if (!toggle || !toggleLabel) return;
      toggle.setAttribute('aria-expanded', String(isExpanded));
      toggleLabel.textContent = isExpanded ? 'Compact' : 'Show all (' + itemCount + ')';
    }

    if (toggle) {
      updateLabel();
      toggle.addEventListener('click', function () {
        clearTimeout(transitionTimer);
        isExpanded = !isExpanded;
        updateLabel();

        if (reducedMotionQuery.matches) {
          newsFrame.classList.toggle('is-expanded', isExpanded);
          newsScroll.style.maxHeight = isExpanded ? 'none' : '';
          if (!isExpanded) newsScroll.scrollTop = 0;
          syncNewsFades();
          scheduleReadingProgress();
          return;
        }

        if (isExpanded) {
          var startH = newsScroll.clientHeight;
          var fullH = newsScroll.scrollHeight;
          newsScroll.style.maxHeight = startH + 'px';
          newsFrame.classList.add('is-expanded');
          void newsScroll.offsetHeight;
          newsScroll.style.maxHeight = fullH + 'px';
          syncNewsFades();
          transitionTimer = window.setTimeout(function () {
            if (isExpanded) newsScroll.style.maxHeight = 'none';
            scheduleReadingProgress();
          }, 460);
        } else {
          var currentH = newsScroll.scrollHeight;
          newsScroll.style.maxHeight = currentH + 'px';
          void newsScroll.offsetHeight;
          newsFrame.classList.remove('is-expanded');
          newsScroll.style.maxHeight = compactHeight() + 'px';
          newsScroll.scrollTo({ top: 0, behavior: 'smooth' });
          transitionTimer = window.setTimeout(function () {
            if (!isExpanded) {
              newsScroll.style.maxHeight = '';
              syncNewsFades();
              scheduleReadingProgress();
            }
          }, 460);
        }
      });
    }

    newsScroll.addEventListener('scroll', syncNewsFades, { passive: true });
    window.addEventListener('resize', syncNewsFades, { passive: true });
    syncNewsFades();
  }());

  /* ------------------------------------------------------------
   * 11. Shared Mercury-Smooth Sliding Row Highlight (Hover Glide)
   * ------------------------------------------------------------ */
  (function initHoverGlide() {
    if (!finePointerQuery.matches || reducedMotionQuery.matches) return;

    var listSelectors = [
      '.news-scroll ul',
      '.publications ol.bibliography',
      '.publications .pub-mini-list',
      '.editorial-list'
    ];

    var lists = document.querySelectorAll(listSelectors.join(', '));
    Array.prototype.forEach.call(lists, function (list) {
      var items = Array.prototype.filter.call(list.children, function (el) {
        return el.tagName === 'LI';
      });
      if (!items.length) return;

      var pill = document.createElement('span');
      pill.className = 'glide-pill';
      pill.setAttribute('aria-hidden', 'true');
      list.insertBefore(pill, list.firstChild);
      list.classList.add('has-glide');

      var activeItem = null;
      var entered = false;

      function moveTo(item, instant) {
        if (!item) return;
        activeItem = item;
        var y = item.offsetTop;
        var h = item.offsetHeight;

        if (instant) {
          pill.style.transition = 'opacity 180ms cubic-bezier(.2, 0, 0, 1)';
          pill.style.height = h + 'px';
          pill.style.transform = 'translate3d(0, ' + y + 'px, 0)';
          void pill.offsetHeight;
          pill.style.transition = '';
        } else {
          pill.style.height = h + 'px';
          pill.style.transform = 'translate3d(0, ' + y + 'px, 0)';
        }
        pill.style.opacity = '1';
      }

      function hide() {
        activeItem = null;
        entered = false;
        pill.style.opacity = '0';
      }

      items.forEach(function (item) {
        item.addEventListener('pointerenter', function (e) {
          if (e.pointerType && e.pointerType !== 'mouse') return;
          var first = !entered;
          entered = true;
          moveTo(item, first);
        });
      });

      list.addEventListener('pointerleave', hide);
      window.addEventListener('resize', function () {
        if (activeItem) moveTo(activeItem, true);
      }, { passive: true });
    });
  }());

  /* ------------------------------------------------------------
   * 12. Subtle Tactile Magnetic Micro-Pull (Fine Pointer Only)
   * ------------------------------------------------------------ */
  (function initMagneticControls() {
    if (!finePointerQuery.matches || reducedMotionQuery.matches) return;

    var targets = document.querySelectorAll('.social-icons a, .theme-toggle, #back-to-top');
    var MAX_OFFSET = 2.8;
    var STRENGTH = 0.2;

    Array.prototype.forEach.call(targets, function (el) {
      el.addEventListener('pointermove', function (e) {
        if (e.pointerType && e.pointerType !== 'mouse') return;
        var rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        var dx = (e.clientX - (rect.left + rect.width / 2)) * STRENGTH;
        var dy = (e.clientY - (rect.top + rect.height / 2)) * STRENGTH;
        dx = Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, dx));
        dy = Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, dy));
        el.classList.add('is-magnet');
        el.style.setProperty('--mag-x', dx.toFixed(2) + 'px');
        el.style.setProperty('--mag-y', dy.toFixed(2) + 'px');
      });

      function reset() {
        el.classList.remove('is-magnet');
        el.style.removeProperty('--mag-x');
        el.style.removeProperty('--mag-y');
      }

      el.addEventListener('pointerleave', reset);
      el.addEventListener('pointercancel', reset);
    });
  }());

  /* ------------------------------------------------------------
   * 13. Gentle Below-the-Fold Scroll Reveal (Zero Above-Fold Hide)
   * ------------------------------------------------------------ */
  (function initScrollReveal() {
    if (reducedMotionQuery.matches || !('IntersectionObserver' in window)) return;

    var candidates = document.querySelectorAll(
      '.publications .pub-row, .publications .pub-mini-list, #experience, .exp-list > li, #services, .service-list > li'
    );
    var thresholdY = window.innerHeight * 0.96;
    var pending = [];

    Array.prototype.forEach.call(candidates, function (el) {
      if (el.getBoundingClientRect().top > thresholdY) {
        el.classList.add('reveal-pending');
        pending.push(el);
      }
    });

    if (!pending.length) return;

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
        var el = entry.target;
        io.unobserve(el);
        finishReveal(el, Math.min(batchIdx, 3) * 45);
        batchIdx += 1;
      });
    }, { rootMargin: '0px 0px -24px 0px', threshold: 0.02 });

    pending.forEach(function (el) { io.observe(el); });

    revealPendingElements = function () {
      pending.forEach(function (el) {
        io.unobserve(el);
        finishReveal(el, 0);
      });
    };
  }());

  /* ------------------------------------------------------------
   * 14. Deferred ClustrMaps Injection (Never Blocks Initial Load)
   * ------------------------------------------------------------ */
  (function initVisitorMap() {
    var container = document.querySelector('.visitor-map[data-clustrmaps]');
    if (!container) return;

    var loaded = false;
    function loadMap() {
      if (loaded) return;
      loaded = true;
      var script = document.createElement('script');
      script.id = 'clustrmaps';
      script.async = true;
      script.src = container.getAttribute('data-clustrmaps');
      container.appendChild(script);
    }

    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        if (entries.some(function (e) { return e.isIntersecting; })) {
          io.disconnect();
          loadMap();
        }
      }, { rootMargin: '200px' });
      io.observe(container);
    } else {
      window.addEventListener('load', loadMap, { once: true });
    }
  }());
}());
