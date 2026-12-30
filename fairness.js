// LMA
(function (global) {
  'use strict';

  const Relais = (global.Relais = global.Relais || {});

  function getActiveMembers(state) {
    return (state.members || []).filter(m => !m.archived);
  }

  function getMemberById(state, id) {
    return (state.members || []).find(m => m.id === id) || null;
  }

  function getTripParticipants(trip) {
    if (!trip) return [];
    const set = new Set();
    (trip.cars || []).forEach(c => {
      if (c.driverId) set.add(c.driverId);
      (c.passengerIds || []).forEach(pid => set.add(pid));
    });
    (trip.unassignedIds || []).forEach(id => set.add(id));
    return Array.from(set);
  }

  function getTripDrivers(trip) {
    if (!trip) return [];
    return (trip.cars || []).map(c => c.driverId).filter(Boolean);
  }

  function isTripAssigned(trip) {
    return Boolean(trip && (trip.cars || []).some(c => c.driverId));
  }

  function getTripOverflowCount(state, trip) {
    if (!trip) return 0;
    let overflow = 0;
    (trip.cars || []).forEach(c => {
      const m = getMemberById(state, c.driverId);
      const maxPass = Math.max(0, (m ? m.seats : 4) - 1);
      if ((c.passengerIds || []).length > maxPass) {
        overflow += (c.passengerIds || []).length - maxPass;
      }
    });
    return overflow;
  }

  /**
   * Computes non-monetary fairness statistics per member.
   * Modes:
   *  - 'reciprocity': driver gains +p (passengers carried), each passenger gets -1. Zero-sum!
   *  - 'simple': each trip divides 1 driving credit equally among participants; driver gets +1.
   */
  function computeStats(state, options) {
    const opts = options || {};
    const includePlanned = Boolean(opts.includePlanned);
    const fromDate = opts.fromDate || null;
    const toDate = opts.toDate || null;
    const mode = opts.mode || (state.settings && state.settings.fairnessMode) || 'reciprocity';

    const members = state.members || [];
    const statsMap = {};
    members.forEach(m => {
      statsMap[m.id] = {
        memberId: m.id,
        member: m,
        drivenCount: 0,
        passengerCount: 0,
        passengersCarried: 0,
        totalTrips: 0,
        balance: 0,
        reciprocityBalance: 0,
        simpleBalance: 0,
        lastDrivenDate: null,
        lastDrivenLeg: null,
        drivingRate: null
      };
    });

    const sortedDates = Object.keys(state.days || {}).sort();
    let totalCompletedTrips = 0;
    let totalPlannedTrips = 0;

    sortedDates.forEach(iso => {
      if (fromDate && iso < fromDate) return;
      if (toDate && iso > toDate) return;
      const day = state.days[iso];
      if (!day) return;

      ['aller', 'retour'].forEach(leg => {
        const trip = day[leg];
        if (!trip || trip.status === 'cancelled') return;
        const assigned = isTripAssigned(trip);
        if (!assigned) return;

        if (trip.status === 'completed') totalCompletedTrips++;
        if (trip.status === 'planned') totalPlannedTrips++;

        if (trip.status !== 'completed' && !(includePlanned && trip.status === 'planned')) {
          return;
        }

        // Gather all active participants in assigned cars
        const carList = (trip.cars || []).filter(c => c.driverId);
        let tripParticipantCount = 0;
        carList.forEach(c => {
          tripParticipantCount += 1 + (c.passengerIds || []).length;
        });
        if (tripParticipantCount === 0) return;

        const share = 1 / tripParticipantCount;

        carList.forEach(c => {
          const passengers = (c.passengerIds || []).filter(pid => pid !== c.driverId);
          const drv = statsMap[c.driverId];
          if (drv) {
            drv.drivenCount += 1;
            drv.totalTrips += 1;
            drv.passengersCarried += passengers.length;
            drv.reciprocityBalance += passengers.length;
            drv.simpleBalance += 1 - share * carList.length;
            drv.lastDrivenDate = iso;
            drv.lastDrivenLeg = leg;
          }
          passengers.forEach(pid => {
            const p = statsMap[pid];
            if (p) {
              p.passengerCount += 1;
              p.totalTrips += 1;
              p.reciprocityBalance -= 1;
              p.simpleBalance -= share * carList.length;
            }
          });
        });
      });
    });

    members.forEach(m => {
      const s = statsMap[m.id];
      s.reciprocityBalance = Math.round(s.reciprocityBalance * 10) / 10;
      s.simpleBalance = Math.round(s.simpleBalance * 10) / 10;
      s.balance = mode === 'simple' ? s.simpleBalance : s.reciprocityBalance;
      s.drivingRate = s.totalTrips > 0 ? Math.round((s.drivenCount / s.totalTrips) * 100) : null;
    });

    const activeStats = members.filter(m => !m.archived).map(m => statsMap[m.id]);
    const driverStats = activeStats.filter(s => s.member.canDrive);

    let spread = 0;
    let fairnessLabel = 'Parfait';
    let fairnessTone = 'good';
    if (driverStats.length >= 2) {
      const balances = driverStats.map(s => s.balance);
      const maxB = Math.max.apply(null, balances);
      const minB = Math.min.apply(null, balances);
      spread = Math.round((maxB - minB) * 10) / 10;
      if (mode === 'reciprocity') {
        if (spread <= 3) { fairnessLabel = 'Très équilibré'; fairnessTone = 'good'; }
        else if (spread <= 7) { fairnessLabel = 'Correct'; fairnessTone = 'warn'; }
        else { fairnessLabel = 'À rééquilibrer'; fairnessTone = 'due'; }
      } else {
        if (spread <= 1.2) { fairnessLabel = 'Très équilibré'; fairnessTone = 'good'; }
        else if (spread <= 2.5) { fairnessLabel = 'Correct'; fairnessTone = 'warn'; }
        else { fairnessLabel = 'À rééquilibrer'; fairnessTone = 'due'; }
      }
    } else if (driverStats.length === 1) {
      fairnessLabel = '1 conducteur actif';
      fairnessTone = 'neutral';
    } else {
      fairnessLabel = 'Aucun conducteur';
      fairnessTone = 'neutral';
    }

    const orderedDrivers = [...driverStats].sort((a, b) => {
      if (a.balance !== b.balance) return a.balance - b.balance;
      // Tie-break: longest since last driven goes first (null = never driven = priority)
      const la = a.lastDrivenDate || '0000-00-00';
      const lb = b.lastDrivenDate || '0000-00-00';
      if (la !== lb) return la.localeCompare(lb);
      return a.member.name.localeCompare(b.member.name);
    });

    return {
      mode,
      statsMap,
      activeStats,
      driverStats,
      orderedDrivers,
      nextDriver: orderedDrivers[0] || null,
      spread,
      fairnessLabel,
      fairnessTone,
      totalCompletedTrips,
      totalPlannedTrips
    };
  }

  function formatBalance(val) {
    const rounded = Math.round(val * 10) / 10;
    if (Object.is(rounded, -0) || rounded === 0) return '0';
    const str = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace('.', ',');
    return rounded > 0 ? '+' + str : '−' + str.replace('-', '');
  }

  function getBalanceStatus(val, canDrive, mode) {
    if (!canDrive) {
      return { label: 'Passager seul', tone: 'neutral' };
    }
    const threshold = mode === 'simple' ? 0.5 : 1.5;
    if (val >= threshold) return { label: 'En avance', tone: 'good' };
    if (val <= -threshold) return { label: 'À son tour', tone: 'due' };
    return { label: 'Équilibré', tone: 'balanced' };
  }

  /**
   * Builds a human-readable French reason for why a driver was chosen.
   */
  function explainSuggestion(driverStat, iso) {
    if (!driverStat) return 'Aucun conducteur disponible';
    const bal = formatBalance(driverStat.balance);
    const name = driverStat.member.shortName || driverStat.member.name;
    let timePart = '';
    if (!driverStat.lastDrivenDate) {
      timePart = "n’a pas encore conduit";
    } else {
      const daysAgo = Relais.diffDays(iso, driverStat.lastDrivenDate);
      if (daysAgo === 0) timePart = 'conduit déjà aujourd’hui';
      else if (daysAgo === 1) timePart = 'a conduit hier';
      else if (daysAgo > 1) timePart = "n’a pas conduit depuis " + daysAgo + ' jours';
      else timePart = 'conduira prochainement';
    }
    return name + ' a le solde le plus bas (' + bal + ' pts) et ' + timePart + '.';
  }

  /**
   * Returns previous workday's driver ids (used to avoid consecutive driving days).
   */
  function getPreviousDayDrivers(state, iso) {
    let cursor = Relais.addDays(iso, -1);
    for (let i = 0; i < 4; i++) {
      const d = state.days && state.days[cursor];
      if (d && (isTripAssigned(d.aller) || isTripAssigned(d.retour))) {
        const set = new Set();
        getTripDrivers(d.aller).forEach(id => set.add(id));
        getTripDrivers(d.retour).forEach(id => set.add(id));
        return Array.from(set);
      }
      cursor = Relais.addDays(cursor, -1);
    }
    return [];
  }

  /**
   * Picks fair driver(s) for a set of participant IDs, creating 1 or more cars
   * to respect each driver's seat capacity.
   */
  function pickCarsForParticipants(state, participantIds, noCarIds, statsInfo, iso, opts) {
    const options = opts || {};
    const avoidConsecutive = options.avoidConsecutiveDays !== false &&
      (state.settings ? state.settings.avoidConsecutiveDays : true);
    const prevDrivers = options.prevDayDrivers || (avoidConsecutive ? getPreviousDayDrivers(state, iso) : []);
    const blockedSet = new Set(noCarIds || []);

    const eligible = participantIds
      .map(id => getMemberById(state, id))
      .filter(m => m && !m.archived && m.canDrive && !blockedSet.has(m.id));

    if (participantIds.length === 0) {
      return { cars: [], unassignedIds: [], reason: 'Aucun participant présent.' };
    }
    if (eligible.length === 0) {
      return {
        cars: [],
        unassignedIds: [...participantIds],
        reason: 'Aucun conducteur disponible ce trajet (vérifiez les statuts « sans voiture »).'
      };
    }

    const scoreFor = (m) => {
      const st = statsInfo.statsMap[m.id];
      const base = st ? st.balance : 0;
      // Soft penalty for driving the previous day if someone else is close
      const streakPenalty = (avoidConsecutive && prevDrivers.includes(m.id) && eligible.length > 1) ? 1.6 : 0;
      const lastDate = st && st.lastDrivenDate ? st.lastDrivenDate : '0000-00-00';
      return { m, st, score: base + streakPenalty, rawBalance: base, lastDate };
    };

    const ranked = eligible.map(scoreFor).sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;
      if (a.rawBalance !== b.rawBalance) return a.rawBalance - b.rawBalance;
      if (a.lastDate !== b.lastDate) return a.lastDate.localeCompare(b.lastDate);
      // Prefer larger car when tied and >4 passengers
      if (participantIds.length > 4 && a.m.seats !== b.m.seats) return b.m.seats - a.m.seats;
      return a.m.name.localeCompare(b.m.name);
    });

    // Pick enough drivers to cover total seats
    const selected = [];
    let totalSeats = 0;
    for (const item of ranked) {
      selected.push(item.m);
      totalSeats += Math.max(1, Number(item.m.seats) || 4);
      if (totalSeats >= participantIds.length) break;
    }

    const driverIds = new Set(selected.map(m => m.id));
    const remainingPassengers = participantIds.filter(id => !driverIds.has(id));
    const cars = selected.map(m => ({
      id: Relais.uid('car'),
      driverId: m.id,
      passengerIds: []
    }));

    // Distribute passengers evenly while respecting seat capacity
    const unassigned = [];
    remainingPassengers.forEach(pid => {
      // Choose car with most free seats ratio (so 2 cars stay balanced)
      let bestCar = null;
      let bestFree = -1;
      for (let i = 0; i < cars.length; i++) {
        const cap = Math.max(0, (selected[i].seats || 4) - 1);
        const free = cap - cars[i].passengerIds.length;
        if (free > bestFree) {
          bestFree = free;
          bestCar = cars[i];
        }
      }
      if (bestCar && bestFree > 0) {
        bestCar.passengerIds.push(pid);
      } else {
        unassigned.push(pid);
      }
    });

    const primaryStat = statsInfo.statsMap[selected[0].id];
    let reason = '';
    if (selected.length === 1) {
      reason = explainSuggestion(primaryStat, iso);
      if (avoidConsecutive && prevDrivers.includes(selected[0].id) && eligible.length > 1) {
        reason += ' (conduisait aussi la veille, mais son solde est nettement le plus bas).';
      }
    } else {
      const names = selected.map(m => m.shortName || m.name).join(' et ');
      reason = participantIds.length + ' personnes présentes : ' + selected.length + ' voitures proposées (' + names + ') selon les soldes les plus bas.';
    }

    return { cars, unassignedIds: unassigned, reason };
  }

  /**
   * Simulates an auto-planned schedule for the given list of ISO dates
   * without mutating the original state. Returns proposed days + running stats.
   */
  function previewAutoPlan(state, dateList, opts) {
    const options = opts || {};
    const onlyUnassigned = options.onlyUnassigned !== false;
    const sameDriverAR = options.sameDriverAR !== undefined
      ? Boolean(options.sameDriverAR)
      : Boolean(state.settings && state.settings.sameDriverDefault);

    // Clone minimal state for simulation
    const simState = {
      members: state.members,
      settings: state.settings,
      days: {}
    };
    Object.keys(state.days || {}).forEach(k => {
      simState.days[k] = JSON.parse(JSON.stringify(state.days[k]));
    });

    const proposed = [];
    const sortedDates = [...dateList].sort();

    sortedDates.forEach(iso => {
      const existing = simState.days[iso]
        ? simState.days[iso]
        : Relais.createEmptyDay(iso, simState);
      simState.days[iso] = existing;

      const allerNeeds = !onlyUnassigned || !isTripAssigned(existing.aller);
      const retourNeeds = !onlyUnassigned || !isTripAssigned(existing.retour);

      const allerEditable = existing.aller.status === 'planned' && allerNeeds;
      const retourEditable = existing.retour.status === 'planned' && retourNeeds;

      if (!allerEditable && !retourEditable) {
        return;
      }

      const prevDrivers = getPreviousDayDrivers(simState, iso);
      let allerResult = null;
      let retourResult = null;

      if (allerEditable) {
        const statsBefore = computeStats(simState, { includePlanned: true });
        const participants = getTripParticipants(existing.aller);
        allerResult = pickCarsForParticipants(simState, participants, existing.aller.noCarIds, statsBefore, iso, {
          prevDayDrivers: prevDrivers
        });
        existing.aller.cars = allerResult.cars;
        existing.aller.unassignedIds = allerResult.unassignedIds;
      }

      if (retourEditable) {
        const allerParticipants = getTripParticipants(existing.aller);
        const retourParticipants = getTripParticipants(existing.retour);
        const allerDrivers = getTripDrivers(existing.aller);
        const canReuse = sameDriverAR &&
          allerDrivers.length > 0 &&
          allerDrivers.every(id => retourParticipants.includes(id) && !(existing.retour.noCarIds || []).includes(id)) &&
          sameParticipants(allerParticipants, retourParticipants);

        if (canReuse) {
          existing.retour.cars = existing.aller.cars.map(c => ({
            id: Relais.uid('car'),
            driverId: c.driverId,
            passengerIds: [...c.passengerIds]
          }));
          existing.retour.unassignedIds = [...existing.aller.unassignedIds];
          existing.sameDriverAR = true;
          retourResult = {
            cars: existing.retour.cars,
            unassignedIds: existing.retour.unassignedIds,
            reason: 'Même conducteur qu’à l’aller.'
          };
        } else {
          const statsAfterAller = computeStats(simState, { includePlanned: true });
          retourResult = pickCarsForParticipants(simState, retourParticipants, existing.retour.noCarIds, statsAfterAller, iso, {
            prevDayDrivers: prevDrivers
          });
          existing.retour.cars = retourResult.cars;
          existing.retour.unassignedIds = retourResult.unassignedIds;
          existing.sameDriverAR = false;
        }
      }

      proposed.push({
        date: iso,
        day: existing,
        allerChanged: allerEditable,
        retourChanged: retourEditable,
        allerReason: allerResult ? allerResult.reason : '',
        retourReason: retourResult ? retourResult.reason : ''
      });
    });

    const statsAfter = computeStats(simState, { includePlanned: true });
    return { proposed, simDays: simState.days, statsAfter };
  }

  function sameParticipants(a, b) {
    if (a.length !== b.length) return false;
    const sa = [...a].sort();
    const sb = [...b].sort();
    return sa.every((v, i) => v === sb[i]);
  }

  /**
   * Formats a clean plain-text weekly schedule for WhatsApp / Signal / Slack / SMS.
   */
  function formatWeekShareText(state, weekDates) {
    const lines = [];
    const first = Relais.formatDayMonth(weekDates[0]);
    const last = Relais.formatDayMonth(weekDates[weekDates.length - 1]);
    lines.push('Covoiturage — ' + (state.groupName || 'Groupe'));
    lines.push('Semaine du ' + first + ' au ' + last);
    lines.push('');

    weekDates.forEach(iso => {
      const day = state.days && state.days[iso];
      const label = Relais.formatDateShort(iso);
      if (!day || (!isTripAssigned(day.aller) && !isTripAssigned(day.retour))) {
        lines.push(label + ' : à planifier');
        return;
      }
      const fmtTrip = (trip) => {
        if (!trip || trip.status === 'cancelled') return 'annulé';
        if (!isTripAssigned(trip)) return 'non assigné';
        return trip.cars.map(c => {
          const drv = getMemberById(state, c.driverId);
          const drvName = drv ? drv.shortName || drv.name : '?';
          const passNames = (c.passengerIds || [])
            .map(pid => getMemberById(state, pid))
            .filter(Boolean)
            .map(m => m.shortName || m.name);
          return drvName + (passNames.length ? ' (avec ' + passNames.join(', ') + ')' : ' (seul)');
        }).join(' + ');
      };

      const allerStr = fmtTrip(day.aller);
      const retourStr = fmtTrip(day.retour);
      if (allerStr === retourStr) {
        lines.push(label + ' (A/R) : ' + allerStr);
      } else {
        lines.push(label + ' :');
        lines.push('  Aller  : ' + allerStr);
        lines.push('  Retour : ' + retourStr);
      }
    });

    const stats = computeStats(state, { includePlanned: false });
    if (stats.driverStats.length > 0) {
      lines.push('');
      lines.push('Équilibre actuel (sans argent) :');
      stats.orderedDrivers.forEach(s => {
        lines.push('  ' + (s.member.shortName || s.member.name) + ' : ' + formatBalance(s.balance) + ' pts (' + s.drivenCount + ' conduit' + (s.drivenCount > 1 ? 's' : '') + ')');
      });
    }
    return lines.join('\n');
  }

  function formatDayShareText(state, iso) {
    const day = state.days && state.days[iso];
    const lines = [
      'Covoiturage — ' + Relais.formatDateLong(iso),
      state.groupName ? state.groupName + (state.routeLabel ? ' · ' + state.routeLabel : '') : ''
    ].filter(Boolean);
    lines.push('');

    const fmtLeg = (name, time, trip) => {
      lines.push(name + (time ? ' (' + time + ')' : '') + ' :');
      if (!trip || trip.status === 'cancelled') {
        lines.push('  Trajet annulé');
        return;
      }
      if (!isTripAssigned(trip)) {
        lines.push('  Conducteur non assigné');
        return;
      }
      trip.cars.forEach((c, idx) => {
        const drv = getMemberById(state, c.driverId);
        const drvName = drv ? drv.name : '?';
        const passNames = (c.passengerIds || [])
          .map(pid => getMemberById(state, pid))
          .filter(Boolean)
          .map(m => m.shortName || m.name);
        const prefix = trip.cars.length > 1 ? '  Voiture ' + (idx + 1) + ' — ' : '  ';
        lines.push(prefix + drvName + ' conduit');
        if (passNames.length) lines.push('  Passagers : ' + passNames.join(', '));
      });
    };

    fmtLeg('Aller', state.settings.allerTime, day ? day.aller : null);
    lines.push('');
    fmtLeg('Retour', state.settings.retourTime, day ? day.retour : null);
    if (day && day.notes) {
      lines.push('');
      lines.push('Note : ' + day.notes);
    }
    return lines.join('\n');
  }

  Relais.fairness = {
    getActiveMembers,
    getMemberById,
    getTripParticipants,
    getTripDrivers,
    isTripAssigned,
    getTripOverflowCount,
    computeStats,
    formatBalance,
    getBalanceStatus,
    explainSuggestion,
    getPreviousDayDrivers,
    pickCarsForParticipants,
    previewAutoPlan,
    formatWeekShareText,
    formatDayShareText
  };
})(window);
