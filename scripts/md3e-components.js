/**
 * Lightweight Material Design 3 Expressive (MD3E) Web Components
 * MV3-compliant (no external CDN scripts, zero eval)
 * Implements: <md-icon>, <md-ripple>, <md-switch>
 */

class MdIcon extends HTMLElement {
  // Ligatures are sequences of ordinary letters: CSS fallback alone cannot
  // distinguish a missing icon name from a sequence of supported letters.
  static coreNames = new Set([
    'accessibility_new', 'add', 'apps', 'arrow_back', 'arrow_selector_tool', 'auto_awesome',
    'backup', 'bookmark', 'calculate', 'calendar_month', 'chat', 'check',
    'chevron_left', 'chevron_right', 'close', 'cloud', 'code', 'delete',
    'description', 'download', 'edit', 'edit_note', 'expand_more', 'explore',
    'favorite', 'folder', 'forum', 'forward_10', 'gesture', 'graphic_eq',
    'headphones', 'image', 'keep', 'keep_off', 'lightbulb', 'link_off',
    'live_tv', 'mail', 'map', 'more_vert', 'movie', 'music_note',
    'newspaper', 'north_west', 'open_in_new', 'palette', 'pause', 'photo_library',
    'play_arrow', 'play_circle', 'podcasts', 'public', 'push_pin', 'refresh',
    'replay_10', 'restart_alt', 'rocket_launch', 'school', 'science', 'search',
    'settings', 'shopping_bag', 'shuffle', 'skip_next', 'skip_previous', 'smart_toy',
    'sports_esports', 'star', 'sticky_note_2', 'terminal', 'today', 'translate',
    'upload', 'upload_file', 'volume_off', 'volume_up', 'wallpaper', 'work',
  ]);

  connectedCallback() {
    this.classList.add('material-symbols-rounded');
    this.setAttribute('aria-hidden', 'true');
    if (!this.style.fontFamily) {
      this.style.fontFamily = MdIcon.coreNames.has(this.textContent.trim())
        ? "'Aura Symbols Core'" : "'Material Symbols Rounded'";
      this.style.fontWeight = 'normal';
      this.style.fontStyle = 'normal';
      this.style.lineHeight = '1';
      this.style.display = 'inline-flex';
      this.style.alignItems = 'center';
      this.style.justifyContent = 'center';
      this.style.userSelect = 'none';
    }
  }
}

class MdRipple extends HTMLElement {
  connectedCallback() {
    this.style.position = 'absolute';
    this.style.inset = '0';
    this.style.borderRadius = 'inherit';
    this.style.overflow = 'hidden';
    this.style.pointerEvents = 'none';

    const parent = this.parentElement;
    if (!parent) return;

    this._surface = parent;
    this._onPointerDown = (e) => {
      if (e.button !== 0 || !e.isPrimary || parent.matches(':disabled, [aria-disabled="true"]') ||
          document.documentElement.dataset.motion === 'off') return;
      const rect = parent.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height) * 2.1;
      const x = e.clientX - rect.left - size / 2;
      const y = e.clientY - rect.top - size / 2;

      const wave = document.createElement('span');
      wave.style.position = 'absolute';
      wave.style.left = `${x}px`;
      wave.style.top = `${y}px`;
      wave.style.width = `${size}px`;
      wave.style.height = `${size}px`;
      wave.style.borderRadius = '50%';
      wave.style.background = 'currentColor';
      wave.className = 'md3e-ripple-wave';
      this.appendChild(wave);
      const animation = wave.getAnimations()[0];
      const remove = () => wave.remove();
      if (animation) animation.finished.then(remove, remove);
      else remove();
    };
    parent.addEventListener('pointerdown', this._onPointerDown);
  }

  disconnectedCallback() {
    this._surface?.removeEventListener('pointerdown', this._onPointerDown);
    this._surface = null;
    this._onPointerDown = null;
  }
}

class MdSwitch extends HTMLElement {
  static get observedAttributes() {
    return ['checked'];
  }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }

  connectedCallback() {
    this.setAttribute('role', 'switch');
    this.tabIndex = 0;
    this.render();
    this.addEventListener('click', this.toggle);
    this.addEventListener('keydown', this.onKeyDown);
  }

  disconnectedCallback() {
    this.removeEventListener('click', this.toggle);
    this.removeEventListener('keydown', this.onKeyDown);
  }

  onKeyDown = (e) => {
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || (e.key !== ' ' && e.key !== 'Enter')) return;
    e.preventDefault();
    if (!e.repeat) this.toggle();
  };

  attributeChangedCallback() {
    this.updateState();
  }

  get checked() {
    return this.hasAttribute('checked');
  }

  set checked(val) {
    if (val) this.setAttribute('checked', '');
    else this.removeAttribute('checked');
    this.updateState();
  }

  toggle = () => {
    this.checked = !this.checked;
    this.dispatchEvent(new Event('change', { bubbles: true }));
  };

  render() {
    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: inline-flex;
          align-items: center;
          cursor: pointer;
          border-radius: var(--md-sys-shape-corner-full, 9999px);
          flex: none;
        }
        :host(:focus-visible) {
          outline: 2px solid var(--aura-control-focus, currentColor);
          outline-offset: 2px;
        }
        .track {
          position: relative;
          width: 52px;
          height: 32px;
          border-radius: 9999px;
          background: var(--md-sys-color-surface-container-highest, #e0e4ec);
          border: 2px solid var(--md-sys-color-outline, #74777f);
          box-sizing: border-box;
          transition: background-color calc(240ms * var(--motion-scale, 1)) ease, border-color calc(240ms * var(--motion-scale, 1)) ease;
        }
        :host([checked]) .track {
          background: var(--md-sys-color-primary, #1a73e8);
          border-color: var(--aura-accent-outline, var(--md-sys-color-primary, #1a73e8));
        }
        .thumb {
          position: absolute;
          top: 50%;
          left: 6px;
          width: 16px;
          height: 16px;
          border-radius: 50%;
          background: var(--md-sys-color-outline, #74777f);
          transform: translateY(-50%);
          box-shadow: 0 0 0 0 transparent;
          transition: box-shadow calc(var(--md-sys-motion-duration-feedback, 160ms) * var(--motion-scale, 1)) ease,
                      transform calc(340ms * var(--motion-scale, 1)) var(--md-sys-motion-spring-spatial-fast, cubic-bezier(0.2, 0, 0, 1)),
                      width calc(240ms * var(--motion-scale, 1)) ease, height calc(240ms * var(--motion-scale, 1)) ease, background-color calc(200ms * var(--motion-scale, 1)) ease;
        }
        :host(:hover) .thumb {
          box-shadow: 0 0 0 6px color-mix(in srgb, var(--md-sys-color-on-surface) 10%, transparent);
        }
        :host(:active) .thumb {
          box-shadow: 0 0 0 8px color-mix(in srgb, var(--md-sys-color-on-surface) 16%, transparent);
        }
        :host([checked]) .thumb {
          width: 24px;
          height: 24px;
          left: 2px;
          background: var(--md-sys-color-on-primary, #ffffff);
          transform: translate(22px, -50%);
        }
      </style>
      <div class="track"><div class="thumb"></div></div>
    `;
    this.updateState();
  }

  updateState() {
    this.setAttribute('aria-checked', String(this.checked));
  }
}


class MdLinearProgress extends HTMLElement {
  static get observedAttributes() {
    return ['indeterminate', 'value', 'max'];
  }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }

  connectedCallback() {
    this.setAttribute('role', 'progressbar');
    this.render();
    this.updateState();
  }

  attributeChangedCallback() {
    this.updateState();
  }

  render() {
    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
          width: 100%;
          height: 4px;
          border-radius: 9999px;
          overflow: hidden;
          position: relative;
          background: var(--md-sys-color-surface-container-highest, #e0e4ec);
        }
        :host([hidden]) {
          display: none !important;
        }
        .bar {
          position: absolute;
          top: 0;
          bottom: 0;
          left: 0;
          border-radius: 9999px;
          background: var(--aura-accent-control, var(--md-sys-color-primary, #1a73e8));
          transform-origin: left center;
        }
        .bar--1, .bar--2 {
          display: none;
        }
        :host([indeterminate]) .bar--det {
          display: none;
        }
        :host([indeterminate]) .bar--1 {
          display: block;
          animation: md3e-indet-1 2s cubic-bezier(0.65, 0.815, 0.735, 0.395) infinite;
        }
        :host([indeterminate]) .bar--2 {
          display: block;
          animation: md3e-indet-2 2s cubic-bezier(0.165, 0.84, 0.44, 1) 1.15s infinite;
        }
        :host([indeterminate]) .bar--1, :host([indeterminate]) .bar--2 {
          animation-duration: calc(2s / max(.05, var(--motion-scale, 1)));
        }
        :host-context([data-motion="off"]) .bar--1,
        :host-context([data-motion="off"]) .bar--2 { animation: none; }

        @keyframes md3e-indet-1 {
          0%   { left: -35%; right: 100%; }
          60%  { left: 100%; right: -90%; }
          100% { left: 100%; right: -90%; }
        }
        @keyframes md3e-indet-2 {
          0%   { left: -200%; right: 100%; }
          60%  { left: 107%; right: -8%; }
          100% { left: 107%; right: -8%; }
        }
      </style>
      <div class="bar bar--det"></div>
      <div class="bar bar--1"></div>
      <div class="bar bar--2"></div>
    `;
  }

  updateState() {
    if (!this.shadowRoot) return;
    const indet = this.hasAttribute('indeterminate');
    const det = this.shadowRoot.querySelector('.bar--det');
    if (indet) {
      this.removeAttribute('aria-valuenow');
      return;
    }
    const max = Number(this.getAttribute('max')) || 1;
    const val = Math.max(0, Math.min(max, Number(this.getAttribute('value')) || 0));
    this.setAttribute('aria-valuenow', String(val));
    this.setAttribute('aria-valuemax', String(max));
    if (det) det.style.width = `${(val / max) * 100}%`;
  }
}

if (!customElements.get('md-icon')) customElements.define('md-icon', MdIcon);
if (!customElements.get('md-ripple')) customElements.define('md-ripple', MdRipple);
if (!customElements.get('md-switch')) customElements.define('md-switch', MdSwitch);
if (!customElements.get('md-linear-progress')) customElements.define('md-linear-progress', MdLinearProgress);
