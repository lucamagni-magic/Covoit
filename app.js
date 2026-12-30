(() => {
  'use strict';

  const STORAGE_HISTORY_KEY = 'foulee_history_v1';
  const STORAGE_THEME_KEY = 'foulee_theme_v1';
  const KM_PER_MILE = 1.609344;

  const RACE_DISTANCES = [
    { label: '400 m', km: 0.4 },
    { label: '1 km', km: 1 },
    { label: '5 km', km: 5 },
    { label: '10 km', km: 10 },
    { label: '15 km', km: 15 },
    { label: 'Semi-marathon', km: 21.0975 },
    { label: 'Marathon', km: 42.195 }
  ];

  const state = {
    mode: 'pace', // 'pace' | 'time' | 'distance'
    distUnit: 'km', // 'km' | 'm'
    rateType: 'pace', // 'pace' | 'speed'
    splitsTab: 'races', // 'races' | 'km'
    lastResult: null,
    history: loadHistory()
  };

  const $ = (id) => document.getElementById(id);

  // ===== Helpers =====
  function parseLocaleNumber(raw) {
    if (raw == null) return NaN;
    const cleaned = String(raw).trim().replace(/\s+/g, '').replace(',', '.');
    if (!cleaned) return NaN;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : NaN;
  }

  function fmtDec(value, decimals = 2) {
    if (!Number.isFinite(value)) return '—';
    return value.toFixed(decimals).replace('.', ',');
  }

  function fmtDistance(km) {
    if (!Number.isFinite(km) || km <= 0) return '—';
    if (km < 1) {
      return `${Math.round(km * 1000)} m`;
    }
    const rounded = Math.round(km * 100) / 100;
    const text = Number.isInteger(rounded)
      ? String(rounded)
      : rounded.toFixed(km >= 100 ? 1 : 2).replace(/\.?0+$/, '').replace('.', ',');
    return `${text} km`;
  }

  function fmtPace(secPerKm) {
    if (!Number.isFinite(secPerKm) || secPerKm <= 0) return '—';
    const rounded = Math.round(secPerKm);
    const mins = Math.floor(rounded / 60);
    const secs = rounded % 60;
    return `${mins}:${String(secs).padStart(2, '0')}`;
  }

  function fmtDuration(totalSeconds) {
    if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '—';
    const rounded = Math.round(totalSeconds);
    const h = Math.floor(rounded / 3600);
    const m = Math.floor((rounded % 3600) / 60);
    const s = rounded % 60;
    if (h > 0) {
      return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function formatInputDistance(km, unit) {
    if (unit === 'm') return String(Math.round(km * 1000));
    const rounded = Math.round(km * 10000) / 10000;
    return String(rounded).replace('.', ',');
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2400);
  }

  // ===== Theme =====
  function applyTheme(theme) {
    const isDark = theme === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    $('themeIconSun').hidden = !isDark;
    $('themeIconMoon').hidden = isDark;
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch (_) {}
  }

  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem(STORAGE_THEME_KEY);
    } catch (_) {}
    if (!saved && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      saved = 'dark';
    }
    applyTheme(saved === 'dark' ? 'dark' : 'light');
  }

  // ===== Storage =====
  function loadHistory() {
    try {
      const raw = localStorage.getItem(STORAGE_HISTORY_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveHistory() {
    try {
      localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(state.history.slice(0, 30)));
    } catch (_) {}
  }

  // ===== Reading Inputs =====
  function readDistanceKm() {
    const val = parseLocaleNumber($('inputDistance').value);
    if (!Number.isFinite(val) || val <= 0) return null;
    return state.distUnit === 'm' ? val / 1000 : val;
  }

  function readTimeSec() {
    const h = Math.max(0, parseLocaleNumber($('inputHours').value) || 0);
    const m = Math.max(0, parseLocaleNumber($('inputMinutes').value) || 0);
    const s = Math.max(0, parseLocaleNumber($('inputSeconds').value) || 0);
    const total = h * 3600 + m * 60 + s;
    return total > 0 ? total : null;
  }

  function readPaceSecPerKm() {
    if (state.rateType === 'pace') {
      const m = parseLocaleNumber($('inputPaceMin').value);
      const s = parseLocaleNumber($('inputPaceSec').value);
      const minVal = Number.isFinite(m) ? Math.max(0, m) : 0;
      const secVal = Number.isFinite(s) ? Math.max(0, s) : 0;
      const total = minVal * 60 + secVal;
      return total > 0 ? total : null;
    }
    const speed = parseLocaleNumber($('inputSpeed').value);
    if (!Number.isFinite(speed) || speed <= 0) return null;
    return 3600 / speed;
  }

  function updatePresetChipHighlight(distKm) {
    document.querySelectorAll('[data-preset-km]').forEach((btn) => {
      const target = Number(btn.dataset.presetKm);
      btn.classList.toggle('active', distKm !== null && Math.abs(distKm - target) < 0.005);
    });
  }

  function updateRateLiveConversion() {
    const paceSec = readPaceSecPerKm();
    const hint = $('liveRateConversion');
    if (!paceSec) {
      hint.textContent = 'Saisissez une valeur supérieure à 0.';
      return;
    }
    if (state.rateType === 'pace') {
      const kmh = 3600 / paceSec;
      hint.innerHTML = `Équivaut à <strong>${fmtDec(kmh, 2)} km/h</strong>`;
    } else {
      hint.innerHTML = `Équivaut à <strong>${fmtPace(paceSec)} min/km</strong>`;
    }
  }

  function updateDistHint(distKm) {
    const hint = $('distHint');
    if (distKm === null) {
      hint.hidden = true;
      return;
    }
    if (state.distUnit === 'm') {
      hint.textContent = `Soit ${fmtDec(distKm, distKm < 1 ? 3 : 2)} km`;
      hint.hidden = false;
    } else if (distKm < 1) {
      hint.textContent = `Soit ${Math.round(distKm * 1000)} m`;
      hint.hidden = false;
    } else {
      hint.hidden = true;
    }
  }

  // ===== UI Mode Switching =====
  function syncModeUI() {
    document.querySelectorAll('[data-mode]').forEach((btn) => {
      const active = btn.dataset.mode === state.mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    $('groupDistance').hidden = state.mode === 'distance';
    $('groupTime').hidden = state.mode === 'time';
    $('groupSpeedPace').hidden = state.mode === 'pace';

    if (state.mode === 'pace') {
      $('resultBadge').textContent = 'Allure & vitesse';
    } else if (state.mode === 'time') {
      $('resultBadge').textContent = 'Temps estimé';
    } else {
      $('resultBadge').textContent = 'Distance estimée';
    }

    calculate();
  }

  function syncRateInputs() {
    const isPace = state.rateType === 'pace';
    document.querySelectorAll('[data-rate-type]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.rateType === state.rateType);
    });
    $('inputPaceWrap').hidden = !isPace;
    $('inputSpeedWrap').hidden = isPace;
    updateRateLiveConversion();
  }

  // ===== Core Calculation =====
  function setValidation(msg) {
    const el = $('validationMsg');
    if (!msg) {
      el.hidden = true;
      el.textContent = '';
    } else {
      el.textContent = msg;
      el.hidden = false;
    }
  }

  function renderEmptyResult() {
    state.lastResult = null;
    $('primaryValue').innerHTML = '—';
    $('secValue1').textContent = '—';
    $('secValue2').textContent = '—';
    $('secValue3').textContent = '—';
    $('secValue4').textContent = '—';
    $('resultSummary').textContent = 'Complétez les champs pour afficher le résultat.';
    $('saveCalcBtn').disabled = true;
    $('copyResultBtn').disabled = true;
    $('splitsBody').innerHTML = '<tr><td colspan="3" style="text-align:center;color:var(--text-muted);padding:18px">Saisissez des valeurs valides pour voir les passages.</td></tr>';
  }

  function calculate() {
    let distKm = null;
    let timeSec = null;
    let paceSecPerKm = null;
    let error = '';

    if (state.mode === 'pace') {
      distKm = readDistanceKm();
      timeSec = readTimeSec();
      updateDistHint(distKm);
      updatePresetChipHighlight(distKm);
      if (distKm === null) error = 'Veuillez saisir une distance positive.';
      else if (timeSec === null) error = 'Veuillez saisir un temps supérieur à 0.';
      else paceSecPerKm = timeSec / distKm;
    } else if (state.mode === 'time') {
      distKm = readDistanceKm();
      paceSecPerKm = readPaceSecPerKm();
      updateDistHint(distKm);
      updatePresetChipHighlight(distKm);
      updateRateLiveConversion();
      if (distKm === null) error = 'Veuillez saisir une distance positive.';
      else if (paceSecPerKm === null) error = state.rateType === 'pace'
        ? 'Veuillez saisir une allure valide (min/km).'
        : 'Veuillez saisir une vitesse positive (km/h).';
      else timeSec = distKm * paceSecPerKm;
    } else {
      timeSec = readTimeSec();
      paceSecPerKm = readPaceSecPerKm();
      updateRateLiveConversion();
      if (timeSec === null) error = 'Veuillez saisir un temps supérieur à 0.';
      else if (paceSecPerKm === null) error = state.rateType === 'pace'
        ? 'Veuillez saisir une allure valide (min/km).'
        : 'Veuillez saisir une vitesse positive (km/h).';
      else distKm = timeSec / paceSecPerKm;
    }

    if (error || !Number.isFinite(paceSecPerKm) || paceSecPerKm <= 0 || !Number.isFinite(distKm) || !Number.isFinite(timeSec)) {
      setValidation(error);
      renderEmptyResult();
      return;
    }

    setValidation('');
    const speedKmh = 3600 / paceSecPerKm;
    const speedMs = speedKmh / 3.6;
    const pacePerMile = paceSecPerKm * KM_PER_MILE;
    const split400 = paceSecPerKm * 0.4;

    state.lastResult = {
      mode: state.mode,
      distKm,
      timeSec,
      paceSecPerKm,
      speedKmh
    };
    $('saveCalcBtn').disabled = false;
    $('copyResultBtn').disabled = false;

    if (state.mode === 'pace') {
      $('primaryLabel').textContent = 'Allure moyenne';
      $('primaryValue').innerHTML = `${fmtPace(paceSecPerKm)} <small>min/km</small>`;
      $('secLabel1').textContent = 'Vitesse moyenne';
      $('secValue1').textContent = `${fmtDec(speedKmh, 2)} km/h`;
      $('secLabel2').textContent = 'Vitesse en m/s';
      $('secValue2').textContent = `${fmtDec(speedMs, 2)} m/s`;
      $('secLabel3').textContent = 'Allure au mile';
      $('secValue3').textContent = `${fmtPace(pacePerMile)} min/mi`;
      $('secLabel4').textContent = 'Passage 400 m';
      $('secValue4').textContent = fmtDuration(split400);
      $('resultSummary').innerHTML = `${fmtDistance(distKm)} en ${fmtDuration(timeSec)} → <strong>${fmtPace(paceSecPerKm)} min/km</strong> (${fmtDec(speedKmh, 2)} km/h)`;
    } else if (state.mode === 'time') {
      $('primaryLabel').textContent = 'Temps total estimé';
      $('primaryValue').innerHTML = `${fmtDuration(timeSec)}`;
      $('secLabel1').textContent = 'Allure';
      $('secValue1').textContent = `${fmtPace(paceSecPerKm)} min/km`;
      $('secLabel2').textContent = 'Vitesse';
      $('secValue2').textContent = `${fmtDec(speedKmh, 2)} km/h`;
      $('secLabel3').textContent = 'Allure au mile';
      $('secValue3').textContent = `${fmtPace(pacePerMile)} min/mi`;
      $('secLabel4').textContent = 'Passage 400 m';
      $('secValue4').textContent = fmtDuration(split400);
      $('resultSummary').innerHTML = `${fmtDistance(distKm)} à ${fmtPace(paceSecPerKm)} min/km (${fmtDec(speedKmh, 2)} km/h) → <strong>${fmtDuration(timeSec)}</strong>`;
    } else {
      $('primaryLabel').textContent = 'Distance estimée';
      $('primaryValue').innerHTML = distKm >= 1
        ? `${fmtDec(distKm, 2)} <small>km</small>`
        : `${Math.round(distKm * 1000)} <small>m</small>`;
      $('secLabel1').textContent = 'En mètres';
      $('secValue1').textContent = `${Math.round(distKm * 1000).toLocaleString('fr-FR')} m`;
      $('secLabel2').textContent = 'Allure';
      $('secValue2').textContent = `${fmtPace(paceSecPerKm)} min/km`;
      $('secLabel3').textContent = 'Vitesse';
      $('secValue3').textContent = `${fmtDec(speedKmh, 2)} km/h`;
      $('secLabel4').textContent = 'Temps saisi';
      $('secValue4').textContent = fmtDuration(timeSec);
      $('resultSummary').innerHTML = `${fmtDuration(timeSec)} à ${fmtPace(paceSecPerKm)} min/km (${fmtDec(speedKmh, 2)} km/h) → <strong>${fmtDistance(distKm)}</strong>`;
    }

    renderSplits(distKm, paceSecPerKm, speedKmh);
  }

  // ===== Splits Table =====
  function renderSplits(targetKm, paceSecPerKm, speedKmh) {
    $('splitsSubtitle').textContent = `Projections à ${fmtPace(paceSecPerKm)} min/km (${fmtDec(speedKmh, 2)} km/h)`;
    const tbody = $('splitsBody');

    if (state.splitsTab === 'races') {
      $('splitsColHeader').textContent = 'Distance';
      $('splitsExtraHeader').textContent = 'Ratio vs sortie';
      const rows = RACE_DISTANCES.map((d) => {
        const isTarget = Math.abs(d.km - targetKm) < 0.01;
        const pct = Math.round((d.km / targetKm) * 100);
        return `<tr class="${isTarget ? 'is-target' : ''}">
          <td>${d.label}${isTarget ? ' · cible' : ''}</td>
          <td class="num">${fmtDuration(d.km * paceSecPerKm)}</td>
          <td class="num">${pct} %</td>
        </tr>`;
      }).join('');
      tbody.innerHTML = rows;
    } else {
      $('splitsColHeader').textContent = 'Kilomètre';
      $('splitsExtraHeader').textContent = 'Allure / km';
      const maxKm = Math.min(50, Math.max(1, Math.ceil(targetKm)));
      const rows = [];
      for (let k = 1; k <= maxKm; k++) {
        const isFinal = k === maxKm && targetKm < k - 0.01;
        const dist = isFinal ? targetKm : k;
        const label = isFinal ? `${fmtDistance(targetKm)} (arrivée)` : `km ${k}`;
        const isExact = Math.abs(dist - targetKm) < 0.01;
        rows.push(`<tr class="${isExact ? 'is-target' : ''}">
          <td>${label}</td>
          <td class="num">${fmtDuration(dist * paceSecPerKm)}</td>
          <td class="num">${fmtPace(paceSecPerKm)} min/km</td>
        </tr>`);
      }
      if (targetKm > 50) {
        rows.push(`<tr class="is-target">
          <td>${fmtDistance(targetKm)} (arrivée)</td>
          <td class="num">${fmtDuration(targetKm * paceSecPerKm)}</td>
          <td class="num">${fmtPace(paceSecPerKm)} min/km</td>
        </tr>`);
      }
      tbody.innerHTML = rows.join('');
    }
  }

  // ===== Quick Converter =====
  let convLock = false;
  function syncConverterFromSpeed(speedKmh, source) {
    if (convLock || !Number.isFinite(speedKmh) || speedKmh <= 0) return;
    convLock = true;
    const paceSec = 3600 / speedKmh;
    const roundedPace = Math.round(paceSec);
    const pm = Math.floor(roundedPace / 60);
    const ps = roundedPace % 60;
    if (source !== 'pace') {
      $('convPaceMin').value = String(pm);
      $('convPaceSec').value = String(ps);
    }
    if (source !== 'speed') {
      $('convSpeed').value = fmtDec(speedKmh, 2);
    }
    if (source !== 'slider') {
      $('convSlider').value = String(Math.min(24, Math.max(6, speedKmh)));
    }
    convLock = false;
  }

  // ===== History =====
  function modeLabel(mode) {
    if (mode === 'pace') return 'Allure';
    if (mode === 'time') return 'Temps';
    return 'Distance';
  }

  function renderHistory() {
    const list = $('historyList');
    const count = $('historyCount');
    const clearBtn = $('clearHistoryBtn');

    if (state.history.length === 0) {
      count.textContent = 'Aucun calcul enregistré';
      clearBtn.hidden = true;
      list.innerHTML = '<div class="history-empty">Cliquez sur <strong>Sauvegarder</strong> pour conserver vos sorties de référence.</div>';
      return;
    }

    count.textContent = `${state.history.length} calcul${state.history.length > 1 ? 's' : ''} enregistré${state.history.length > 1 ? 's' : ''}`;
    clearBtn.hidden = false;

    list.innerHTML = state.history.map((item, idx) => `
      <div class="history-item">
        <button type="button" class="history-load" data-load-idx="${idx}" title="Recharger ce calcul">
          <div class="history-main">${fmtDistance(item.distKm)} · ${fmtDuration(item.timeSec)}</div>
          <div class="history-meta">
            <span class="history-tag">${modeLabel(item.mode)}</span>
            <span class="tabular">${fmtPace(item.paceSecPerKm)} min/km</span>
            <span>·</span>
            <span class="tabular">${fmtDec(item.speedKmh, 2)} km/h</span>
          </div>
        </button>
        <button type="button" class="history-del" data-del-idx="${idx}" aria-label="Supprimer ce calcul" title="Supprimer">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 6h18"/>
            <path d="M8 6V4h8v2"/>
            <path d="M19 6l-1 14H6L5 6"/>
          </svg>
        </button>
      </div>
    `).join('');

    list.querySelectorAll('[data-load-idx]').forEach((btn) => {
      btn.addEventListener('click', () => loadFromHistory(Number(btn.dataset.loadIdx)));
    });
    list.querySelectorAll('[data-del-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.history.splice(Number(btn.dataset.delIdx), 1);
        saveHistory();
        renderHistory();
      });
    });
  }

  function loadFromHistory(idx) {
    const item = state.history[idx];
    if (!item) return;

    state.mode = item.mode;
    state.distUnit = item.distKm < 1 ? 'm' : 'km';
    document.querySelectorAll('[data-dist-unit]').forEach((b) => {
      b.classList.toggle('active', b.dataset.distUnit === state.distUnit);
    });
    $('distUnitSuffix').textContent = state.distUnit;
    $('inputDistance').value = formatInputDistance(item.distKm, state.distUnit);

    const roundedTime = Math.round(item.timeSec);
    $('inputHours').value = String(Math.floor(roundedTime / 3600));
    $('inputMinutes').value = String(Math.floor((roundedTime % 3600) / 60));
    $('inputSeconds').value = String(roundedTime % 60);

    const roundedPace = Math.round(item.paceSecPerKm);
    $('inputPaceMin').value = String(Math.floor(roundedPace / 60));
    $('inputPaceSec').value = String(roundedPace % 60);
    $('inputSpeed').value = fmtDec(item.speedKmh, 2);

    syncModeUI();
    showToast('Calcul rechargé');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ===== Event Wiring =====
  function bindEvents() {
    $('themeToggle').addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme');
      applyTheme(current === 'dark' ? 'light' : 'dark');
    });

    document.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.mode;
        if (nextMode === state.mode) return;
        // Carry over computed values into inputs so switching modes feels seamless
        if (state.lastResult) {
          const r = state.lastResult;
          $('inputDistance').value = formatInputDistance(r.distKm, state.distUnit);
          const rt = Math.round(r.timeSec);
          $('inputHours').value = String(Math.floor(rt / 3600));
          $('inputMinutes').value = String(Math.floor((rt % 3600) / 60));
          $('inputSeconds').value = String(rt % 60);
          const rp = Math.round(r.paceSecPerKm);
          $('inputPaceMin').value = String(Math.floor(rp / 60));
          $('inputPaceSec').value = String(rp % 60);
          $('inputSpeed').value = fmtDec(r.speedKmh, 2);
        }
        state.mode = nextMode;
        syncModeUI();
      });
    });

    document.querySelectorAll('[data-dist-unit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextUnit = btn.dataset.distUnit;
        if (nextUnit === state.distUnit) return;
        const currentKm = readDistanceKm();
        state.distUnit = nextUnit;
        document.querySelectorAll('[data-dist-unit]').forEach((b) => {
          b.classList.toggle('active', b.dataset.distUnit === nextUnit);
        });
        $('distUnitSuffix').textContent = nextUnit;
        if (currentKm !== null) {
          $('inputDistance').value = formatInputDistance(currentKm, nextUnit);
        }
        calculate();
      });
    });

    document.querySelectorAll('[data-preset-km]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const km = Number(btn.dataset.presetKm);
        $('inputDistance').value = formatInputDistance(km, state.distUnit);
        calculate();
      });
    });

    document.querySelectorAll('[data-rate-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextType = btn.dataset.rateType;
        if (nextType === state.rateType) return;
        // Convert existing value when switching unit
        const paceSec = readPaceSecPerKm();
        state.rateType = nextType;
        if (paceSec) {
          if (nextType === 'speed') {
            $('inputSpeed').value = fmtDec(3600 / paceSec, 2);
          } else {
            const rp = Math.round(paceSec);
            $('inputPaceMin').value = String(Math.floor(rp / 60));
            $('inputPaceSec').value = String(rp % 60);
          }
        }
        syncRateInputs();
        calculate();
      });
    });

    ['inputDistance', 'inputHours', 'inputMinutes', 'inputSeconds', 'inputPaceMin', 'inputPaceSec', 'inputSpeed'].forEach((id) => {
      $(id).addEventListener('input', calculate);
    });

    $('resetTimeBtn').addEventListener('click', () => {
      $('inputHours').value = '0';
      $('inputMinutes').value = '0';
      $('inputSeconds').value = '0';
      calculate();
    });

    $('saveCalcBtn').addEventListener('click', () => {
      if (!state.lastResult) return;
      state.history.unshift({
        ...state.lastResult,
        createdAt: Date.now()
      });
      state.history = state.history.slice(0, 30);
      saveHistory();
      renderHistory();
      showToast('Calcul sauvegardé dans l’historique');
    });

    $('copyResultBtn').addEventListener('click', async () => {
      if (!state.lastResult) return;
      const r = state.lastResult;
      const text = `Course à pied : ${fmtDistance(r.distKm)} en ${fmtDuration(r.timeSec)} — ${fmtPace(r.paceSecPerKm)} min/km (${fmtDec(r.speedKmh, 2)} km/h)`;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
        } else {
          const ta = document.createElement('textarea');
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          ta.remove();
        }
        showToast('Résultat copié !');
      } catch (_) {
        showToast('Copie impossible sur ce navigateur');
      }
    });

    document.querySelectorAll('[data-splits-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.splitsTab = btn.dataset.splitsTab;
        document.querySelectorAll('[data-splits-tab]').forEach((b) => {
          b.classList.toggle('active', b.dataset.splitsTab === state.splitsTab);
        });
        if (state.lastResult) {
          renderSplits(state.lastResult.distKm, state.lastResult.paceSecPerKm, state.lastResult.speedKmh);
        }
      });
    });

    $('clearHistoryBtn').addEventListener('click', () => {
      state.history = [];
      saveHistory();
      renderHistory();
      showToast('Historique effacé');
    });

    // Quick converter bindings
    const onConvPace = () => {
      const m = parseLocaleNumber($('convPaceMin').value) || 0;
      const s = parseLocaleNumber($('convPaceSec').value) || 0;
      const total = m * 60 + s;
      if (total > 0) syncConverterFromSpeed(3600 / total, 'pace');
    };
    $('convPaceMin').addEventListener('input', onConvPace);
    $('convPaceSec').addEventListener('input', onConvPace);

    $('convSpeed').addEventListener('input', () => {
      const v = parseLocaleNumber($('convSpeed').value);
      if (Number.isFinite(v) && v > 0) syncConverterFromSpeed(v, 'speed');
    });

    $('convSlider').addEventListener('input', () => {
      const v = Number($('convSlider').value);
      syncConverterFromSpeed(v, 'slider');
    });
  }

  // ===== Init =====
  function init() {
    initTheme();
    syncRateInputs();
    bindEvents();
    renderHistory();
    syncModeUI();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
