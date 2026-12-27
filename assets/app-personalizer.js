/*
 * Personalizer app: checks the shopper's fields before Add to cart and keeps empty
 * ones off the order. The fields come from snippets/app-personalizer.liquid.
 * Each check sets the input's own validity, so the browser blocks the product form,
 * also for the sticky Add to cart button, which clicks the form's button.
 */
(() => {
  if (window.aoPersonalizerLoaded) return;
  window.aoPersonalizerLoaded = true;

  const ROOT = '[data-ao-pz]';
  const CONTROL = '[data-ao-pz-field] [name^="properties["]';

  const readMessages = (root) => {
    try {
      return JSON.parse(root.dataset.messages) || {};
    } catch {
      return {};
    }
  };

  const fill = (text, values) =>
    String(text || '').replace(/\{(\w+)\}/g, (match, key) => (key in values ? values[key] : match));

  /* The store's calendar day, moved by a number of days, as YYYY-MM-DD. */
  const dayFromToday = (root, days) => {
    const offset = /^([+-])(\d\d)(\d\d)$/.exec(root.dataset.utcOffset || '');
    const minutes = offset ? (offset[1] === '-' ? -1 : 1) * (Number(offset[2]) * 60 + Number(offset[3])) : 0;
    const date = new Date(Date.now() + minutes * 60000);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };

  const readable = (root, iso) => {
    const date = new Date(`${iso}T00:00:00Z`);
    try {
      return date.toLocaleDateString(root.dataset.locale || undefined, { dateStyle: 'medium', timeZone: 'UTC' });
    } catch {
      return iso;
    }
  };

  const problemWith = (root, input) => {
    const messages = readMessages(root);
    const label = input.dataset.label || '';
    const say = (key, values) => fill(messages[key], { label, ...values });

    const empty =
      input.type === 'checkbox'
        ? !input.checked
        : input.type === 'file'
          ? !input.files.length
          : !input.value.trim();
    /* A half-typed date has an empty value, so the browser's own message covers it. */
    if (input.validity.badInput) return '';
    if (empty) return input.required ? say('required') : '';

    if (input.type === 'file') {
      const file = input.files[0];
      const allowed = (input.accept || '').split(',').filter(Boolean);
      const name = file.name.toLowerCase();
      if (allowed.length && !allowed.some((ending) => name.endsWith(ending))) {
        const types = allowed
          .filter((ending) => ending !== '.jpeg' && ending !== '.heif')
          .map((ending) => ending.slice(1).toUpperCase())
          .join(', ');
        return say('fileType', { types });
      }
      const max = Number(input.dataset.maxMb);
      if (max && file.size > max * 1024 * 1024) return say('fileSize', { max });
    }

    if (input.type === 'date') {
      if (input.min && input.value < input.min) return say('dateEarly', { date: readable(root, input.min) });
      if (input.max && input.value > input.max) return say('dateLate', { date: readable(root, input.max) });
      const blocked = (input.dataset.blocked || '').split(',').filter(Boolean).map(Number);
      if (blocked.includes(new Date(`${input.value}T00:00:00Z`).getUTCDay())) return say('dateBlocked');
    }

    return '';
  };

  const showError = (input, message) => {
    const field = input.closest('[data-ao-pz-field]');
    const error = field?.querySelector('.ao-pz__error');
    if (!error) return;
    /* Only when it differs, so that the observer below does not loop. */
    if (error.textContent !== message) error.textContent = message;
    error.hidden = !message;
    field.classList.toggle('ao-pz__field--invalid', !!message);
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  };

  const check = (root, input) => {
    input.setCustomValidity('');
    const message = problemWith(root, input);
    input.setCustomValidity(message);
    return message;
  };

  const count = (input) => {
    const counter = input.closest('[data-ao-pz-field]')?.querySelector('[data-ao-pz-count]');
    const next = `${input.value.length}/${input.maxLength}`;
    /* Only when it differs: the observer below runs on every change to the page. */
    if (counter && counter.textContent.trim() !== next) counter.textContent = next;
  };

  const prepare = (root) => {
    root.querySelectorAll(CONTROL).forEach((input) => {
      if (input.type === 'date') {
        const min = dayFromToday(root, Number(input.dataset.minDays) || 0);
        if (input.min !== min) input.min = min;
        if (input.dataset.maxDays) {
          const max = dayFromToday(root, Number(input.dataset.maxDays));
          if (input.max !== max) input.max = max;
        }
      }
      const message = check(root, input);
      /* A redraw can empty an error that is on screen. */
      if (input.getAttribute('aria-invalid') === 'true') showError(input, message);
      if (input.maxLength > 0) count(input);
    });
  };

  const prepareAll = () => document.querySelectorAll(ROOT).forEach(prepare);

  const onEdit = (event) => {
    const input = event.target;
    const root = input.closest?.(ROOT);
    if (!root || !input.matches(CONTROL)) return;
    const message = check(root, input);
    if (input.maxLength > 0) count(input);
    /* Say nothing new while the shopper types; a change, or an error already shown, updates. */
    const shown = input.getAttribute('aria-invalid') === 'true';
    if (shown || (event.type === 'change' && !(input.required && message === fill(readMessages(root).required, { label: input.dataset.label })))) {
      showError(input, message);
    }
  };
  document.addEventListener('input', onEdit);
  document.addEventListener('change', onEdit);

  /* "invalid" does not bubble, so listen while it travels down. */
  document.addEventListener(
    'invalid',
    (event) => {
      const input = event.target;
      if (input.closest?.(ROOT)) showError(input, input.validationMessage);
    },
    true
  );

  /* The theme adds to the cart with new FormData(form). Leave empty fields out of it. */
  document.addEventListener('formdata', (event) => {
    const root = event.target.querySelector?.(ROOT);
    if (!root) return;
    const data = event.formData;
    let filled = false;
    root.querySelectorAll(CONTROL).forEach((input) => {
      const values = data.getAll(input.name);
      const has = values.some((value) => (typeof value === 'string' ? value.trim() !== '' : value.size > 0));
      if (has) filled = true;
      else data.delete(input.name);
    });
    if (!filled) data.delete('properties[_personalizer]');
  });

  /* Sections can be drawn again, such as in the theme editor or on a variant change. */
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      prepareAll();
    });
  }).observe(document.body, { childList: true, subtree: true });

  prepareAll();
})();
