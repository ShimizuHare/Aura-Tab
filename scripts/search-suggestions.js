// One combobox per page. The app owns settings and navigation, not the preview draft.
function createAuraSearchSuggestions({ searchForm, searchInput, searchClearBtn, searchSuggestions, getConfig, navigate }) {
  const DEBOUNCE_MS = 130;
  const REQUEST_TIMEOUT_MS = 5000;
  let suggestTimer = null;
  let request = null;
  let resumeKey = null;
  let panelDraft = null;
  let restoringFocus = false;
  const closingClicks = new WeakSet();
  let currentSuggestions = [];
  let activeSuggestIdx = -1;
  let suggestDraft = null;
  let suggestKey = null;
  let searchComposing = false;

  function hasWork() {
    return !searchSuggestions.hidden || request !== null || suggestTimer !== null;
  }

  function cancelRequest() {
    if (!request) return;
    const { controller, timeout } = request;
    request = null;
    clearTimeout(timeout);
    controller.abort();
  }

  function invalidateSuggestions(restore = true) {
    if (restore && suggestDraft && searchInput.value === currentSuggestions[activeSuggestIdx]) {
      searchInput.value = suggestDraft.value;
      searchInput.setSelectionRange(suggestDraft.start, suggestDraft.end, suggestDraft.direction);
    }
    suggestDraft = null;
    resumeKey = null;
    panelDraft = null;
    suggestKey = null;
    clearTimeout(suggestTimer);
    suggestTimer = null;
    cancelRequest();
    hideSuggestions();
  }

  function hideSuggestions() {
    currentSuggestions = [];
    activeSuggestIdx = -1;
    if (searchSuggestions.hidden) return;
    searchSuggestions.hidden = true;
    searchInput.setAttribute('aria-expanded', 'false');
    searchInput.removeAttribute('aria-activedescendant');
    searchSuggestions.replaceChildren();
  }

  function submitSearch(query) {
    const q = (query || '').trim();
    if (!q) return;
    invalidateSuggestions(false);
    navigate(q);
  }

  function renderSuggestions(query, list) {
    hideSuggestions();
    if (!list.length) return;
    currentSuggestions = list.slice(0, 7);

    const qLower = query.toLowerCase();
    currentSuggestions.forEach((item, idx) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'search-suggestion-item';
      row.id = 'search-option-' + idx;
      row.tabIndex = -1;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', 'false');
      row.setAttribute('aria-label', item);
      row.addEventListener('mousedown', e => e.preventDefault());

      const ripple = document.createElement('md-ripple');
      const icon = document.createElement('md-icon');
      icon.textContent = 'search';

      const textSpan = document.createElement('span');
      textSpan.className = 'search-suggestion-item__text';
      if (item.toLowerCase().startsWith(qLower)) {
        const matchSpan = document.createElement('span');
        matchSpan.className = 'search-suggestion-item__match';
        matchSpan.textContent = item.slice(0, query.length);
        const restNode = document.createTextNode(item.slice(query.length));
        textSpan.append(matchSpan, restNode);
      } else {
        textSpan.textContent = item;
      }

      const fillBtn = document.createElement('span');
      fillBtn.className = 'search-suggestion-item__fill';
      const fillIcon = document.createElement('md-icon');
      fillIcon.textContent = 'north_west';
      fillBtn.appendChild(fillIcon);
      fillBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        searchInput.value = item;
        searchClearBtn.hidden = false;
        searchInput.focus();
        scheduleSuggestions();
      });

      row.append(ripple, icon, textSpan, fillBtn);
      row.addEventListener('click', () => submitSearch(item));
      searchSuggestions.appendChild(row);
    });

    searchSuggestions.hidden = false;
    searchInput.setAttribute('aria-expanded', 'true');
  }

  function updateSuggestionSelection(next) {
    if (next === activeSuggestIdx) return;
    const items = searchSuggestions.children;
    if (activeSuggestIdx < 0) {
      // Keep the literal input, including whitespace and caret, until the user
      // either dismisses this preview or commits a new edit.
      suggestDraft = {
        value: searchInput.value,
        start: searchInput.selectionStart, end: searchInput.selectionEnd,
        direction: searchInput.selectionDirection,
      };
    } else {
      const previous = items[activeSuggestIdx];
      previous.classList.toggle('is-selected', false);
      previous.setAttribute('aria-selected', 'false');
    }
    activeSuggestIdx = next;
    const row = items[next];
    row.classList.toggle('is-selected', true);
    row.setAttribute('aria-selected', 'true');
    searchInput.setAttribute('aria-activedescendant', row.id);
    searchInput.value = currentSuggestions[next];
    row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  // Recheck before dispatch AND before painting. Cancellation alone cannot
  // prevent a delayed response or JSON parse from completing.
  function canSuggest({ enabled, launcherOpen }) {
    return enabled && !document.hidden && !launcherOpen && !searchComposing;
  }

  function matches(key, config = getConfig()) {
    return key && canSuggest(config) && key.engine === config.engine &&
      key.language === config.language && key.query === searchInput.value.trim();
  }

  async function fetchSuggestions(key) {
    if (key !== suggestKey || !matches(key)) return;
    const controller = new AbortController();
    const pending = { controller, timeout: null };
    request = pending;
    const isCurrent = () => request === pending && matches(key);
    pending.timeout = setTimeout(() => {
      // Release the key even if the transport ignores AbortSignal.
      if (request === pending) invalidateSuggestions();
    }, REQUEST_TIMEOUT_MS);
    try {
      const url = createSuggestionUrl(key.engine, key.query, key.language);
      const res = await fetch(url, { signal: controller.signal });
      if (!isCurrent() || !res.ok || res.status === 204) return;
      const data = await res.json();
      if (!isCurrent()) return;
      const list = Array.isArray(data?.[1]) ? data[1].filter(s => typeof s === 'string' && s.trim()) : [];
      renderSuggestions(key.query, list);
    } catch {
      if (isCurrent()) hideSuggestions();
    } finally {
      clearTimeout(pending.timeout);
      if (request === pending) request = null;
    }
  }

  function scheduleSuggestions() {
    const config = getConfig();
    const query = searchInput.value.trim();
    if (!query || !canSuggest(config)) {
      invalidateSuggestions(false);
      return;
    }
    if (activeSuggestIdx < 0 && hasWork() && matches(suggestKey, config)) return;
    invalidateSuggestions(false);
    // Build the endpoint only when the debounce fires, never for intermediate input.
    const key = { query, engine: config.engine, language: config.language };
    suggestKey = key;
    suggestTimer = setTimeout(() => {
      suggestTimer = null;
      void fetchSuggestions(key);
    }, DEBOUNCE_MS);
  }

  // Opening settings via the launcher is a handoff, not a second dismissal.
  function suspendForPanel() {
    if (!hasWork()) return;
    const key = suggestKey;
    const items = currentSuggestions;
    invalidateSuggestions(); // Restore the actual query before recording its selection.
    if (!key || document.hidden || searchComposing) return;
    panelDraft = {
      key, items, value: searchInput.value,
      start: searchInput.selectionStart, end: searchInput.selectionEnd,
      direction: searchInput.selectionDirection,
    };
  }

  function resumeFromPanel(event, focusIfIdle = false) {
    const draft = panelDraft;
    panelDraft = null;
    const valid = draft && draft.value === searchInput.value && matches(draft.key);
    if (!valid && !focusIfIdle) return false;

    // The focus event is synchronous. Don't start a new request for a restored
    // list, or resurrect a query the user had explicitly dismissed with Esc.
    restoringFocus = true;
    try {
      searchInput.focus({ preventScroll: true });
    } finally {
      restoringFocus = false;
    }
    if (!valid || document.activeElement !== searchInput) return true;
    // Only ignore the very click closing this panel, not the next outside click.
    if (event) closingClicks.add(event);
    searchInput.setSelectionRange(draft.start, draft.end, draft.direction);
    if (draft.items.length) {
      suggestKey = draft.key;
      renderSuggestions(draft.key.query, draft.items);
    } else {
      scheduleSuggestions();
    }
    return true;
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      // Resume unfinished work only. Never replay an old list or an Esc dismissal.
      const interrupted = (request || suggestTimer !== null) ? suggestKey : null;
      invalidateSuggestions();
      resumeKey = interrupted;
    } else {
      const key = resumeKey;
      resumeKey = null;
      if (document.activeElement === searchInput && matches(key)) scheduleSuggestions();
    }
  });

  searchInput.addEventListener('compositionstart', () => {
    searchComposing = true;
    invalidateSuggestions(false);
  });
  searchInput.addEventListener('compositionend', () => {
    searchComposing = false;
    searchClearBtn.hidden = !searchInput.value;
    if (document.activeElement === searchInput) scheduleSuggestions();
  });
  searchInput.addEventListener('input', (e) => {
    searchClearBtn.hidden = !searchInput.value;
    if (searchComposing || e.isComposing) {
      if (!searchComposing) invalidateSuggestions(false);
      return;
    }
    scheduleSuggestions();
  });
  searchInput.addEventListener('focus', () => {
    if (restoringFocus) return;
    if (!currentSuggestions.length && searchInput.value.trim()) scheduleSuggestions();
  });

  searchInput.addEventListener('keydown', (e) => {
    if (searchComposing || e.isComposing || e.keyCode === 229) return;
    // Holding Escape after closing a panel must not dismiss the restored list.
    if (e.key === 'Escape' && e.repeat) return;
    if ((e.key === 'Escape' || e.key === 'Tab') && hasWork()) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
      }
      invalidateSuggestions();
      return;
    }
    if (searchSuggestions.hidden || !currentSuggestions.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const count = currentSuggestions.length;
      updateSuggestionSelection(e.key === 'ArrowDown'
        ? (activeSuggestIdx + 1) % count
        : activeSuggestIdx <= 0 ? count - 1 : activeSuggestIdx - 1);
    }
  });

  searchClearBtn.addEventListener('click', () => {
    searchInput.value = '';
    searchClearBtn.hidden = true;
    invalidateSuggestions(false);
    searchInput.focus();
  });

  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!searchComposing) submitSearch(searchInput.value);
  });

  document.addEventListener('click', (e) => {
    if (hasWork() && !closingClicks.has(e) && !e.target.closest('.search-hero')) {
      invalidateSuggestions();
    }
  });

  return { dismiss: invalidateSuggestions, refresh: scheduleSuggestions, suspendForPanel, resumeFromPanel };
}
