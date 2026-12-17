/**
 * Lightweight Material Design 3 Expressive (MD3E) Web Components
 * MV3-compliant (no external CDN scripts, zero eval)
 * Implements: <md-icon>, <md-ripple>, <md-switch>
 */

class MdIcon extends HTMLElement {
  connectedCallback() {
    this.classList.add('material-symbols-rounded');
    this.setAttribute('aria-hidden', 'true');
    if (!this.style.fontFamily) {
      this.style.fontFamily = "'Material Symbols Rounded'";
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
      wave.style.opacity = '0.16';
      wave.style.transform = 'scale(0)';
      wave.style.transition = 'transform 460ms cubic-bezier(0.2, 0, 0, 1), opacity 460ms ease';
      this.appendChild(wave);

      requestAnimationFrame(() => {
        wave.style.transform = 'scale(1)';
        wave.style.opacity = '0';
      });

      setTimeout(() => wave.remove(), 480);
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
    this.addEventListener('keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        this.toggle();
      }
    });
  }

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
          outline: none;
        }
        .track {
          position: relative;
          width: 52px;
          height: 32px;
          border-radius: 9999px;
          background: var(--md-sys-color-surface-container-highest, #e0e4ec);
          border: 2px solid var(--md-sys-color-outline, #74777f);
          box-sizing: border-box;
          transition: background-color 240ms ease, border-color 240ms ease;
        }
        :host([checked]) .track {
          background: var(--md-sys-color-primary, #1a73e8);
          border-color: var(--md-sys-color-primary, #1a73e8);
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
          transition: transform 340ms var(--md-sys-motion-spring-spatial-fast, cubic-bezier(0.2, 0, 0, 1)),
                      width 240ms ease, height 240ms ease, background-color 200ms ease;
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
          background: var(--md-sys-color-primary, #1a73e8);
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
