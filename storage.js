// LMA
(function (global) {
  'use strict';

  const Relais = (global.Relais = global.Relais || {});
  const STORAGE_KEY = 'relais_covoit_state_v1';

  function normalizeState(raw) {
    const base = Relais.createEmptyState();
    if (!raw || typeof raw !== 'object') return null;

    const merged = {
      version: 1,
      groupName: typeof raw.groupName === 'string' && raw.groupName.trim() ? raw.groupName.trim() : base.groupName,
      routeLabel: typeof raw.routeLabel === 'string' ? raw.routeLabel : '',
      settings: Object.assign({}, base.settings, raw.settings || {}),
      members: Array.isArray(raw.members) ? raw.members.map(normalizeMember).filter(Boolean) : [],
      days: {}
    };

    if (raw.days && typeof raw.days === 'object') {
      Object.keys(raw.days).forEach(iso => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(iso) && raw.days[iso] && typeof raw.days[iso] === 'object') {
          const d = raw.days[iso];
          merged.days[iso] = {
            date: iso,
            sameDriverAR: Boolean(d.sameDriverAR),
            notes: typeof d.notes === 'string' ? d.notes : '',
            aller: normalizeTrip(d.aller),
            retour: normalizeTrip(d.retour)
          };
        }
      });
    }
    return merged;
  }

  function normalizeMember(m) {
    if (!m || typeof m !== 'object' || !m.id || !m.name) return null;
    const shortName = typeof m.shortName === 'string' && m.shortName.trim()
      ? m.shortName.trim()
      : String(m.name).trim().split(/\s+/)[0];
    return {
      id: String(m.id),
      name: String(m.name).trim(),
      shortName: shortName,
      color: typeof m.color === 'string' ? m.color : Relais.AVATAR_COLORS[0],
      canDrive: m.canDrive !== false,
      seats: Math.min(9, Math.max(2, Number(m.seats) || 4)),
      defaultDays: Array.isArray(m.defaultDays) ? m.defaultDays.filter(n => typeof n === 'number') : [1, 2, 3, 4, 5],
      note: typeof m.note === 'string' ? m.note : '',
      archived: Boolean(m.archived)
    };
  }

  function normalizeTrip(t) {
    if (!t || typeof t !== 'object') return Relais.createEmptyTrip('planned', []);
    const status = ['planned', 'completed', 'cancelled'].includes(t.status) ? t.status : 'planned';
    const cars = Array.isArray(t.cars)
      ? t.cars.filter(c => c && typeof c === 'object' && c.driverId).map(c => ({
          id: c.id || Relais.uid('car'),
          driverId: String(c.driverId),
          passengerIds: Array.isArray(c.passengerIds) ? c.passengerIds.map(String) : []
        }))
      : [];
    return {
      status,
      cars,
      unassignedIds: Array.isArray(t.unassignedIds) ? t.unassignedIds.map(String) : [],
      noCarIds: Array.isArray(t.noCarIds) ? t.noCarIds.map(String) : []
    };
  }

  function loadState() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const normalized = normalizeState(parsed);
        if (normalized) return normalized;
      }
    } catch (e) {
      console.warn('Impossible de charger les données locales :', e);
    }
    const demo = Relais.createDemoState();
    saveState(demo);
    return demo;
  }

  function saveState(state) {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      console.warn('Impossible de sauvegarder les données locales :', e);
      return false;
    }
  }

  function exportJSON(state) {
    return JSON.stringify({
      app: 'Relais',
      exportedAt: new Date().toISOString(),
      data: state
    }, null, 2);
  }

  function importJSON(text) {
    const parsed = JSON.parse(text);
    const candidate = parsed && parsed.data ? parsed.data : parsed;
    const normalized = normalizeState(candidate);
    if (!normalized) {
      throw new Error('Format de fichier non reconnu.');
    }
    return normalized;
  }

  Relais.storage = {
    loadState,
    saveState,
    exportJSON,
    importJSON,
    normalizeState
  };
})(window);
