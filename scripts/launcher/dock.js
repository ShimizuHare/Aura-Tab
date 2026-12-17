// Keep listeners on stable anchors. They always resolve the latest link by entry.
function createAuraDock(root, { normalizeUrl, buildIcon, launch, menu }) {
  let entries = new Map();

  function createEntry() {
    const a = document.createElement('a');
    a.className = 'dock-item';
    const surface = document.createElement('div');
    surface.className = 'dock-item__surface';
    a.appendChild(surface);
    const entry = { a, surface, ripple: document.createElement('md-ripple'), link: null };
    a.addEventListener('click', e => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      launch(entry.link, surface, a.href);
    });
    a.addEventListener('contextmenu', e => {
      e.preventDefault();
      menu(e.clientX, e.clientY, entry.link.id, a);
    });
    return entry;
  }

  return function render(links, target) {
    const next = new Map();
    for (const link of links) {
      if (!link.pinned) continue;
      const entry = entries.get(link.id) || createEntry();
      const { a, surface, ripple, link: prev } = entry;
      if (!prev || prev.url !== link.url) a.href = normalizeUrl(link.url);
      if (!prev || prev.name !== link.name) {
        a.setAttribute('data-tooltip', link.name);
        a.setAttribute('aria-label', link.name);
      }
      if (target === 'blank' && a.target !== '_blank') {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      } else if (target !== 'blank' && a.target) {
        a.removeAttribute('target');
        a.removeAttribute('rel');
      }
      AuraLinkIcons.update(surface, prev, link, buildIcon, 'dock-item__img', ripple);
      entry.link = link;
      next.set(link.id, entry);
    }
    for (const [id, entry] of entries) {
      if (!next.has(id)) root.removeChild(entry.a);
    }
    let index = 0;
    for (const { a } of next.values()) {
      const current = root.children[index++];
      if (current !== a) root.insertBefore(a, current || null);
    }
    entries = next;
  };
}
