// Keep device-specific names local. Only known, built-in families can produce a URL.
const AuraFontFamily = (() => {
  const parse = AuraSettingsSchema.fontStack;
  const defaultCatalogue = [
    'Google+Sans:opsz,wght@17..18,400;17..18,500;17..18,600;17..18,700',
    ...['Noto+Sans+JP', 'Noto+Sans+SC', 'Noto+Sans+TC', 'Noto+Sans'].map(name => name + ':wght@400;500;600;700'),
  ];
  // One variable stylesheet per selected family, independent of slider changes.
  const catalogue = defaultCatalogue.map(spec => {
    const name = spec.split(':')[0];
    return name + (name === 'Google+Sans' ? ':opsz,wght@17..18,400..700' : ':wght@100..900');
  });
  const links = new Map();
  let webReady = false;

  function requested(value) {
    const families = AuraSettingsSchema.fontFamilies(value) || [];
    const names = new Set(families.map(f => f.toLowerCase()));
    return catalogue.filter(spec => names.has('"' + spec.split(':')[0].replaceAll('+', ' ').toLowerCase() + '"'));
  }

  // Default mode keeps the original single stylesheet. During preview retain
  // active faces, then reuse any matching draft links on commit.
  function reconcile(state, draft = '') {
    if (!webReady) return;
    const wanted = new Set(state.customFontEnabled
      ? [...requested(state.customFontFamily), ...requested(draft)]
      : [defaultCatalogue.join('&family=')]);
    for (const [spec, link] of links) {
      if (wanted.has(spec)) continue;
      link.remove();
      links.delete(spec);
    }
    for (const spec of wanted) {
      if (links.has(spec)) continue;
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://fonts.googleapis.com/css2?family=' + spec + '&display=swap';
      links.set(spec, link);
      document.head.append(link);
    }
  }

  const roles = ['body', 'medium', 'semibold', 'bold'];

  // Keep the original 400/500/600/700 hierarchy. These are CSS requests,
  // not a claim about the faces the platform found for a particular glyph.
  function setWeights(node, base, bold) {
    return roles.map((role, index) => {
      const weight = Math.min(900, Math.max(bold ? 700 : 100, base + index * 100));
      node.style.setProperty('--aura-weight-' + role, String(weight));
      return weight;
    });
  }

  function baseWeight(state) {
    const n = state.customFontWeight;
    return Number.isInteger(n) && n >= 100 && n <= 900 ? n : 400;
  }

  // A draft belongs to one field. Its baseline changes only when the saved
  // value changes, never on unrelated broadcasts or on an IME candidate.
  function bindField({ input, conflict, failed, current, read, preview, save, changed, enabled, start }) {
    let baseline = current();
    let dirty = false;
    let composing = false;
    let pendingBlur = false;
    let sending;
    let queued;
    let attempt = 0;

    const editing = () => dirty || composing;
    const blocked = () => !conflict.hidden || !failed.hidden;
    function discard() {
      dirty = composing = pendingBlur = false;
      queued = undefined;
      conflict.hidden = failed.hidden = true;
      baseline = current();
      input.value = String(baseline);
      preview(baseline, false);
    }

    function render() {
      dirty = input.value !== String(current()) || sending !== undefined;
      queued = undefined;
      if (!dirty) conflict.hidden = failed.hidden = true;
      preview(read(), dirty);
      changed();
    }

    function sync() {
      const next = current();
      const acknowledged = next === sending;
      if (acknowledged) sending = undefined;
      if ((!editing() && sending === undefined) || (!composing && read() === next && sending === undefined)) return discard();
      if ((next !== baseline && !acknowledged) || !enabled()) {
        conflict.hidden = false;
        failed.hidden = true;
      }
      baseline = next;
      // Do not rewrite an active composition, including when another tab disables fonts.
      if (!composing) preview(read(), dirty);
    }

    function submit(explicit = false) {
      if (!dirty || composing || !enabled() || (blocked() && !explicit)) return;
      const value = read();
      if (value === null || value === sending) return;
      // Coalesce quick successive slider/keyboard commits behind our own
      // pending write, but never replay them across another tab's conflict.
      if (sending !== undefined) {
        queued = value;
        return;
      }
      if (value === current()) {
        discard();
        changed();
        return;
      }
      send(value, () => save(value));
    }

    async function send(value, write) {
      const id = ++attempt;
      sending = value;
      const result = await write();
      if (attempt !== id) return;
      sending = undefined;
      const followUp = queued;
      queued = undefined;
      if (result === 'saved' && current() === value) {
        if (dirty && read() === value && !composing) discard();
        else if (followUp !== undefined && read() === followUp) submit();
      } else if (editing()) {
        if (result !== 'failed') conflict.hidden = false;
        failed.hidden = !conflict.hidden || result !== 'failed';
        changed();
      }
    }

    function keydown(event) {
      if (event.key !== 'Escape' && event.key !== 'Enter') return;
      if (composing || event.isComposing || event.keyCode === 229) {
        event.stopPropagation();
        return;
      }
      if (event.key === 'Escape' && !dirty) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (event.key === 'Escape') {
        discard();
        changed();
      } else submit(true);
    }

    input.addEventListener('compositionstart', () => {
      pendingBlur = false;
      composing = true;
      start?.();
      changed();
    });
    input.addEventListener('compositionend', () => {
      if (!composing) return;
      composing = false;
      render();
      if (pendingBlur) submit();
      pendingBlur = false;
    });
    input.addEventListener('input', event => {
      if (!composing && !event.isComposing) render();
    });
    input.addEventListener('blur', () => {
      if (composing) pendingBlur = true;
      else submit();
    });
    input.addEventListener('keydown', keydown);
    return {
      sync, editing, render, keydown, send,
      submit: () => submit(),
      canCombine: () => dirty && !blocked() && !composing && sending === undefined && read() !== null,
      leave() { if (!blocked() && sending === undefined) discard(); },
    };
  }

  function apply(state) {
    const style = document.documentElement.style;
    setWeights(document.documentElement, state.customFontEnabled ? baseWeight(state) : 400, state.a11yBoldText);
    if (state.customFontEnabled) {
      style.setProperty('--aura-font-family', parse(state.customFontFamily) || 'system-ui');
    } else {
      style.removeProperty('--aura-font-family');
    }
  }

  // The onboarding gate in app.js is the only entry point for external fonts.
  function startWebFonts(state) {
    webReady = true;
    reconcile(state);
  }

  function bind({ $, state, saveFont, updateSliderTrack }) {
    const toggle = $('customFontEnabledSwitch');
    const editor = $('customFontEditor');
    const input = $('customFontFamilyInput');
    const field = $('customFontWeightInput');
    const range = $('customFontWeightRange');
    const sample = $('customFontSample');
    const savedLabel = $('customFontSaved');
    const toggleError = $('customFontToggleError');
    const labels = [$('fontWeightBody'), $('fontWeightMedium'), null, $('fontWeightBold')];
    let timer;

    const enabled = () => state.customFontEnabled === true;
    const editing = () => family.editing() || weight.editing();
    function visibility() {
      const paused = !enabled() && editing();
      editor.hidden = !enabled() && !paused;
      $('customFontPaused').hidden = !paused;
    }

    function changed() {
      savedLabel.hidden = true;
      visibility();
    }

    // Writes are conditional on the values reviewed in this page. Never
    // write the family as a side effect of changing just the switch.
    async function write(patch) {
      const expected = { customFontEnabled: enabled() };
      for (const key of Object.keys(patch)) expected[key] = state[key];
      savedLabel.hidden = true;
      const switching = Object.hasOwn(patch, 'customFontEnabled');
      if (switching) toggleError.hidden = true;
      const result = await saveFont(patch, expected);
      if (switching) {
        toggle.checked = enabled();
        toggleError.hidden = result !== 'failed';
      }
      const matches = Object.keys(patch).every(key => state[key] === patch[key]);
      if (result === 'saved' && matches && enabled() && !editing()) savedLabel.hidden = false;
      return result;
    }

    const family = bindField({
      input, enabled, changed,
      conflict: $('customFontConflict'), failed: $('customFontFailed'),
      current: () => parse(state.customFontFamily) === null ? '' : state.customFontFamily,
      read: () => parse(input.value) === null ? null : input.value.trim(),
      start() { clearTimeout(timer); },
      preview(value, dirty) {
        clearTimeout(timer);
        $('customFontError').hidden = value !== null;
        input.setAttribute('aria-invalid', String(value === null));
        const stack = value === null ? null : parse(value);
        sample.style.fontFamily = stack === null ? 'var(--aura-font-family)' : stack || 'system-ui';
        if (enabled() && dirty && stack) {
          timer = setTimeout(() => reconcile(state, input.value), 400);
        } else reconcile(state);
      },
      save: customFontFamily => write({ customFontFamily }),
    });

    const weight = bindField({
      input: field, enabled, changed,
      conflict: $('customFontWeightConflict'), failed: $('customFontWeightFailed'),
      current: () => baseWeight(state),
      read() {
        const raw = field.value.trim();
        if (!raw) return 400;
        return /^\d{3}$/.test(raw) && +raw >= 100 && +raw <= 900 ? +raw : null;
      },
      preview(value) {
        const n = value ?? baseWeight(state);
        $('customFontWeightError').hidden = value !== null;
        field.setAttribute('aria-invalid', String(value === null));
        range.value = String(n);
        updateSliderTrack(range);
        const weights = setWeights(sample, n, state.a11yBoldText);
        labels.forEach((label, i) => {
          if (label) label.textContent = String(weights[i]);
        });
        $('customFontWeightBoldHint').hidden = !state.a11yBoldText;
      },
      save: customFontWeight => write({ customFontWeight }),
    });

    function syncWeight() {
      apply(state);
      weight.sync();
    }

    function sync() {
      syncWeight();
      toggle.checked = enabled();
      if (!enabled()) reconcile(state);
      family.sync();
      changed();
    }

    function discard() {
      family.leave();
      weight.leave();
      changed();
    }

    // The range represents precise typed values, but gestures use 100 steps.
    function slide(n) {
      const value = String(Math.max(100, Math.min(900, n)));
      if (field.value === value) {
        range.value = value;
        return;
      }
      field.value = value;
      weight.render();
    }
    range.addEventListener('input', () => slide(Math.round(+range.value / 100) * 100));
    range.addEventListener('change', weight.submit);
    range.addEventListener('blur', weight.submit);
    range.addEventListener('keydown', event => {
      const n = +range.value;
      switch (event.key) {
        case 'ArrowRight': case 'ArrowUp': case 'PageUp': slide((Math.floor(n / 100) + 1) * 100); break;
        case 'ArrowLeft': case 'ArrowDown': case 'PageDown': slide((Math.ceil(n / 100) - 1) * 100); break;
        case 'Home': slide(100); break;
        case 'End': slide(900); break;
        default: return weight.keydown(event);
      }
      event.preventDefault();
      event.stopPropagation();
    });
    range.addEventListener('keyup', weight.submit);

    toggle.addEventListener('mousedown', event => {
      if (event.button === 0 && document.activeElement === input) event.preventDefault();
    });
    toggle.addEventListener('change', () => {
      const focused = document.activeElement === input;
      const patch = { customFontEnabled: toggle.checked };
      if (focused && enabled() && family.canCombine()) {
        patch.customFontFamily = input.value.trim();
        family.send(patch.customFontFamily, () => write(patch));
      } else void write(patch);
      if (focused) toggle.focus({ preventScroll: true });
    });
    sync();
    return { sync, discard, syncWeight };
  }

  return { apply, startWebFonts, bind };
})();
