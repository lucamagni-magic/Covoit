// LMA
(function (global) {
  'use strict';

  const Relais = (global.Relais = global.Relais || {});

  const WEEKDAYS = [
    { id: 1, short: 'Lun', full: 'Lundi', letter: 'L' },
    { id: 2, short: 'Mar', full: 'Mardi', letter: 'M' },
    { id: 3, short: 'Mer', full: 'Mercredi', letter: 'M' },
    { id: 4, short: 'Jeu', full: 'Jeudi', letter: 'J' },
    { id: 5, short: 'Ven', full: 'Vendredi', letter: 'V' },
    { id: 6, short: 'Sam', full: 'Samedi', letter: 'S' },
    { id: 0, short: 'Dim', full: 'Dimanche', letter: 'D' }
  ];

  const MONTHS_FR = [
    'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
    'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'
  ];

  const MONTHS_SHORT_FR = [
    'janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin',
    'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'
  ];

  const AVATAR_COLORS = [
    '#1A44AF', // royal blue (Macif)
    '#0284C7', // sky blue (Macif)
    '#C2410C', // terracotta
    '#7C3AED', // soft indigo-violet
    '#BE123C', // muted rose
    '#047857', // forest emerald
    '#B45309', // warm ochre
    '#475569', // slate
    '#0E7490', // cyan slate
    '#6D28D9'  // deep iris
  ];

  const ICONS = {
    wheel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.2"/><path d="M12 3v6.8"/><path d="M3.9 10h5.9"/><path d="M14.2 10h5.9"/><path d="M10.4 13.7 7 19.6"/><path d="M13.6 13.7 17 19.6"/></svg>',
    car: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 17h14v-5l-2-5H7l-2 5z"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/><path d="M5 12h14"/></svg>',
    calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
    scale: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18"/><path d="M5 7h14"/><path d="m5 7-3 7h6z"/><path d="m19 7-3 7h6z"/><path d="M8 21h8"/></svg>',
    users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
    chevronLeft: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
    chevronRight: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
    sparkles: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z"/><path d="M19 3v4M21 5h-4"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="m16 6-4-4-4 4"/><path d="M12 2v13"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/></svg>',
    upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
    warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4M12 17h.01"/></svg>',
    arrowRight: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>',
    arrowLeft: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>',
    route: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h18M3 6h18M3 18h18"/></svg>',
    reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
    seat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M7 18v-6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v6"/><path d="M5 10V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4"/><path d="M4 18h16"/></svg>',
    noCar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m4.9 4.9 14.2 14.2"/></svg>'
  };

  function icon(name, cls) {
    const svg = ICONS[name] || '';
    if (!cls) return svg;
    return svg.replace('<svg ', '<svg class="' + cls + '" ');
  }

  // ===== Local-timezone safe date helpers =====
  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function toISODate(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }

  function fromISODate(iso) {
    const parts = String(iso).split('-').map(Number);
    return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1, 12, 0, 0, 0);
  }

  function todayISO() {
    return toISODate(new Date());
  }

  function addDays(iso, days) {
    const d = fromISODate(iso);
    d.setDate(d.getDate() + days);
    return toISODate(d);
  }

  function diffDays(isoA, isoB) {
    const a = fromISODate(isoA).getTime();
    const b = fromISODate(isoB).getTime();
    return Math.round((a - b) / 86400000);
  }

  function getMondayOfWeek(iso) {
    const d = fromISODate(iso);
    const day = d.getDay(); // 0 = Sun, 1 = Mon
    const offset = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + offset);
    return toISODate(d);
  }

  function getWeekDates(iso, includeWeekend) {
    const monday = getMondayOfWeek(iso);
    const count = includeWeekend ? 7 : 5;
    const list = [];
    for (let i = 0; i < count; i++) {
      list.push(addDays(monday, i));
    }
    return list;
  }

  function getWeekdayId(iso) {
    return fromISODate(iso).getDay(); // 0..6
  }

  function formatDateLong(iso) {
    const d = fromISODate(iso);
    const wd = WEEKDAYS.find(w => w.id === d.getDay());
    return (wd ? wd.full : '') + ' ' + d.getDate() + ' ' + MONTHS_FR[d.getMonth()] + ' ' + d.getFullYear();
  }

  function formatDateShort(iso) {
    const d = fromISODate(iso);
    const wd = WEEKDAYS.find(w => w.id === d.getDay());
    return (wd ? wd.short : '') + ' ' + d.getDate() + ' ' + MONTHS_SHORT_FR[d.getMonth()];
  }

  function formatDayMonth(iso) {
    const d = fromISODate(iso);
    return d.getDate() + ' ' + MONTHS_SHORT_FR[d.getMonth()];
  }

  function formatMonthYear(year, monthIndex) {
    const name = MONTHS_FR[monthIndex];
    return name.charAt(0).toUpperCase() + name.slice(1) + ' ' + year;
  }

  function relativeDayLabel(iso) {
    const diff = diffDays(iso, todayISO());
    if (diff === 0) return "Aujourd'hui";
    if (diff === 1) return 'Demain';
    if (diff === -1) return 'Hier';
    return '';
  }

  function getInitials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function uid(prefix) {
    return (prefix || 'id') + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  }

  function createEmptyDay(iso, state) {
    const wd = getWeekdayId(iso);
    const defaultPresent = (state && state.members ? state.members : [])
      .filter(m => !m.archived && (m.defaultDays || [1, 2, 3, 4, 5]).includes(wd))
      .map(m => m.id);
    const sameDriver = state && state.settings ? state.settings.sameDriverDefault : true;
    return {
      date: iso,
      sameDriverAR: sameDriver,
      notes: '',
      aller: createEmptyTrip('planned', defaultPresent),
      retour: createEmptyTrip('planned', defaultPresent)
    };
  }

  function createEmptyTrip(status, participantIds) {
    return {
      status: status || 'planned', // 'planned' | 'completed' | 'cancelled'
      cars: [], // [{ id, driverId, passengerIds: [] }]
      unassignedIds: Array.isArray(participantIds) ? [...participantIds] : [],
      noCarIds: [] // members present this trip who cannot drive today
    };
  }

  function createEmptyState() {
    return {
      version: 1,
      groupName: 'Mon groupe de covoiturage',
      routeLabel: 'Domicile ↔ Travail',
      settings: {
        allerTime: '08:00',
        retourTime: '17:30',
        fairnessMode: 'reciprocity', // 'reciprocity' | 'simple'
        avoidConsecutiveDays: true,
        sameDriverDefault: true,
        includePlannedInPreview: false,
        includeWeekend: false,
        theme: 'light'
      },
      members: [],
      days: {} // keyed by 'YYYY-MM-DD'
    };
  }

  function createDemoState() {
    const today = todayISO();
    const members = [
      {
        id: 'm_camille',
        name: 'Camille Laurent',
        shortName: 'Camille',
        color: AVATAR_COLORS[0],
        canDrive: true,
        seats: 5,
        defaultDays: [1, 2, 3, 4, 5],
        note: 'Départ quartier Croix-Rousse',
        archived: false
      },
      {
        id: 'm_lucas',
        name: 'Lucas Bernard',
        shortName: 'Lucas',
        color: AVATAR_COLORS[1],
        canDrive: true,
        seats: 5,
        defaultDays: [1, 2, 3, 4, 5],
        note: '5 places, coffre spacieux',
        archived: false
      },
      {
        id: 'm_ines',
        name: 'Inès Moreau',
        shortName: 'Inès',
        color: AVATAR_COLORS[2],
        canDrive: true,
        seats: 5,
        defaultDays: [1, 2, 4, 5],
        note: 'Télétravail le mercredi',
        archived: false
      },
      {
        id: 'm_thomas',
        name: 'Thomas Girard',
        shortName: 'Thomas',
        color: AVATAR_COLORS[3],
        canDrive: true,
        seats: 4,
        defaultDays: [1, 2, 3, 4],
        note: 'Absent le vendredi matin/soir',
        archived: false
      },
      {
        id: 'm_nadia',
        name: 'Nadia Benali',
        shortName: 'Nadia',
        color: AVATAR_COLORS[4],
        canDrive: false,
        seats: 4,
        defaultDays: [1, 2, 3, 4, 5],
        note: 'Voiture indisponible ce mois-ci',
        archived: false
      }
    ];

    const state = {
      version: 1,
      groupName: 'Équipe Confluence',
      routeLabel: 'Quartier Nord ↔ Campus Tech',
      settings: {
        allerTime: '08:05',
        retourTime: '17:30',
        fairnessMode: 'reciprocity',
        avoidConsecutiveDays: true,
        sameDriverDefault: true,
        includePlannedInPreview: false,
        includeWeekend: false,
        theme: 'light'
      },
      members: members,
      days: {}
    };

    // Collect last 10 workdays strictly before today
    const pastWorkdays = [];
    let cursor = addDays(today, -1);
    while (pastWorkdays.length < 10) {
      const wd = getWeekdayId(cursor);
      if (wd >= 1 && wd <= 5) {
        pastWorkdays.unshift(cursor);
      }
      cursor = addDays(cursor, -1);
    }

    // Balanced-yet-realistic history (picking 5-seat cars on 5-person days)
    const pastDrivers = [
      { aller: 'm_camille', retour: 'm_camille' },
      { aller: 'm_lucas', retour: 'm_lucas' },
      { aller: 'm_ines', retour: 'm_ines' },
      { aller: 'm_thomas', retour: 'm_thomas' },
      { aller: 'm_camille', retour: 'm_camille' },
      { aller: 'm_lucas', retour: 'm_lucas' },
      { aller: 'm_camille', retour: 'm_lucas' },
      { aller: 'm_thomas', retour: 'm_thomas' },
      { aller: 'm_camille', retour: 'm_camille' },
      { aller: 'm_ines', retour: 'm_lucas' }
    ];

    pastWorkdays.forEach((iso, idx) => {
      const wd = getWeekdayId(iso);
      const present = members
        .filter(m => m.defaultDays.includes(wd))
        .map(m => m.id);

      const pick = pastDrivers[idx];
      const canUse = (id) => {
        const m = members.find(x => x.id === id);
        return m && m.canDrive && present.includes(id) && m.seats >= present.length;
      };
      const counts = {};
      Object.values(state.days).forEach(d => {
        ['aller', 'retour'].forEach(leg => {
          (d[leg].cars || []).forEach(c => {
            counts[c.driverId] = (counts[c.driverId] || 0) + 1;
          });
        });
      });
      const fallbackDriver = () => {
        const big = members
          .filter(m => m.canDrive && present.includes(m.id) && m.seats >= present.length)
          .sort((a, b) => (counts[a.id] || 0) - (counts[b.id] || 0));
        if (big.length) return big[0].id;
        return present.find(id => id !== 'm_nadia');
      };
      const allerDriver = canUse(pick.aller) ? pick.aller : fallbackDriver();
      counts[allerDriver] = (counts[allerDriver] || 0) + 1;
      const retourDriver = canUse(pick.retour) ? pick.retour : fallbackDriver();

      const makeTrip = (drvId) => ({
        status: 'completed',
        cars: [
          {
            id: uid('car'),
            driverId: drvId,
            passengerIds: present.filter(id => id !== drvId)
          }
        ],
        unassignedIds: [],
        noCarIds: []
      });

      state.days[iso] = {
        date: iso,
        sameDriverAR: allerDriver === retourDriver,
        notes: idx === pastWorkdays.length - 1 ? 'Départ fluide, rendez-vous à l’arrêt habituel.' : '',
        aller: makeTrip(allerDriver),
        retour: makeTrip(retourDriver)
      };
    });

    // Populate current week (today + upcoming workdays of this week) as planned
    const thisWeek = getWeekDates(today, false);
    const plannedPattern = ['m_ines', 'm_thomas', 'm_lucas', 'm_ines', 'm_camille'];
    thisWeek.forEach((iso, i) => {
      if (iso < today) return; // keep past completed days untouched
      const wd = getWeekdayId(iso);
      const present = members
        .filter(m => m.defaultDays.includes(wd))
        .map(m => m.id);

      const pickSafeDriver = (preferredId) => {
        const m = members.find(x => x.id === preferredId);
        if (m && m.canDrive && present.includes(preferredId) && m.seats >= present.length) return preferredId;
        const big = members.find(x => x.canDrive && present.includes(x.id) && x.seats >= present.length);
        return big ? big.id : present.find(id => id !== 'm_nadia');
      };

      if (iso === today) {
        const drvId = pickSafeDriver('m_ines');
        const makeTodayTrip = () => ({
          status: 'planned',
          cars: [
            {
              id: uid('car'),
              driverId: drvId,
              passengerIds: present.filter(id => id !== drvId)
            }
          ],
          unassignedIds: [],
          noCarIds: []
        });
        state.days[iso] = {
          date: iso,
          sameDriverAR: true,
          notes: 'Rendez-vous 5 min avant devant la boulangerie.',
          aller: makeTodayTrip(),
          retour: makeTodayTrip()
        };
      } else if (i === thisWeek.indexOf(today) + 1) {
        // Next workday pre-planned too
        const drvId = pickSafeDriver(plannedPattern[i]);
        const makePlanned = () => ({
          status: 'planned',
          cars: [
            {
              id: uid('car'),
              driverId: drvId,
              passengerIds: present.filter(id => id !== drvId)
            }
          ],
          unassignedIds: [],
          noCarIds: []
        });
        state.days[iso] = {
          date: iso,
          sameDriverAR: true,
          notes: '',
          aller: makePlanned(),
          retour: makePlanned()
        };
      } else {
        // Leave remaining days of the week unassigned so auto-plan can shine
        state.days[iso] = {
          date: iso,
          sameDriverAR: true,
          notes: '',
          aller: createEmptyTrip('planned', present),
          retour: createEmptyTrip('planned', present)
        };
      }
    });

    return state;
  }

  Relais.WEEKDAYS = WEEKDAYS;
  Relais.MONTHS_FR = MONTHS_FR;
  Relais.AVATAR_COLORS = AVATAR_COLORS;
  Relais.icon = icon;
  Relais.toISODate = toISODate;
  Relais.fromISODate = fromISODate;
  Relais.todayISO = todayISO;
  Relais.addDays = addDays;
  Relais.diffDays = diffDays;
  Relais.getMondayOfWeek = getMondayOfWeek;
  Relais.getWeekDates = getWeekDates;
  Relais.getWeekdayId = getWeekdayId;
  Relais.formatDateLong = formatDateLong;
  Relais.formatDateShort = formatDateShort;
  Relais.formatDayMonth = formatDayMonth;
  Relais.formatMonthYear = formatMonthYear;
  Relais.relativeDayLabel = relativeDayLabel;
  Relais.getInitials = getInitials;
  Relais.escapeHtml = escapeHtml;
  Relais.uid = uid;
  Relais.createEmptyDay = createEmptyDay;
  Relais.createEmptyTrip = createEmptyTrip;
  Relais.createEmptyState = createEmptyState;
  Relais.createDemoState = createDemoState;
})(window);
