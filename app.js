// LMA 2
(function (global) {
  'use strict';

  const R = global.Relais;
  const F = R.fairness;
  const S = R.storage;
  const esc = R.escapeHtml;
  const icon = R.icon;

  // ========== Application State ==========
  let state = S.loadState();

  const ui = {
    view: 'today', // 'today' | 'planning' | 'balance' | 'group'
    selectedDate: R.todayISO(),
    planningMode: 'week', // 'week' | 'month'
    planningAnchor: R.todayISO(),
    balancePeriod: 'all', // 'all' | '30d' | 'month' | 'week'
    balanceIncludePlanned: Boolean(state.settings.includePlannedInPreview),
    historyMemberFilter: 'all',
    undoSnapshot: null
  };

  let modalOnConfirm = null;

  // ========== DOM Helpers ==========
  function $(sel, root) {
    return (root || document).querySelector(sel);
  }

  function $$(sel, root) {
    return Array.from((root || document).querySelectorAll(sel));
  }

  function save() {
    S.saveState(state);
  }

  function applyTheme() {
    const isDark = state.settings.theme === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    const lbl = $('#themeToggleLabel');
    const ico = $('#themeToggleIcon');
    const mob = $('#mobileThemeBtn');
    if (lbl) lbl.textContent = isDark ? 'Mode clair' : 'Mode sombre';
    if (ico) ico.innerHTML = icon(isDark ? 'sun' : 'moon');
    if (mob) mob.innerHTML = icon(isDark ? 'sun' : 'moon');
  }

  function toggleTheme() {
    state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
    save();
    applyTheme();
  }

  function showToast(message, opts) {
    const options = opts || {};
    const container = $('#toastContainer');
    const el = document.createElement('div');
    el.className = 'toast ' + (options.type || 'success');
    const ico = options.type === 'error' ? icon('warning') : icon('check');
    el.innerHTML = ico + '<span>' + esc(message) + '</span>';
    if (options.undoLabel && typeof options.onUndo === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast-undo';
      btn.textContent = options.undoLabel;
      btn.addEventListener('click', () => {
        options.onUndo();
        el.remove();
      });
      el.appendChild(btn);
    }
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      el.style.transition = 'all 0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, options.duration || 3200);
  }

  // ========== Day / Trip Accessors & Mutators ==========
  function ensureDay(iso) {
    if (!state.days[iso]) {
      state.days[iso] = R.createEmptyDay(iso, state);
    }
    return state.days[iso];
  }

  function getDayOrTemplate(iso) {
    return state.days[iso] || R.createEmptyDay(iso, state);
  }

  function cloneTrip(trip) {
    return {
      status: trip.status,
      cars: (trip.cars || []).map(c => ({
        id: R.uid('car'),
        driverId: c.driverId,
        passengerIds: [...(c.passengerIds || [])]
      })),
      unassignedIds: [...(trip.unassignedIds || [])],
      noCarIds: [...(trip.noCarIds || [])]
    };
  }

  function syncRetourIfLinked(day) {
    if (day.sameDriverAR) {
      day.retour = cloneTrip(day.aller);
    }
  }

  function removeMemberFromTrip(trip, memberId) {
    trip.cars.forEach(c => {
      c.passengerIds = c.passengerIds.filter(id => id !== memberId);
    });
    trip.unassignedIds = trip.unassignedIds.filter(id => id !== memberId);
    // If they were a driver of a car, dissolve that car and move its passengers to unassigned or other car
    const drvCarIdx = trip.cars.findIndex(c => c.driverId === memberId);
    if (drvCarIdx >= 0) {
      const removed = trip.cars.splice(drvCarIdx, 1)[0];
      removed.passengerIds.forEach(pid => addPassengerToBestCar(trip, pid));
    }
  }

  function addPassengerToBestCar(trip, memberId) {
    // Avoid duplicates
    if (F.getTripParticipants(trip).includes(memberId)) return;
    if (trip.cars.length === 0) {
      trip.unassignedIds.push(memberId);
      return;
    }
    // Prefer a car with free seats
    let bestCar = null;
    let bestFree = -Infinity;
    trip.cars.forEach(c => {
      const drv = F.getMemberById(state, c.driverId);
      const cap = Math.max(0, (drv ? drv.seats : 4) - 1);
      const free = cap - c.passengerIds.length;
      if (free > bestFree) {
        bestFree = free;
        bestCar = c;
      }
    });
    if (bestCar) {
      bestCar.passengerIds.push(memberId);
    } else {
      trip.unassignedIds.push(memberId);
    }
  }

  function setDriverForTrip(trip, newDriverId, targetCarId) {
    const member = F.getMemberById(state, newDriverId);
    if (!member) return;
    // Remove from any noCarIds since user explicitly chose them to drive
    trip.noCarIds = (trip.noCarIds || []).filter(id => id !== newDriverId);

    const existingCar = targetCarId
      ? trip.cars.find(c => c.id === targetCarId)
      : trip.cars[0];

    if (!existingCar) {
      // Gather all current participants as passengers
      const all = F.getTripParticipants(trip).filter(id => id !== newDriverId);
      trip.cars.push({
        id: R.uid('car'),
        driverId: newDriverId,
        passengerIds: all
      });
      trip.unassignedIds = [];
      return;
    }

    if (existingCar.driverId === newDriverId) return;

    // If new driver was driving another car, swap drivers between cars
    const otherCar = trip.cars.find(c => c.driverId === newDriverId);
    if (otherCar) {
      const prevDriver = existingCar.driverId;
      existingCar.driverId = newDriverId;
      otherCar.driverId = prevDriver;
      return;
    }

    // Remove newDriverId from passenger lists / unassigned
    trip.cars.forEach(c => {
      c.passengerIds = c.passengerIds.filter(id => id !== newDriverId);
    });
    trip.unassignedIds = trip.unassignedIds.filter(id => id !== newDriverId);

    // Demote old driver to passenger in this car
    const oldDriverId = existingCar.driverId;
    existingCar.driverId = newDriverId;
    if (oldDriverId && oldDriverId !== newDriverId) {
      existingCar.passengerIds.unshift(oldDriverId);
    }
    // Pull any unassigned into this car if it's the only car
    if (trip.cars.length === 1 && trip.unassignedIds.length > 0) {
      existingCar.passengerIds.push(...trip.unassignedIds);
      trip.unassignedIds = [];
    }
  }

  function addSecondCar(trip, driverId) {
    if (!driverId) return;
    trip.noCarIds = (trip.noCarIds || []).filter(id => id !== driverId);
    // Remove from existing passenger/unassigned
    trip.cars.forEach(c => {
      c.passengerIds = c.passengerIds.filter(id => id !== driverId);
    });
    trip.unassignedIds = trip.unassignedIds.filter(id => id !== driverId);

    const newCar = {
      id: R.uid('car'),
      driverId,
      passengerIds: []
    };
    trip.cars.push(newCar);

    // Move unassigned first, then rebalance overflowing seats from other cars
    while (trip.unassignedIds.length > 0) {
      newCar.passengerIds.push(trip.unassignedIds.shift());
    }
    const newDrv = F.getMemberById(state, driverId);
    const newCap = Math.max(0, (newDrv ? newDrv.seats : 4) - 1);
    trip.cars.forEach(c => {
      if (c.id === newCar.id) return;
      const drv = F.getMemberById(state, c.driverId);
      const cap = Math.max(0, (drv ? drv.seats : 4) - 1);
      while (c.passengerIds.length > cap && newCar.passengerIds.length < newCap) {
        newCar.passengerIds.push(c.passengerIds.pop());
      }
    });
  }

  function avatarHtml(member, size) {
    if (!member) return '<span class="avatar ' + (size || 'sm') + '" style="background:#94a3b8">?</span>';
    return '<span class="avatar ' + (size || 'sm') + '" style="background:' + esc(member.color) + '">' + esc(R.getInitials(member.name)) + '</span>';
  }

  function memberShort(member) {
    if (!member) return 'Inconnu';
    return member.shortName || member.name.split(/\s+/)[0];
  }

  // ========== Navigation & Shell Rendering ==========
  function renderStaticIcons() {
    $$('[data-icon]').forEach(el => {
      const name = el.getAttribute('data-icon');
      el.innerHTML = icon(name);
    });
    const closeBtn = $('#modalCloseBtn');
    if (closeBtn) closeBtn.innerHTML = icon('close');
  }

  function switchView(viewName) {
    ui.view = viewName;
    $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + viewName));
    $$('.nav-item').forEach(btn => {
      const active = btn.dataset.view === viewName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    $$('.mobile-nav-item').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
    renderAll();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function renderSidebar() {
    const activeMembers = F.getActiveMembers(state);
    const driverCount = activeMembers.filter(m => m.canDrive).length;
    const stats = F.computeStats(state, { includePlanned: false });

    const groupCard = $('#sidebarGroupCard');
    if (groupCard) {
      groupCard.innerHTML =
        '<div class="sgc-name">' + esc(state.groupName) + '</div>' +
        (state.routeLabel ? '<div class="sgc-route">' + esc(state.routeLabel) + '</div>' : '') +
        '<div class="sgc-meta">' +
          '<span>' + activeMembers.length + ' membre' + (activeMembers.length > 1 ? 's' : '') + '</span>' +
          '<span>·</span>' +
          '<span>' + driverCount + ' conducteur' + (driverCount > 1 ? 's' : '') + '</span>' +
        '</div>';
    }

    const mobileTitle = $('#mobileGroupTitle');
    if (mobileTitle) mobileTitle.textContent = state.groupName;

    const mini = $('#sidebarNextDriver');
    if (mini) {
      if (stats.nextDriver) {
        const m = stats.nextDriver.member;
        mini.classList.remove('hidden');
        mini.innerHTML =
          '<div class="ndm-label">Prochain tour au volant</div>' +
          '<div class="ndm-row">' +
            avatarHtml(m, 'sm') +
            '<div style="min-width:0">' +
              '<div class="ndm-name">' + esc(memberShort(m)) + '</div>' +
              '<div class="ndm-sub tabular">Solde ' + esc(F.formatBalance(stats.nextDriver.balance)) + ' pts</div>' +
            '</div>' +
          '</div>';
      } else {
        mini.classList.add('hidden');
      }
    }
  }

  function renderAll() {
    renderSidebar();
    if (ui.view === 'today') renderTodayView();
    else if (ui.view === 'planning') renderPlanningView();
    else if (ui.view === 'balance') renderBalanceView();
    else if (ui.view === 'group') renderGroupView();
  }

  // ========== VIEW 1: Journée ==========
  function renderTodayView() {
    const container = $('#view-today');
    const iso = ui.selectedDate;
    const day = getDayOrTemplate(iso);
    const rel = R.relativeDayLabel(iso);
    const stats = F.computeStats(state, { includePlanned: false });
    const weekDates = R.getWeekDates(iso, state.settings.includeWeekend);

    const activeMembers = F.getActiveMembers(state);
    if (activeMembers.length === 0) {
      container.innerHTML =
        '<div class="page-header"><div><h1 class="page-title">Journée</h1></div></div>' +
        '<div class="card empty-state">' +
          '<div class="empty-state-icon">' + icon('users') + '</div>' +
          '<h3 style="margin:0 0 6px">Votre groupe est encore vide</h3>' +
          '<p style="margin:0 0 16px">Ajoutez les covoitureurs dans l’onglet Groupe pour planifier votre premier trajet.</p>' +
          '<button class="btn btn-primary" id="emptyGoGroupBtn" type="button">' + icon('plus') + 'Ajouter des membres</button>' +
        '</div>';
      $('#emptyGoGroupBtn').addEventListener('click', () => switchView('group'));
      return;
    }

    const weekStripHtml = weekDates.map(dIso => {
      const d = getDayOrTemplate(dIso);
      const wdObj = R.WEEKDAYS.find(w => w.id === R.getWeekdayId(dIso));
      const dt = R.fromISODate(dIso);
      const isSelected = dIso === iso;
      const isToday = dIso === R.todayISO();
      const driversAller = F.getTripDrivers(d.aller);
      const driversRetour = F.getTripDrivers(d.retour);
      const firstDrv = driversAller[0] || driversRetour[0];
      const drvMember = firstDrv ? F.getMemberById(state, firstDrv) : null;
      const multi = new Set([...driversAller, ...driversRetour]).size > 1;
      const done = d.aller.status === 'completed' && d.retour.status === 'completed';

      return '<button type="button" class="day-pill ' + (isSelected ? 'selected' : '') + '" data-select-date="' + dIso + '">' +
        '<div class="day-pill-top">' +
          '<span class="day-pill-wd">' + (wdObj ? wdObj.short : '') + '</span>' +
          (isToday ? '<span class="today-dot" title="Aujourd’hui"></span>' : (done ? '<span style="color:var(--accent);display:grid">' + icon('check') + '</span>' : '')) +
        '</div>' +
        '<div class="day-pill-num tabular">' + dt.getDate() + '</div>' +
        '<div class="day-pill-drivers">' +
          (drvMember
            ? avatarHtml(drvMember, 'xs') + '<span class="pill-drv-name">' + esc(memberShort(drvMember)) + (multi ? '+' : '') + '</span>'
            : '<span class="unassigned-text">À définir</span>') +
        '</div>' +
      '</button>';
    }).join('');

    const dayAllCompleted =
      (day.aller.status === 'completed' || day.aller.status === 'cancelled') &&
      (day.retour.status === 'completed' || day.retour.status === 'cancelled') &&
      (day.aller.status === 'completed' || day.retour.status === 'completed');

    const titleText = R.formatDateLong(iso);
    const subtitleParts = [];
    if (rel) subtitleParts.push(rel);
    if (state.routeLabel) subtitleParts.push(state.routeLabel);

    const tripsHtml = day.sameDriverAR
      ? renderTripCard(iso, day, 'aller', 'Aller & Retour', state.settings.allerTime + ' · ' + state.settings.retourTime, stats, true)
      : renderTripCard(iso, day, 'aller', 'Aller', state.settings.allerTime, stats, false) +
        renderTripCard(iso, day, 'retour', 'Retour', state.settings.retourTime, stats, false);

    container.innerHTML =
      '<div class="page-header">' +
        '<div>' +
          '<h1 class="page-title">' + esc(titleText) + '</h1>' +
          '<p class="page-subtitle">' + esc(subtitleParts.join(' · ') || 'Organisation des trajets de la journée') + '</p>' +
        '</div>' +
        '<div class="header-actions">' +
          '<button type="button" class="btn btn-sm" id="shareDayBtn">' + icon('share') + 'Partager</button>' +
          '<button type="button" class="btn btn-sm ' + (dayAllCompleted ? '' : 'btn-primary') + '" id="toggleDayDoneBtn">' +
            icon(dayAllCompleted ? 'reset' : 'check') +
            (dayAllCompleted ? 'Revenir en prévu' : 'Marquer effectuée') +
          '</button>' +
        '</div>' +
      '</div>' +

      '<div class="date-nav-bar">' +
        '<div class="date-controls">' +
          '<button type="button" class="icon-btn bordered" id="prevDayBtn" aria-label="Jour précédent">' + icon('chevronLeft') + '</button>' +
          '<button type="button" class="btn btn-sm" id="goTodayBtn">Aujourd’hui</button>' +
          '<button type="button" class="icon-btn bordered" id="nextDayBtn" aria-label="Jour suivant">' + icon('chevronRight') + '</button>' +
          '<input type="date" class="date-input tabular" id="datePickerInput" value="' + iso + '" aria-label="Choisir une date" />' +
        '</div>' +
        '<label class="toggle-inline">' +
          '<input type="checkbox" id="sameDriverToggle" ' + (day.sameDriverAR ? 'checked' : '') + ' />' +
          '<span>Même conducteur aller-retour</span>' +
        '</label>' +
      '</div>' +

      '<div class="week-strip ' + (state.settings.includeWeekend ? 'seven' : '') + '">' + weekStripHtml + '</div>' +

      '<div class="trips-grid ' + (day.sameDriverAR ? 'single' : '') + '">' + tripsHtml + '</div>' +

      '<div class="card card-compact day-notes-box">' +
        '<div class="sub-label" style="margin-bottom:6px">Note pour la journée (lieu de RDV, horaire exceptionnel…)</div>' +
        '<textarea class="day-notes-input" id="dayNotesInput" rows="2" placeholder="Ex : Départ 10 min plus tôt devant la boulangerie.">' + esc(day.notes || '') + '</textarea>' +
      '</div>';

    bindTodayEvents(iso);
  }

  function renderTripCard(iso, day, leg, title, timeLabel, stats, isUnified) {
    const trip = day[leg];
    const activeMembers = F.getActiveMembers(state);
    const participants = F.getTripParticipants(trip);
    const absentMembers = activeMembers.filter(m => !participants.includes(m.id));
    const noCarSet = new Set(trip.noCarIds || []);
    const assigned = F.isTripAssigned(trip);
    const overflow = F.getTripOverflowCount(state, trip);
    const canAddCar = activeMembers.some(m =>
      m.canDrive &&
      participants.includes(m.id) &&
      !noCarSet.has(m.id) &&
      !trip.cars.some(c => c.driverId === m.id)
    );

    const statusBadge = trip.status === 'completed'
      ? '<span class="badge badge-good">' + icon('check') + 'Effectué</span>'
      : trip.status === 'cancelled'
        ? '<span class="badge badge-neutral">Annulé</span>'
        : '<span class="badge badge-blue">Prévu</span>';

    let bodyHtml = '';

    if (trip.status === 'cancelled') {
      bodyHtml =
        '<div class="empty-driver-box">' +
          '<div class="empty-driver-title">Trajet annulé</div>' +
          '<div class="empty-driver-sub">Ce trajet ne compte pas dans l’équilibre du groupe.</div>' +
          '<button type="button" class="btn btn-sm" data-trip-action="restore" data-leg="' + leg + '">' + icon('reset') + 'Rétablir le trajet</button>' +
        '</div>';
    } else if (!assigned) {
      const suggestion = F.pickCarsForParticipants(state, participants, trip.noCarIds, stats, iso);
      const presentChips = participants.map(pid => {
        const m = F.getMemberById(state, pid);
        if (!m) return '';
        const noCar = noCarSet.has(pid) || !m.canDrive;
        const st = stats.statsMap[pid];
        const bal = st ? F.formatBalance(st.balance) : '0';
        const balCls = st && st.balance > 0 ? 'pos' : (st && st.balance < 0 ? 'neg' : '');
        return '<button type="button" class="member-chip ' + (noCar ? 'no-car' : '') + '" data-member-role="' + pid + '" data-leg="' + leg + '">' +
          avatarHtml(m, 'xs') +
          '<span>' + esc(memberShort(m)) + '</span>' +
          (m.canDrive ? '<span class="chip-bal tabular ' + balCls + '">' + bal + '</span>' : '<span class="chip-action-dot">Passager</span>') +
        '</button>';
      }).join('');

      bodyHtml =
        '<div class="empty-driver-box">' +
          '<div class="empty-driver-title">Qui conduit ?</div>' +
          '<div class="empty-driver-sub">' + esc(suggestion.reason) + '</div>' +
          '<div class="actions-row" style="justify-content:center">' +
            '<button type="button" class="btn btn-primary btn-sm" data-trip-action="suggest" data-leg="' + leg + '">' + icon('sparkles') + 'Suggérer équitablement</button>' +
            '<button type="button" class="btn btn-sm" data-trip-action="pick-driver" data-leg="' + leg + '">' + icon('wheel') + 'Choisir un conducteur</button>' +
          '</div>' +
        '</div>' +
        (participants.length > 0
          ? '<div><div class="sub-label"><span>Présents (' + participants.length + ')</span><span style="font-weight:500;text-transform:none">Cliquez pour modifier le rôle</span></div><div class="member-chips">' + presentChips + '</div></div>'
          : '');
    } else {
      // Cars list
      const carsHtml = trip.cars.map((car, idx) => {
        const drv = F.getMemberById(state, car.driverId);
        const drvStat = drv ? stats.statsMap[drv.id] : null;
        const maxSeats = drv ? drv.seats : 4;
        const usedSeats = 1 + car.passengerIds.length;
        const isFull = usedSeats === maxSeats;
        const isOver = usedSeats > maxSeats;
        const seatCls = isOver ? 'over' : (isFull ? 'full' : '');

        const passChips = car.passengerIds.map(pid => {
          const pm = F.getMemberById(state, pid);
          if (!pm) return '';
          const pst = stats.statsMap[pid];
          const noCar = noCarSet.has(pid);
          const balCls = pst && pst.balance > 0 ? 'pos' : (pst && pst.balance < 0 ? 'neg' : '');
          return '<button type="button" class="member-chip ' + (noCar ? 'no-car' : '') + '" data-member-role="' + pid + '" data-leg="' + leg + '" data-car="' + car.id + '" title="Cliquer pour changer le rôle de ' + esc(pm.name) + '">' +
            avatarHtml(pm, 'xs') +
            '<span>' + esc(memberShort(pm)) + '</span>' +
            (noCar ? '<span class="chip-action-dot">Sans voiture</span>' : (pm.canDrive ? '<span class="chip-bal tabular ' + balCls + '">' + (pst ? F.formatBalance(pst.balance) : '0') + '</span>' : '<span class="chip-action-dot">Passager</span>')) +
          '</button>';
        }).join('');

        return '<div class="car-box ' + (isOver ? 'overflow' : '') + '">' +
          '<div class="car-driver-row">' +
            '<div class="car-driver-info">' +
              avatarHtml(drv, 'md') +
              '<div style="min-width:0">' +
                '<div class="driver-tag">' + icon('wheel') + (trip.cars.length > 1 ? 'Voiture ' + (idx + 1) + ' · ' : '') + 'Conducteur' + (drvStat ? ' · <span class="tabular">' + esc(F.formatBalance(drvStat.balance)) + ' pts</span>' : '') + '</div>' +
                '<div class="driver-name">' + esc(drv ? drv.name : 'Inconnu') + '</div>' +
              '</div>' +
            '</div>' +
            '<div class="car-driver-right">' +
              '<span class="seats-pill tabular ' + seatCls + '" title="Places occupées (conducteur inclus)">' + icon('seat') + usedSeats + '/' + maxSeats + '</span>' +
              '<button type="button" class="btn btn-xs" data-trip-action="pick-driver" data-leg="' + leg + '" data-car="' + car.id + '" title="Changer de conducteur">' + icon('swap') + 'Changer</button>' +
            '</div>' +
          '</div>' +
          '<div class="car-passengers">' +
            '<div class="sub-label"><span>Passagers (' + car.passengerIds.length + ')</span><span style="font-weight:500;text-transform:none">Cliquez un nom pour modifier</span></div>' +
            (car.passengerIds.length > 0
              ? '<div class="member-chips">' + passChips + '</div>'
              : '<span style="font-size:12.5px;color:var(--text-muted)">Aucun passager assigné pour cette voiture.</span>') +
          '</div>' +
        '</div>';
      }).join('');

      bodyHtml += carsHtml;

      if (overflow > 0) {
        bodyHtml +=
          '<div class="warning-callout">' +
            icon('warning') +
            '<div><strong>Capacité dépassée</strong> : ' + overflow + ' passager' + (overflow > 1 ? 's' : '') + ' en trop pour les places disponibles. ' +
            (canAddCar ? 'Ajoutez une 2e voiture ou changez de conducteur.' : 'Marquez un absent ou modifiez le nombre de places dans Groupe.') +
            '</div>' +
          '</div>';
      }

      if (trip.unassignedIds.length > 0) {
        const unChips = trip.unassignedIds.map(pid => {
          const pm = F.getMemberById(state, pid);
          if (!pm) return '';
          return '<button type="button" class="member-chip" data-member-role="' + pid + '" data-leg="' + leg + '">' +
            avatarHtml(pm, 'xs') + '<span>' + esc(memberShort(pm)) + '</span></button>';
        }).join('');
        bodyHtml += '<div><div class="sub-label">À placer dans une voiture</div><div class="member-chips">' + unChips + '</div></div>';
      }
    }

    // Absent members tray (always available if not cancelled)
    if (trip.status !== 'cancelled' && absentMembers.length > 0) {
      const absChips = absentMembers.map(m =>
        '<button type="button" class="member-chip absent" data-trip-action="add-present" data-leg="' + leg + '" data-member="' + m.id + '" title="Ajouter ' + esc(m.name) + ' comme présent">' +
          avatarHtml(m, 'xs') + '<span>' + esc(memberShort(m)) + '</span><span style="color:var(--accent);font-weight:700">+</span>' +
        '</button>'
      ).join('');
      bodyHtml += '<div><div class="sub-label">Absents ce trajet (cliquer pour ajouter)</div><div class="member-chips">' + absChips + '</div></div>';
    }

    // Footer
    const footLeft = trip.status === 'cancelled'
      ? ''
      : '<div class="actions-row">' +
          '<button type="button" class="btn btn-xs btn-amber" data-trip-action="suggest" data-leg="' + leg + '">' + icon('sparkles') + (assigned ? 'Rééquilibrer' : 'Suggérer') + '</button>' +
          (assigned && canAddCar ? '<button type="button" class="btn btn-xs" data-trip-action="add-car" data-leg="' + leg + '">' + icon('plus') + '2e voiture</button>' : '') +
        '</div>';

    const footRight = trip.status === 'cancelled'
      ? ''
      : '<div class="actions-row">' +
          '<button type="button" class="btn btn-xs" data-trip-action="toggle-status" data-leg="' + leg + '">' +
            icon(trip.status === 'completed' ? 'reset' : 'check') +
            (trip.status === 'completed' ? 'Marquer prévu' : 'Effectué') +
          '</button>' +
          '<button type="button" class="btn btn-xs" data-trip-action="cancel" data-leg="' + leg + '" title="Annuler ce trajet">Annuler</button>' +
        '</div>';

    const legIcon = isUnified ? 'route' : (leg === 'aller' ? 'arrowRight' : 'arrowLeft');

    return '<article class="trip-card ' + (trip.status === 'completed' ? 'is-completed' : '') + (trip.status === 'cancelled' ? ' is-cancelled' : '') + '">' +
      '<div class="trip-card-head">' +
        '<div class="trip-leg-title">' +
          '<div class="leg-icon">' + icon(legIcon) + '</div>' +
          '<div>' +
            '<div class="leg-name">' + esc(title) + '</div>' +
            '<div class="leg-time tabular">' + icon('clock') + esc(timeLabel) + '</div>' +
          '</div>' +
        '</div>' +
        statusBadge +
      '</div>' +
      '<div class="trip-card-body">' + bodyHtml + '</div>' +
      (trip.status !== 'cancelled' ? '<div class="trip-card-foot">' + footLeft + footRight + '</div>' : '') +
    '</article>';
  }

  function bindTodayEvents(iso) {
    $('#prevDayBtn').addEventListener('click', () => {
      ui.selectedDate = R.addDays(iso, -1);
      renderAll();
    });
    $('#nextDayBtn').addEventListener('click', () => {
      ui.selectedDate = R.addDays(iso, 1);
      renderAll();
    });
    $('#goTodayBtn').addEventListener('click', () => {
      ui.selectedDate = R.todayISO();
      renderAll();
    });
    $('#datePickerInput').addEventListener('change', (e) => {
      if (e.target.value) {
        ui.selectedDate = e.target.value;
        renderAll();
      }
    });

    $$('[data-select-date]').forEach(btn => {
      btn.addEventListener('click', () => {
        ui.selectedDate = btn.dataset.selectDate;
        renderAll();
      });
    });

    $('#sameDriverToggle').addEventListener('change', (e) => {
      const day = ensureDay(iso);
      day.sameDriverAR = e.target.checked;
      if (day.sameDriverAR) {
        day.retour = cloneTrip(day.aller);
        showToast('Aller et retour synchronisés');
      }
      save();
      renderAll();
    });

    $('#toggleDayDoneBtn').addEventListener('click', () => {
      const day = ensureDay(iso);
      const bothDone =
        (day.aller.status === 'completed' || day.aller.status === 'cancelled') &&
        (day.retour.status === 'completed' || day.retour.status === 'cancelled') &&
        (day.aller.status === 'completed' || day.retour.status === 'completed');

      if (!bothDone && !F.isTripAssigned(day.aller) && !F.isTripAssigned(day.retour)) {
        showToast('Assignez d’abord un conducteur avant de valider la journée.', { type: 'error' });
        return;
      }

      const nextStatus = bothDone ? 'planned' : 'completed';
      if (day.aller.status !== 'cancelled' && F.isTripAssigned(day.aller)) day.aller.status = nextStatus;
      if (day.retour.status !== 'cancelled' && F.isTripAssigned(day.retour)) day.retour.status = nextStatus;
      save();
      renderAll();
      showToast(nextStatus === 'completed' ? 'Journée comptabilisée dans l’équilibre' : 'Journée repassée en prévu');
    });

    $('#shareDayBtn').addEventListener('click', () => {
      openShareModal('Partager cette journée', F.formatDayShareText(state, iso));
    });

    let noteTimer = null;
    $('#dayNotesInput').addEventListener('input', (e) => {
      clearTimeout(noteTimer);
      const val = e.target.value;
      noteTimer = setTimeout(() => {
        const day = ensureDay(iso);
        day.notes = val;
        save();
      }, 280);
    });

    // Trip actions
    $$('[data-trip-action]').forEach(btn => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.tripAction;
        const leg = btn.dataset.leg;
        const carId = btn.dataset.car;
        const memberId = btn.dataset.member;
        handleTripAction(iso, leg, action, carId, memberId);
      });
    });

    // Member chip click -> role menu modal
    $$('[data-member-role]').forEach(btn => {
      btn.addEventListener('click', () => {
        const pid = btn.dataset.memberRole;
        const leg = btn.dataset.leg;
        const carId = btn.dataset.car || null;
        openMemberRoleModal(iso, leg, pid, carId);
      });
    });
  }

  function handleTripAction(iso, leg, action, carId, memberId) {
    const day = ensureDay(iso);
    const trip = day[leg];

    if (action === 'suggest') {
      const participants = F.getTripParticipants(trip);
      // Exclude current trip's planned contribution when computing stats so suggestion is accurate
      const tempDay = Object.assign({}, day, {
        [leg]: R.createEmptyTrip('planned', participants)
      });
      if (day.sameDriverAR) {
        tempDay.retour = R.createEmptyTrip('planned', participants);
      }
      const tempState = Object.assign({}, state, {
        days: Object.assign({}, state.days, { [iso]: tempDay })
      });
      const stats = F.computeStats(tempState, { includePlanned: false });
      const res = F.pickCarsForParticipants(tempState, participants, trip.noCarIds, stats, iso);
      trip.cars = res.cars;
      trip.unassignedIds = res.unassignedIds;
      syncRetourIfLinked(day);
      save();
      renderAll();
      showToast(res.reason, { duration: 4200 });
      return;
    }

    if (action === 'pick-driver') {
      openPickDriverModal(iso, leg, carId || null, false);
      return;
    }

    if (action === 'add-car') {
      openPickDriverModal(iso, leg, null, true);
      return;
    }

    if (action === 'add-present' && memberId) {
      addPassengerToBestCar(trip, memberId);
      syncRetourIfLinked(day);
      save();
      renderAll();
      const m = F.getMemberById(state, memberId);
      showToast(memberShort(m) + ' ajouté(e) au trajet');
      return;
    }

    if (action === 'toggle-status') {
      if (!F.isTripAssigned(trip)) {
        showToast('Assignez d’abord un conducteur.', { type: 'error' });
        return;
      }
      trip.status = trip.status === 'completed' ? 'planned' : 'completed';
      syncRetourIfLinked(day);
      save();
      renderAll();
      showToast(trip.status === 'completed' ? 'Trajet comptabilisé' : 'Trajet repassé en prévu');
      return;
    }

    if (action === 'cancel') {
      trip.status = 'cancelled';
      syncRetourIfLinked(day);
      save();
      renderAll();
      showToast('Trajet annulé');
      return;
    }

    if (action === 'restore') {
      trip.status = 'planned';
      syncRetourIfLinked(day);
      save();
      renderAll();
      showToast('Trajet rétabli');
    }
  }

  function openPickDriverModal(iso, leg, targetCarId, isAddingCar) {
    const day = getDayOrTemplate(iso);
    const trip = day[leg];
    const stats = F.computeStats(state, { includePlanned: false });
    const noCarSet = new Set(trip.noCarIds || []);
    const currentDrivers = new Set(F.getTripDrivers(trip));

    const candidates = F.getActiveMembers(state)
      .filter(m => m.canDrive)
      .filter(m => !isAddingCar || !currentDrivers.has(m.id))
      .sort((a, b) => {
        const na = noCarSet.has(a.id) ? 1 : 0;
        const nb = noCarSet.has(b.id) ? 1 : 0;
        if (na !== nb) return na - nb;
        const ba = stats.statsMap[a.id] ? stats.statsMap[a.id].balance : 0;
        const bb = stats.statsMap[b.id] ? stats.statsMap[b.id].balance : 0;
        return ba - bb;
      });

    if (candidates.length === 0) {
      showToast('Aucun conducteur disponible à sélectionner.', { type: 'error' });
      return;
    }

    const rows = candidates.map((m, idx) => {
      const st = stats.statsMap[m.id];
      const bal = st ? F.formatBalance(st.balance) : '0';
      const noCar = noCarSet.has(m.id);
      const isRecommended = idx === 0 && !noCar;
      const isCurrent = targetCarId && trip.cars.some(c => c.id === targetCarId && c.driverId === m.id);
      return '<button type="button" class="queue-item ' + (isRecommended ? 'first' : '') + '" data-choose-driver="' + m.id + '" style="width:100%;text-align:left;cursor:pointer">' +
        '<div class="queue-left">' +
          avatarHtml(m, 'md') +
          '<div>' +
            '<div style="font-weight:650;display:flex;align-items:center;gap:6px">' +
              esc(m.name) +
              (isRecommended ? '<span class="badge badge-due">Recommandé</span>' : '') +
              (isCurrent ? '<span class="badge badge-good">Actuel</span>' : '') +
              (noCar ? '<span class="badge badge-neutral">Sans voiture</span>' : '') +
            '</div>' +
            '<div style="font-size:12px;color:var(--text-secondary)">' + m.seats + ' places · ' + (st ? st.drivenCount : 0) + ' conduit' + ((st && st.drivenCount > 1) ? 's' : '') + '</div>' +
          '</div>' +
        '</div>' +
        '<span class="tabular" style="font-weight:700;color:' + (st && st.balance > 0 ? 'var(--accent)' : (st && st.balance < 0 ? 'var(--amber)' : 'var(--text-muted)')) + '">' + bal + ' pts</span>' +
      '</button>';
    }).join('');

    openModal({
      title: isAddingCar ? 'Ajouter une voiture' : 'Choisir le conducteur',
      bodyHtml: '<div class="queue-list">' + rows + '</div>'
    });

    $$('[data-choose-driver]', $('#modalBody')).forEach(btn => {
      btn.addEventListener('click', () => {
        const drvId = btn.dataset.chooseDriver;
        const d = ensureDay(iso);
        if (isAddingCar) {
          addSecondCar(d[leg], drvId);
        } else {
          setDriverForTrip(d[leg], drvId, targetCarId);
        }
        syncRetourIfLinked(d);
        save();
        closeModal();
        renderAll();
        const m = F.getMemberById(state, drvId);
        showToast(memberShort(m) + (isAddingCar ? ' ajouté(e) avec une voiture' : ' est maintenant conducteur'));
      });
    });
  }

  function openMemberRoleModal(iso, leg, memberId, currentCarId) {
    const member = F.getMemberById(state, memberId);
    if (!member) return;
    const day = getDayOrTemplate(iso);
    const trip = day[leg];
    const noCar = (trip.noCarIds || []).includes(memberId);
    const otherCars = trip.cars.filter(c => c.id !== currentCarId);

    const actions = [];
    if (member.canDrive) {
      actions.push(
        '<button type="button" class="btn btn-primary" data-role-action="make-driver">' +
          icon('wheel') + 'Nommer conducteur' + (trip.cars.length > 0 ? ' (voiture principale)' : '') +
        '</button>'
      );
      if (trip.cars.length > 0) {
        actions.push(
          '<button type="button" class="btn btn-soft" data-role-action="add-car">' +
            icon('plus') + 'Conduire une voiture supplémentaire' +
          '</button>'
        );
      }
      actions.push(
        '<button type="button" class="btn" data-role-action="toggle-nocar">' +
          icon('noCar') + (noCar ? 'A sa voiture finalement' : 'Sans voiture sur ce trajet') +
        '</button>'
      );
    }

    otherCars.forEach((c, i) => {
      const drv = F.getMemberById(state, c.driverId);
      actions.push(
        '<button type="button" class="btn" data-role-action="move-car" data-target-car="' + c.id + '">' +
          icon('car') + 'Déplacer dans la voiture de ' + esc(memberShort(drv)) +
        '</button>'
      );
    });

    actions.push(
      '<button type="button" class="btn btn-danger" data-role-action="remove-absent">' +
        icon('close') + 'Marquer absent(e) sur ce trajet' +
      '</button>'
    );

    openModal({
      title: member.name,
      bodyHtml:
        '<div style="display:flex;align-items:center;gap:12px;margin-bottom:16px">' +
          avatarHtml(member, 'lg') +
          '<div>' +
            '<div style="font-weight:650">' + (member.canDrive ? 'Conducteur possible · ' + member.seats + ' places' : 'Passager uniquement') + '</div>' +
            '<div style="font-size:12.5px;color:var(--text-secondary)">' + esc(member.note || 'Choisissez une action pour ce trajet.') + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="form-stack">' + actions.join('') + '</div>'
    });

    $$('[data-role-action]', $('#modalBody')).forEach(btn => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.roleAction;
        const d = ensureDay(iso);
        const t = d[leg];
        if (act === 'make-driver') {
          setDriverForTrip(t, memberId, t.cars[0] ? t.cars[0].id : null);
          showToast(memberShort(member) + ' passe au volant');
        } else if (act === 'add-car') {
          addSecondCar(t, memberId);
          showToast('Voiture de ' + memberShort(member) + ' ajoutée');
        } else if (act === 'toggle-nocar') {
          t.noCarIds = t.noCarIds || [];
          if (t.noCarIds.includes(memberId)) {
            t.noCarIds = t.noCarIds.filter(id => id !== memberId);
            showToast(memberShort(member) + ' peut de nouveau conduire ce trajet');
          } else {
            t.noCarIds.push(memberId);
            showToast(memberShort(member) + ' marqué(e) sans voiture ce trajet');
          }
        } else if (act === 'move-car') {
          const target = t.cars.find(c => c.id === btn.dataset.targetCar);
          if (target) {
            t.cars.forEach(c => { c.passengerIds = c.passengerIds.filter(id => id !== memberId); });
            t.unassignedIds = t.unassignedIds.filter(id => id !== memberId);
            target.passengerIds.push(memberId);
            showToast(memberShort(member) + ' déplacé(e)');
          }
        } else if (act === 'remove-absent') {
          removeMemberFromTrip(t, memberId);
          showToast(memberShort(member) + ' marqué(e) absent(e)');
        }
        syncRetourIfLinked(d);
        save();
        closeModal();
        renderAll();
      });
    });
  }

  // ========== VIEW 2: Planning ==========
  function renderPlanningView() {
    const container = $('#view-planning');
    const isWeek = ui.planningMode === 'week';
    const weekDates = R.getWeekDates(ui.planningAnchor, state.settings.includeWeekend);

    let title = '';
    if (isWeek) {
      title = 'Semaine du ' + R.formatDayMonth(weekDates[0]) + ' au ' + R.formatDayMonth(weekDates[weekDates.length - 1]);
    } else {
      const ad = R.fromISODate(ui.planningAnchor);
      title = R.formatMonthYear(ad.getFullYear(), ad.getMonth());
    }

    let bodyHtml = '';
    if (isWeek) {
      bodyHtml = '<div class="week-grid ' + (state.settings.includeWeekend ? 'seven' : '') + '">' +
        weekDates.map(iso => renderPlanDayCard(iso)).join('') +
        '</div>';
    } else {
      bodyHtml = renderMonthCalendar(ui.planningAnchor);
    }

    container.innerHTML =
      '<div class="page-header">' +
        '<div>' +
          '<h1 class="page-title">Planning</h1>' +
          '<p class="page-subtitle">' + esc(title) + '</p>' +
        '</div>' +
        '<div class="header-actions">' +
          '<div class="segmented" role="tablist">' +
            '<button type="button" class="' + (isWeek ? 'active' : '') + '" data-plan-mode="week">Semaine</button>' +
            '<button type="button" class="' + (!isWeek ? 'active' : '') + '" data-plan-mode="month">Mois</button>' +
          '</div>' +
          '<button type="button" class="btn btn-sm btn-primary" id="autoPlanBtn">' + icon('sparkles') + 'Auto-planifier</button>' +
          '<button type="button" class="btn btn-sm" id="shareWeekBtn">' + icon('share') + 'Partager</button>' +
          '<button type="button" class="btn btn-sm" id="printPlanBtn">Imprimer</button>' +
        '</div>' +
      '</div>' +

      '<div class="date-nav-bar">' +
        '<div class="date-controls">' +
          '<button type="button" class="icon-btn bordered" id="planPrevBtn" aria-label="Période précédente">' + icon('chevronLeft') + '</button>' +
          '<button type="button" class="btn btn-sm" id="planTodayBtn">' + (isWeek ? 'Cette semaine' : 'Ce mois') + '</button>' +
          '<button type="button" class="icon-btn bordered" id="planNextBtn" aria-label="Période suivante">' + icon('chevronRight') + '</button>' +
        '</div>' +
        '<div style="font-size:12.5px;color:var(--text-muted)">Cliquez sur un jour pour modifier conducteurs et passagers</div>' +
      '</div>' +

      bodyHtml;

    $$('[data-plan-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        ui.planningMode = btn.dataset.planMode;
        renderPlanningView();
      });
    });

    $('#planPrevBtn').addEventListener('click', () => {
      if (isWeek) {
        ui.planningAnchor = R.addDays(ui.planningAnchor, -7);
      } else {
        const d = R.fromISODate(ui.planningAnchor);
        d.setMonth(d.getMonth() - 1);
        d.setDate(1);
        ui.planningAnchor = R.toISODate(d);
      }
      renderPlanningView();
    });

    $('#planNextBtn').addEventListener('click', () => {
      if (isWeek) {
        ui.planningAnchor = R.addDays(ui.planningAnchor, 7);
      } else {
        const d = R.fromISODate(ui.planningAnchor);
        d.setMonth(d.getMonth() + 1);
        d.setDate(1);
        ui.planningAnchor = R.toISODate(d);
      }
      renderPlanningView();
    });

    $('#planTodayBtn').addEventListener('click', () => {
      ui.planningAnchor = R.todayISO();
      renderPlanningView();
    });

    $('#autoPlanBtn').addEventListener('click', () => openAutoPlanModal(weekDates));
    $('#shareWeekBtn').addEventListener('click', () => {
      openShareModal('Partager le planning de la semaine', F.formatWeekShareText(state, weekDates));
    });
    $('#printPlanBtn').addEventListener('click', () => window.print());

    $$('[data-open-day]').forEach(el => {
      el.addEventListener('click', () => {
        ui.selectedDate = el.dataset.openDay;
        switchView('today');
      });
    });
  }

  function renderPlanDayCard(iso) {
    const day = getDayOrTemplate(iso);
    const wdObj = R.WEEKDAYS.find(w => w.id === R.getWeekdayId(iso));
    const isToday = iso === R.todayISO();

    const fmtLeg = (label, trip) => {
      if (trip.status === 'cancelled') {
        return '<div class="plan-leg"><div class="plan-leg-label">' + label + '</div><div class="plan-driver-line empty">Annulé</div></div>';
      }
      if (!F.isTripAssigned(trip)) {
        const count = F.getTripParticipants(trip).length;
        return '<div class="plan-leg"><div class="plan-leg-label">' + label + '</div><div class="plan-driver-line empty">À assigner (' + count + ' prés.)</div></div>';
      }
      const lines = trip.cars.map(c => {
        const drv = F.getMemberById(state, c.driverId);
        return '<div class="plan-driver-line">' +
          avatarHtml(drv, 'xs') +
          '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(memberShort(drv)) + '</span>' +
          '<span class="tabular" style="margin-left:auto;font-size:11px;color:var(--text-muted)">+' + c.passengerIds.length + '</span>' +
        '</div>';
      }).join('');
      return '<div class="plan-leg"><div class="plan-leg-label">' + label + (trip.status === 'completed' ? '<span style="color:var(--accent)">✓</span>' : '') + '</div>' + lines + '</div>';
    };

    const completedAll = (day.aller.status === 'completed' || day.aller.status === 'cancelled') &&
      (day.retour.status === 'completed' || day.retour.status === 'cancelled') &&
      (day.aller.status === 'completed' || day.retour.status === 'completed');

    return '<div class="plan-day-card ' + (isToday ? 'is-today' : '') + '" data-open-day="' + iso + '">' +
      '<div class="plan-day-head">' +
        '<span class="plan-day-wd">' + (wdObj ? wdObj.full : '') + '</span>' +
        '<span class="plan-day-date tabular">' + R.formatDayMonth(iso) + '</span>' +
      '</div>' +
      fmtLeg('Aller', day.aller) +
      fmtLeg('Retour', day.retour) +
      '<div class="plan-day-foot">' +
        (isToday ? '<span class="badge badge-good">Aujourd’hui</span>' : (completedAll ? '<span class="badge badge-neutral">Effectué</span>' : '<span></span>')) +
        '<span style="color:var(--text-muted);display:grid">' + icon('chevronRight') + '</span>' +
      '</div>' +
    '</div>';
  }

  function renderMonthCalendar(anchorIso) {
    const anchor = R.fromISODate(anchorIso);
    const year = anchor.getFullYear();
    const month = anchor.getMonth();
    const firstOfMonth = new Date(year, month, 1, 12, 0, 0);
    const startOffset = (firstOfMonth.getDay() + 6) % 7; // Mon = 0
    const startDate = new Date(year, month, 1 - startOffset, 12, 0, 0);

    const wdHeaders = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
      .map(w => '<div class="month-wd">' + w + '</div>').join('');

    const cells = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(startDate);
      d.setDate(startDate.getDate() + i);
      const iso = R.toISODate(d);
      const inMonth = d.getMonth() === month;
      const isToday = iso === R.todayISO();
      const day = state.days[iso];

      let chips = '';
      if (day) {
        const aDrv = F.getTripDrivers(day.aller)[0];
        const rDrv = F.getTripDrivers(day.retour)[0];
        if (aDrv && rDrv && aDrv === rDrv) {
          const m = F.getMemberById(state, aDrv);
          if (m) {
            chips = '<div class="month-chip ' + (day.aller.status === 'completed' ? 'done' : '') + '">' +
              '<span class="month-dot" style="background:' + esc(m.color) + '"></span>' +
              '<span class="m-name">' + esc(memberShort(m)) + '</span>' +
            '</div>';
          }
        } else {
          if (aDrv) {
            const m = F.getMemberById(state, aDrv);
            if (m) chips += '<div class="month-chip"><span class="month-dot" style="background:' + esc(m.color) + '"></span><span class="m-name">A: ' + esc(memberShort(m)) + '</span></div>';
          }
          if (rDrv) {
            const m = F.getMemberById(state, rDrv);
            if (m) chips += '<div class="month-chip"><span class="month-dot" style="background:' + esc(m.color) + '"></span><span class="m-name">R: ' + esc(memberShort(m)) + '</span></div>';
          }
        }
      }

      cells.push(
        '<div class="month-cell ' + (inMonth ? '' : 'other-month') + (isToday ? ' is-today' : '') + '" data-open-day="' + iso + '">' +
          '<div class="month-cell-top"><span class="tabular">' + d.getDate() + '</span></div>' +
          chips +
        '</div>'
      );
    }

    return '<div class="month-weekdays">' + wdHeaders + '</div><div class="month-grid">' + cells.join('') + '</div>';
  }

  function openAutoPlanModal(weekDates) {
    let onlyUnassigned = true;
    let sameDriverAR = Boolean(state.settings.sameDriverDefault);

    const renderBody = () => {
      const result = F.previewAutoPlan(state, weekDates, { onlyUnassigned, sameDriverAR });
      const itemsHtml = result.proposed.length === 0
        ? '<div class="empty-state" style="padding:18px">Tous les trajets prévus de cette semaine ont déjà un conducteur assigné. Décochez l’option ci-dessus pour recalculer toute la semaine.</div>'
        : '<div class="preview-list">' + result.proposed.map(p => {
            const fmtDrivers = (trip) => {
              if (!F.isTripAssigned(trip)) return 'Aucun conducteur';
              return trip.cars.map(c => memberShort(F.getMemberById(state, c.driverId))).join(' + ');
            };
            const aStr = fmtDrivers(p.day.aller);
            const rStr = fmtDrivers(p.day.retour);
            return '<div class="preview-item">' +
              '<div class="preview-item-head">' +
                '<span>' + esc(R.formatDateShort(p.date)) + '</span>' +
                '<span class="badge badge-good">' + esc(aStr === rStr ? 'A/R : ' + aStr : 'A : ' + aStr + ' · R : ' + rStr) + '</span>' +
              '</div>' +
              '<div class="preview-item-reason">' + esc(p.allerReason || p.retourReason) + '</div>' +
            '</div>';
          }).join('') + '</div>';

      const spreadAfter = result.statsAfter.spread;

      $('#modalBody').innerHTML =
        '<div class="form-stack" style="margin-bottom:14px">' +
          '<label class="toggle-inline"><input type="checkbox" id="apOnlyUnassigned" ' + (onlyUnassigned ? 'checked' : '') + ' /><span>Compléter uniquement les trajets sans conducteur</span></label>' +
          '<label class="toggle-inline"><input type="checkbox" id="apSameAR" ' + (sameDriverAR ? 'checked' : '') + ' /><span>Privilégier le même conducteur aller et retour</span></label>' +
        '</div>' +
        itemsHtml +
        (result.proposed.length > 0
          ? '<div class="explain-box">' + icon('scale') + '<div>Écart projeté après cette semaine : <strong class="tabular">' + esc(String(spreadAfter).replace('.', ',')) + ' pts</strong> (' + esc(result.statsAfter.fairnessLabel) + ').</div></div>'
          : '');

      $('#apOnlyUnassigned').addEventListener('change', (e) => {
        onlyUnassigned = e.target.checked;
        renderBody();
      });
      $('#apSameAR').addEventListener('change', (e) => {
        sameDriverAR = e.target.checked;
        renderBody();
      });

      const confirmBtn = $('#modalConfirmBtn');
      if (confirmBtn) confirmBtn.disabled = result.proposed.length === 0;
      modalOnConfirm = () => {
        result.proposed.forEach(p => {
          state.days[p.date] = p.day;
        });
        save();
        closeModal();
        renderAll();
        showToast('Semaine planifiée de façon équitable');
      };
    };

    openModal({
      title: 'Auto-planifier la semaine équitablement',
      wide: true,
      bodyHtml: '',
      footerHtml:
        '<button type="button" class="btn" id="modalCancelBtn">Annuler</button>' +
        '<button type="button" class="btn btn-primary" id="modalConfirmBtn">' + icon('check') + 'Appliquer le planning</button>'
    });
    renderBody();
  }

  // ========== VIEW 3: Équilibre ==========
  function getBalanceDateRange() {
    const today = R.todayISO();
    if (ui.balancePeriod === '30d') return { fromDate: R.addDays(today, -29), toDate: today };
    if (ui.balancePeriod === 'month') {
      const d = R.fromISODate(today);
      return { fromDate: R.toISODate(new Date(d.getFullYear(), d.getMonth(), 1, 12)), toDate: today };
    }
    if (ui.balancePeriod === 'week') {
      const w = R.getWeekDates(today, true);
      return { fromDate: w[0], toDate: w[w.length - 1] };
    }
    return { fromDate: null, toDate: null };
  }

  function renderBalanceView() {
    const container = $('#view-balance');
    const range = getBalanceDateRange();
    const stats = F.computeStats(state, {
      includePlanned: ui.balanceIncludePlanned,
      fromDate: range.fromDate,
      toDate: range.toDate
    });

    const isRecip = stats.mode === 'reciprocity';
    const maxAbs = Math.max(
      isRecip ? 4 : 1.5,
      ...stats.driverStats.map(s => Math.abs(s.balance))
    );

    const barsHtml = stats.orderedDrivers.length === 0
      ? '<div class="empty-state">Aucun conducteur actif pour le moment.</div>'
      : '<div class="balance-chart">' +
          stats.orderedDrivers.slice().reverse().map(s => {
            const pct = Math.min(48, (Math.abs(s.balance) / maxAbs) * 48);
            const isPos = s.balance > 0;
            const isNeg = s.balance < 0;
            const fillStyle = isPos
              ? 'left:50%;width:' + pct + '%'
              : (isNeg ? 'left:' + (50 - pct) + '%;width:' + pct + '%' : 'left:50%;width:0%');
            const scoreCls = isPos ? 'pos' : (isNeg ? 'neg' : 'zero');
            return '<div class="bar-row">' +
              '<div class="bar-member">' +
                avatarHtml(s.member, 'xs') +
                '<span class="bar-member-name">' + esc(memberShort(s.member)) + '</span>' +
              '</div>' +
              '<div class="bar-track">' +
                '<div class="bar-zero-line"></div>' +
                '<div class="bar-fill ' + (isPos ? 'pos' : 'neg') + '" style="' + fillStyle + '"></div>' +
              '</div>' +
              '<div class="bar-score tabular ' + scoreCls + '">' + esc(F.formatBalance(s.balance)) + ' pts</div>' +
            '</div>';
          }).join('') +
        '</div>' +
        '<div class="chart-axis"><div></div><div class="chart-axis-labels"><span>← À son tour</span><span>0 (équilibré)</span><span>En avance →</span></div><div></div></div>';

    const queueHtml = stats.orderedDrivers.length === 0
      ? '<div style="font-size:13px;color:var(--text-muted)">Ajoutez un conducteur dans Groupe.</div>'
      : '<div class="queue-list">' + stats.orderedDrivers.map((s, idx) => {
          const lastText = s.lastDrivenDate ? 'Dernière : ' + R.formatDayMonth(s.lastDrivenDate) : 'Pas encore conduit';
          return '<div class="queue-item ' + (idx === 0 ? 'first' : '') + '">' +
            '<div class="queue-left">' +
              '<span class="queue-rank tabular">' + (idx + 1) + '</span>' +
              avatarHtml(s.member, 'sm') +
              '<div style="min-width:0">' +
                '<div style="font-weight:650;font-size:13.5px">' + esc(s.member.name) + '</div>' +
                '<div style="font-size:11.5px;color:var(--text-secondary)">' + esc(lastText) + '</div>' +
              '</div>' +
            '</div>' +
            '<span class="tabular" style="font-weight:700;font-size:13px;color:' + (s.balance > 0 ? 'var(--accent)' : (s.balance < 0 ? 'var(--amber)' : 'var(--text-muted)')) + '">' + esc(F.formatBalance(s.balance)) + '</span>' +
          '</div>';
        }).join('') + '</div>';

    const tableRows = stats.activeStats
      .slice()
      .sort((a, b) => (a.member.canDrive === b.member.canDrive ? a.balance - b.balance : (a.member.canDrive ? -1 : 1)))
      .map(s => {
        const stBadge = F.getBalanceStatus(s.balance, s.member.canDrive, stats.mode);
        const badgeCls = stBadge.tone === 'good' ? 'badge-good' : (stBadge.tone === 'due' ? 'badge-due' : 'badge-neutral');
        return '<tr>' +
          '<td><div style="display:flex;align-items:center;gap:9px">' + avatarHtml(s.member, 'sm') + '<div><div style="font-weight:600">' + esc(s.member.name) + '</div></div></div></td>' +
          '<td class="num">' + s.drivenCount + '</td>' +
          '<td class="num">' + s.passengerCount + '</td>' +
          '<td class="num">' + s.passengersCarried + '</td>' +
          '<td class="num">' + (s.drivingRate === null ? '—' : s.drivingRate + ' %') + '</td>' +
          '<td class="num" style="font-weight:700;color:' + (!s.member.canDrive ? 'var(--text-muted)' : (s.balance > 0 ? 'var(--accent)' : (s.balance < 0 ? 'var(--amber)' : 'var(--text-muted)'))) + '">' + esc(F.formatBalance(s.balance)) + ' pts</td>' +
          '<td>' + (s.lastDrivenDate ? esc(R.formatDateShort(s.lastDrivenDate)) : '<span style="color:var(--text-muted)">Jamais</span>') + '</td>' +
          '<td><span class="badge ' + badgeCls + '">' + esc(stBadge.label) + '</span></td>' +
        '</tr>';
      }).join('');

    // Recent History
    const historyEntries = [];
    Object.keys(state.days).sort().reverse().forEach(iso => {
      if (range.fromDate && iso < range.fromDate) return;
      if (range.toDate && iso > range.toDate) return;
      const day = state.days[iso];
      ['retour', 'aller'].forEach(leg => {
        const trip = day[leg];
        if (!trip || trip.status === 'cancelled' || !F.isTripAssigned(trip)) return;
        if (trip.status === 'planned' && !ui.balanceIncludePlanned) return;
        if (ui.historyMemberFilter !== 'all' && !F.getTripParticipants(trip).includes(ui.historyMemberFilter)) return;
        historyEntries.push({ iso, leg, trip });
      });
    });

    const historyHtml = historyEntries.length === 0
      ? '<div class="empty-state" style="padding:20px">Aucun trajet sur cette période.</div>'
      : '<div class="history-list">' + historyEntries.slice(0, 24).map(item => {
          const summary = item.trip.cars.map(c => {
            const drv = F.getMemberById(state, c.driverId);
            const passCount = c.passengerIds.length;
            return '<span style="display:inline-flex;align-items:center;gap:6px;font-weight:600">' + avatarHtml(drv, 'xs') + esc(memberShort(drv)) + '</span>' +
              '<span style="color:var(--text-secondary)">conduit ' + passCount + ' passager' + (passCount > 1 ? 's' : '') + '</span>';
          }).join(' · ');

          return '<div class="history-row">' +
            '<div class="history-date tabular">' + esc(R.formatDateShort(item.iso)) + '</div>' +
            '<div><span class="badge ' + (item.leg === 'aller' ? 'badge-blue' : 'badge-neutral') + '">' + (item.leg === 'aller' ? 'Aller' : 'Retour') + '</span></div>' +
            '<div class="history-detail">' + summary + (item.trip.status === 'planned' ? ' <span class="badge badge-neutral">Prévu</span>' : '') + '</div>' +
            '<div class="actions-row" style="justify-content:flex-end">' +
              '<button type="button" class="btn btn-xs" data-hist-open="' + item.iso + '">Ouvrir</button>' +
              '<button type="button" class="icon-btn" style="width:28px;height:28px" data-hist-del="' + item.iso + '|' + item.leg + '" title="Supprimer ce trajet">' + icon('trash') + '</button>' +
            '</div>' +
          '</div>';
        }).join('') + '</div>';

    const memberFilterOpts = '<option value="all">Tous les membres</option>' +
      state.members.filter(m => !m.archived).map(m =>
        '<option value="' + m.id + '" ' + (ui.historyMemberFilter === m.id ? 'selected' : '') + '>' + esc(m.name) + '</option>'
      ).join('');

    const fairnessBadgeTone = stats.fairnessTone === 'good' ? 'badge-good' : (stats.fairnessTone === 'due' ? 'badge-due' : 'badge-neutral');

    container.innerHTML =
      '<div class="page-header">' +
        '<div>' +
          '<h1 class="page-title">Équilibre des trajets</h1>' +
          '<p class="page-subtitle">Répartition équitable du volant, sans argent ni remboursement</p>' +
        '</div>' +
        '<div class="header-actions">' +
          '<div class="segmented">' +
            '<button type="button" class="' + (ui.balancePeriod === 'week' ? 'active' : '') + '" data-bperiod="week">Semaine</button>' +
            '<button type="button" class="' + (ui.balancePeriod === 'month' ? 'active' : '') + '" data-bperiod="month">Mois</button>' +
            '<button type="button" class="' + (ui.balancePeriod === '30d' ? 'active' : '') + '" data-bperiod="30d">30 j</button>' +
            '<button type="button" class="' + (ui.balancePeriod === 'all' ? 'active' : '') + '" data-bperiod="all">Tout</button>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div style="margin-bottom:16px">' +
        '<label class="toggle-inline">' +
          '<input type="checkbox" id="balanceIncludePlanned" ' + (ui.balanceIncludePlanned ? 'checked' : '') + ' />' +
          '<span>Inclure les trajets prévus en simulation</span>' +
        '</label>' +
      '</div>' +

      '<div class="kpi-grid">' +
        '<div class="kpi-card">' +
          '<div class="kpi-label">Trajets effectués</div>' +
          '<div class="kpi-value tabular">' + stats.totalCompletedTrips + '</div>' +
          '<div class="kpi-sub">' + stats.totalPlannedTrips + ' prévu' + (stats.totalPlannedTrips > 1 ? 's' : '') + '</div>' +
        '</div>' +
        '<div class="kpi-card">' +
          '<div class="kpi-label">Prochain conducteur</div>' +
          '<div class="kpi-value" style="font-size:21px">' + esc(stats.nextDriver ? memberShort(stats.nextDriver.member) : '—') + '</div>' +
          '<div class="kpi-sub tabular">' + (stats.nextDriver ? 'Solde ' + F.formatBalance(stats.nextDriver.balance) + ' pts' : 'Aucun conducteur') + '</div>' +
        '</div>' +
        '<div class="kpi-card">' +
          '<div class="kpi-label">Écart max</div>' +
          '<div class="kpi-value tabular">' + esc(String(stats.spread).replace('.', ',')) + ' <span style="font-size:15px;font-weight:600;color:var(--text-muted)">pts</span></div>' +
          '<div class="kpi-sub"><span class="badge ' + fairnessBadgeTone + '">' + esc(stats.fairnessLabel) + '</span></div>' +
        '</div>' +
        '<div class="kpi-card">' +
          '<div class="kpi-label">Règle d’équité</div>' +
          '<div class="kpi-value" style="font-size:18px;padding-top:3px">' + (isRecip ? 'Réciprocité' : 'Simple') + '</div>' +
          '<div class="kpi-sub">' + (isRecip ? '+1 par passager conduit' : 'Parts égales par trajet') + '</div>' +
        '</div>' +
      '</div>' +

      '<div class="balance-layout">' +
        '<div class="card">' +
          '<div class="card-header">' +
            '<div>' +
              '<h2 class="section-title">Balance de réciprocité</h2>' +
              '<p class="section-sub">Seuls les conducteurs actifs sont comparés</p>' +
            '</div>' +
          '</div>' +
          barsHtml +
          '<div class="explain-box">' +
            icon('info') +
            '<div>' +
              (isRecip
                ? '<strong>Principe de réciprocité :</strong> quand vous conduisez <em>p</em> passagers, vous gagnez <strong>+<em>p</em> pts</strong> et chaque passager prend <strong>−1 pt</strong>. La somme du groupe reste toujours à 0.'
                : '<strong>Mode simple :</strong> chaque trajet vaut 1 crédit de conduite partagé entre les participants. Conduire rapporte +1, moins votre part.') +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="card">' +
          '<div class="card-header">' +
            '<div>' +
              '<h2 class="section-title">Ordre de passage recommandé</h2>' +
              '<p class="section-sub">Du solde le plus bas au plus élevé</p>' +
            '</div>' +
          '</div>' +
          queueHtml +
        '</div>' +
      '</div>' +

      '<div class="card" style="margin-bottom:18px">' +
        '<div class="card-header"><div><h2 class="section-title">Détail par membre</h2></div></div>' +
        '<div class="table-wrap">' +
          '<table class="data-table">' +
            '<thead><tr><th>Membre</th><th class="num">Conduits</th><th class="num">Passager</th><th class="num">Pers. transportées</th><th class="num">% conduit</th><th class="num">Solde</th><th>Dernière conduite</th><th>Statut</th></tr></thead>' +
            '<tbody>' + tableRows + '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-header">' +
          '<div><h2 class="section-title">Historique des trajets</h2><p class="section-sub">' + historyEntries.length + ' trajet' + (historyEntries.length > 1 ? 's' : '') + ' affiché' + (historyEntries.length > 1 ? 's' : '') + '</p></div>' +
          '<select class="select" id="histMemberSelect" style="width:auto;min-width:170px">' + memberFilterOpts + '</select>' +
        '</div>' +
        historyHtml +
      '</div>';

    $$('[data-bperiod]').forEach(btn => {
      btn.addEventListener('click', () => {
        ui.balancePeriod = btn.dataset.bperiod;
        renderBalanceView();
      });
    });

    $('#balanceIncludePlanned').addEventListener('change', (e) => {
      ui.balanceIncludePlanned = e.target.checked;
      state.settings.includePlannedInPreview = e.target.checked;
      save();
      renderBalanceView();
    });

    $('#histMemberSelect').addEventListener('change', (e) => {
      ui.historyMemberFilter = e.target.value;
      renderBalanceView();
    });

    $$('[data-hist-open]').forEach(btn => {
      btn.addEventListener('click', () => {
        ui.selectedDate = btn.dataset.histOpen;
        switchView('today');
      });
    });

    $$('[data-hist-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        const parts = btn.dataset.histDel.split('|');
        const iso = parts[0];
        const leg = parts[1];
        const day = state.days[iso];
        if (!day) return;
        const snapshot = JSON.stringify(day);
        day[leg] = R.createEmptyTrip('planned', F.getTripParticipants(day[leg]));
        day.sameDriverAR = false;
        save();
        renderAll();
        showToast('Trajet supprimé', {
          undoLabel: 'Annuler',
          onUndo: () => {
            state.days[iso] = JSON.parse(snapshot);
            save();
            renderAll();
          }
        });
      });
    });
  }

  // ========== VIEW 4: Groupe & Paramètres ==========
  function renderGroupView() {
    const container = $('#view-group');
    const activeMembers = F.getActiveMembers(state);

    const memberRows = activeMembers.length === 0
      ? '<div class="empty-state" style="padding:20px">Aucun membre pour le moment. Cliquez sur « Ajouter un membre ».</div>'
      : '<div class="members-list">' + activeMembers.map(m => {
          const daysHtml = [1, 2, 3, 4, 5].map(wd => {
            const wdObj = R.WEEKDAYS.find(w => w.id === wd);
            const on = (m.defaultDays || []).includes(wd);
            return '<span class="wd-dot ' + (on ? 'on' : '') + '" title="' + (wdObj ? wdObj.full : '') + '">' + (wdObj ? wdObj.letter : '') + '</span>';
          }).join('');

          return '<div class="member-row-card">' +
            '<div class="member-row-left">' +
              avatarHtml(m, 'md') +
              '<div style="min-width:0">' +
                '<div class="member-row-name">' +
                  esc(m.name) +
                  (m.canDrive
                    ? '<span class="badge badge-good">' + icon('car') + m.seats + ' places</span>'
                    : '<span class="badge badge-neutral">Passager seul</span>') +
                '</div>' +
                '<div class="member-row-meta">' +
                  '<div class="weekday-dots">' + daysHtml + '</div>' +
                  (m.note ? '<span>' + esc(m.note) + '</span>' : '') +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="actions-row">' +
              '<button type="button" class="icon-btn" data-edit-member="' + m.id + '" title="Modifier">' + icon('edit') + '</button>' +
              '<button type="button" class="icon-btn" data-del-member="' + m.id + '" title="Supprimer">' + icon('trash') + '</button>' +
            '</div>' +
          '</div>';
        }).join('') + '</div>';

    container.innerHTML =
      '<div class="page-header">' +
        '<div>' +
          '<h1 class="page-title">Groupe & paramètres</h1>' +
          '<p class="page-subtitle">Gérez les covoitureurs, les voitures et les règles d’équilibre</p>' +
        '</div>' +
        '<div class="header-actions">' +
          '<button type="button" class="btn btn-primary" id="addMemberBtn">' + icon('plus') + 'Ajouter un membre</button>' +
        '</div>' +
      '</div>' +

      '<div class="group-layout">' +
        '<div class="card">' +
          '<div class="card-header"><div><h2 class="section-title">Membres (' + activeMembers.length + ')</h2><p class="section-sub">Les jours habituels pré-remplissent automatiquement chaque nouvelle journée</p></div></div>' +
          memberRows +
        '</div>' +

        '<div class="form-stack">' +
          '<div class="card">' +
            '<div class="card-header"><div><h2 class="section-title">Paramètres du groupe</h2></div></div>' +
            '<form id="settingsForm" class="form-stack">' +
              '<div class="field"><label for="setGroupName">Nom du groupe</label><input class="input" id="setGroupName" value="' + esc(state.groupName) + '" /></div>' +
              '<div class="field"><label for="setRouteLabel">Trajet habituel</label><input class="input" id="setRouteLabel" value="' + esc(state.routeLabel || '') + '" placeholder="Ex : Quartier Nord ↔ Campus Tech" /></div>' +
              '<div class="form-grid-2">' +
                '<div class="field"><label for="setAllerTime">Heure aller</label><input class="input" type="time" id="setAllerTime" value="' + esc(state.settings.allerTime) + '" /></div>' +
                '<div class="field"><label for="setRetourTime">Heure retour</label><input class="input" type="time" id="setRetourTime" value="' + esc(state.settings.retourTime) + '" /></div>' +
              '</div>' +
              '<div class="field">' +
                '<label for="setFairnessMode">Méthode de calcul d’équilibre</label>' +
                '<select class="select" id="setFairnessMode">' +
                  '<option value="reciprocity" ' + (state.settings.fairnessMode === 'reciprocity' ? 'selected' : '') + '>Réciprocité exacte (+1 par passager / −1 par trajet)</option>' +
                  '<option value="simple" ' + (state.settings.fairnessMode === 'simple' ? 'selected' : '') + '>Participation simple (parts égales)</option>' +
                '</select>' +
              '</div>' +
              '<label class="toggle-inline"><input type="checkbox" id="setAvoidConsec" ' + (state.settings.avoidConsecutiveDays ? 'checked' : '') + ' /><span>Éviter de conduire 2 jours de suite si possible</span></label>' +
              '<label class="toggle-inline"><input type="checkbox" id="setSameAR" ' + (state.settings.sameDriverDefault ? 'checked' : '') + ' /><span>Même conducteur aller-retour par défaut</span></label>' +
              '<label class="toggle-inline"><input type="checkbox" id="setWeekend" ' + (state.settings.includeWeekend ? 'checked' : '') + ' /><span>Afficher samedi et dimanche dans les vues semaine</span></label>' +
              '<div><button type="submit" class="btn btn-primary btn-sm">' + icon('check') + 'Enregistrer les réglages</button></div>' +
            '</form>' +
          '</div>' +

          '<div class="card">' +
            '<div class="card-header"><div><h2 class="section-title">Sauvegarde & partage</h2><p class="section-sub">Toutes vos données restent stockées localement dans votre navigateur.</p></div></div>' +
            '<div class="actions-row">' +
              '<button type="button" class="btn btn-sm" id="exportJsonBtn">' + icon('download') + 'Exporter (JSON)</button>' +
              '<button type="button" class="btn btn-sm" id="importJsonBtn">' + icon('upload') + 'Importer (JSON)</button>' +
            '</div>' +
            '<div class="divider" style="margin:14px 0"></div>' +
            '<div class="actions-row">' +
              '<button type="button" class="btn btn-sm" id="resetDemoBtn">' + icon('reset') + 'Charger la démo</button>' +
              '<button type="button" class="btn btn-sm btn-danger" id="clearAllBtn">' + icon('trash') + 'Groupe vide</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    $('#addMemberBtn').addEventListener('click', () => openMemberModal(null));
    $$('[data-edit-member]').forEach(btn => {
      btn.addEventListener('click', () => openMemberModal(btn.dataset.editMember));
    });
    $$('[data-del-member]').forEach(btn => {
      btn.addEventListener('click', () => {
        const m = F.getMemberById(state, btn.dataset.delMember);
        if (!m) return;
        openModal({
          title: 'Supprimer ' + m.name + ' ?',
          bodyHtml: '<p style="margin:0;color:var(--text-secondary)">Le membre sera retiré de la liste active. Son historique passé reste conservé si vous le supprimez en archive.</p>',
          footerHtml:
            '<button type="button" class="btn" id="modalCancelBtn">Annuler</button>' +
            '<button type="button" class="btn btn-danger" id="modalConfirmBtn">' + icon('trash') + 'Retirer du groupe</button>'
        });
        modalOnConfirm = () => {
          m.archived = true;
          // Remove from future planned unassigned/cars if today or later
          const today = R.todayISO();
          Object.keys(state.days).forEach(iso => {
            if (iso >= today) {
              if (state.days[iso].aller.status === 'planned') removeMemberFromTrip(state.days[iso].aller, m.id);
              if (state.days[iso].retour.status === 'planned') removeMemberFromTrip(state.days[iso].retour, m.id);
            }
          });
          save();
          closeModal();
          renderAll();
          showToast(memberShort(m) + ' retiré(e) du groupe');
        };
      });
    });

    $('#settingsForm').addEventListener('submit', (e) => {
      e.preventDefault();
      state.groupName = $('#setGroupName').value.trim() || 'Mon groupe';
      state.routeLabel = $('#setRouteLabel').value.trim();
      state.settings.allerTime = $('#setAllerTime').value || '08:00';
      state.settings.retourTime = $('#setRetourTime').value || '17:30';
      state.settings.fairnessMode = $('#setFairnessMode').value;
      state.settings.avoidConsecutiveDays = $('#setAvoidConsec').checked;
      state.settings.sameDriverDefault = $('#setSameAR').checked;
      state.settings.includeWeekend = $('#setWeekend').checked;
      save();
      renderSidebar();
      showToast('Réglages enregistrés');
    });

    $('#exportJsonBtn').addEventListener('click', () => {
      const blob = new Blob([S.exportJSON(state)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'relais-covoiturage-' + R.todayISO() + '.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('Sauvegarde JSON téléchargée');
    });

    $('#importJsonBtn').addEventListener('click', () => {
      $('#importFileInput').click();
    });

    $('#resetDemoBtn').addEventListener('click', () => {
      openModal({
        title: 'Charger les données de démo ?',
        bodyHtml: '<p style="margin:0;color:var(--text-secondary)">Cela remplacera les données actuelles par un groupe d’exemple (« Équipe Confluence ») avec un historique de 2 semaines.</p>',
        footerHtml:
          '<button type="button" class="btn" id="modalCancelBtn">Annuler</button>' +
          '<button type="button" class="btn btn-primary" id="modalConfirmBtn">Charger la démo</button>'
      });
      modalOnConfirm = () => {
        const theme = state.settings.theme;
        state = R.createDemoState();
        state.settings.theme = theme;
        ui.selectedDate = R.todayISO();
        ui.planningAnchor = R.todayISO();
        save();
        closeModal();
        renderAll();
        showToast('Données de démonstration chargées');
      };
    });

    $('#clearAllBtn').addEventListener('click', () => {
      openModal({
        title: 'Repartir d’un groupe vide ?',
        bodyHtml: '<p style="margin:0;color:var(--text-secondary)">Tous les membres et trajets enregistrés dans ce navigateur seront effacés. Exportez en JSON avant si besoin.</p>',
        footerHtml:
          '<button type="button" class="btn" id="modalCancelBtn">Annuler</button>' +
          '<button type="button" class="btn btn-danger" id="modalConfirmBtn">Effacer et repartir à zéro</button>'
      });
      modalOnConfirm = () => {
        const theme = state.settings.theme;
        state = R.createEmptyState();
        state.settings.theme = theme;
        save();
        closeModal();
        renderAll();
        showToast('Nouveau groupe vide prêt');
      };
    });
  }

  function openMemberModal(memberId) {
    const existing = memberId ? F.getMemberById(state, memberId) : null;
    const isNew = !existing;
    let selectedColor = existing ? existing.color : R.AVATAR_COLORS[state.members.length % R.AVATAR_COLORS.length];
    let selectedDays = new Set(existing ? existing.defaultDays : [1, 2, 3, 4, 5]);
    let canDrive = existing ? existing.canDrive : true;

    const swatches = R.AVATAR_COLORS.map(c =>
      '<button type="button" class="color-swatch ' + (c === selectedColor ? 'active' : '') + '" data-color="' + c + '" style="background:' + c + '" aria-label="Couleur ' + c + '"></button>'
    ).join('');

    const dayBtns = [1, 2, 3, 4, 5, 6, 0].map(wd => {
      const obj = R.WEEKDAYS.find(w => w.id === wd);
      return '<button type="button" class="day-toggle-btn ' + (selectedDays.has(wd) ? 'active' : '') + '" data-wd="' + wd + '">' + (obj ? obj.short : '') + '</button>';
    }).join('');

    openModal({
      title: isNew ? 'Ajouter un membre' : 'Modifier ' + existing.name,
      bodyHtml:
        '<form id="memberForm" class="form-stack">' +
          '<div class="field"><label for="memName">Nom complet</label><input class="input" id="memName" required value="' + esc(existing ? existing.name : '') + '" placeholder="Ex : Camille Laurent" /></div>' +
          '<div class="form-grid-2">' +
            '<div class="field"><label for="memShort">Prénom / surnom affiché</label><input class="input" id="memShort" value="' + esc(existing ? existing.shortName : '') + '" placeholder="Auto si vide" /></div>' +
            '<div class="field"><label for="memSeats">Places voiture (conducteur inclus)</label><input class="input" type="number" min="2" max="9" id="memSeats" value="' + (existing ? existing.seats : 4) + '" /></div>' +
          '</div>' +
          '<label class="toggle-inline"><input type="checkbox" id="memCanDrive" ' + (canDrive ? 'checked' : '') + ' /><span>Dispose d’une voiture et peut conduire</span></label>' +
          '<div class="field"><label>Jours habituels de covoiturage</label><div class="day-toggles">' + dayBtns + '</div></div>' +
          '<div class="field"><label>Couleur du badge</label><div class="color-swatches">' + swatches + '</div></div>' +
          '<div class="field"><label for="memNote">Note (optionnel)</label><input class="input" id="memNote" value="' + esc(existing ? existing.note : '') + '" placeholder="Ex : Télétravail le mercredi" /></div>' +
        '</form>',
      footerHtml:
        '<button type="button" class="btn" id="modalCancelBtn">Annuler</button>' +
        '<button type="button" class="btn btn-primary" id="modalConfirmBtn">' + icon('check') + (isNew ? 'Ajouter' : 'Enregistrer') + '</button>'
    });

    $$('[data-color]', $('#modalBody')).forEach(btn => {
      btn.addEventListener('click', () => {
        selectedColor = btn.dataset.color;
        $$('[data-color]', $('#modalBody')).forEach(b => b.classList.toggle('active', b === btn));
      });
    });

    $$('[data-wd]', $('#modalBody')).forEach(btn => {
      btn.addEventListener('click', () => {
        const wd = Number(btn.dataset.wd);
        if (selectedDays.has(wd)) selectedDays.delete(wd);
        else selectedDays.add(wd);
        btn.classList.toggle('active', selectedDays.has(wd));
      });
    });

    modalOnConfirm = () => {
      const name = $('#memName').value.trim();
      if (!name) {
        $('#memName').focus();
        showToast('Veuillez saisir un nom.', { type: 'error' });
        return;
      }
      const shortName = $('#memShort').value.trim() || name.split(/\s+/)[0];
      const seats = Math.min(9, Math.max(2, Number($('#memSeats').value) || 4));
      const note = $('#memNote').value.trim();
      const drive = $('#memCanDrive').checked;
      const daysArr = Array.from(selectedDays);

      if (isNew) {
        state.members.push({
          id: R.uid('m'),
          name,
          shortName,
          color: selectedColor,
          canDrive: drive,
          seats,
          defaultDays: daysArr.length ? daysArr : [1, 2, 3, 4, 5],
          note,
          archived: false
        });
        showToast(shortName + ' ajouté(e) au groupe');
      } else {
        existing.name = name;
        existing.shortName = shortName;
        existing.color = selectedColor;
        existing.canDrive = drive;
        existing.seats = seats;
        existing.defaultDays = daysArr;
        existing.note = note;
        showToast(shortName + ' mis(e) à jour');
      }
      save();
      closeModal();
      renderAll();
    };
  }

  function openShareModal(title, text) {
    openModal({
      title,
      bodyHtml:
        '<p style="margin:0 0 10px;font-size:13px;color:var(--text-secondary)">Copiez ce résumé prêt à coller dans WhatsApp, Signal, Slack ou un SMS :</p>' +
        '<textarea class="share-textarea" id="shareTextArea" readonly>' + esc(text) + '</textarea>',
      footerHtml:
        '<button type="button" class="btn" id="modalCancelBtn">Fermer</button>' +
        '<button type="button" class="btn btn-primary" id="copyShareBtn">' + icon('copy') + 'Copier le texte</button>'
    });
    $('#copyShareBtn').addEventListener('click', () => {
      const ta = $('#shareTextArea');
      ta.select();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(ta.value).then(
          () => showToast('Résumé copié dans le presse-papiers'),
          () => { document.execCommand('copy'); showToast('Résumé copié'); }
        );
      } else {
        document.execCommand('copy');
        showToast('Résumé copié');
      }
    });
  }

  // ========== Modal Engine ==========
  function openModal(opts) {
    const backdrop = $('#modalBackdrop');
    const dialog = $('#modalDialog');
    $('#modalTitle').textContent = opts.title || '';
    $('#modalBody').innerHTML = opts.bodyHtml || '';
    const footer = $('#modalFooter');
    if (opts.footerHtml) {
      footer.innerHTML = opts.footerHtml;
      footer.classList.remove('hidden');
    } else {
      footer.innerHTML = '';
      footer.classList.add('hidden');
    }
    dialog.classList.toggle('wide', Boolean(opts.wide));
    backdrop.classList.remove('hidden');
    backdrop.setAttribute('aria-hidden', 'false');
    modalOnConfirm = null;

    const cancelBtn = $('#modalCancelBtn');
    if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
    const confirmBtn = $('#modalConfirmBtn');
    if (confirmBtn) {
      confirmBtn.addEventListener('click', () => {
        if (typeof modalOnConfirm === 'function') modalOnConfirm();
      });
    }
  }

  function closeModal() {
    const backdrop = $('#modalBackdrop');
    backdrop.classList.add('hidden');
    backdrop.setAttribute('aria-hidden', 'true');
    modalOnConfirm = null;
  }

  // ========== Global Event Wiring ==========
  function init() {
    renderStaticIcons();
    applyTheme();

    // Nav listeners
    $$('.nav-item, .mobile-nav-item').forEach(btn => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    $('#sidebarNextDriver').addEventListener('click', () => switchView('balance'));
    $('#themeToggleBtn').addEventListener('click', toggleTheme);
    $('#mobileThemeBtn').addEventListener('click', toggleTheme);

    // Modal closing
    $('#modalCloseBtn').addEventListener('click', closeModal);
    $('#modalBackdrop').addEventListener('click', (e) => {
      if (e.target === $('#modalBackdrop')) closeModal();
    });

    // JSON Import input
    $('#importFileInput').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          state = S.importJSON(String(reader.result));
          save();
          applyTheme();
          renderAll();
          showToast('Données importées avec succès');
        } catch (err) {
          showToast('Import impossible : ' + err.message, { type: 'error' });
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('#modalBackdrop').classList.contains('hidden')) {
        closeModal();
        return;
      }
      const tag = (document.activeElement && document.activeElement.tagName) || '';
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
      if (!$('#modalBackdrop').classList.contains('hidden')) return;
      if (ui.view === 'today') {
        if (e.key === 'ArrowLeft') {
          ui.selectedDate = R.addDays(ui.selectedDate, -1);
          renderAll();
        } else if (e.key === 'ArrowRight') {
          ui.selectedDate = R.addDays(ui.selectedDate, 1);
          renderAll();
        }
      }
    });

    renderAll();
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
