// The image tab owns a local draft independently of the visible address field.
const AuraLinkIcons = (() => {
  function isSvg(value) {
    if (typeof value !== 'string') return false;
    if (/^data:image\/svg\+xml[;,]/i.test(value)) return true;
    if (!/^https?:\/\//i.test(value)) return false;
    try { return /\.svg$/i.test(new URL(value).pathname); }
    catch { return false; }
  }

  function imageDraft(field) {
    let embedded = '';
    function reset(value = '') {
      embedded = /^data:/i.test(value) ? value : '';
      field.value = embedded ? '' : value;
    }
    return {
      reset,
      input() {
        embedded = '';
        const value = field.value.trim();
        if (/^data:/i.test(value)) reset(value);
      },
      read: () => field.value.trim() || embedded,
    };
  }

  function sameSource(a, b) {
    if (!a || a.iconType !== b.iconType || a.iconColor !== b.iconColor) return false;
    if (b.iconType === 'material') return a.iconValue === b.iconValue;
    if (b.iconType === 'lawnicon') return a.iconValue === b.iconValue && auraEqual(a.lawniconDef, b.lawniconDef);
    if (b.iconType === 'image' && (a.iconValue || b.iconValue)) return a.iconValue === b.iconValue && a.svgTint === b.svgTint;
    return a.url === b.url;
  }

  // The last child is the icon, including after an image falls back to a monogram.
  function update(host, prev, link, build, imageClass, ripple) {
    if (!sameSource(prev, link)) {
      const { style, node } = build(link, imageClass, 'dock-item__monogram');
      host.setAttribute('style', style);
      if (ripple && prev) host.replaceChild(node, host.lastElementChild);
      else if (ripple) host.append(ripple, node);
      else host.replaceChildren(node);
    } else if (prev.name !== link.name) {
      const icon = host.children[host.children.length - 1];
      if (icon.className === imageClass) icon.alt = link.name || '';
      if (icon.className === 'dock-item__monogram') icon.textContent = (link.name || '?')[0].toUpperCase();
    }
  }

  const ICON_COLORS = {
    primary:   { bg: 'var(--md-sys-color-primary-container)',   fg: 'var(--md-sys-color-on-primary-container)' },
    secondary: { bg: 'var(--md-sys-color-secondary-container)', fg: 'var(--md-sys-color-on-secondary-container)' },
    tertiary:  { bg: 'var(--md-sys-color-tertiary-container)',  fg: 'var(--md-sys-color-on-tertiary-container)' },
    blue:      { bg: '#d3e3fd', fg: '#041e49' },
    green:     { bg: '#c4eed0', fg: '#072711' },
    coral:     { bg: '#ffdad6', fg: '#410002' },
    amber:     { bg: '#ffdea6', fg: '#261900' },
    violet:    { bg: '#eaddff', fg: '#21005d' },
  };

  // The settings importer and editor share one request. A failed load is retryable.
  let library = null;
  function loadLawnicons() {
    if (library) return library;
    const url = typeof chrome !== 'undefined' && chrome.runtime?.getURL
      ? chrome.runtime.getURL('assets/lawnicons.json')
      : 'assets/lawnicons.json';
    library = fetch(url)
      .then(response => {
        if (!response.ok) throw new Error('Lawnicons unavailable');
        return response.json();
      })
      .then(data => {
        if (!Array.isArray(data) || !data.length) throw new Error('Empty Lawnicons library');
        return data;
      })
      .catch(() => {
        library = null;
        return null;
      });
    return library;
  }

  function normalizeUrl(raw) {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return `https://${trimmed}`;
  }

  function getFaviconUrl(siteUrl) {
    try {
      const u = new URL(normalizeUrl(siteUrl));
      return `https://www.google.com/s2/favicons?sz=64&domain_url=${encodeURIComponent(u.origin)}`;
    } catch {
      return '';
    }
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const STROKE_CAPS = ['butt', 'round', 'square'];
  const STROKE_JOINS = ['miter', 'round', 'bevel'];

  function buildLawniconSvg(entry, className = 'lawnicon-svg') {
    const svg = document.createElementNS(SVG_NS, 'svg');
    const vb = entry.v || 192;
    svg.setAttribute('viewBox', `0 0 ${vb} ${vb}`);
    svg.setAttribute('aria-hidden', 'true');
    if (className) svg.setAttribute('class', className);

    for (const p of (entry.p || [])) {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', p.d);
      path.setAttribute('fill', p.f ? 'currentColor' : 'none');
      if (p.e) path.setAttribute('fill-rule', 'evenodd');
      if (p.w === 0) {
        path.setAttribute('stroke', 'none');
      } else {
        path.setAttribute('stroke', 'currentColor');
        path.setAttribute('stroke-width', String(p.w ?? 12));
        path.setAttribute('stroke-linecap', STROKE_CAPS[p.c ?? 1] || 'round');
        path.setAttribute('stroke-linejoin', STROKE_JOINS[p.j ?? 1] || 'round');
      }
      svg.appendChild(path);
    }
    return svg;
  }

  function hasLawnicon(icon) {
    const paths = icon?.lawniconDef?.p;
    return typeof icon?.iconValue === 'string' && icon.iconValue.trim() !== '' &&
      Array.isArray(paths) && paths.length > 0 &&
      paths.every(path => typeof path?.d === 'string' && path.d.trim() !== '');
  }

  function buildLinkIconContent(link, imgClass, monogramClass) {
    const palette = ICON_COLORS[link.iconColor] || ICON_COLORS.primary;
    const style = `--item-bg: ${palette.bg}; --item-fg: ${palette.fg};`;

    if (link.iconType === 'material') {
      const icon = document.createElement('md-icon');
      icon.textContent = link.iconValue || 'public';
      return { style, node: icon };
    }

    if (link.iconType === 'lawnicon') {
      if (hasLawnicon(link)) return { style, node: buildLawniconSvg(link.lawniconDef, 'lawnicon-svg') };
      // A missing selection (including old incomplete records) must stay local.
      const placeholder = document.createElement('md-icon');
      placeholder.textContent = 'image';
      return { style, node: placeholder };
    }

    if (link.iconType === 'image' && link.iconValue) {
      const img = document.createElement('img');
      img.className = imgClass;
      // Keep SVG in the image sandbox. Only reference our own palette filters.
      if (link.svgTint === true && isSvg(link.iconValue) && Object.hasOwn(ICON_COLORS, link.iconColor)) {
        img.style.filter = `url(#aura-svg-${link.iconColor})`;
      }
      img.src = link.iconValue;
      img.alt = link.name || '';
      img.onerror = () => {
        const mono = document.createElement('span');
        mono.className = monogramClass;
        mono.textContent = (img.alt || '?').slice(0, 1).toUpperCase();
        img.replaceWith(mono);
      };
      return { style, node: img };
    }

    const fav = getFaviconUrl(link.url);
    if (fav) {
      const img = document.createElement('img');
      img.className = imgClass;
      img.src = fav;
      img.alt = link.name || '';
      img.onerror = () => {
        const mono = document.createElement('span');
        mono.className = monogramClass;
        mono.textContent = (img.alt || '?').slice(0, 1).toUpperCase();
        img.replaceWith(mono);
      };
      return { style: `--item-bg: var(--md-sys-color-surface-container-highest); --item-fg: var(--md-sys-color-on-surface);`, node: img };
    }

    const mono = document.createElement('span');
    mono.className = monogramClass;
    mono.textContent = (link.name || '?').slice(0, 1).toUpperCase();
    return { style, node: mono };
  }

  return {
    imageDraft, update, isSvg, colors: ICON_COLORS, normalizeUrl,
    buildLinkIconContent, buildLawniconSvg, hasLawnicon, loadLawnicons,
  };
})();
