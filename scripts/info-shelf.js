/**
 * Bottom-Right ChromeOS Info Shelf:
 * Clock + Fixed-Size Animated Calendar (with Solar Terms & Holidays) + Full Media Controller
 */

const AuraInfoShelf = (() => {
  const $ = (id) => document.getElementById(id);

  let stateRef = null;
  let activePopover = null; // 'clock' | 'calendar' | 'media' | null
  let popoverLayer = null;
  let calYear = new Date().getFullYear();
  let calMonth = new Date().getMonth();
  let selectedDate = new Date();
  let holidayLoadToken = 0;
  let activeMediaTab = null;
  let mediaMeta = null;
  let isSeeking = false;
  let lastShelfLyric = '';
  let lastCardLyric = '';
  const lyricsCache = new Map();
  const lyricsPending = new Set();

  function formatTime(date, use12h, withSeconds) {
    let h = date.getHours();
    const m = String(date.getMinutes()).padStart(2, '0');
    const s = String(date.getSeconds()).padStart(2, '0');
    let suffix = '';
    if (use12h) {
      suffix = h >= 12 ? ' PM' : ' AM';
      h = h % 12 || 12;
    }
    const hh = String(h).padStart(2, '0');
    return withSeconds ? `${hh}:${m}:${s}${suffix}` : `${hh}:${m}${suffix}`;
  }

  function formatDuration(sec) {
    if (!Number.isFinite(sec) || sec <= 0) return '0:00';
    const total = Math.floor(sec);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function setSelectedDate(date) {
    selectedDate = date;
    calYear = date.getFullYear();
    calMonth = date.getMonth();
  }

  function shiftSelectedDateMonth(delta) {
    const targetFirst = new Date(calYear, calMonth + delta, 1);
    const targetYear = targetFirst.getFullYear();
    const targetMonth = targetFirst.getMonth();
    const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
    const targetDay = Math.min(selectedDate.getDate(), maxDay);
    setSelectedDate(new Date(targetYear, targetMonth, targetDay));
  }

  function formatDate(date, format, lang, useJapaneseEra = false) {
    const y = date.getFullYear();
    const m = date.getMonth() + 1;
    const d = date.getDate();
    const weekdays = AuraI18n.t('weekdays', ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
    const wd = weekdays[date.getDay()] || '';

    if (useJapaneseEra && lang === 'ja' && typeof AuraJapaneseEra !== 'undefined') {
      if (format === 'numeric') return AuraJapaneseEra.formatNumericDate(date);
      return AuraJapaneseEra.formatFullDate(date, format === 'full');
    }

    if (format === 'numeric') {
      return `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`;
    }

    if (lang === 'en') {
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return format === 'full' ? `${wd}, ${months[m - 1]} ${d}, ${y}` : `${months[m - 1]} ${d}, ${wd}`;
    }

    return format === 'full' ? `${y}年${m}月${d}日 ${wd}` : `${m}月${d}日 ${wd}`;
  }

  function updateClockAndDate() {
    if (!stateRef) return;
    const now = new Date();
    const use12h = stateRef.timeFormat === '12h';
    const lang = stateRef.language || 'zh-CN';

    $('infoClockText').textContent = formatTime(now, use12h, stateRef.showSeconds);
    $('infoDateText').textContent = formatDate(now, stateRef.dateFormat, lang);

    $('clockPopTime').textContent = formatTime(now, use12h, true);
    $('clockPopDate').textContent = formatDate(now, 'full', lang);
    try {
      $('clockPopTz').textContent = Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {
      $('clockPopTz').textContent = 'Local';
    }
  }

  function updateCalendarDetail(date) {
    const detailEl = $('calDayDetail');
    const info = AuraCalendarData.getDayInfo(date, stateRef || {});
    const dateStr = formatDate(date, 'full', stateRef?.language || 'zh-CN', Boolean(stateRef?.calendarJapaneseEra));
    const parts = [];
    if (info.holidayStatus === 'rest') parts.push(AuraI18n.t('holidayRest', '休'));
    if (info.holidayStatus === 'work') parts.push(AuraI18n.t('holidayWork', '班'));
    if (info.tags.length > 0) parts.push(info.tags.join(' · '));

    detailEl.replaceChildren();
    const left = document.createElement('span');
    left.textContent = dateStr;
    const right = document.createElement('span');
    right.textContent = parts.join(' | ');
    right.style.color = 'var(--md-sys-color-primary)';
    right.style.fontWeight = '600';
    detailEl.append(left, right);
  }

  function renderCalendar(animDir = null) {
    const lang = stateRef?.language || 'zh-CN';
    const weekdays = AuraI18n.t('weekdaysShort', ['S', 'M', 'T', 'W', 'T', 'F', 'S']);
    const monthNamesEn = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

    const eraDateForHeading = selectedDate.getFullYear() === calYear && selectedDate.getMonth() === calMonth
      ? selectedDate
      : new Date(calYear, calMonth, 1);
    const monthTitle = $('calPopMonth');
    const eraMonthTitle = typeof AuraJapaneseEra !== 'undefined'
      ? AuraJapaneseEra.formatCalendarMonthTitle(eraDateForHeading, lang, Boolean(stateRef?.calendarJapaneseEra))
      : null;
    monthTitle.textContent = eraMonthTitle || (lang === 'en'
      ? `${monthNamesEn[calMonth]} ${calYear}`
      : `${calYear}年 ${calMonth + 1}月`);
    monthTitle.classList.toggle('is-era-date', Boolean(eraMonthTitle));

    const wdWrap = $('calWeekdays');
    wdWrap.replaceChildren();
    weekdays.forEach((w) => {
      const sp = document.createElement('span');
      sp.textContent = w;
      wdWrap.appendChild(sp);
    });

    const grid = $('calGrid');
    grid.classList.remove('anim-next', 'anim-prev');
    if (animDir === 'next') {
      void grid.offsetWidth;
      grid.classList.add('anim-next');
    } else if (animDir === 'prev') {
      void grid.offsetWidth;
      grid.classList.add('anim-prev');
    }
    grid.replaceChildren();

    const firstDay = new Date(calYear, calMonth, 1).getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const today = new Date();

    // Always render 42 cells (6 rows x 7 cols) so calendar height never jumps
    for (let i = 0; i < 42; i++) {
      const dayOffset = i - firstDay + 1;
      const cellDate = new Date(calYear, calMonth, dayOffset);
      const isMuted = dayOffset < 1 || dayOffset > daysInMonth;
      const isToday =
        cellDate.getDate() === today.getDate() &&
        cellDate.getMonth() === today.getMonth() &&
        cellDate.getFullYear() === today.getFullYear();
      const isSelected =
        cellDate.getDate() === selectedDate.getDate() &&
        cellDate.getMonth() === selectedDate.getMonth() &&
        cellDate.getFullYear() === selectedDate.getFullYear();

      const info = AuraCalendarData.getDayInfo(cellDate, stateRef || {});

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `cal-day${isMuted ? ' is-muted' : ''}${isToday ? ' is-today' : ''}${isSelected ? ' is-selected' : ''}`;

      if (info.holidayStatus === 'rest' || info.holidayStatus === 'work') {
        const badge = document.createElement('span');
        badge.className = `cal-day__badge cal-day__badge--${info.holidayStatus}`;
        badge.textContent = info.holidayStatus === 'rest'
          ? AuraI18n.t('holidayRest', '休')
          : AuraI18n.t('holidayWork', '班');
        btn.appendChild(badge);
      }

      const num = document.createElement('span');
      num.className = 'cal-day__num';
      num.textContent = String(cellDate.getDate());
      btn.appendChild(num);

      if (info.primaryTag) {
        const sub = document.createElement('span');
        sub.className = 'cal-day__sub';
        sub.textContent = info.primaryTag;
        btn.appendChild(sub);
      }

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        setSelectedDate(cellDate);
        renderCalendar(null);
        updateCalendarDetail(cellDate);
      });

      grid.appendChild(btn);
    }

    updateCalendarDetail(selectedDate);

    if (stateRef?.calShowCnHolidays || stateRef?.calShowSolarTerms || stateRef?.calShowJpHolidays) {
      const token = ++holidayLoadToken;
      const years = new Set([calYear - 1, calYear, calYear + 1]);
      const loaders = [...years].flatMap((year) => {
        const requests = [];
        if (stateRef?.calShowCnHolidays) requests.push(AuraCalendarData.loadYear(year));
        if (stateRef?.calShowSolarTerms) requests.push(AuraCalendarData.loadSolarTermsYear(year));
        if (stateRef?.calShowJpHolidays) requests.push(AuraCalendarData.loadJapanHolidaysYear(year));
        return requests;
      });
      Promise.all(loaders)
        .then((results) => {
          if (token !== holidayLoadToken || activePopover !== 'calendar') return;
          if (results.some((result) => result.updated)) renderCalendar(null);
        })
        .catch(() => {});
    }
  }

  function bindPopoverLayer(layer) {
    popoverLayer = layer;
    const raise = () => {
      if (activePopover === 'calendar') layer.setVisible(true);
    };
    // Capture before the day handler replaces the grid and stops propagation.
    $('calendarPopover').addEventListener('pointerdown', raise, true);
    $('calendarPopover').addEventListener('focusin', raise);
  }

  function openPopover(name) {
    if (name === 'calendar' && activePopover === name && popoverLayer && !popoverLayer.isFront()) {
      popoverLayer.setVisible(true);
      return;
    }
    const next = activePopover === name ? null : name;
    activePopover = next;
    popoverLayer?.setVisible(Boolean(next));

    $('clockPopover').hidden = next !== 'clock';
    $('calendarPopover').hidden = next !== 'calendar';
    $('mediaPopover').hidden = next !== 'media';

    $('clockPillBtn').classList.toggle('is-active', next === 'clock');
    $('datePillBtn').classList.toggle('is-active', next === 'calendar');
    $('mediaPillBtn').classList.toggle('is-active', next === 'media');

    if (next === 'calendar') {
      setSelectedDate(new Date());
      renderCalendar(null);
    }
  }

  function closePopover({ keepCalendar = false } = {}) {
    if (!activePopover || (keepCalendar && activePopover === 'calendar')) return false;
    openPopover(null);
    return true;
  }

  async function inspectTabMedia(tabId) {
    if (!chrome?.scripting?.executeScript) return null;
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId },
        func: () => {
          const ms = navigator.mediaSession?.metadata;
          const artList = ms?.artwork || [];
          const bestArt = artList.length > 0 ? artList[artList.length - 1].src : '';
          const mediaEls = [...document.querySelectorAll('video, audio')];
          const activeEl = mediaEls.find((el) => !el.paused && el.duration > 0) || mediaEls.find((el) => el.duration > 0) || mediaEls[0];

          let domLyric = '';
          if (activeEl?.textTracks) {
            for (const track of activeEl.textTracks) {
              if (track.mode === 'showing' && track.activeCues?.length) {
                domLyric = String(track.activeCues[0].text || '').replace(/<[^>]+>/g, '').trim();
                if (domLyric) break;
              }
            }
          }
          if (!domLyric) {
            const lyricSelectors = [
              '.lyric-line.active', '.lyrics-line.active', '.m-lyric .z-crt',
              '[class*="lyric"][class*="active"]', '[data-testid="lyrics-line"][aria-current="true"]',
              '.bpx-player-subtitle-panel-text', '.ytp-caption-segment'
            ];
            for (const sel of lyricSelectors) {
              const node = document.querySelector(sel);
              if (node && node.textContent) {
                const txt = node.textContent.trim();
                if (txt && txt.length < 160) { domLyric = txt; break; }
              }
            }
          }

          return {
            title: ms?.title || document.title || '',
            artist: ms?.artist || ms?.album || '',
            artwork: bestArt,
            domLyric,
            paused: activeEl ? activeEl.paused : false,
            currentTime: activeEl ? activeEl.currentTime : 0,
            duration: activeEl && Number.isFinite(activeEl.duration) ? activeEl.duration : 0,
          };
        },
      });
      return results?.[0]?.result || null;
    } catch {
      return null;
    }
  }

  async function controlTabMedia(action, value = 0) {
    if (!activeMediaTab || !chrome?.scripting?.executeScript) return;
    try {
      await chrome.scripting.executeScript({
        target: { tabId: activeMediaTab.id },
        args: [action, value],
        func: (act, val) => {
          const mediaEls = [...document.querySelectorAll('video, audio')];
          const el = mediaEls.find((m) => !m.paused && m.duration > 0) || mediaEls.find((m) => m.duration > 0) || mediaEls[0];

          if (act === 'toggle') {
            if (el) {
              if (el.paused) el.play();
              else el.pause();
            } else {
              const btn = document.querySelector('[aria-label*="Play" i], [aria-label*="Pause" i], .ytp-play-button');
              btn?.click();
            }
          } else if (act === 'prev') {
            const btn = document.querySelector([
              '[aria-label*="Previous" i]', '[title*="Previous" i]',
              '[aria-label*="上一" i]', '[title*="上一" i]',
              '[data-testid="control-button-skip-back"]',
              '.ytp-prev-button', '.bpx-player-ctrl-prev',
              '.previous-button', '.btn-prv', '.prv'
            ].join(', '));
            if (btn) btn.click();
          } else if (act === 'next') {
            const btn = document.querySelector([
              '[aria-label*="Next" i]', '[title*="Next" i]',
              '[aria-label*="下一" i]', '[title*="下一" i]',
              '[data-testid="control-button-skip-forward"]',
              '.ytp-next-button', '.bpx-player-ctrl-next',
              '.next-button', '.btn-nxt', '.nxt'
            ].join(', '));
            if (btn) btn.click();
          } else if (act === 'seekBack') {
            if (el) el.currentTime = Math.max(0, el.currentTime - 10);
          } else if (act === 'seekFwd') {
            if (el && Number.isFinite(el.duration)) el.currentTime = Math.min(el.duration, el.currentTime + 10);
            else if (el) el.currentTime += 10;
          } else if (act === 'seek') {
            if (el && Number.isFinite(el.duration) && el.duration > 0) {
              el.currentTime = Math.max(0, Math.min(el.duration, val));
            }
          }
        },
      });
      setTimeout(() => refreshMediaState(), 120);
    } catch {
      // Ignore restricted tabs
    }
  }

  function parseLrc(lrcText) {
    if (!lrcText) return [];
    const lines = [];
    const regex = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;
    for (const raw of lrcText.split('\n')) {
      const text = raw.replace(regex, '').trim();
      if (!text) continue;
      let match;
      regex.lastIndex = 0;
      while ((match = regex.exec(raw)) !== null) {
        const min = Number(match[1]);
        const sec = Number(match[2]);
        const ms = match[3] ? Number(match[3].padEnd(3, '0')) : 0;
        lines.push({ time: min * 60 + sec + ms / 1000, text });
      }
    }
    return lines.sort((a, b) => a.time - b.time);
  }

  async function ensureLyricsForTrack(title, artist) {
    const cleanTitle = (title || '').replace(/\s*[-–|].*$/, '').trim();
    const key = `${title}|||${artist}`;
    if (!cleanTitle || lyricsCache.has(key) || lyricsPending.has(key)) return;
    lyricsPending.add(key);

    try {
      let data = null;
      if (artist && !artist.includes('.')) {
        const r = await fetch(`https://lrclib.net/api/get?track_name=${encodeURIComponent(cleanTitle)}&artist_name=${encodeURIComponent(artist)}`);
        if (r.ok) data = await r.json();
      }
      if (!data) {
        const q = artist && !artist.includes('.') ? `${cleanTitle} ${artist}` : cleanTitle;
        const r2 = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`);
        if (r2.ok) {
          const arr = await r2.json();
          if (Array.isArray(arr) && arr.length > 0) {
            data = arr.find((item) => item.syncedLyrics) || arr[0];
          }
        }
      }

      if (data?.syncedLyrics) {
        lyricsCache.set(key, { type: 'synced', lines: parseLrc(data.syncedLyrics) });
      } else if (data?.plainLyrics) {
        const lines = data.plainLyrics.split('\n').map((s) => s.trim()).filter(Boolean);
        lyricsCache.set(key, { type: 'plain', lines });
      } else {
        lyricsCache.set(key, { type: 'none', lines: [] });
      }
    } catch {
      lyricsCache.set(key, { type: 'none', lines: [] });
    } finally {
      lyricsPending.delete(key);
      if (activeMediaTab && mediaMeta) {
        updateLyricsDisplay(mediaMeta.title || activeMediaTab.title, mediaMeta.artist || '', mediaMeta);
      }
    }
  }

  function resolveCurrentLyrics(title, artist, meta) {
    if (meta?.domLyric) {
      return { current: meta.domLyric, next: '' };
    }
    const key = `${title}|||${artist}`;
    const cached = lyricsCache.get(key);
    if (!cached) {
      ensureLyricsForTrack(title, artist);
      return { current: '', next: '' };
    }
    if (cached.type === 'synced' && cached.lines.length > 0) {
      const t = meta?.currentTime || 0;
      let idx = 0;
      for (let i = 0; i < cached.lines.length; i++) {
        if (cached.lines[i].time <= t + 0.25) idx = i;
        else break;
      }
      return {
        current: cached.lines[idx]?.text || '',
        next: cached.lines[idx + 1]?.text || '',
      };
    }
    if (cached.type === 'plain' && cached.lines.length > 0) {
      return { current: cached.lines[0], next: cached.lines[1] || '' };
    }
    return { current: '', next: '' };
  }

  function updateLyricsDisplay(title, artist, meta) {
    const showCard = Boolean(stateRef?.mediaShowLyrics);
    const showShelf = Boolean(stateRef?.mediaShelfShowLyrics);
    const { current, next } = (showCard || showShelf)
      ? resolveCurrentLyrics(title, artist, meta)
      : { current: '', next: '' };

    // Media Controller Card Lyrics (below Artist on right of album art)
    const curEl = $('mediaLyricsCurrent');
    if (curEl) {
      curEl.hidden = !showCard;
      if (showCard) {
        const displayCur = current || AuraI18n.t('mediaLyricsEmpty', '暂无歌词');
        if (lastCardLyric !== displayCur) {
          lastCardLyric = displayCur;
          curEl.textContent = displayCur;
          curEl.style.animation = 'none';
          void curEl.offsetWidth;
          curEl.style.animation = '';
        }
      }
    }

    // Media Shelf 2-Line Lyrics with Entrance + Marquee Scroll
    const viewport = $('mediaShelfLyricViewport');
    const shelfLyricEl = $('mediaShelfLyricText');
    if (viewport && shelfLyricEl) {
      viewport.hidden = !showShelf;
      if (showShelf) {
        const line = current || artist || AuraI18n.t('mediaLyricsEmpty', '暂无歌词');
        if (lastShelfLyric !== line) {
          lastShelfLyric = line;
          shelfLyricEl.classList.remove('is-lyric-anim', 'is-scrolling');
          shelfLyricEl.textContent = line;
          void shelfLyricEl.offsetWidth;
          shelfLyricEl.classList.add('is-lyric-anim');

          requestAnimationFrame(() => {
            const overflow = shelfLyricEl.scrollWidth - viewport.clientWidth;
            if (overflow > 4) {
              shelfLyricEl.style.setProperty('--marquee-dist', `${-(overflow + 12)}px`);
              shelfLyricEl.style.setProperty('--marquee-dur', `${Math.max(5, Math.min(16, overflow / 18 + 3)).toFixed(1)}s`);
              shelfLyricEl.classList.remove('is-lyric-anim');
              shelfLyricEl.classList.add('is-scrolling');
            }
          });
        }
      } else {
        lastShelfLyric = '';
      }
    }
  }

  function updateDockPush() {
    const dockWrap = document.querySelector('.chromeos-dock-wrap');
    const dock = $('chromeosDock');
    const shelves = $('infoShelfWrap');
    if (!dockWrap || !dock || !shelves) return;

    if (!stateRef?.shelfPushDock) {
      dockWrap.style.setProperty('--dock-push-x', '0px');
      return;
    }

    const scale = (stateRef.pageScale || 100) / 100;
    const dockRect = dock.getBoundingClientRect();
    const shelvesRect = shelves.getBoundingClientRect();
    const halfDock = dockRect.width / 2;
    const centerX = window.innerWidth / 2;
    const overlap = (centerX + halfDock) - (shelvesRect.left - 16);

    if (overlap > 0) {
      const maxPush = Math.max(0, centerX - halfDock - 16);
      const pushPx = Math.min(overlap, maxPush) / scale;
      dockWrap.style.setProperty('--dock-push-x', `${-pushPx.toFixed(1)}px`);
    } else {
      dockWrap.style.setProperty('--dock-push-x', '0px');
    }
  }

  function renderMediaUI(tab, meta) {
    const anchor = $('mediaShelfAnchor');

    if (!tab) {
      anchor.hidden = true;
      if (activePopover === 'media') closePopover();
      requestAnimationFrame(updateDockPush);
      return;
    }

    anchor.hidden = false;

    const title = meta?.title || tab.title || AuraI18n.t('mediaPlaying', 'Media');
    let host = 'Chrome';
    try {
      host = tab.url ? new URL(tab.url).hostname : 'Chrome';
    } catch { /* ignore */ }
    const artist = meta?.artist || host || AuraI18n.t('mediaArtistUnknown', 'Unknown');

    const showShelfLyrics = Boolean(stateRef?.mediaShelfShowLyrics);
    $('infoMediaText').textContent = showShelfLyrics ? `${title} · ${artist}` : title;
    $('mediaPopTitle').textContent = title;
    $('mediaPopArtist').textContent = artist;

    const paused = Boolean(meta?.paused);
    $('infoEqBars').classList.toggle('is-paused', paused);
    $('mediaPlayPauseIcon').textContent = paused ? 'play_arrow' : 'pause';

    const artWrap = $('mediaPopArt');
    const artSrc = meta?.artwork || tab.favIconUrl || '';
    if (artSrc) {
      if (artWrap.dataset.src !== artSrc) {
        artWrap.dataset.src = artSrc;
        const img = document.createElement('img');
        img.src = artSrc;
        img.alt = '';
        artWrap.replaceChildren(img);
      }
    } else {
      artWrap.dataset.src = '';
      const ic = document.createElement('md-icon');
      ic.textContent = 'music_note';
      artWrap.replaceChildren(ic);
    }

    const duration = meta?.duration || 0;
    const current = meta?.currentTime || 0;
    const range = $('mediaProgressRange');
    if (!isSeeking) {
      range.max = String(duration > 0 ? duration : 100);
      range.value = String(duration > 0 ? current : 0);
      range.disabled = duration <= 0;
      const pct = duration > 0 ? Math.min(100, Math.max(0, (current / duration) * 100)) : 0;
      range.style.setProperty('--pct', `${pct}%`);
    }
    $('mediaElapsedTime').textContent = formatDuration(current);
    $('mediaDurationTime').textContent = formatDuration(duration);

    const muted = Boolean(tab.mutedInfo?.muted);
    $('mediaMuteIcon').textContent = muted ? 'volume_off' : 'volume_up';

    updateLyricsDisplay(title, artist, meta);
    requestAnimationFrame(updateDockPush);
  }

  async function refreshMediaState() {
    if (!chrome?.tabs?.query) return;
    chrome.tabs.query({ audible: true }, async (audibleTabs) => {
      if (audibleTabs && audibleTabs.length > 0) {
        activeMediaTab = audibleTabs[0];
        mediaMeta = await inspectTabMedia(activeMediaTab.id);
        renderMediaUI(activeMediaTab, mediaMeta);
      } else if (activeMediaTab) {
        // Keep paused tab visible until closed
        chrome.tabs.get(activeMediaTab.id, async (existingTab) => {
          if (chrome.runtime.lastError || !existingTab) {
            activeMediaTab = null;
            mediaMeta = null;
            renderMediaUI(null, null);
          } else {
            activeMediaTab = existingTab;
            mediaMeta = await inspectTabMedia(existingTab.id);
            renderMediaUI(activeMediaTab, mediaMeta);
          }
        });
      } else {
        renderMediaUI(null, null);
      }
    });
  }

  function init(state) {
    stateRef = state;
    updateClockAndDate();
    setInterval(() => {
      updateClockAndDate();
      if (activeMediaTab) refreshMediaState();
    }, 1000);

    $('clockPillBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      openPopover('clock');
    });

    $('datePillBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      openPopover('calendar');
    });

    $('mediaPillBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      openPopover('media');
    });

    $('calTodayBtn').addEventListener('click', () => {
      const now = new Date();
      setSelectedDate(now);
      renderCalendar('next');
    });

    $('calPrevBtn').addEventListener('click', () => {
      shiftSelectedDateMonth(-1);
      renderCalendar('prev');
    });

    $('calNextBtn').addEventListener('click', () => {
      shiftSelectedDateMonth(1);
      renderCalendar('next');
    });

    $('mediaSeekBackBtn').addEventListener('click', () => controlTabMedia('seekBack'));
    $('mediaPlayPauseBtn').addEventListener('click', () => controlTabMedia('toggle'));
    $('mediaPrevBtn').addEventListener('click', () => controlTabMedia('prev'));
    $('mediaNextBtn').addEventListener('click', () => controlTabMedia('next'));
    $('mediaSeekFwdBtn').addEventListener('click', () => controlTabMedia('seekFwd'));

    const range = $('mediaProgressRange');
    range.addEventListener('pointerdown', () => { isSeeking = true; });
    range.addEventListener('input', () => {
      const maxV = Number(range.max) || 100;
      const pct = Math.min(100, Math.max(0, (Number(range.value) / maxV) * 100));
      range.style.setProperty('--pct', `${pct}%`);
    });
    range.addEventListener('change', () => {
      isSeeking = false;
      controlTabMedia('seek', Number(range.value));
    });

    $('mediaMuteBtn').addEventListener('click', () => {
      if (!activeMediaTab || !chrome.tabs?.update) return;
      const muted = Boolean(activeMediaTab.mutedInfo?.muted);
      chrome.tabs.update(activeMediaTab.id, { muted: !muted }, () => refreshMediaState());
    });

    const spectrumBtn = $('mediaSpectrumBtn');
    if (spectrumBtn) {
      spectrumBtn.addEventListener('click', async () => {
        if (typeof AuraSpectrum === 'undefined') return;
        if (AuraSpectrum.isActive()) {
          AuraSpectrum.stopCapture();
        } else {
          await AuraSpectrum.startCapture();
        }
        syncSpectrumButton();
      });
    }

    $('mediaJumpBtn').addEventListener('click', () => {
      if (!activeMediaTab || !chrome.tabs?.update) return;
      chrome.tabs.update(activeMediaTab.id, { active: true });
      if (chrome.windows?.update && activeMediaTab.windowId) {
        chrome.windows.update(activeMediaTab.windowId, { focused: true });
      }
      closePopover();
    });

    document.addEventListener('click', (e) => {
      if (!activePopover) return;
      // Use the original path even when a control re-renders during the click.
      const path = e.composedPath();
      if (path.includes($('infoShelfWrap'))) return;
      // The Dock button handles its own toggle or raise before the click bubbles.
      if (path.includes($('launcherToggleBtn'))) return;
      // The scrim stays in the event path even when its button just closed it.
      if (path.includes($('transferScrim')) || path.includes($('linkDialogScrim')) ||
          path.includes($('itemContextMenu')) || path.includes($('linkSaveNotice'))) return;
      closePopover({ keepCalendar: path.includes($('settingsWindow')) || path.includes($('launcherSheet')) });
    });

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => updateDockPush());
      ro.observe($('infoShelfWrap'));
      ro.observe($('chromeosDock'));
    }
    window.addEventListener('resize', updateDockPush);
    requestAnimationFrame(updateDockPush);

    if (typeof chrome !== 'undefined' && chrome.tabs) {
      syncSpectrumButton();
      refreshMediaState();
      chrome.tabs.onUpdated?.addListener(() => refreshMediaState());
      chrome.tabs.onRemoved?.addListener((tabId) => {
        if (activeMediaTab && activeMediaTab.id === tabId) {
          activeMediaTab = null;
          mediaMeta = null;
          renderMediaUI(null, null);
        }
      });
    }
  }

  function syncSpectrumButton() {
    const btn = $('mediaSpectrumBtn');
    const lbl = $('mediaSpectrumBtnLabel');
    if (!btn || !lbl) return;
    const enabled = Boolean(stateRef?.musicSpectrum);
    btn.hidden = !enabled;
    const active = typeof AuraSpectrum !== 'undefined' && AuraSpectrum.isActive();
    btn.classList.toggle('is-active', active);
    lbl.textContent = active
      ? AuraI18n.t('spectrumConnected', '频谱运行中')
      : AuraI18n.t('spectrumConnect', '采集音频');
  }

  function refresh(state) {
    stateRef = state;
    updateClockAndDate();
    syncSpectrumButton();
    if (activeMediaTab) renderMediaUI(activeMediaTab, mediaMeta);
    updateDockPush();
    if (activePopover === 'calendar') renderCalendar(null);
  }

  return { init, refresh, bindPopoverLayer, closePopover, updateDockPush };
})();
