// One editor per page. Keep drafts and pending work local to its current opening.
function createAuraLinkEditor({ scrim, commit, onClose, restoreFocus }) {
  const { normalizeUrl, buildLinkIconContent, buildLawniconSvg, hasLawnicon } = AuraLinkIcons;
  const $ = id => document.getElementById(id);
  let active = null;
  let lawniconDebounce = null;
  let draftIconType = 'material';
  let pendingIconReader = null;
  // Keep each tab's selection independent, including the Lawnicon name and paths as a pair.
  let draftLawnicon = null;
  let draftMaterialIcon = 'public';
  let lawniconsData = null;
  let lawniconFiltered = [];
  let lawniconRendered = 0;

  let draftIconColor = 'primary';
  let draftSvgColor = null;
  let originalImageColor = 'primary';

  const linkDialogTitle = $('linkDialogTitle');
  const linkForm = $('linkForm');
  const linkNameInput = $('linkNameInput');
  const linkUrlInput = $('linkUrlInput');
  const linkPinnedSwitch = $('linkPinnedSwitch');
  const dialogIconPreview = $('dialogIconPreview');
  const iconTypeTabs = document.querySelectorAll('#linkDialog .icon-type-tab');
  const iconColorPicker = $('iconColorPicker');
  const svgOriginal = $('svgOriginal');
  const panelMaterial = $('panelMaterial');
  const panelLawnicon = $('panelLawnicon');
  const panelImage = $('panelImage');
  const panelFavicon = $('panelFavicon');
  const materialIconGrid = $('materialIconGrid');
  const lawniconSearchInput = $('lawniconSearchInput');
  const lawniconGrid = $('lawniconGrid');
  const lawniconCount = $('lawniconCount');
  const lawniconHint = $('lawniconHint');
  const dialogSaveBtn = $('dialogSaveBtn');
  const colorDots = document.querySelectorAll('.color-dot');
  const linkIconUrlInput = $('linkIconUrlInput');
  const linkIconFileInput = $('linkIconFileInput');
  const imageDraft = AuraLinkIcons.imageDraft(linkIconUrlInput);
  let previewLink = null;
  const iconReadError = $('iconReadError');
  const dialogCancelBtn = $('dialogCancelBtn');

  const MATERIAL_ICONS = [
    'mail', 'play_circle', 'code', 'cloud', 'live_tv', 'edit_note',
    'map', 'translate', 'terminal', 'music_note', 'photo_library', 'shopping_bag',
    'newspaper', 'school', 'work', 'chat', 'forum', 'auto_awesome',
    'bookmark', 'star', 'favorite', 'explore', 'public', 'palette',
    'movie', 'sports_esports', 'podcasts', 'calendar_month', 'folder', 'description',
    'calculate', 'lightbulb', 'rocket_launch', 'science', 'headphones', 'smart_toy',
  ];

  const LAWNICON_BATCH = 120;

  function showLawniconStatus(text) {
    const status = document.createElement('div');
    status.className = 'lawnicon-status';
    status.textContent = text;
    lawniconGrid.replaceChildren(status);
  }

  function appendLawniconBatch() {
    if (lawniconRendered >= lawniconFiltered.length) return;
    const end = Math.min(lawniconFiltered.length, lawniconRendered + LAWNICON_BATCH);
    const frag = document.createDocumentFragment();
    for (let i = lawniconRendered; i < end; i++) {
      const entry = lawniconFiltered[i];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `icon-choice${draftLawnicon?.iconValue === entry.n ? ' is-active' : ''}`;
      btn.title = entry.n.replace(/^_/, '').replace(/_/g, ' ');
      btn.dataset.lawnicon = entry.n;
      btn.appendChild(buildLawniconSvg(entry, 'lawnicon-svg'));
      btn.addEventListener('click', () => {
        draftLawnicon = {
          iconValue: entry.n,
          lawniconDef: entry.v ? { v: entry.v, p: entry.p } : { p: entry.p },
        };
        lawniconGrid.querySelectorAll('.icon-choice.is-active').forEach((el) => el.classList.remove('is-active'));
        btn.classList.add('is-active');
        updateDialogPreview();
      });
      frag.appendChild(btn);
    }
    lawniconGrid.appendChild(frag);
    lawniconRendered = end;
  }

  function renderLawniconPicker() {
    if (!lawniconsData) return;
    const q = (lawniconSearchInput?.value || '').trim().toLowerCase();
    const qUnder = q.replace(/\s+/g, '_');
    lawniconFiltered = q
      ? lawniconsData.filter((item) => item.n.includes(qUnder) || item.n.replace(/_/g, ' ').includes(q))
      : lawniconsData;

    if (lawniconCount) {
      lawniconCount.textContent = q
        ? `${lawniconFiltered.length} / ${lawniconsData.length}`
        : String(lawniconsData.length);
    }

    lawniconGrid.replaceChildren();
    lawniconGrid.scrollTop = 0;
    lawniconRendered = 0;

    if (lawniconFiltered.length === 0) {
      showLawniconStatus(AuraI18n.t('lawniconNoResults', '没有匹配的图标'));
      return;
    }

    appendLawniconBatch();
  }

  function renderMaterialPicker() {
    materialIconGrid.replaceChildren();
    MATERIAL_ICONS.forEach((name) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `icon-choice${draftMaterialIcon === name ? ' is-active' : ''}`;
      btn.title = name;
      const ic = document.createElement('md-icon');
      ic.textContent = name;
      btn.appendChild(ic);
      btn.addEventListener('click', () => {
        draftMaterialIcon = name;
        renderMaterialPicker();
        updateDialogPreview();
      });
      materialIconGrid.appendChild(btn);
    });
  }

  function cancelIconRead() {
    const reader = pendingIconReader;
    // Invalidate first: abort can dispatch its callback synchronously.
    pendingIconReader = null;
    linkIconUrlInput.setCustomValidity('');
    reader?.abort();
    iconReadError.hidden = true;
  }

  function currentIconDraft() {
    const base = { iconType: draftIconType, iconColor: draftIconColor };
    if (draftIconType === 'lawnicon') return { ...base, ...draftLawnicon };
    if (draftIconType === 'image') {
      const iconValue = imageDraft.read();
      if (AuraLinkIcons.isSvg(iconValue)) {
        if (draftSvgColor) return { ...base, iconValue, iconColor: draftSvgColor, svgTint: true };
        return { ...base, iconValue, iconColor: originalImageColor };
      }
      return { ...base, iconValue };
    }
    return { ...base, iconValue: draftMaterialIcon };
  }

  function syncSaveButton() {
    const needsIcon = draftIconType === 'lawnicon' && !hasLawnicon(draftLawnicon);
    dialogSaveBtn.disabled = !active || active.submitting || needsIcon || pendingIconReader !== null;
    lawniconHint.hidden = !needsIcon;
  }

  function updateDialogPreview() {
    const tempLink = {
      name: linkNameInput.value.trim() || 'A',
      url: linkUrlInput.value.trim() || 'https://example.com',
      ...currentIconDraft(),
    };
    const svg = tempLink.iconType === 'image' && AuraLinkIcons.isSvg(tempLink.iconValue);
    iconColorPicker.hidden = !svg && draftIconType !== 'material' && draftIconType !== 'lawnicon';
    svgOriginal.hidden = !svg;
    svgOriginal.disabled = !tempLink.svgTint;
    if (!iconColorPicker.hidden) {
      const selected = svg ? draftSvgColor : draftIconColor;
      colorDots.forEach(dot => {
        const active = dot.dataset.color === selected;
        dot.classList.toggle('is-active', active);
        dot.setAttribute('aria-pressed', String(active));
      });
    }
    syncSaveButton();
    AuraLinkIcons.update(dialogIconPreview, previewLink, tempLink, buildLinkIconContent, 'preview-img');
    previewLink = tempLink;
  }

  function setIconTypeTab(type) {
    if (type !== draftIconType) {
      clearTimeout(lawniconDebounce);
      cancelIconRead();
    }
    draftIconType = type;
    iconTypeTabs.forEach((t) => t.classList.toggle('is-active', t.dataset.iconType === type));

    panelMaterial.hidden = type !== 'material';
    if (panelLawnicon) panelLawnicon.hidden = type !== 'lawnicon';
    panelImage.hidden = type !== 'image';
    panelFavicon.hidden = type !== 'favicon';
    if (type === 'lawnicon') {
      const session = active;
      if (!lawniconsData) {
        lawniconCount.textContent = '';
        showLawniconStatus(AuraI18n.t('lawniconLoading', '正在加载图标…'));
      }
      AuraLinkIcons.loadLawnicons().then((data) => {
        if (session !== active || draftIconType !== 'lawnicon') return;
        lawniconsData = data;
        if (data) renderLawniconPicker();
        else showLawniconStatus(AuraI18n.t('lawniconLoadFailed', '图标库加载失败，请再次点击 Lawnicons 重试。'));
      });
    }
    updateDialogPreview();
  }

  function open(link = null, trigger = document.activeElement) {
    if (active) return;
    cancelIconRead();
    active = { original: link ? structuredClone(link) : null, submitting: false };
    linkDialogTitle.textContent = link
      ? AuraI18n.t('dialogEditTitle', '编辑常用链接')
      : AuraI18n.t('dialogAddTitle', '添加常用链接');
    linkNameInput.value = link ? link.name : '';
    linkUrlInput.value = link ? link.url : '';
    linkPinnedSwitch.checked = link ? Boolean(link.pinned) : true;

    draftIconType = link ? link.iconType : 'material';
    draftIconColor = link?.iconColor || 'primary';
    draftSvgColor = link?.iconType === 'image' && link.svgTint === true && AuraLinkIcons.isSvg(link.iconValue) ? draftIconColor : null;
    originalImageColor = link?.iconType === 'image' && !draftSvgColor ? draftIconColor : 'primary';
    draftMaterialIcon = link?.iconType === 'material' ? link.iconValue : 'public';
    draftLawnicon = link?.iconType === 'lawnicon' && hasLawnicon(link)
      ? { iconValue: link.iconValue, lawniconDef: link.lawniconDef } : null;
    imageDraft.reset(link?.iconType === 'image' ? link.iconValue : '');
    previewLink = null;
    if (lawniconSearchInput) lawniconSearchInput.value = '';

    setIconTypeTab(draftIconType);
    renderMaterialPicker();

    AuraModal.open(scrim, linkNameInput, trigger, restoreFocus);
    if (scrim.hidden) close();
  }

  function close() {
    if (!active) return;
    active = null;
    clearTimeout(lawniconDebounce);
    cancelIconRead();
    imageDraft.reset();
    previewLink = null;
    draftLawnicon = null;
    dialogIconPreview.replaceChildren();
    onClose();
    AuraModal.close(scrim);
  }

  iconTypeTabs.forEach((tab) => {
    tab.addEventListener('click', () => setIconTypeTab(tab.dataset.iconType));
  });

  if (lawniconSearchInput) {
    // This filter lives inside the shortcut form. Keep Enter local to the filter.
    lawniconSearchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) e.preventDefault();
    });
    lawniconSearchInput.addEventListener('input', () => {
      clearTimeout(lawniconDebounce);
      const session = active;
      lawniconDebounce = setTimeout(() => {
        if (session && session === active && draftIconType === 'lawnicon') renderLawniconPicker();
      }, 70);
    });
  }

  if (lawniconGrid) {
    lawniconGrid.addEventListener('scroll', () => {
      if (lawniconGrid.scrollTop + lawniconGrid.clientHeight >= lawniconGrid.scrollHeight - 80) {
        appendLawniconBatch();
      }
    }, { passive: true });
  }

  colorDots.forEach((dot) => {
    dot.addEventListener('click', () => {
      if (draftIconType === 'image') draftSvgColor = dot.dataset.color;
      else draftIconColor = dot.dataset.color;
      updateDialogPreview();
    });
  });

  svgOriginal.addEventListener('click', () => {
    draftSvgColor = null;
    updateDialogPreview();
  });

  linkNameInput.addEventListener('input', updateDialogPreview);
  linkUrlInput.addEventListener('input', updateDialogPreview);
  linkIconUrlInput.addEventListener('paste', (event) => {
    const value = event.clipboardData?.getData('text/plain').trim();
    if (!/^data:image\//i.test(value)) return;
    event.preventDefault();
    cancelIconRead();
    draftSvgColor = null;
    imageDraft.reset(value);
    updateDialogPreview();
  });
  linkIconUrlInput.addEventListener('input', () => {
    cancelIconRead();
    draftSvgColor = null;
    imageDraft.input();
    updateDialogPreview();
  });

  linkIconFileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // Allow selecting the same file again after a failed read.
    if (!file || scrim.hidden || draftIconType !== 'image') return;
    cancelIconRead();
    const session = active;
    const reader = new FileReader();
    pendingIconReader = reader;
    dialogSaveBtn.disabled = true;
    const finish = (value) => {
      if (session !== active || reader !== pendingIconReader || draftIconType !== 'image') return;
      pendingIconReader = null;
      if (value) {
        draftSvgColor = null;
        imageDraft.reset(value);
      }
      iconReadError.hidden = Boolean(value);
      updateDialogPreview();
    };
    reader.onload = () => {
      // Some platforms supply no image MIME type for local .svg files.
      const value = reader.result;
      finish(value && /\.svg$/i.test(file.name || '')
        ? value.replace(/^data:(?:application\/octet-stream|text\/xml|application\/xml)?;base64,/i, 'data:image/svg+xml;base64,')
        : value);
    };
    reader.onerror = reader.onabort = () => finish(null);
    try {
      reader.readAsDataURL(file);
    } catch {
      finish(null);
    }
  });

  dialogCancelBtn.addEventListener('click', close);
  scrim.addEventListener('click', (e) => {
    if (e.target === scrim) close();
  });

  linkForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const session = active;
    if (!session || session.submitting || pendingIconReader) return;
    const editingId = session.original?.id;
    const name = linkNameInput.value.trim();
    const url = normalizeUrl(linkUrlInput.value);
    if (!name || !url) return;
    const icon = currentIconDraft();
    if (icon.iconType === 'image' && icon.iconValue && !AuraTransfer.validImage(icon.iconValue)) {
      linkIconUrlInput.setCustomValidity(AuraI18n.t('transferBadIcon'));
      linkIconUrlInput.reportValidity();
      return;
    }
    if (icon.iconType === 'lawnicon' && !hasLawnicon(icon)) return;

    const payload = {
      id: editingId || `link-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name,
      url,
      pinned: linkPinnedSwitch.checked,
      ...icon,
    };
    const operation = editingId
      ? { type: 'edit', id: editingId, expected: structuredClone(session.original), link: payload }
      : { type: 'add', link: payload };

    // A pending write belongs to this opening, not to the next dialog.
    // Tie retries to this attempt too: an older notice must not approve a new conflict.
    const form = {
      isCurrent: () => active === session && session.attempt === form,
      retry(reviewed) {
        if (!form.isCurrent() || session.submitting) return;
        if (reviewed) {
          if (editingId !== reviewed.id) return;
          session.original = structuredClone(reviewed);
        }
        return linkForm.requestSubmit();
      },
    };
    session.attempt = form;
    session.submitting = true;
    dialogSaveBtn.disabled = true;
    try {
      const saved = await commit(operation, form);
      if (saved && form.isCurrent()) close();
    } finally {
      session.submitting = false;
      if (form.isCurrent()) syncSaveButton();
    }
  });

  return { open, close };
}
