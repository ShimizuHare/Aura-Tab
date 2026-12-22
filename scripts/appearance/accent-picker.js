// A local draft. Keep precise wheel coordinates instead of feeding rounded fields back into it.
const AuraAccentPicker = (() => {
  const clamp = n => Math.max(0, Math.min(1, n));
  const wrap = h => (h % 360 + 360) % 360;
  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

  function fromRgb(channels, previousHue = 0) {
    const [r, g, b] = channels.map(v => v / 255);
    const v = Math.max(r, g, b), delta = v - Math.min(r, g, b);
    if (!delta) return { h: previousHue, s: 0, v };
    const sector = v === r ? (g - b) / delta : v === g ? 2 + (b - r) / delta : 4 + (r - g) / delta;
    return { h: wrap(sector * 60), s: delta / v, v };
  }

  function fromHsl(h, s, l) {
    const v = l + s * Math.min(l, 1 - l);
    return { h: wrap(h), s: v ? 2 * (1 - l / v) : 2 * s / (1 + s), v };
  }

  function toHex({ h, s, v }) {
    const channel = n => {
      const k = (n + h / 60) % 6;
      return Math.round(255 * v * (1 - s * clamp(Math.min(k, 4 - k))) + 1e-9);
    };
    return AuraMonet.rgbToHex(channel(5), channel(3), channel(1));
  }

  // Monet inherits the preset surface rather than generating one. Both
  // preview rows are visible at once, so a computed root style gives only half.
  // Values are checked against md3e-tokens.css in the palette preview tests.
  const presetSurfaces = {
    'pixel-blue': ['#f8f9fc', '#111318'],
    'sage-green': ['#f7faf6', '#101511'],
    terracotta: ['#fcf8f6', '#171210'],
    lavender: ['#faf8fd', '#141218'],
    monochrome: ['#f9f9fa', '#121213'],
    'violet-iris': ['#f9f8fe', '#13121a'],
    'ochre-amber': ['#fcf9f3', '#17140e'],
  };

  function create() {
    const el = name => document.getElementById('accent' + name);
    const trigger = document.getElementById('customAccentPicker');
    const form = el('Dialog'), scrim = el('Scrim'), wheel = el('Wheel'), marker = el('Marker');
    const hexField = el('Hex'), brightness = el('Value'), apply = el('Apply');
    const srgb = ['R', 'G', 'B'].map(el), hsl = ['H', 'S', 'L'].map(el);
    const fields = [...srgb, ...hsl, hexField];
    // A change/blur after input must not parse the rounded display values again.
    const displayed = new Map();
    const schemes = ['Light', 'Dark'].map(name => {
      const row = el(name);
      const variables = new Map();
      return {
        mode: name.toLowerCase(),
        tiles: Array.from(row.querySelectorAll('[data-role]'), tile => ({ tile, code: tile.querySelector('code') })),
        setVar(key, value) {
          if (variables.get(key) === value) return;
          row.style.setProperty(key, value);
          variables.set(key, value);
        },
        surfaceRatio: el(name + 'SurfaceRatio'), textRatio: el(name + 'TextRatio'),
        edgeNote: el(name + 'EdgeNote'),
      };
    });
    let draft, original, openedWithMonet, submit, pointer = null, lastHex;
    let previewFrame = null, previewHex = null;
    const keepsMonet = hex => openedWithMonet && hex === original;

    function showColor(node, hex) {
      node.style.backgroundColor = hex;
      node.style.color = AuraColorSpace.ink(hex);
      node.querySelector('strong').textContent = hex.toUpperCase();
    }

    function validate(errors) {
      apply.disabled = errors.length > 0;
      el('Invalid').hidden = !apply.disabled;
      for (const field of fields) {
        if (errors.includes(field)) field.setAttribute('aria-invalid', 'true');
        else field.removeAttribute('aria-invalid');
      }
    }

    // Never round a value just below a contrast threshold up to that threshold.
    function ratioLabel(fill, other, threshold) {
      const ratio = AuraColorSpace.contrast(fill, other);
      const display = ratio < threshold ? Math.min(ratio, threshold - 0.01) : ratio;
      return display.toFixed(2) + ':1';
    }

    function render(source = null, deferPreview = false) {
      validate([]);
      const {h, s, v} = draft;
      const hex = toHex(draft);
      const theta = h * Math.PI / 180;
      marker.style.left = `${50 + 50 * s * Math.sin(theta)}%`;
      marker.style.top = `${50 - 50 * s * Math.cos(theta)}%`;
      form.style.setProperty('--accent-color', hex);
      form.style.setProperty('--accent-full', toHex({h,s,v:1}));
      form.style.setProperty('--accent-darkness', String(1 - v));
      if (source !== brightness) brightness.value = String(Math.round(v * 1000) / 10);
      el('ValueText').textContent = `${Math.round(v * 100)}%`;
      if (source !== srgb) rgb(hex).forEach((n,i) => { srgb[i].value = String(n); });
      if (source !== hsl) {
        const light = v * (1 - s / 2);
        const saturation = light > 0 && light < 1 ? (v - light) / Math.min(light, 1 - light) : 0;
        [Math.round(h) % 360, Math.round(saturation * 100), Math.round(light * 100)]
          .forEach((n,i) => { hsl[i].value = String(n); });
      }
      if (source !== hexField) hexField.value = hex.toUpperCase();
      for (const field of fields) displayed.set(field, field.value);
      // The draft and form stay synchronous, even if Apply precedes the next frame.
      if (lastHex !== hex) {
        lastHex = hex;
        showColor(el('After'), hex);
      }
      if (deferPreview && typeof requestAnimationFrame === 'function') {
        if (previewFrame === null && previewHex !== hex) {
          previewFrame = requestAnimationFrame(() => {
            previewFrame = null;
            paintPreview();
          });
        }
      } else {
        flushPreview();
      }
    }

    function cancelPreview() {
      if (previewFrame === null) return;
      cancelAnimationFrame(previewFrame);
      previewFrame = null;
    }

    function flushPreview() {
      cancelPreview();
      paintPreview();
    }

    function paintPreview() {
      const hex = lastHex;
      if (previewHex === hex) return;
      previewHex = hex;
      for (const { mode, setVar, tiles, surfaceRatio, textRatio, edgeNote } of schemes) {
        const colors = AuraMonet.scheme(hex, mode, keepsMonet(hex));
        const dark = mode === 'dark';
        const surfaces = presetSurfaces[document.documentElement.dataset.seed] ?? presetSurfaces['pixel-blue'];
        const fill = colors['--md-sys-color-primary'];
        const edge = colors['--aura-accent-edge'];
        const surface = colors['--md-sys-color-surface'] ?? surfaces[dark ? 1 : 0];
        const control = colors['--aura-accent-control'];
        const surfaceLabel = ratioLabel(fill, surface, 3);
        const textLabel = ratioLabel(fill, colors['--md-sys-color-on-primary'], 4.5);
        if (surfaceRatio.textContent !== surfaceLabel) surfaceRatio.textContent = surfaceLabel;
        if (textRatio.textContent !== textLabel) textRatio.textContent = textLabel;
        if (edgeNote.hidden !== (edge === 'transparent')) edgeNote.hidden = edge === 'transparent';
        setVar('--preview-surface', surface);
        setVar('--preview-surface-ink', colors['--md-sys-color-on-surface'] ?? (dark ? '#e3e5eb' : '#1b1c1f'));
        setVar('--preview-active-track', colors['--aura-accent-track'] ?? control);
        setVar('--preview-track', colors['--md-sys-color-surface-container-highest'] ?? (dark ? '#333741' : '#e0e4ec'));
        setVar('--preview-thumb', colors['--aura-accent-thumb'] ?? control);
        setVar('--preview-edge', edge);
        setVar('--preview-ink', colors['--aura-accent-ink']);
        setVar('--preview-control', control);
        for (const swatch of tiles) {
          const { tile, code } = swatch;
          const role = tile.dataset.role;
          const background = colors['--md-sys-color-' + role];
          const ink = colors['--md-sys-color-on-' + role];
          // CSSOM serializes HEX as rgb(); compare the original role values instead.
          if (swatch.background !== background) {
            tile.style.backgroundColor = background;
            code.textContent = background.toUpperCase();
            swatch.background = background;
          }
          if (swatch.ink !== ink) {
            tile.style.color = ink;
            swatch.ink = ink;
          }
        }
      }
    }

    function syncColumn(group) {
      if (group.every(field => displayed.get(field) === field.value)) return;
      if (group[0] === hexField) {
        const digits = hexField.value.trim().replace(/^#/, '');
        if (!/^(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(digits)) {
          displayed.delete(hexField);
          return validate([hexField]);
        }
        const expanded = digits.length === 3 ? digits.replace(/./g, '$&$&') : digits;
        draft = fromRgb(rgb('#' + expanded), draft.h);
        render(hexField);
        return;
      }
      const max = group === srgb ? [255,255,255] : [360,100,100];
      const errors = group.filter((field,i) => !/^\d+$/.test(field.value) || Number(field.value) > max[i]);
      if (errors.length) {
        for (const field of errors) displayed.delete(field);
        return validate(errors);
      }
      const values = group.map(field => Number(field.value));
      draft = group === srgb ? fromRgb(values, draft.h) : fromHsl(values[0], values[1] / 100, values[2] / 100);
      render(group);
    }

    for (const group of [srgb, hsl, [hexField]]) {
      const sync = event => { if (!event.isComposing) syncColumn(group); };
      for (const field of group) {
        for (const type of ['input', 'compositionend', 'change', 'blur']) field.addEventListener(type, sync);
      }
    }
    hexField.addEventListener('blur', () => {
      if (apply.disabled) return;
      hexField.value = lastHex.toUpperCase();
      displayed.set(hexField, hexField.value);
    });
    brightness.addEventListener('input', () => {
      draft.v = clamp(Number(brightness.value) / 100);
      render(brightness);
    });

    function point(event, deferPreview = false) {
      if (pointer !== event.pointerId) return;
      const rect = wheel.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = (event.clientX - rect.left) * 2 / rect.width - 1;
      const y = (event.clientY - rect.top) * 2 / rect.height - 1;
      draft.s = clamp(Math.hypot(x, y));
      if (draft.s) draft.h = wrap(Math.atan2(x, -y) * 180 / Math.PI);
      render(null, deferPreview);
    }
    function release() {
      const id = pointer;
      pointer = null;
      if (id !== null && wheel.hasPointerCapture(id)) wheel.releasePointerCapture(id);
    }
    wheel.addEventListener('pointerdown', event => {
      if (pointer !== null || event.button !== 0 || !submit) return;
      pointer = event.pointerId;
      wheel.setPointerCapture(pointer);
      wheel.focus({preventScroll:true});
      point(event);
    });
    wheel.addEventListener('pointermove', event => point(event, true));
    for (const type of ['pointerup','pointercancel','lostpointercapture']) {
      wheel.addEventListener(type, event => {
        if (pointer !== event.pointerId) return;
        release();
        flushPreview();
      });
    }
    wheel.addEventListener('keydown', event => {
      const step = event.shiftKey ? 10 : 1;
      switch (event.key) {
        case 'ArrowRight': draft.h = wrap(draft.h + step); break;
        case 'ArrowLeft': draft.h = wrap(draft.h - step); break;
        case 'ArrowUp': draft.s = clamp(draft.s + step / 100); break;
        case 'ArrowDown': draft.s = clamp(draft.s - step / 100); break;
        default: return;
      }
      event.preventDefault();
      render();
    });

    function reset() {
      release();
      draft = fromRgb(rgb(original));
      render();
    }
    function close() {
      if (!submit) return;
      submit = null;
      cancelPreview();
      release();
      AuraModal.close(scrim);
    }
    el('Reset').addEventListener('click', reset);
    el('Cancel').addEventListener('click', close);
    scrim.addEventListener('click', event => { if (event.target === scrim) close(); });
    document.addEventListener('keydown', event => {
      if (!submit || event.isComposing || event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
    }, true);
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!submit || apply.disabled) return;
      const commit = submit, hex = lastHex;
      // Compare the final sRGB bytes, not edit events or the latest remote state.
      const unchanged = keepsMonet(hex);
      close();
      if (!unchanged) commit(hex);
    });
    function open(hex, monet, commit) {
      if (submit) return;
      lastHex = previewHex = null; // The same HEX can reopen with a different source or preset.
      original = hex.toLowerCase();
      openedWithMonet = Boolean(monet);
      showColor(el('Before'), hex);
      el('MonetNote').hidden = !monet;
      reset();
      AuraModal.open(scrim, wheel, trigger);
      if (!scrim.hidden) submit = commit;
      form.scrollTop = 0;
    }
    return {open, close};
  }
  return { create };
})();