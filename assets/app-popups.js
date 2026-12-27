/*
 * Popups app: opens the store's popups from the data in snippets/app-popups.liquid.
 * The popup box matches the app's editor preview (preview.tsx), and DEFAULTS,
 * safeCss and safeLink match its shared.ts. Change both together.
 */
(() => {
  if (window.aoPopupsLoaded) return;
  window.aoPopupsLoaded = true;

  const source = document.getElementById('ao-popups-data');
  if (!source || window.Shopify?.designMode || location.pathname.includes('/challenge')) return;

  let data;
  try {
    data = JSON.parse(source.textContent);
  } catch {
    return;
  }

  const DEFAULTS = {
    heading: '',
    text: '',
    buttonLabel: '',
    buttonLink: '',
    dismissText: '',
    code: '',
    copyLabel: 'Copy code',
    copiedLabel: 'Copied',
    emailSignup: false,
    emailPlaceholder: 'Email address',
    emailButtonLabel: 'Sign up',
    successMessage: 'Thanks for subscribing!',
    layout: 'modal',
    imagePlacement: 'top',
    align: 'center',
    background: '#FFFFFF',
    textColor: '#1A1A1A',
    buttonColor: '#111111',
    buttonTextColor: '#FFFFFF',
    overlay: 55,
    radius: 16,
    width: 480,
    customCss: '',
    trigger: 'delay',
    delaySeconds: 5,
    scrollPercent: 50,
    pages: 'all',
    customPath: '',
    device: 'all',
    frequency: 'session',
    frequencyDays: 7,
  };

  const popups = (data.popups || []).map((popup) => ({ ...popup, config: { ...DEFAULTS, ...popup.config } }));

  const storage = (area) => ({
    get(key) {
      try {
        return window[area].getItem(key);
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        window[area].setItem(key, value);
      } catch {}
    },
    remove(key) {
      try {
        window[area].removeItem(key);
      } catch {}
    },
  });
  const local = storage('localStorage');
  const session = storage('sessionStorage');
  const PENDING = 'ao-pop-signup';

  function safeCss(css) {
    const clean = String(css)
      .replace(/[<\\]/g, '')
      .replace(/@import[^;]*;?/gi, '')
      .replace(/url\s*\(/gi, '(');
    let depth = 0;
    for (const char of clean) {
      if (char === '{') depth += 1;
      if (char === '}') depth -= 1;
      if (depth < 0) return '';
    }
    return depth === 0 ? clean : '';
  }

  const safeLink = (link) => /^(\/(?!\/)|#|\?|https?:\/\/|mailto:|tel:)/i.test(String(link).trim());

  /* Who sees what */

  function todayInStore() {
    const match = /^([+-])(\d\d)(\d\d)$/.exec(data.utcOffset || '');
    const minutes = match ? (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) : 0;
    return new Date(Date.now() + minutes * 60000).toISOString().slice(0, 10);
  }

  function inSchedule(popup) {
    const today = todayInStore();
    return (!popup.startsOn || popup.startsOn <= today) && (!popup.endsOn || popup.endsOn >= today);
  }

  function onPage({ pages, customPath }) {
    if (pages === 'all') return true;
    if (pages === 'home') return data.page === 'index';
    if (pages !== 'custom') return data.page === pages;

    const trim = (path) => path.replace(/(.)\/+$/, '$1');
    const root = trim(data.root || '/');
    let path = location.pathname;
    if (root !== '/' && (path === root || path.startsWith(`${root}/`))) path = path.slice(root.length) || '/';
    path = trim(path);

    return String(customPath)
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean)
      .some((entry) => {
        const prefix = entry.endsWith('*');
        let wanted = prefix ? entry.slice(0, -1) : entry;
        try {
          wanted = new URL(wanted, `${location.origin}/`).pathname;
        } catch {
          return false;
        }
        return prefix ? path.startsWith(wanted) : path === trim(wanted);
      });
  }

  function onDevice({ device }) {
    if (device === 'all') return true;
    const phone = window.matchMedia('(max-width: 749px)').matches;
    return device === 'mobile' ? phone : !phone;
  }

  function due(popup) {
    const { frequency, frequencyDays } = popup.config;
    const key = `ao-pop:${popup.id}`;
    if (local.get(`ao-pop-done:${popup.id}`)) return false;
    if (frequency === 'session') return !session.get(key);
    if (frequency === 'once') return !local.get(key);
    if (frequency === 'days') return Date.now() - Number(local.get(key) || 0) >= frequencyDays * 86400000;
    return true;
  }

  function markSeen(popup) {
    session.set(`ao-pop:${popup.id}`, '1');
    local.set(`ao-pop:${popup.id}`, String(Date.now()));
  }

  /* Drawing */

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  const oneOf = (value, allowed) => (allowed.includes(value) ? value : allowed[0]);

  function build(popup, success, close) {
    const config = popup.config;
    const layout = oneOf(config.layout, ['modal', 'corner', 'top_bar', 'bottom_bar', 'fullscreen']);
    const placement = popup.image ? oneOf(config.imagePlacement, ['top', 'left', 'right', 'background', 'none']) : 'none';
    const align = oneOf(config.align, ['center', 'left', 'right']);
    const box = el('div', `ao-pop ao-pop--${layout} ao-img--${placement} ao-align--${align}`);
    box.dataset.aoPopup = String(popup.id);
    box.style.setProperty('--ao-bg', config.background);
    box.style.setProperty('--ao-fg', config.textColor);
    box.style.setProperty('--ao-btn', config.buttonColor);
    box.style.setProperty('--ao-btn-fg', config.buttonTextColor);
    box.style.setProperty('--ao-radius', `${Number(config.radius)}px`);
    box.style.setProperty('--ao-width', `${Number(config.width)}px`);

    const css = safeCss(config.customCss);
    if (css) box.append(el('style', '', `.ao-pop.ao-pop[data-ao-popup="${Number(popup.id)}"]{${css}}`));

    const closeButton = el('button', 'ao-pop__close', '×');
    closeButton.type = 'button';
    closeButton.setAttribute('aria-label', data.closeLabel || 'Close');
    closeButton.addEventListener('click', () => close());

    const inner = el('div', 'ao-pop__inner');
    if (placement !== 'none') {
      const media = el('div', 'ao-pop__media');
      const image = el('img');
      image.src = popup.image;
      image.alt = '';
      media.append(image);
      inner.append(media);
    }

    const body = el('div', 'ao-pop__body');
    let heading = null;
    if (config.heading) {
      heading = el('h2', 'ao-pop__heading', config.heading);
      heading.id = `ao-pop-heading-${popup.id}`;
      body.append(heading);
    }
    if (config.text) body.append(el('p', 'ao-pop__text', config.text));

    if (config.code) {
      const row = el('div', 'ao-pop__code');
      const value = el('span', 'ao-pop__code-value', config.code);
      const copy = el('button', 'ao-pop__copy', config.copyLabel);
      copy.type = 'button';
      copy.setAttribute('aria-live', 'polite');
      copy.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(config.code);
          copy.textContent = config.copiedLabel;
        } catch {
          window.getSelection()?.selectAllChildren(value);
        }
      });
      row.append(value, copy);
      body.append(row);
    }

    let form = null;
    if (config.emailSignup) {
      if (success) {
        const message = el('p', 'ao-pop__success', config.successMessage);
        message.setAttribute('role', 'status');
        body.append(message);
      } else {
        form = document.querySelector('#ao-popups-signup form');
        if (form) {
          const slot = el('div', 'ao-pop__signup');
          form.querySelector('.ao-pop__input').placeholder = config.emailPlaceholder;
          form.querySelector('.ao-pop__submit').textContent = config.emailButtonLabel;
          form.onsubmit = () => session.set(PENDING, JSON.stringify({ id: popup.id, at: Date.now() }));
          slot.append(form);
          body.append(slot);
        }
      }
    }

    if (config.buttonLabel && safeLink(config.buttonLink)) {
      const link = el('a', 'ao-pop__button', config.buttonLabel);
      link.href = String(config.buttonLink).trim();
      link.addEventListener('click', () => close());
      body.append(link);
    }

    if (config.dismissText) {
      const dismiss = el('button', 'ao-pop__dismiss', config.dismissText);
      dismiss.type = 'button';
      dismiss.addEventListener('click', () => close());
      body.append(dismiss);
    }

    inner.append(body);
    box.append(closeButton, inner);
    return { box, layout, heading, closeButton, form };
  }

  /* Opening and closing: never more than one popup at a time. */

  let current = null;

  /* The theme's own cart drawer, search or exit popup is open. */
  function pageBusy() {
    try {
      if (document.querySelector('dialog:modal:not(.ao-pop-dialog)')) return true;
    } catch {}
    return Boolean(document.querySelector('.eip-overlay.is-visible'));
  }

  function open(popup, { success = false, force = false } = {}) {
    if (current || (!force && pageBusy())) return false;

    const returnFocus = document.activeElement;
    let node;
    let closed = false;
    const cleanups = [];

    const close = () => {
      if (closed) return;
      closed = true;
      const hadFocus = node.contains(document.activeElement);
      cleanups.forEach((cleanup) => cleanup());
      /* Keep the signup form in the page for the next popup that asks for it. */
      if (form) document.getElementById('ao-popups-signup')?.append(form);
      if (node.open) node.close();
      node.remove();
      current = null;
      if (hadFocus && returnFocus instanceof HTMLElement) returnFocus.focus({ preventScroll: true });
    };

    const { box, layout, heading, closeButton, form } = build(popup, success, close);
    const label = popup.config.heading || popup.config.text || 'Popup';

    if (layout === 'modal' || layout === 'fullscreen') {
      node = el('dialog', `ao-pop-dialog ao-pop-dialog--${layout}`);
      node.style.setProperty('--ao-overlay', String(Math.min(90, Math.max(0, Number(popup.config.overlay))) / 100));
      node.append(box);
      node.addEventListener('cancel', (event) => {
        event.preventDefault();
        close();
      });
      node.addEventListener('close', close);
      node.addEventListener('click', (event) => {
        if (event.target === node) close();
      });
      document.body.append(node);
      node.showModal();
      document.documentElement.classList.add('ao-pop-locked');
      cleanups.push(() => document.documentElement.classList.remove('ao-pop-locked'));
      closeButton.focus({ preventScroll: true });
    } else {
      node = el('div', `ao-pop-float ao-pop-float--${layout}`);
      node.setAttribute('role', 'dialog');
      node.style.setProperty('--ao-float-width', `${Number(popup.config.width)}px`);
      node.append(box);
      document.body.append(node);

      /* A corner card or bar leaves focus where it is, so say that it opened. */
      const announce = el('div', 'ao-pop-announce');
      announce.setAttribute('role', 'status');
      document.body.append(announce);
      setTimeout(() => (announce.textContent = label), 100);

      const onKey = (event) => {
        if (event.key === 'Escape' && !event.defaultPrevented && !pageBusy()) close();
      };
      document.addEventListener('keydown', onKey);
      cleanups.push(() => {
        document.removeEventListener('keydown', onKey);
        announce.remove();
      });
    }

    if (heading) node.setAttribute('aria-labelledby', heading.id);
    else node.setAttribute('aria-label', label);

    current = node;
    markSeen(popup);
    return true;
  }

  /* Triggers */

  function arm(popup) {
    const config = popup.config;
    const attempt = () => onDevice(config) && due(popup) && open(popup);
    const loadedAt = Date.now();

    if (config.trigger === 'scroll') {
      const onScroll = () => {
        const room = document.documentElement.scrollHeight - window.innerHeight;
        if (room <= 0 || (window.scrollY / room) * 100 < config.scrollPercent - 0.5) return;
        if (attempt() || current) window.removeEventListener('scroll', onScroll);
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      return;
    }

    if (config.trigger === 'exit') {
      if (window.matchMedia('(hover: none)').matches) {
        /* Phones have no pointer to watch: a quick scroll back up stands in for leaving. */
        let recent = [];
        const onScroll = () => {
          const now = Date.now();
          recent = recent.filter((sample) => now - sample.at < 700);
          recent.push({ y: window.scrollY, at: now });
          const climbed = Math.max(...recent.map((sample) => sample.y)) - window.scrollY;
          if (now - loadedAt > 4000 && climbed > 300 && attempt()) window.removeEventListener('scroll', onScroll);
        };
        window.addEventListener('scroll', onScroll, { passive: true });
      } else {
        const onLeave = (event) => {
          if (event.relatedTarget || event.clientY > 0 || Date.now() - loadedAt < 2000) return;
          if (attempt()) document.removeEventListener('mouseout', onLeave);
        };
        document.addEventListener('mouseout', onLeave);
      }
      return;
    }

    let tries = 0;
    const onTime = () => {
      if (attempt() || current) return;
      /* Wait for the cart drawer or search to close. */
      if (pageBusy() && tries++ < 30) setTimeout(onTime, 2000);
    };
    setTimeout(onTime, Math.max(0, Number(config.delaySeconds)) * 1000);
  }

  /* Back from the signup post: show that popup's success or error. */
  function resumeSignup() {
    let pending;
    try {
      pending = JSON.parse(session.get(PENDING));
    } catch {}
    if (!pending || Date.now() - pending.at > 600000) return false;

    const posted = new URLSearchParams(location.search).get('customer_posted') === 'true';
    const failed = document.querySelector('#ao-popups-signup .ao-pop__error');
    if (!posted && !failed) return false;

    session.remove(PENDING);
    const popup = popups.find((entry) => entry.id === pending.id);
    if (!popup) return false;
    if (posted) local.set(`ao-pop-done:${popup.id}`, '1');
    return open(popup, { success: posted, force: true });
  }

  if (resumeSignup()) return;

  popups.filter((popup) => inSchedule(popup) && onPage(popup.config) && onDevice(popup.config) && due(popup)).forEach(arm);
})();
