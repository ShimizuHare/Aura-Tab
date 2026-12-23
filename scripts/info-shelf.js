/**
 * Bottom-Right ChromeOS Info Shelf:
 * Clock + Fixed-Size Animated Calendar (with Solar Terms & Holidays) + Full Media Controller
 */

const AuraInfoShelf = (() => {
  const $ = (id) => document.getElementById(id);

  let stateRef = null;
  let activePopover = null; // 'clock' | 'calendar' | 'media' | null
  let popoverLayer = null;
  const MONTH_WHEEL_IDLE_MS = 110;
  const MONTH_WHEEL_DISTANCE = 48;
  const MONTH_WHEEL_REPUSH_MS = 220;
  let monthWheel = null;
  let calYear = new Date().getFullYear();
  let calMonth = new Date().getMonth();
  let selectedDate = new Date();
  let holidayLoadToken = 0;
  let activeMediaTab = null;
  let mediaMeta = null;
  let isSeeking = false;
  let mediaRefreshInFlight = false;
  let mediaRefreshQueued = false;
  let mediaRefreshGeneration = 0;
  let mediaInspectionTabId = null;
  let mediaProgressTimer = null;
  let mediaProgressAnchor = null;
  let lastMediaCalibrationAt = 0;
  let lastMediaDiscoveryAt = -Infinity;
  let clockTimer = null;
  let clockTimezone = null;
  let renderedClockDateKey = null;
  let renderedClockFormatKey = null;
  const MEDIA_CALIBRATION_INTERVAL = 15000;
  const MEDIA_LYRIC_REFRESH_INTERVAL = 1000;
  let lastShelfLyric = '';
  let lastCardLyric = '';
  const lyricsCache = new Map();
  const lyricsPending = new Map();
  let lyricsEnabled = false;
  let syncedLyrics = false;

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

    if (useJapaneseEra && ['ja', 'ja-kanji'].includes(lang) && typeof AuraJapaneseEra !== 'undefined') {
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
    const dateKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
    const formatKey = `${stateRef.timeFormat || '24h'}|${stateRef.dateFormat || 'numeric'}|${lang}|${stateRef.calendarJapaneseEra ? 'era' : 'gregorian'}`;
    const dateChanged = dateKey !== renderedClockDateKey;
    const formatChanged = formatKey !== renderedClockFormatKey;

    $('infoClockText').textContent = formatTime(now, use12h, stateRef.showSeconds);
    if (dateChanged || formatChanged) {
      $('infoDateText').textContent = formatDate(now, stateRef.dateFormat, lang);
      $('clockPopDate').textContent = formatDate(now, 'full', lang);
      renderedClockDateKey = dateKey;
      renderedClockFormatKey = formatKey;
      if (dateChanged && activePopover === 'calendar' && !usesGoogleCalendar()) renderCalendar(null);
    }

    if (stateRef.showSeconds || activePopover === 'clock') {
      $('clockPopTime').textContent = formatTime(now, use12h, true);
    }
    if (!clockTimezone || dateChanged || formatChanged) {
      try {
        clockTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      } catch {
        clockTimezone = 'Local';
      }
      $('clockPopTz').textContent = clockTimezone;
    }
  }

  function scheduleClockUpdate() {
    if (clockTimer) clearTimeout(clockTimer);
    clockTimer = null;
    if (document.hidden) return;
    const now = new Date();
    const wantsSeconds = Boolean(stateRef?.showSeconds || activePopover === 'clock');
    const delay = wantsSeconds
      ? Math.max(50, 1000 - now.getMilliseconds())
      : Math.max(50, 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()));
    clockTimer = setTimeout(() => {
      clockTimer = null;
      updateClockAndDate();
      scheduleClockUpdate();
    }, delay);
  }

  function stepMonth(delta) {
    if (activePopover !== 'calendar' || usesGoogleCalendar()) return;
    shiftSelectedDateMonth(delta);
    renderCalendar(delta > 0 ? 'next' : 'prev');
  }

  function resetMonthWheel() {
    if (monthWheel) clearTimeout(monthWheel.timer);
    monthWheel = null;
  }

  // Trackpads send horizontal wheel deltas rather than a pointer drag.
  // Keep the listener on the stable popover: the grid is rebuilt on each flip.
  function onMonthWheel(event) {
    if (activePopover !== 'calendar' || usesGoogleCalendar() || event.defaultPrevented ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.deltaMode !== 0) return;
    const { deltaX, deltaY, timeStamp } = event;
    if (Math.abs(deltaX) <= Math.abs(deltaY) * 1.4) return;
    if (event.cancelable) event.preventDefault();

    if (Math.abs(deltaX) < 1) return; // Subpixel noise must not extend the gesture.

    // Expire even if timestamps stall. Also check event time for queued input.
    if (monthWheel) clearTimeout(monthWheel.timer);
    if (!monthWheel || timeStamp - monthWheel.last >= MONTH_WHEEL_IDLE_MS) {
      monthWheel = { distance: 0, direction: 0 };
    }
    const wheel = monthWheel;
    wheel.timer = setTimeout(resetMonthWheel, MONTH_WHEEL_IDLE_MS);
    wheel.last = timeStamp;
    const direction = Math.sign(deltaX);
    if (direction === wheel.direction) {
      // A new stroke can start while the previous one still emits momentum.
      // Compare against a smoothed tail, not its smallest (often noisy) delta.
      const magnitude = Math.abs(deltaX);
      const settled = timeStamp - wheel.flippedAt >= MONTH_WHEEL_REPUSH_MS;
      if (!settled || magnitude < Math.max(6, wheel.average * 2.25)) {
        wheel.average += (magnitude - wheel.average) / 12;
        wheel.streak = 0;
        wheel.distance = 0;
        return;
      }
      // Freeze the baseline while the new push is being confirmed.
      if (!wheel.streak) wheel.surgeStart = timeStamp;
      wheel.streak++;
    } else {
      wheel.streak = 0;
    }

    if (wheel.distance * deltaX < 0) wheel.distance = 0;
    wheel.distance += deltaX;
    if (Math.abs(wheel.distance) < MONTH_WHEEL_DISTANCE) return;
    // Coalesced events may span a frame each. Never accept a single spike.
    if (direction === wheel.direction && wheel.streak < 3 &&
        timeStamp - wheel.surgeStart < 28) return;
    wheel.distance = 0;
    wheel.direction = direction;
    wheel.flippedAt = timeStamp;
    wheel.average = Math.abs(deltaX);
    wheel.streak = 0;
    stepMonth(direction);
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
    right.style.color = 'var(--aura-accent-ink, var(--md-sys-color-primary))';
    right.style.fontWeight = 'var(--aura-weight-semibold)';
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
    renderCalendarDays(grid);

    // Reveal the selected week on open, navigation and Today. Keep this
    // outside async holiday repaints and never scroll the sliding X axis.
    const viewport = grid.parentElement;
    if (viewport && viewport.scrollHeight > viewport.clientHeight) {
      const cell = grid.querySelector('.is-selected');
      if (cell) {
        const top = cell.offsetTop;
        const bottom = top + cell.offsetHeight;
        if (top < viewport.scrollTop) viewport.scrollTop = top;
        else if (bottom > viewport.scrollTop + viewport.clientHeight) viewport.scrollTop = bottom - viewport.clientHeight;
      }
    }

    const token = ++holidayLoadToken;
    if (stateRef?.calShowCnHolidays || stateRef?.calShowSolarTerms || stateRef?.calShowJpHolidays) {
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
          if (token !== holidayLoadToken || activePopover !== 'calendar' || usesGoogleCalendar()) return;
          if (results.some((result) => result.updated)) renderCalendarDays(grid);
        })
        .catch(() => {});
    }
  }

  // Refresh date content without cancelling or restarting the grid's slide.
  function renderCalendarDays(grid) {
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
    const mediaVisibilityChanged = (activePopover === 'media') !== (next === 'media');
    activePopover = next;
    resetMonthWheel();
    if (mediaVisibilityChanged) {
      isSeeking = false;
      scheduleMediaProgressTick();
    }
    popoverLayer?.setVisible(Boolean(next));
    updateClockAndDate();
    scheduleClockUpdate();

    $('clockPopover').hidden = next !== 'clock';
    $('calendarPopover').hidden = next !== 'calendar';
    $('mediaPopover').hidden = next !== 'media';

    $('clockPillBtn').classList.toggle('is-active', next === 'clock');
    $('datePillBtn').classList.toggle('is-active', next === 'calendar');
    $('mediaPillBtn').classList.toggle('is-active', next === 'media');

    if (next !== 'calendar') $('googleCalendarIframe')?.removeAttribute('src');
    if (next === 'calendar') {
      setSelectedDate(new Date());
      syncCalendarMode();
      if (!usesGoogleCalendar()) {
        renderCalendar(null);
      }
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
        args: [lyricsEnabled],
        func: (readLyrics) => {
          const ms = navigator.mediaSession?.metadata;
          const artList = ms?.artwork || [];
          const bestArt = artList.length > 0 ? artList[artList.length - 1].src : '';
          const mediaEls = [...document.querySelectorAll('video, audio')];
          const activeEl = mediaEls.find((el) => !el.paused && el.duration > 0) || mediaEls.find((el) => el.duration > 0) || mediaEls[0];

          let domLyric = '';
          let domNextLyric = '';
          const cueText = cue => String(cue?.text || '').replace(/<[^>]+>/g, '').trim();
          if (readLyrics && activeEl?.textTracks) {
            for (const track of activeEl.textTracks) {
              if (track.mode === 'showing' && track.activeCues?.length) {
                const cue = track.activeCues[0];
                domLyric = cueText(cue);
                if (!domLyric) continue;
                const index = track.cues ? Array.prototype.indexOf.call(track.cues, cue) : -1;
                if (index >= 0) domNextLyric = cueText(track.cues[index + 1]);
                break;
              }
            }
          }
          if (readLyrics && !domLyric) {
            const lyricSelectors = [
              '.lyric-line.active', '.lyrics-line.active', '.m-lyric .z-crt',
              '[class*="lyric"][class*="active"]', '[data-testid="lyrics-line"][aria-current="true"]',
              '.bpx-player-subtitle-panel-text', '.ytp-caption-segment'
            ];
            for (const sel of lyricSelectors) {
              const node = document.querySelector(sel);
              if (node && node.textContent) {
                const txt = node.textContent.trim();
                if (!txt || txt.length >= 160) continue;
                domLyric = txt;
                // A neighbouring caption fragment or page label is not a lyric line.
                const sibling = node.nextElementSibling;
                if (sibling?.matches('.lyric-line, .lyrics-line, .m-lyric p, [data-testid="lyrics-line"]')) {
                  const upcoming = sibling.textContent.trim();
                  if (upcoming.length < 160) domNextLyric = upcoming;
                }
                break;
              }
            }
          }

          return {
            title: ms?.title || document.title || '',
            artist: ms?.artist || ms?.album || '',
            artwork: bestArt,
            domLyric, domNextLyric,
            paused: activeEl ? activeEl.paused : false,
            currentTime: activeEl ? activeEl.currentTime : 0,
            duration: activeEl && Number.isFinite(activeEl.duration) ? activeEl.duration : 0,
            playbackRate: activeEl && Number.isFinite(activeEl.playbackRate) ? activeEl.playbackRate : 1,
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
          if ((act === 'prev' || act === 'next') && location.hostname === 'music.youtube.com') {
            // A page-wide "Next" can be a carousel or the hidden video player's control.
            const name = act === 'prev' ? 'previous' : 'next';
            const labels = act === 'prev' ? ['Previous song', 'Previous track', '上一首', '上一曲', '前の曲']
              : ['Next song', 'Next track', '下一首', '下一曲', '次の曲'];
            const selectors = [`.${name}-button, #${name}-button`,
              labels.map(label => `[aria-label="${label}" i], [title="${label}" i]`).join(', ')];
            for (const bar of document.querySelectorAll('ytmusic-player-bar')) {
              for (const selector of selectors) {
                const controls = bar.querySelectorAll(selector);
                for (const control of controls) {
                  const button = control.querySelector('button') || control;
                  if (control.disabled || button.disabled || button.closest('[disabled], [aria-disabled="true"], [hidden], [inert]')) continue;
                  if (button.checkVisibility && !button.checkVisibility({visibilityProperty: true})) continue;
                  button.click();
                  return;
                }
                if (controls.length) break;
              }
            }
            return;
          }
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
      if (document.hidden) return;
      refreshMediaState();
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

  function cancelLyricLookups(keepKey = null) {
    for (const [key, controller] of lyricsPending) {
      if (key === keepKey) continue;
      controller.abort();
      lyricsPending.delete(key);
    }
  }

  async function ensureLyricsForTrack(title, artist) {
    if (document.hidden || !lyricsEnabled) return;
    const cleanTitle = (title || '').replace(/\s*[-–|].*$/, '').trim();
    const key = `${title}|||${artist}`;
    if (!cleanTitle || lyricsCache.has(key) || lyricsPending.has(key)) return;
    const controller = new AbortController();
    const { signal } = controller;
    lyricsPending.set(key, controller);

    try {
      let data = null;
      if (artist && !artist.includes('.')) {
        const r = await fetch(`https://lrclib.net/api/get?track_name=${encodeURIComponent(cleanTitle)}&artist_name=${encodeURIComponent(artist)}`, { signal });
        if (r.ok) data = await r.json();
      }
      if (signal.aborted) return;
      if (!data) {
        const q = artist && !artist.includes('.') ? `${cleanTitle} ${artist}` : cleanTitle;
        const r2 = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, { signal });
        if (r2.ok) {
          const arr = await r2.json();
          if (Array.isArray(arr) && arr.length > 0) {
            data = arr.find((item) => item.syncedLyrics) || arr[0];
          }
        }
      }

      if (signal.aborted) return;
      if (data?.syncedLyrics) {
        lyricsCache.set(key, { type: 'synced', lines: parseLrc(data.syncedLyrics) });
      } else if (data?.plainLyrics) {
        const lines = data.plainLyrics.split('\n').map((s) => s.trim()).filter(Boolean);
        lyricsCache.set(key, { type: 'plain', lines });
      } else {
        lyricsCache.set(key, { type: 'none', lines: [] });
      }
    } catch {
      if (!signal.aborted) lyricsCache.set(key, { type: 'none', lines: [] });
    } finally {
      if (lyricsPending.get(key) === controller) lyricsPending.delete(key);
      if (!signal.aborted && activeMediaTab && mediaMeta && !document.hidden) {
        // The position can have advanced while the compact shelf was idle.
        updateMediaProgress();
        updateLyricsDisplay(mediaMeta.title || activeMediaTab.title, getMediaArtist(activeMediaTab, mediaMeta), mediaMeta);
        scheduleMediaProgressTick();
      }
    }
  }

  function resolveCurrentLyrics(title, artist, meta) {
    if (meta?.domLyric) {
      return { current: meta.domLyric, next: meta.domNextLyric || '' };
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
        synced: true,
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
    if (lyricsPending.size) {
      cancelLyricLookups(lyricsEnabled && !meta?.domLyric ? `${title}|||${artist}` : null);
    }
    const { current, next, synced } = lyricsEnabled
      ? resolveCurrentLyrics(title, artist, meta)
      : { current: '', next: '' };

    syncedLyrics = Boolean(synced);

    // Media Controller Card Lyrics (below Artist on right of album art)
    const curEl = $('mediaLyricsCurrent');
    if (curEl) {
      if (curEl.hidden !== !lyricsEnabled) curEl.hidden = !lyricsEnabled;
      if (lyricsEnabled && activePopover === 'media') {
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

    // The compact bar has two rows. Keep the full track identity in the card.
    const pair = stateRef.mediaShelfShowLyrics && current && next;
    const firstLine = pair ? current : title;
    const heading = $('infoMediaText');
    if (heading.textContent !== firstLine) heading.textContent = firstLine;
    const tooltip = pair ? `${title} — ${artist}` : title;
    if (heading.title !== tooltip) heading.title = tooltip;
    const viewport = $('mediaShelfLyricViewport');
    const shelfLyricEl = $('mediaShelfLyricText');
    if (viewport && shelfLyricEl) {
      if (viewport.hidden) viewport.hidden = false;
      const line = pair ? next : current || artist || AuraI18n.t('mediaArtistUnknown', 'Unknown');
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
    }
  }

  function updateDockPush() {
    const dockWrap = document.querySelector('.chromeos-dock-wrap');
    const dock = $('chromeosDock');
    const shelves = $('infoShelfWrap');
    if (!dockWrap || !dock || !shelves) return;

    // Reserve real shelf width (including live media) rather than assuming symmetric columns.
    if (stateRef?.dockMode === 'taskbar') {
      dockWrap.style.setProperty('--dock-push-x', '0px');
      dockWrap.style.setProperty('--taskbar-end', (shelves.offsetWidth + 24) + 'px');
      const items = $('dockItems');
      // scrollWidth includes invisible tooltip text and hover transforms. Measure
      // the final icon's layout edge plus the matching inline padding instead.
      const last = items.lastElementChild;
      const needed = last ? last.offsetLeft + last.offsetWidth + items.firstElementChild.offsetLeft : 0;
      items.classList.toggle('is-overflowing', needed > items.clientWidth);
      return;
    }
    if (!stateRef?.shelfPushDock || stateRef?.dockPosition === 'left') {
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

  function usesGoogleCalendar() {
    // Preserve old backups while the experiment has no settings control.
    return Boolean($('calGoogleIframeSwitch') && stateRef?.calendarUseGoogleIframe);
  }

  function syncCalendarMode() {
    const useIframe = usesGoogleCalendar();
    const builtin = $('calBuiltinView');
    const iframeView = $('calIframeView');
    const iframe = $('googleCalendarIframe');
    if (builtin) builtin.hidden = useIframe;
    if (iframeView) iframeView.hidden = !useIframe;
    if (!useIframe) iframe?.removeAttribute('src');
    if (useIframe && iframe && !iframe.getAttribute('src')) {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      iframe.src = `https://calendar.google.com/calendar/embed?showTitle=0&showPrint=0&showCalendars=0&ctz=${encodeURIComponent(tz)}`;
    }
  }

  function syncMediaShelfControls() {
    const wrap = $('mediaShelfControls');
    const prevBtn = $('shelfMediaPrevBtn');
    const playBtn = $('shelfMediaPlayBtn');
    const nextBtn = $('shelfMediaNextBtn');
    if (!wrap || !prevBtn || !playBtn || !nextBtn) return;
    const showPrev = Boolean(stateRef?.mediaShelfShowPrev);
    const showPlay = Boolean(stateRef?.mediaShelfShowPlay);
    const showNext = Boolean(stateRef?.mediaShelfShowNext);
    prevBtn.hidden = !showPrev;
    playBtn.hidden = !showPlay;
    nextBtn.hidden = !showNext;
    wrap.hidden = !(showPrev || showPlay || showNext);
  }

  function getMediaArtist(tab, meta) {
    if (meta?.artist) return meta.artist;
    let host = 'Chrome';
    try {
      host = tab?.url ? new URL(tab.url).hostname : 'Chrome';
    } catch { /* ignore */ }
    return host || AuraI18n.t('mediaArtistUnknown', 'Unknown');
  }

  function renderMediaUI(tab, meta) {
    const anchor = $('mediaShelfAnchor');

    if (!tab) {
      anchor.hidden = true;
      if (activePopover === 'media') closePopover();
      requestAnimationFrame(updateDockPush);
      return;
    }

    const newlyVisible = anchor.hidden;
    if (newlyVisible) anchor.hidden = false;
    const title = meta?.title || tab.title || AuraI18n.t('mediaPlaying', 'Media');
    const artist = getMediaArtist(tab, meta);
    const paused = Boolean(meta?.paused);
    const bars = $('infoEqBars').classList;
    if (bars.contains('is-paused') !== paused) bars.toggle('is-paused', paused);
    const icon = paused ? 'play_arrow' : 'pause';
    setMediaText('shelfMediaPlayIcon', icon);
    if (activePopover === 'media') {
      setMediaText('mediaPopTitle', title);
      setMediaText('mediaPopArtist', artist);
      setMediaText('mediaPlayPauseIcon', icon);
      setMediaText('mediaMuteIcon', tab.mutedInfo?.muted ? 'volume_off' : 'volume_up');
      renderMediaArtwork(meta?.artwork || tab.favIconUrl || '');
      renderMediaProgress(meta);
    }
    updateLyricsDisplay(title, artist, meta);
    if (newlyVisible) requestAnimationFrame(updateDockPush);
  }

  function setMediaText(id, text) {
    const el = $(id);
    if (el && el.textContent !== text) el.textContent = text;
  }

  function renderMediaArtwork(artSrc) {
    const artWrap = $('mediaPopArt');
    if (artWrap.dataset.src === artSrc) return;
    artWrap.dataset.src = artSrc;
    if (artSrc) {
      const img = document.createElement('img');
      img.src = artSrc;
      img.alt = '';
      artWrap.replaceChildren(img);
    } else {
      const ic = document.createElement('md-icon');
      ic.textContent = 'music_note';
      artWrap.replaceChildren(ic);
    }
  }

  function renderMediaProgress(meta) {
    const duration = meta?.duration || 0;
    const current = meta?.currentTime || 0;
    const range = $('mediaProgressRange');
    if (!isSeeking) {
      const max = String(duration > 0 ? duration : 100);
      const value = String(duration > 0 ? current : 0);
      if (range.max !== max) range.max = max;
      if (range.value !== value) range.value = value;
      if (range.disabled !== (duration <= 0)) range.disabled = duration <= 0;
      const pct = duration > 0 ? Math.min(100, Math.max(0, (current / duration) * 100)) : 0;
      if (range.style.getPropertyValue('--pct') !== `${pct}%`) range.style.setProperty('--pct', `${pct}%`);
    }
    if (!isSeeking) setMediaText('mediaElapsedTime', formatDuration(current));
    setMediaText('mediaDurationTime', formatDuration(duration));
  }

  function updateMediaProgress() {
    if (!activeMediaTab || !mediaMeta || !mediaProgressAnchor || document.hidden) return;
    const elapsed = mediaProgressAnchor.paused ? 0 : Math.max(0, (Date.now() - mediaProgressAnchor.startedAt) / 1000);
    const rate = Number.isFinite(mediaProgressAnchor.playbackRate) ? mediaProgressAnchor.playbackRate : 1;
    const currentTime = Math.min(mediaProgressAnchor.duration || Infinity, Math.max(0, mediaProgressAnchor.currentTime + elapsed * rate));
    if (Math.floor(currentTime) !== Math.floor(mediaMeta.currentTime)) {
      mediaMeta = { ...mediaMeta, currentTime };
      if (activePopover === 'media') renderMediaProgress(mediaMeta);
      // DOM cues come from inspections. Only timestamped lyrics can change locally.
      if (syncedLyrics) {
        updateLyricsDisplay(mediaMeta.title || activeMediaTab.title, getMediaArtist(activeMediaTab, mediaMeta), mediaMeta);
      }
    }
  }

  function scheduleMediaProgressTick() {
    if (mediaProgressTimer) clearTimeout(mediaProgressTimer);
    mediaProgressTimer = null;
    if (!activeMediaTab || !mediaMeta || document.hidden) return;
    // A closed card with static text needs only the normal calibration.
    // Opening/closing a card must not postpone the existing calibration deadline.
    const liveCues = lyricsEnabled && mediaMeta.domLyric && !mediaMeta.paused;
    const interval = liveCues ? MEDIA_LYRIC_REFRESH_INTERVAL : MEDIA_CALIBRATION_INTERVAL;
    const ticking = !mediaMeta.paused && (activePopover === 'media' || syncedLyrics || liveCues);
    const remaining = interval - (Date.now() - lastMediaCalibrationAt);
    const cadence = ticking ? 1000 : MEDIA_CALIBRATION_INTERVAL;
    const delay = remaining > 0 ? Math.min(cadence, remaining) : mediaRefreshInFlight ? cadence : 0;
    mediaProgressTimer = setTimeout(() => {
      mediaProgressTimer = null;
      if (!mediaMeta || document.hidden) return;
      if (!mediaMeta.paused) updateMediaProgress();
      // Timer ticks must not invalidate a slower inspection or queue another one.
      if (!mediaRefreshInFlight && Date.now() - lastMediaCalibrationAt >= interval) {
        const reuseTab = interval === MEDIA_LYRIC_REFRESH_INTERVAL &&
          Date.now() - lastMediaDiscoveryAt < MEDIA_CALIBRATION_INTERVAL;
        refreshMediaState(reuseTab);
      }
      scheduleMediaProgressTick();
    }, delay);
  }

  function clearActiveMedia() {
    cancelLyricLookups();
    syncedLyrics = false;
    isSeeking = false;
    activeMediaTab = null;
    mediaMeta = null;
    mediaProgressAnchor = null;
    if (mediaProgressTimer) clearTimeout(mediaProgressTimer);
    mediaProgressTimer = null;
    renderMediaUI(null, null);
  }

  function tabsGet(tabId) {
    return new Promise((resolve) => {
      chrome.tabs.get(tabId, (tab) => {
        const error = chrome.runtime?.lastError;
        resolve(error || !tab ? null : tab);
      });
    });
  }

  function queryAudibleTabs() {
    return new Promise((resolve) => {
      chrome.tabs.query({ audible: true }, (tabs) => resolve(Array.isArray(tabs) ? tabs : []));
    });
  }

  async function runMediaRefresh(generation, reuseTab) {
    let candidate = reuseTab ? activeMediaTab : null;
    let meta = null;
    try {
      if (!candidate) {
        const audibleTabs = await queryAudibleTabs();
        if (generation !== mediaRefreshGeneration || document.hidden) return;
        candidate = audibleTabs[0] || null;
        if (!candidate && activeMediaTab) candidate = await tabsGet(activeMediaTab.id);
      }
      if (generation !== mediaRefreshGeneration || document.hidden) return;
      if (!candidate) {
        clearActiveMedia();
        return;
      }
      mediaInspectionTabId = candidate.id;
      meta = await inspectTabMedia(candidate.id);
      if (generation !== mediaRefreshGeneration || mediaRefreshQueued || document.hidden) return;
      if (!meta) lastMediaDiscoveryAt = -Infinity;
      else if (!reuseTab) lastMediaDiscoveryAt = Date.now();
      if (!meta && activeMediaTab?.id === candidate.id && mediaMeta) {
        // A transient inspection failure must not erase a still valid paused player.
        lastMediaCalibrationAt = Date.now();
        scheduleMediaProgressTick();
        return;
      }
      if (activeMediaTab?.id !== candidate.id) isSeeking = false;
      activeMediaTab = candidate;
      mediaMeta = meta || {
        title: candidate.title || '', artist: '', artwork: '', domLyric: '', paused: true,
        currentTime: 0, duration: 0,
      };
      mediaProgressAnchor = {
        tabId: candidate.id,
        currentTime: Number(mediaMeta.currentTime) || 0,
        duration: Number(mediaMeta.duration) || 0,
        paused: Boolean(mediaMeta.paused),
        playbackRate: Number.isFinite(mediaMeta.playbackRate) ? mediaMeta.playbackRate : 1,
        startedAt: Date.now(),
      };
      lastMediaCalibrationAt = Date.now();
      renderMediaUI(activeMediaTab, mediaMeta);
      scheduleMediaProgressTick();
    } finally {
      mediaInspectionTabId = null;
      mediaRefreshInFlight = false;
      if (mediaRefreshQueued && !document.hidden) {
        mediaRefreshQueued = false;
        refreshMediaState();
      }
    }
  }

  function refreshMediaState(reuseTab = false) {
    if (!globalThis.chrome?.tabs?.query || document.hidden) return;
    if (mediaRefreshInFlight) {
      mediaRefreshQueued = true;
      mediaRefreshGeneration++;
      return;
    }
    mediaRefreshQueued = false;
    mediaRefreshInFlight = true;
    const generation = ++mediaRefreshGeneration;
    runMediaRefresh(generation, reuseTab).catch(() => {
      if (generation === mediaRefreshGeneration && !activeMediaTab) clearActiveMedia();
    });
  }

  // Chrome supplies these two fields directly. Never let a partial update
  // mask player changes or race a pending inspection of a different tab.
  function applyMediaTabDetails(tabId, change) {
    if (mediaRefreshInFlight || activeMediaTab?.id !== tabId || !mediaMeta) return false;
    const keys = Object.keys(change);
    if (!keys.length || !keys.every(key => key === 'mutedInfo' || key === 'favIconUrl')) return false;
    activeMediaTab = { ...activeMediaTab, ...change };
    if (activePopover === 'media') {
      if ('mutedInfo' in change) setMediaText('mediaMuteIcon', change.mutedInfo?.muted ? 'volume_off' : 'volume_up');
      if ('favIconUrl' in change && !mediaMeta.artwork) renderMediaArtwork(change.favIconUrl || '');
    }
    return true;
  }

  function shouldRefreshForTabUpdate(tabId, changeInfo, tab) {
    const keys = Object.keys(changeInfo || {});
    if (activeMediaTab?.id === tabId || mediaInspectionTabId === tabId) {
      return keys.some(key => ['audible', 'title', 'url', 'favIconUrl', 'mutedInfo'].includes(key));
    }
    return changeInfo?.audible === true || tab?.audible === true;
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      isSeeking = false;
      cancelLyricLookups();
      if (mediaProgressTimer) clearTimeout(mediaProgressTimer);
      mediaProgressTimer = null;
      if (clockTimer) clearTimeout(clockTimer);
      clockTimer = null;
      return;
    }
    clockTimezone = null;
    updateClockAndDate();
    scheduleClockUpdate();
    // Keep the last displayed position if the first inspection on resume fails.
    if (mediaProgressAnchor && mediaMeta) {
      mediaProgressAnchor.currentTime = mediaMeta.currentTime || 0;
      mediaProgressAnchor.startedAt = Date.now();
    }
    refreshMediaState();
  }

  function init(state) {
    stateRef = state;
    lyricsEnabled = Boolean(state.mediaShowLyrics);
    renderedClockDateKey = null;
    renderedClockFormatKey = null;
    clockTimezone = null;
    updateClockAndDate();
    scheduleClockUpdate();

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
      if (activePopover === 'media' && activeMediaTab) {
        updateMediaProgress();
        renderMediaUI(activeMediaTab, mediaMeta);
      }
    });

    $('calTodayBtn').addEventListener('click', () => {
      const now = new Date();
      const monthDelta = (now.getFullYear() - calYear) * 12 + now.getMonth() - calMonth;
      setSelectedDate(now);
      renderCalendar(monthDelta > 0 ? 'next' : monthDelta < 0 ? 'prev' : null);
    });

    $('calendarPopover').addEventListener('wheel', onMonthWheel, { passive: false });
    $('calPrevBtn').addEventListener('click', () => stepMonth(-1));
    $('calNextBtn').addEventListener('click', () => stepMonth(1));

    $('mediaSeekBackBtn').addEventListener('click', () => controlTabMedia('seekBack'));
    $('mediaPlayPauseBtn').addEventListener('click', () => controlTabMedia('toggle'));
    $('mediaPrevBtn').addEventListener('click', () => controlTabMedia('prev'));
    $('mediaNextBtn').addEventListener('click', () => controlTabMedia('next'));
    $('mediaSeekFwdBtn').addEventListener('click', () => controlTabMedia('seekFwd'));

    const range = $('mediaProgressRange');
    range.addEventListener('pointerdown', () => { isSeeking = true; });
    // A click on the existing value or an interrupted drag may never fire change.
    const endSeek = () => { isSeeking = false; };
    range.addEventListener('pointerup', endSeek);
    range.addEventListener('lostpointercapture', endSeek);
    range.addEventListener('pointercancel', () => {
      endSeek();
      if (mediaMeta) renderMediaProgress(mediaMeta);
    });
    range.addEventListener('input', () => {
      const maxV = Number(range.max) || 100;
      const pct = Math.min(100, Math.max(0, (Number(range.value) / maxV) * 100));
      range.style.setProperty('--pct', `${pct}%`);
      setMediaText('mediaElapsedTime', formatDuration(Number(range.value)));
    });
    range.addEventListener('change', () => {
      isSeeking = false;
      controlTabMedia('seek', Number(range.value));
    });

    $('mediaMuteBtn').addEventListener('click', () => {
      if (!activeMediaTab || !chrome.tabs?.update) return;
      const muted = Boolean(activeMediaTab.mutedInfo?.muted);
      const tabId = activeMediaTab.id;
      chrome.tabs.update(tabId, { muted: !muted }, updated => {
        if (chrome.runtime?.lastError || activeMediaTab?.id !== tabId || document.hidden) return;
        if (activeMediaTab.mutedInfo?.muted === !muted) return;
        if (!updated?.mutedInfo || !applyMediaTabDetails(tabId, { mutedInfo: updated.mutedInfo })) refreshMediaState();
      });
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

    $('shelfMediaPrevBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      controlTabMedia('prev');
    });
    $('shelfMediaPlayBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      controlTabMedia('toggle');
    });
    $('shelfMediaNextBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      controlTabMedia('next');
    });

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
      if (path.includes($('transferScrim')) || path.includes($('linkDialogScrim')) || path.includes($('accentScrim')) ||
          path.includes($('itemContextMenu')) || path.includes($('linkSaveNotice'))) return;
      closePopover({ keepCalendar: path.includes($('settingsWindow')) || path.includes($('launcherSheet')) ||
        path.includes($('keepWindow')) || path.includes($('notesWindow')) });
    });

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => updateDockPush());
      ro.observe($('infoShelfWrap'));
      ro.observe($('chromeosDock'));
      ro.observe($('dockItems'));
    }
    window.addEventListener('resize', updateDockPush);
    requestAnimationFrame(updateDockPush);

    if (typeof chrome !== 'undefined' && chrome.tabs) {
      syncSpectrumButton();
      syncMediaShelfControls();
      refreshMediaState();
      chrome.tabs.onUpdated?.addListener((tabId, changeInfo, tab) => {
        if (document.hidden || applyMediaTabDetails(tabId, changeInfo)) return;
        if (shouldRefreshForTabUpdate(tabId, changeInfo, tab)) refreshMediaState();
      });
      chrome.tabs.onRemoved?.addListener((tabId) => {
        // A pending query can still select a closing tab before its id is known.
        const selecting = mediaRefreshInFlight && mediaInspectionTabId === null;
        if (!selecting && tabId !== activeMediaTab?.id && tabId !== mediaInspectionTabId) return;
        if (activeMediaTab && activeMediaTab.id === tabId) clearActiveMedia();
        refreshMediaState();
      });
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);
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

  function refresh(state, keys = null) {
    stateRef = state;
    // The app mutates its state in place. Use explicit fields, not object identity.
    const changed = keys && new Set(keys);
    const has = (...fields) => !changed || fields.some(key => changed.has(key));
    const clock = has('timeFormat', 'showSeconds', 'dateFormat', 'language');
    const controls = has('mediaShelfShowPrev', 'mediaShelfShowPlay', 'mediaShelfShowNext');
    if (clock) updateClockAndDate();
    if (has('showSeconds')) scheduleClockUpdate();
    if (has('musicSpectrum', 'language')) syncSpectrumButton();
    if (controls) syncMediaShelfControls();
    if (has('mediaShowLyrics')) {
      const wasEnabled = lyricsEnabled;
      lyricsEnabled = Boolean(state.mediaShowLyrics);
      if (wasEnabled && !lyricsEnabled) cancelLyricLookups();
      if (!wasEnabled && lyricsEnabled && (activeMediaTab || mediaRefreshInFlight)) refreshMediaState();
    }
    if (activeMediaTab && has('language')) {
      renderMediaUI(activeMediaTab, mediaMeta);
    } else {
      if (activeMediaTab && has('mediaShowLyrics', 'mediaShelfShowLyrics')) {
        const title = mediaMeta?.title || activeMediaTab.title || AuraI18n.t('mediaPlaying', 'Media');
        updateLyricsDisplay(title, getMediaArtist(activeMediaTab, mediaMeta), mediaMeta);
      }
      if (clock || controls || has('mediaShelfWidth', 'dockPosition', 'dockMode', 'pageScale', 'shelfPushDock', 'a11yBoldText')) updateDockPush();
    }
    if (activeMediaTab && has('mediaShowLyrics')) scheduleMediaProgressTick();
    if (activePopover === 'calendar' && has('language', 'calendarJapaneseEra', 'calShowCnFestivals',
        'calShowCnHolidays', 'calShowSolarTerms', 'calShowJpHolidays', 'calendarUseGoogleIframe')) {
      if (has('calendarUseGoogleIframe')) syncCalendarMode();
      if (!usesGoogleCalendar()) renderCalendar(null);
    }
  }

  return { init, refresh, bindPopoverLayer, closePopover, stepMonth, updateDockPush };
})();
