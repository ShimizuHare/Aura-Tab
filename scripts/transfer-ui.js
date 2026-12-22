globalThis.AuraTransferUI = (() => {
  function save(blob) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'Aura-Tab-Settings-' + new Date().toISOString().slice(0,10) + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }

  async function checkImages(file) {
    const images = [file.wallpaper.custom, file.wallpaper.anime];
    for (const link of file.links || []) if (link.iconType === 'image') images.push(link.iconValue);
    for (const src of new Set(images)) {
      if (!src?.startsWith('data:')) continue;
      const img = new Image();
      img.src = src;
      await img.decode();
      if (!img.naturalWidth || !img.naturalHeight) throw new Error('Invalid image');
    }
  }

  function bind({ snapshot, commit, loadIcons, download = save }) {
    const el = name => document.getElementById('transfer' + name);
    const t = key => AuraI18n.t('transfer' + key);
    const scrim = el('Scrim'), links = el('Links'), custom = el('Custom'), picker = el('File');
    const yes = el('Confirm'), cancel = el('Cancel'), error = el('Error');
    const options = () => ({ links: links.checked, custom: custom.checked });
    const mode = type => AuraI18n.t('wallpaper' + type[0].toUpperCase() + type.slice(1));
    function prepare(selected) {
      session.prepare ??= AuraTransfer.exportSession(session.state, session.version);
      return session.prepare(selected);
    }
    let session = null;
    let generation = 0;
    let pickerGeneration = null;
    let busy = false;
    let revealPending = false;
    function message(e) {
      if (e.code === 'INVALID_WALLPAPER') return t('BadWallpaper');
      if (e.code === 'INVALID_ICON') return `${t('BadIcon')} (${e.linkName})`;
      if (e.code === 'ANIME_UNAVAILABLE') return t('AnimeError');
      if (e.code === 'ICON_UNAVAILABLE') return AuraI18n.t('lawniconLoadFailed');
      if (e.code === 'IMPORT_CONFLICT') return t('Conflict');
      if (/quota|storage|bytes/i.test(e.code + ' ' + e.message)) return t('StorageError');
      return t('Invalid');
    }
    function close() {
      if (!session || busy) return;
      session = null;
      AuraModal.close(scrim);
    }
    function render() {
      if (!session || busy) return;
      const { file, state } = session;
      const wp = file?.wallpaper;
      el('LinksHint').hidden = !!file || !links.checked;
      el('CustomHint').hidden = !!file || !custom.checked;
      yes.disabled = false;
      error.hidden = true;
      el('Summary').textContent = '';
      if (file) {
        const type = wp.type === 'custom' && !custom.checked ? 'none' : wp.type;
        const count = file.links ? String(file.links.length) : t('Absent');
        el('Summary').textContent = 'Aura Tab ' + file.appVersion + ' · ' + mode(type) + ' · ' + t('Links') + ' ' + count;
        const detail = wp.type === 'anime' ? t('RestoreAnime')
          : wp.type === 'custom' && !custom.checked ? t('Plain') : '';
        el('Note').textContent = [t('Overwrite'), detail].filter(Boolean).join(' ');
      } else {
        el('Note').textContent = state.wallpaperType === 'anime' ? t('Anime') : '';
        try {
          if (custom.checked && state._customRef && !state.wallpaperUrl) throw new Error('Storage pending');
          const { file: backup, size } = prepare(options());
          if (backup.schemaVersion === 3) {
            el('Note').textContent = [el('Note').textContent, t('SvgTint')].filter(Boolean).join(' ');
          } else if (backup.schemaVersion === 2) {
            el('Note').textContent = [el('Note').textContent, t('V2')].filter(Boolean).join(' ');
          }
          if (AuraTransfer.hasExtendedSettings(backup)) {
            const warning = backup.settings.showNotesInLauncher === false ? 'NotesVisibility' : 'Extended';
            el('Note').textContent = [el('Note').textContent, t(warning)].filter(Boolean).join(' ');
          }
          if (size > AuraTransfer.maxBytes) throw new Error('quota');
          el('Summary').textContent = mode(state.wallpaperType) + ' · ' + (size / 1024).toLocaleString(undefined, {maximumFractionDigits: 1}) + ' KiB';
        } catch (e) {
          yes.disabled = true;
          error.textContent = message(e);
          error.hidden = false;
        }
      }
    }
    function refreshExport(next) {
      const before = session.state;
      if (before._auraRevision === next._auraRevision &&
          before.animeWallpaperUrl === next.animeWallpaperUrl) return false;
      // A previous opt-in does not cover a newly supplied private resource.
      if (before._customRef !== next._customRef || (!next._customRef && before.wallpaperUrl !== next.wallpaperUrl)) custom.checked = false;
      if (!auraEqual(before.links, next.links)) links.checked = false;
      custom.disabled = !(next._customRef || next.wallpaperUrl);
      custom.parentElement.hidden = custom.disabled;
      session.state = structuredClone(next);
      session.prepare = null;
      render();
      if (!yes.disabled && before._auraRevision !== next._auraRevision) {
        error.textContent = t('Review');
        error.hidden = false;
      }
      return true;
    }

    // Closing the owner invalidates only pending previews, never a confirmed write.
    function cancelOpening() {
      if (session) return;
      ++generation;
      pickerGeneration = null;
      busy = false;
      revealPending = false;
    }

    async function open(input) {
      if (session || busy) return;
      const request = ++generation;
      revealPending = false;
      busy = true;
      el('Status').textContent = '';
      try {
        if (input && input.size > AuraTransfer.maxBytes) throw new Error('quota');
        const text = input ? await input.text() : null;
        if (request !== generation) return;
        const file = input ? AuraTransfer.parse(text) : null;
        if (file) await checkImages(file);
        if (request !== generation) return;
        let current;
        try {
          current = await snapshot({ importing: Boolean(file) });
        } catch (e) {
          // Allow export of other settings even if a detached image cannot be read.
          if (file || request !== generation || e.code !== 'WALLPAPER_UNAVAILABLE') throw e;
          current = await snapshot({ custom: false });
        }
        const state = structuredClone(current);
        const version = globalThis.chrome?.runtime?.getManifest?.().version ||
          (await (await fetch('manifest.json')).json()).version;
        if (request !== generation) return;
        session = { state, file, version };
        el('Title').textContent = yes.textContent = t(file ? 'Import' : 'Export');
        el('LinksLabel').textContent = t(file ? 'RestoreLinks' : 'IncludeLinks');
        el('CustomLabel').textContent = t(file ? 'RestoreCustom' : 'IncludeCustom');
        el('LinksHint').textContent = t('LinksHint');
        el('CustomHint').textContent = t('CustomHint');
        links.disabled = !!file && !file.links;
        // The custom image is independent of the saved background mode.
        custom.disabled = !(file ? file.wallpaper.custom : state.wallpaperUrl || state._customRef);
        custom.parentElement.hidden = custom.disabled;
        links.checked = !links.disabled;
        custom.checked = !custom.disabled;
        AuraModal.open(scrim, cancel, el(file ? 'Import' : 'Export'));
      } catch (e) {
        if (request === generation) el('Status').textContent = message(e);
      } finally {
        if (request === generation) {
          busy = false;
          render();
          if (revealPending) await wallpaperReady();
        }
      }
    }
    el('Export').addEventListener('click', () => open(null));
    el('Import').addEventListener('click', () => {
      if (busy || session) return;
      pickerGeneration = generation;
      picker.click();
    });
    picker.addEventListener('change', () => {
      const file = picker.files?.[0];
      picker.value = '';
      const current = pickerGeneration === generation;
      pickerGeneration = null;
      if (current && file) return open(file);
    });
    links.addEventListener('change', render);
    custom.addEventListener('change', async () => {
      const owner = session;
      if (!owner || owner.file || !custom.checked || !owner.state._customRef || owner.state.wallpaperUrl) return render();
      // A new private resource must be explicitly selected again after review.
      const previous = owner.state;
      yes.disabled = true;
      try {
        const next = await snapshot({ custom: true });
        if (session !== owner || owner.state !== previous || !custom.checked || busy) return;
        if (refreshExport(next)) return;
        owner.state.wallpaperUrl = next.wallpaperUrl;
        owner.prepare = null;
        render();
      } catch (e) {
        if (session === owner && owner.state === previous && custom.checked) {
          error.textContent = message(e);
          error.hidden = false;
        }
      }
    });
    cancel.addEventListener('click', close);
    scrim.addEventListener('click', e => { if (e.target === scrim) close(); });
    document.addEventListener('keydown', e => {
      if (!session || e.isComposing || e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      e.preventDefault();
      close();
    }, true);
    yes.addEventListener('click', async () => {
      if (!session || busy || yes.disabled) return;
      const { state, file } = session;
      const selected = options();
      busy = true;
      yes.disabled = cancel.disabled = true;
      const disabled = [links.disabled, custom.disabled];
      links.disabled = custom.disabled = true;
      let done = false;
      let latest;
      try {
        if (file) {
          const patch = await AuraTransfer.restore(file, selected, loadIcons);
          await commit(patch, state._auraRevision);
          el('Status').textContent = t('Done');
        } else {
          const backup = prepare(selected);
          if (backup.size > AuraTransfer.maxBytes) throw new Error('quota');
          await checkImages(backup.file);
          // Check after the asynchronous image decoding, immediately before download.
          latest = await snapshot({ previous: state });
          if (latest._auraRevision !== state._auraRevision ||
              latest.animeWallpaperUrl !== state.animeWallpaperUrl) return;
          download(backup.blob());
        }
        done = true;
      } catch (e) {
        error.textContent = message(e);
        error.hidden = false;
      } finally {
        busy = false;
        yes.disabled = cancel.disabled = false;
        [links.disabled, custom.disabled] = disabled;
        if (done) close();
        else {
          if (latest) refreshExport(latest);
          cancel.focus();
          if (revealPending) await wallpaperReady();
        }
      }
    });
    // A wallpaper may finish decoding while the export dialog is already open.
    async function wallpaperReady() {
      if (busy) {
        revealPending = true;
        return;
      }
      revealPending = false;
      const target = session;
      if (!target || target.file || target.state.wallpaperType !== 'anime' ||
          target.state.animeWallpaperUrl) return;
      try {
        const next = await snapshot({ previous: target.state });
        if (target === session && !busy && !target.state.animeWallpaperUrl) refreshExport(next);
      } catch (e) {
        if (target === session && !busy) {
          error.textContent = message(e);
          error.hidden = false;
        }
      }
    }
    return { wallpaperReady, cancelOpening };
  }
  return { bind };
})();
