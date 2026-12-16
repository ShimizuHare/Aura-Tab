// One modal at a time. Restore each sibling's previous inert state on close.
globalThis.AuraModal = (() => {
  let active = null;

  function cycleTab(event) {
    if (!active || event.key !== 'Tab' || event.isComposing || event.defaultPrevented) return;
    const { scrim } = active;
    const controls = [...scrim.querySelectorAll('button, input, select, textarea, a[href], [tabindex]')]
      .filter(node => node.tabIndex >= 0 && !node.disabled && node.getClientRects().length);
    const current = document.activeElement;
    const boundary = event.shiftKey ? controls[0] : controls.at(-1);
    if (controls.includes(current) && current !== boundary) return;
    event.preventDefault();
    const next = event.shiftKey ? controls.at(-1) : controls[0];
    next?.focus();
  }

  function open(scrim, initial, trigger, fallback) {
    if (active) return;
    const previous = Array.from(document.body.children)
      .filter(node => node !== scrim && !node.contains(scrim) && node.tagName !== 'SCRIPT' && node.id !== 'auraCursor')
      .map(node => [node, node.inert]);
    active = { scrim, previous, trigger, fallback };
    scrim.hidden = false;
    initial.focus({ preventScroll: true });
    for (const [node] of previous) node.inert = true;
  }

  function close(scrim) {
    scrim.hidden = true;
    if (active?.scrim !== scrim) return;
    const { previous, trigger, fallback } = active;
    active = null;
    for (const [node, inert] of previous) node.inert = inert;
    if (trigger?.isConnected && !trigger.disabled) trigger.focus({ preventScroll: true });
    if (document.activeElement !== trigger) fallback?.();
  }

  document.addEventListener('keydown', cycleTab, true);
  return { open, close };
})();
