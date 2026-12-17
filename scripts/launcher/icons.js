// The image tab owns a local draft independently of the visible address field.
const AuraLinkIcons = (() => {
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
    if (b.iconType === 'image' && (a.iconValue || b.iconValue)) return a.iconValue === b.iconValue;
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

  return { imageDraft, update };
})();
