    /* ================= COSTANTI E STEMMA ================= */
    const STORAGE_KEY = 'SGA_MM_28_DATA_V3';
    const AUTH_TOKEN_KEY = 'SGA_MM_28_AUTH_TOKEN_V1';
    const AUTH_USER_KEY = 'SGA_MM_28_AUTH_USER_V1';
    const LOCAL_CREDS_KEY = 'SGA_MM_28_LOCAL_CREDS_V1';
    const DATA_HANDLE_DB = 'SGA_MM_28_LOCAL_DB';
    const DATA_HANDLE_STORE = 'handles';
    const DATA_HANDLE_KEY = 'data-folder';
    const DATA_FOLDER_NAME = 'SGA_Dati';
    const DATA_FILE_NAME = 'sga-data.json';
    const OFFICIAL_CREST_URL = '8431dbf5-f107-4a07-83ac-aab3895e554a.jpg';

    function getLocalCredentials() {
      try {
        const raw = localStorage.getItem(LOCAL_CREDS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.username && parsed.password) return parsed;
        }
      } catch (e) {}
      return { username: '', password: '' };
    }

    function setLocalCredentials(username, password) {
      localStorage.setItem(LOCAL_CREDS_KEY, JSON.stringify({ username, password }));
    }

    /* ================= GESTIONE AUTENTICAZIONE E DATABASE LOCALE ================= */
    function getAuthToken() {
      return sessionStorage.getItem(AUTH_TOKEN_KEY) || localStorage.getItem(AUTH_TOKEN_KEY) || '';
    }

    function setAuthSession(token, user) {
      if (token) {
        sessionStorage.setItem(AUTH_TOKEN_KEY, token);
        localStorage.setItem(AUTH_TOKEN_KEY, token);
        if (user) {
          sessionStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
          localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
        }
      } else {
        sessionStorage.removeItem(AUTH_TOKEN_KEY);
        sessionStorage.removeItem(AUTH_USER_KEY);
        localStorage.removeItem(AUTH_TOKEN_KEY);
        localStorage.removeItem(AUTH_USER_KEY);
      }
    }

    function checkAuthGate() {
      const gate = document.getElementById('authGate');
      if (!gate) return;
      let token = getAuthToken();
      if (token && !String(token).startsWith('local-')) {
        setAuthSession(null, null);
        token = '';
      }
      if (token) {
        gate.classList.add('hidden');
        try {
          const u = JSON.parse(sessionStorage.getItem(AUTH_USER_KEY) || localStorage.getItem(AUTH_USER_KEY) || '{}');
          const settingsUser = document.getElementById('settingsNewUser');
          if (settingsUser && u.username) settingsUser.value = u.username;
        } catch (e) {}
      } else {
        gate.classList.remove('hidden');
        const userField = document.getElementById('loginUserInput');
        if (userField) setTimeout(() => userField.focus(), 50);
      }
    }

    function handleLoginSubmit(event) {
      event.preventDefault();
      const userVal = (document.getElementById('loginUserInput').value || '').trim();
      const passVal = document.getElementById('loginPassInput').value || '';
      const errBox = document.getElementById('authErrorBox');
      const submitBtn = event.target.querySelector('button[type="submit"]');

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Verifica in corso...';
      }

      const creds = getLocalCredentials();
      if (userVal === creds.username && passVal === creds.password) {
        setAuthSession('local-' + Date.now(), { username: userVal });
        if (errBox) errBox.style.display = 'none';
        document.getElementById('loginPassInput').value = '';
        document.getElementById('authGate').classList.add('hidden');
        checkAuthGate();
        updateSaveStatus(dataFolderReady ? `● Cartella ${DATA_FOLDER_NAME}` : '● Solo browser');
        showToast('Accesso effettuato in modalità locale. Benvenuto!');
      } else {
        if (errBox) {
          errBox.textContent = 'Credenziali non valide. Verifica username e password.';
          errBox.style.display = 'block';
        }
        document.getElementById('loginPassInput').value = '';
        document.getElementById('loginPassInput').focus();
      }

      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Accedi al Sistema';
      }
    }

    function logoutSession() {
      setAuthSession(null, null);
      checkAuthGate();
      showToast('Sessione chiusa.');
    }

    async function updateAuthCredentials() {
      const newUser = (document.getElementById('settingsNewUser').value || '').trim();
      const newPass = (document.getElementById('settingsNewPass').value || '').trim();
      if (!newUser || newPass.length < 4) {
        showToast('Inserisci uno username valido e una password di almeno 4 caratteri.');
        return;
      }
      const token = getAuthToken();
      if (!token) {
        showToast('Sessione non valida. Effettua nuovamente il login.');
        return;
      }

      setLocalCredentials(newUser, newPass);
      setAuthSession(token, { username: newUser });
      document.getElementById('settingsNewPass').value = '';
      showToast('Credenziali aggiornate nella memoria locale!');
    }

    function renderCourseCrests() {
      const markup = `<img src="${OFFICIAL_CREST_URL}" alt="Stemma 28° Corso ANUBIS">`;
      const hEl = document.getElementById('headerCrestContainer');
      const cEl = document.getElementById('consegneCrestContainer');
      if (hEl) hEl.innerHTML = markup;
      if (cEl) cEl.innerHTML = markup;
    }

    const INITIAL_CADETS = [];

    const BOARD_COLUMNS = [
      { id: 'licenze', section: 1, title: 'LICENZE', subtitle: 'Licenze ordinarie / straordinarie', deducts: true },
      { id: 'ufo', section: 1, title: 'U.F.O.', subtitle: 'Uscita fuori ordinanza', deducts: true },
      { id: 'convalescenze', section: 1, title: 'CONVALESCENZE', subtitle: 'Ritorno convalescenza: 07:30', deducts: true },
      { id: 'degenze', section: 1, title: 'DEGENZE', subtitle: 'Rientro: 07:00', deducts: true },
      { id: 'infermeria', section: 1, title: 'INFERMERIA', subtitle: 'Visita / ambulatorio', deducts: false },
      { id: 'lic_future', section: 1, title: 'LIC. FUTURE', subtitle: 'Pianificate (non scala forza)', deducts: false },
      { id: 'ufo_future', section: 1, title: 'U.F.O. FUTURE', subtitle: 'Pianificate (non scala forza)', deducts: false },
      { id: 'sport_agg', section: 1, title: 'SPORT AGGIUNTIVO', subtitle: 'Es. Cognome - Nuoto - C', deducts: false },
      { id: 'concorsi', section: 1, title: 'CONCORSI', subtitle: 'Prove concorsuali', deducts: true },
      { id: 'lavanderia', section: 1, title: 'LAVANDERIA', subtitle: 'Servizio interno', deducts: false },

      { id: 'esenza_branda', section: 2, title: 'ESENZA BRANDA', subtitle: 'Esenzione riposo / branda', deducts: false },
      { id: 'esenza_aga', section: 2, title: 'ESENZA A.G.A.', subtitle: 'Attività Ginnico Addestrativa', deducts: false },
      { id: 'esenza_varie', section: 2, title: 'ESENZE VARIE', subtitle: 'Ortostatico / Esenza Nuoto', deducts: false },
      { id: 'isolamento', section: 2, title: 'ISOLAMENTO', subtitle: 'Quarantena / isolamento', deducts: true },
      { id: 'ric_infermeria', section: 2, title: 'RIC. INFERMERIA', subtitle: 'Ricoverati in infermeria', deducts: true },
      { id: 'comta', section: 2, title: 'C.O.M. TA / MARISPEDAL', subtitle: 'Commissione Medica / Ospedale', deducts: true },
      { id: 'missioni', section: 2, title: 'MISSIONI', subtitle: 'Fuori sede per servizio', deducts: true },
      { id: 'ospecives', section: 2, title: 'OSPECIVES', subtitle: 'Ospedale Civile / Visite', deducts: true },
      { id: 'barberia', section: 2, title: 'BARBERIA', subtitle: 'Servizio interno', deducts: false }
    ];

    const SQUAD_NAMES = ['ALFA', 'BRAVO', 'CHARLIE', 'DELTA', 'ECHO', 'FOXTROT', 'GOLF', 'HOTEL'];

    /* Organico reale ed esatto delle 8 Squadre di Guardia (ALFA = Squadra A ... HOTEL = Squadra H) ricavato dalle tre foto ufficiali */
    const DEFAULT_SQUADS_ROSTER = {};

    const GUARD_ROLES = [
      { group: 'C.d.G.\nPAL. ALL. 2', role: '1° PIANTONE P.A. 2' },
      { group: 'C.d.G.\nPAL. ALL. 2', role: '4° PIANTONE P.A. 2' },
      { group: 'C.d.G.\nPAL. ALL. 2', role: '6° PIANTONE P.A. 2' },
      { group: 'SEGRETARIO DI\nSERVIZIO 1', role: 'SEGRETARIO DI SERVIZIO 1' },
      { group: 'SEGRETARIO DI\nSERVIZIO 2', role: 'SEGRETARIO DI SERVIZIO 2' },
      { group: 'SEGRETARIO DI\nSERVIZIO 3', role: 'SEGRETARIO DI SERVIZIO 3' },
      { group: 'AREE RICREATIVE', role: 'AREE RICREATIVE' },
      { group: '20:00 / 23:59', role: 'C.d.G. P.P. 4° PIANTONE' },
      { group: '23:59 / 04:00', role: 'C.d.G. P.P. 5° PIANTONE' },
      { group: '13:00 / 16:30', role: 'C.d.G. P.P. SAB' },
      { group: '09:00 / 13:00', role: 'C.d.G. P.P. FESTIVI' },
      { group: 'INQUADRATORE 1', role: 'INQUADRATORE 1' },
      { group: 'INQUADRATORE 2', role: 'INQUADRATORE 2' },
      { group: 'INQUADRATORE 3', role: 'INQUADRATORE 3' },
      { group: 'INQUADRATORE 4', role: 'INQUADRATORE 4' },
      { group: 'INQUADRATORE 5', role: 'INQUADRATORE 5' },
      { group: 'PISCINA 1', role: 'PISCINA 1' },
      { group: 'PISCINA 2', role: 'PISCINA 2' },
      { group: 'DISPONIBILE 1', role: 'DISPONIBILE 1' },
      { group: 'DISPONIBILE 2', role: 'DISPONIBILE 2' },
      { group: 'DISPONIBILE 3', role: 'DISPONIBILE 3' },
      { group: 'DISPONIBILE 4', role: 'DISPONIBILE 4' },
      { group: 'DISPONIBILE 5', role: 'DISPONIBILE 5' },
      { group: 'DISPONIBILE 6', role: 'DISPONIBILE 6' },
      { group: 'DISPONIBILE 7', role: 'DISPONIBILE 7' },
      { group: 'DISPONIBILE 8', role: 'DISPONIBILE 8' },
      { group: 'DISPONIBILE 9', role: 'DISPONIBILE 9' },
      { group: 'DISPONIBILE 10', role: 'DISPONIBILE 10' },
      { group: 'DISPONIBILE 11', role: 'DISPONIBILE 11' },
      { group: 'DISPONIBILE 12', role: 'DISPONIBILE 12' },
      { group: 'DISPONIBILE 13', role: 'DISPONIBILE 13' },
      { group: 'DISPONIBILE 14', role: 'DISPONIBILE 14' },
      { group: 'DISPONIBILE 15', role: 'DISPONIBILE 15' },
      { group: 'INFERMIERE 1', role: 'INFERMIERE 1' },
      { group: 'INFERMIERE 2', role: 'INFERMIERE 2' },
      { group: 'INFERMIERE 3', role: 'INFERMIERE 3' }
    ];

    const WEEK_DAYS = ['DOMENICA', 'LUNEDI\'', 'MARTEDI\'', 'MERCOLEDI\'', 'GIOVEDI\'', 'VENERDI\'', 'SABATO'];

    let state = {
      cadets: [],
      columns: [],
      entries: [],
      squads: {},
      inquadratori: [],
      piscinaBrevettati: [],
      infermieri: [],
      currentGuard: null,
      guardArchive: [],
      currentConsegne: null,
      consegneArchive: []
    };

    let activeGuardPick = { rowIdx: 0, colIdx: 0 };
    let guardViewingSheetId = null;
    let dataFolderHandle = null;
    let dataFolderReady = false;
    let dataFolderSaveTimer = null;
    let dataFolderSaveQueue = Promise.resolve();

    function getGuardRoleCategory(rowIdx) {
      const roleObj = GUARD_ROLES[rowIdx];
      if (!roleObj) return 'STANDARD';
      if (roleObj.role.startsWith('INQUADRATORE')) return 'INQUADRATORE';
      if (roleObj.role.startsWith('PISCINA')) return 'PISCINA';
      if (roleObj.role.startsWith('INFERMIERE')) return 'INFERMIERE';
      return 'STANDARD';
    }

    function isCadetInquadratore(cadetId) {
      return Array.isArray(state.inquadratori) && state.inquadratori.includes(cadetId);
    }

    function isCadetBrevettatoPiscina(cadetId) {
      return Array.isArray(state.piscinaBrevettati) && state.piscinaBrevettati.includes(cadetId);
    }

    function isCadetInfermiere(cadetId) {
      return Array.isArray(state.infermieri) && state.infermieri.includes(cadetId);
    }

    function buildDefaultInfermieri(cadetsList) {
      return (cadetsList || INITIAL_CADETS)
        .filter(c => (c.categoria || '').toUpperCase() === 'SS/I')
        .map(c => c.id);
    }

    /* ================= TOAST & MODALE DI CONFERMA ================= */
    function showToast(msg) {
      const box = document.getElementById('toastBox');
      if (!box) return;
      box.textContent = msg;
      box.classList.add('show');
      clearTimeout(window._toastTimer);
      window._toastTimer = setTimeout(() => {
        box.classList.remove('show');
      }, 3000);
    }

    function openConfirmModal(message, onConfirm) {
      const modal = document.getElementById('confirmModal');
      const textEl = document.getElementById('confirmModalText');
      const btn = document.getElementById('confirmModalBtn');
      if (!modal || !textEl || !btn) return;
      textEl.textContent = message;
      btn.onclick = function() {
        closeModal('confirmModal');
        if (typeof onConfirm === 'function') onConfirm();
      };
      modal.classList.add('open');
    }

    function formatCadetShort(c) {
      if (!c) return '';
      const initials = (c.nome || '')
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map(part => part[0].toUpperCase() + '.')
        .join('');
      return `${c.cognome.toUpperCase()} ${initials}`.trim();
    }

    function getStandardGuardRoleCycle() {
      return GUARD_ROLES
        .map((_, rowIdx) => rowIdx)
        .filter(rowIdx => getGuardRoleCategory(rowIdx) === 'STANDARD')
        .reverse();
    }

    function getNextStandardGuardRoleIndex(lastRoleIdx) {
      const cycle = getStandardGuardRoleCycle();
      if (cycle.length === 0) return null;
      if (lastRoleIdx === null || lastRoleIdx === undefined) return cycle[0];
      const lastIndex = cycle.indexOf(lastRoleIdx);
      return cycle[(lastIndex < 0 ? 0 : lastIndex + 1) % cycle.length];
    }

    function normalizeGuardLabel(label) {
      return String(label || '').trim().replace(/\s+/g, ' ').toUpperCase();
    }

    function getGuardDayIso(sheet, colIdx) {
      const day = sheet.days && sheet.days[colIdx];
      if (day && /^\d{4}-\d{2}-\d{2}$/.test(day.iso || '')) return day.iso;
      if (day && /^\d{2}\/\d{2}\/\d{4}$/.test(day.date || '')) {
        const parts = day.date.split('/');
        return `${parts[2]}-${parts[1]}-${parts[0]}`;
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(sheet.startDate || '')) {
        const date = new Date(`${sheet.startDate}T00:00:00Z`);
        date.setUTCDate(date.getUTCDate() + colIdx);
        return date.toISOString().slice(0, 10);
      }
      return '';
    }

    function getGuardAssignmentEvents(archiveOnly = true, excludeCurrentArchiveCopy = false) {
      const labelToCadetId = new Map();
      const ambiguousLabels = new Set();
      state.cadets.forEach(c => {
        const label = normalizeGuardLabel(formatCadetShort(c));
        if (labelToCadetId.has(label)) {
          labelToCadetId.delete(label);
          ambiguousLabels.add(label);
        } else if (!ambiguousLabels.has(label)) {
          labelToCadetId.set(label, c.id);
        }
      });

      const events = [];
      const seenArchiveIds = new Set();
      const addSheetEvents = (sheet, source, sheetOrder) => {
        if (!sheet || !Array.isArray(sheet.days) || !Array.isArray(sheet.matrix)) return;
        if (source === 'archive') {
          if (excludeCurrentArchiveCopy && state.currentGuard && sheet.id === state.currentGuard.id) return;
          if (sheet.id && seenArchiveIds.has(sheet.id)) return;
          if (sheet.id) seenArchiveIds.add(sheet.id);
        }

        sheet.matrix.forEach((row, rowIdx) => {
          if (getGuardRoleCategory(rowIdx) !== 'STANDARD' || !Array.isArray(row)) return;
          row.forEach((value, colIdx) => {
            const label = normalizeGuardLabel(value);
            if (!label || label === '#N/D' || ambiguousLabels.has(label)) return;
            const cadetId = labelToCadetId.get(label);
            if (cadetId === undefined) return;
            events.push({
              cadetId,
              rowIdx,
              date: getGuardDayIso(sheet, colIdx),
              sheetOrder,
              colIdx
            });
          });
        });
      };

      state.guardArchive.forEach((sheet, idx) => addSheetEvents(sheet, 'archive', idx));
      if (!archiveOnly) addSheetEvents(state.currentGuard, 'current', state.guardArchive.length);
      return events.sort((a, b) =>
        a.date.localeCompare(b.date) ||
        a.rowIdx - b.rowIdx ||
        a.sheetOrder - b.sheetOrder ||
        a.colIdx - b.colIdx
      );
    }

    function getArchivedGuardRoleCounts() {
      const counts = new Map(state.cadets.map(c => [c.id, Array(GUARD_ROLES.length).fill(0)]));
      getGuardAssignmentEvents(true).forEach(event => {
        const cadetCounts = counts.get(event.cadetId);
        if (cadetCounts) cadetCounts[event.rowIdx]++;
      });
      return counts;
    }

    function getExpectedGuardRolesForCell(rowIdx, colIdx) {
      const sheet = state.currentGuard;
      const targetDate = sheet ? getGuardDayIso(sheet, colIdx) : '';
      const latestRoles = new Map();
      const events = getGuardAssignmentEvents(false, true);

      events.forEach(event => {
        if (!targetDate || !event.date || event.date > targetDate) return;
        if (event.date === targetDate && event.rowIdx >= rowIdx) return;
        latestRoles.set(event.cadetId, event.rowIdx);
      });

      return new Map(state.cadets.map(c => [
        c.id,
        getNextStandardGuardRoleIndex(latestRoles.has(c.id) ? latestRoles.get(c.id) : null)
      ]));
    }

    function buildDefaultSquads() {
      const squads = {};
      const byFullName = new Map();
      (state.cadets && state.cadets.length ? state.cadets : INITIAL_CADETS).forEach(c => {
        const key = `${c.cognome} ${c.nome}`.trim().toLowerCase();
        byFullName.set(key, c.id);
      });

      SQUAD_NAMES.forEach(sqName => {
        const namesList = DEFAULT_SQUADS_ROSTER[sqName] || [];
        squads[sqName] = namesList
          .map(fullName => byFullName.get(fullName.trim().toLowerCase()))
          .filter(id => id !== undefined);
      });
      return squads;
    }

    function buildEmptySquads() {
      const squads = {};
      SQUAD_NAMES.forEach(name => { squads[name] = []; });
      return squads;
    }

    function formatDateIT(isoDateStr) {
      if (!isoDateStr) return '';
      const parts = isoDateStr.split('-');
      if (parts.length !== 3) return isoDateStr;
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }

    function buildGuardArgomento(startIso, endIso, variant) {
      const s = formatDateIT(startIso);
      const e = formatDateIT(endIso);
      const v = (variant || '').trim();
      return `ARGOMENTO: GUARDIE 2ª CL. 28° N.MRS dal ${s} al ${e}${v ? ' - ' + v : ''}`;
    }

    function addDaysToIsoDate(isoDate, daysToAdd) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate || '')) return '';
      const date = new Date(`${isoDate}T12:00:00`);
      date.setDate(date.getDate() + daysToAdd);
      const yyyy = date.getFullYear();
      const mm = String(date.getMonth() + 1).padStart(2, '0');
      const dd = String(date.getDate()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd}`;
    }

    function getNextGuardStartDate() {
      const guard = state.currentGuard;
      const lastDayIdx = guard && Array.isArray(guard.days) ? guard.days.length - 1 : -1;
      const lastDate = guard && (guard.endDate || (lastDayIdx >= 0 ? getGuardDayIso(guard, lastDayIdx) : ''));
      if (lastDate) return addDaysToIsoDate(lastDate, 1);
      const today = new Date();
      return addDaysToIsoDate(
        `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`,
        0
      );
    }

    function getNextGuardSquad() {
      const guard = state.currentGuard;
      const days = guard && Array.isArray(guard.days) ? guard.days : [];
      const lastSquad = days.length ? days[days.length - 1].squad : '';
      const lastIndex = SQUAD_NAMES.indexOf(lastSquad);
      return lastIndex < 0 ? SQUAD_NAMES[0] : SQUAD_NAMES[(lastIndex + 1) % SQUAD_NAMES.length];
    }

    function buildDaysArrayFromRange(startIso, endIso, existingDays = [], firstSquad = null) {
      const start = new Date((startIso || '2026-12-01') + 'T12:00:00');
      let end = new Date((endIso || startIso || '2026-12-07') + 'T12:00:00');
      if (end < start) end = new Date(start);

      const existingDaysByDate = new Map(
        existingDays.filter(day => day && day.iso).map(day => [day.iso, day])
      );
      const firstSquadIndex = SQUAD_NAMES.indexOf(firstSquad);
      const defaultSquadOffset = firstSquadIndex < 0 ? 0 : firstSquadIndex;
      const days = [];
      let cursor = new Date(start);
      let idx = 0;
      while (cursor <= end && idx < 31) {
        const yyyy = cursor.getFullYear();
        const mm = String(cursor.getMonth() + 1).padStart(2, '0');
        const dd = String(cursor.getDate()).padStart(2, '0');
        const iso = `${yyyy}-${mm}-${dd}`;
        const jsDay = cursor.getDay();
        const previousDay = existingDaysByDate.get(iso);
        const prevSquad = previousDay
          ? previousDay.squad
          : SQUAD_NAMES[(defaultSquadOffset + idx) % SQUAD_NAMES.length];
        days.push({
          iso,
          squad: prevSquad,
          date: `${dd}/${mm}/${yyyy}`,
          weekday: WEEK_DAYS[jsDay],
          jsDay
        });
        cursor.setDate(cursor.getDate() + 1);
        idx++;
      }
      return days;
    }

    function buildEmptyGuardMatrix(days) {
      const numCols = days.length;
      return GUARD_ROLES.map(() => Array(numCols).fill(''));
    }

    function buildRotatedGuardMatrix(previousGuard, nextDays) {
      const matrix = buildEmptyGuardMatrix(nextDays);
      if (!previousGuard || !Array.isArray(previousGuard.days) || !Array.isArray(previousGuard.matrix)) return matrix;

      const previousColumnsByWeekday = new Map();
      previousGuard.days.forEach((day, colIdx) => {
        let weekday = day && Number.isInteger(day.jsDay) ? day.jsDay : null;
        if (weekday === null && day && day.iso) {
          weekday = new Date(`${day.iso}T12:00:00`).getDay();
        }
        if (weekday !== null) previousColumnsByWeekday.set(weekday, colIdx);
      });

      nextDays.forEach((day, nextColIdx) => {
        const previousColIdx = previousColumnsByWeekday.has(day.jsDay)
          ? previousColumnsByWeekday.get(day.jsDay)
          : (previousGuard.days.length === nextDays.length ? nextColIdx : -1);
        if (previousColIdx < 0) return;

        for (let rowIdx = 0; rowIdx < GUARD_ROLES.length; rowIdx++) {
          const value = previousGuard.matrix[rowIdx] && previousGuard.matrix[rowIdx][previousColIdx];
          if (!value) continue;
          const nextRowIdx = getGuardRoleCategory(rowIdx) === 'STANDARD'
            ? getNextStandardGuardRoleIndex(rowIdx)
            : rowIdx;
          if (nextRowIdx !== null) matrix[nextRowIdx][nextColIdx] = value;
        }
      });
      return matrix;
    }

    function buildGuardSheetFromConfig(argomento, startDateStr, endDateStr, variant, daySquads, signer) {
      const sIso = startDateStr || '2026-12-01';
      const eIso = endDateStr || '2026-12-07';
      const vStr = variant !== undefined ? variant : 'VAR. 1';
      const days = buildDaysArrayFromRange(sIso, eIso);
      days.forEach((d, idx) => {
        if (daySquads && daySquads[idx]) d.squad = daySquads[idx];
      });

      const matrix = buildEmptyGuardMatrix(days);

      return {
        id: 'grd_' + Date.now(),
        startDate: sIso,
        endDate: eIso,
        variant: vStr,
        argomento: argomento || buildGuardArgomento(sIso, eIso, vStr),
        signer: signer || 'IL COMANDANTE ALLA CLASSE\n(C.C. Gianluca PISANI)',
        days,
        matrix,
        updatedAt: new Date().toISOString()
      };
    }

    function buildDefaultConsegneSheet() { return { id: 'cs_' + Date.now(), area: '', dateLabel: '', subtitle: '', signer: '', rows: [], future: [], notes: '', permanent: '', updatedAt: new Date().toISOString() }; }

    /* ================= PERSISTENZA DATI LOCALE ================= */
    function applyLoadedData(parsed) {
      if (!parsed) return;
      if (Array.isArray(parsed.cadets) && parsed.cadets.length > 0) {
        state.cadets = parsed.cadets;
        state.columns = parsed.columns && parsed.columns.length ? parsed.columns : JSON.parse(JSON.stringify(BOARD_COLUMNS));
        state.entries = Array.isArray(parsed.entries) ? parsed.entries : [];
        if (parsed.squadsVersion === 'V3_PHOTO_EXACT' && parsed.squads) {
          state.squads = buildEmptySquads();
          SQUAD_NAMES.forEach(sq => {
            if (Array.isArray(parsed.squads[sq])) state.squads[sq] = parsed.squads[sq];
          });
        } else {
          state.squads = buildDefaultSquads();
        }
        state.inquadratori = Array.isArray(parsed.inquadratori) ? parsed.inquadratori : [];
        state.piscinaBrevettati = Array.isArray(parsed.piscinaBrevettati) ? parsed.piscinaBrevettati : [];
        state.infermieri = Array.isArray(parsed.infermieri) && parsed.infermieri.length > 0
          ? parsed.infermieri
          : buildDefaultInfermieri(state.cadets);
        state.squadsVersion = 'V3_PHOTO_EXACT';
        state.currentGuard = parsed.currentGuard || buildGuardSheetFromConfig(
          null,
          '2026-12-01',
          '2026-12-07',
          'VAR. 1',
          SQUAD_NAMES,
          'IL COMANDANTE ALLA CLASSE\n(C.C. Gianluca PISANI)'
        );
        if (state.currentGuard && Array.isArray(state.currentGuard.matrix)) {
          const numCols = state.currentGuard.days.length;
          while (state.currentGuard.matrix.length < GUARD_ROLES.length) {
            state.currentGuard.matrix.push(Array(numCols).fill(''));
          }
        }
        state.guardArchive = Array.isArray(parsed.guardArchive) ? parsed.guardArchive : [];
        state.currentConsegne = parsed.currentConsegne || buildDefaultConsegneSheet();
        state.consegneArchive = Array.isArray(parsed.consegneArchive) ? parsed.consegneArchive : [];
      }
    }

    function initDefaultState() {
      state.cadets = JSON.parse(JSON.stringify(INITIAL_CADETS));
      state.columns = JSON.parse(JSON.stringify(BOARD_COLUMNS));
      state.entries = [];
      state.squads = buildDefaultSquads();
      state.inquadratori = [];
      state.piscinaBrevettati = [];
      state.infermieri = buildDefaultInfermieri(state.cadets);
      state.squadsVersion = 'V3_PHOTO_EXACT';
      state.currentGuard = buildGuardSheetFromConfig(
        null,
        '2026-12-01',
        '2026-12-07',
        'VAR. 1',
        SQUAD_NAMES,
        'IL COMANDANTE ALLA CLASSE\n(C.C. Gianluca PISANI)'
      );
      state.guardArchive = [];
      state.currentConsegne = buildDefaultConsegneSheet();
      state.consegneArchive = [];
    }

    function loadState() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.cadets) && parsed.cadets.length > 0) {
            applyLoadedData(parsed);
            return;
          }
        }
      } catch (e) {
        console.warn('Errore lettura cache locale:', e);
      }
      initDefaultState();
    }

    function updateSaveStatus(message, syncing = false) {
      const pill = document.getElementById('saveStatus');
      if (!pill) return;
      const warning = /Errore|Ricollega/.test(message);
      pill.className = syncing ? 'save-pill syncing' : (warning ? 'save-pill warning' : 'save-pill');
      pill.textContent = message;
    }

    function openDataHandleDatabase() {
      return new Promise((resolve, reject) => {
        const request = indexedDB.open(DATA_HANDLE_DB, 1);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(DATA_HANDLE_STORE)) {
            db.createObjectStore(DATA_HANDLE_STORE);
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error('Impossibile aprire l’archivio dei permessi.'));
      });
    }

    async function storeDataFolderHandle(handle) {
      const db = await openDataHandleDatabase();
      return new Promise((resolve, reject) => {
        const transaction = db.transaction(DATA_HANDLE_STORE, 'readwrite');
        transaction.objectStore(DATA_HANDLE_STORE).put(handle, DATA_HANDLE_KEY);
        transaction.oncomplete = () => {
          db.close();
          resolve();
        };
        transaction.onerror = () => {
          const error = transaction.error || new Error('Impossibile memorizzare la cartella dati.');
          db.close();
          reject(error);
        };
        transaction.onabort = () => {
          const error = transaction.error || new Error('Salvataggio del permesso della cartella annullato.');
          db.close();
          reject(error);
        };
      });
    }

    async function getStoredDataFolderHandle() {
      const db = await openDataHandleDatabase();
      return new Promise((resolve, reject) => {
        const transaction = db.transaction(DATA_HANDLE_STORE, 'readonly');
        const request = transaction.objectStore(DATA_HANDLE_STORE).get(DATA_HANDLE_KEY);
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error || new Error('Impossibile leggere la cartella dati memorizzata.'));
        transaction.oncomplete = () => db.close();
        transaction.onerror = () => {
          db.close();
          reject(transaction.error || new Error('Impossibile leggere la cartella dati memorizzata.'));
        };
      });
    }

    function getDataFilePayload(parsed) {
      let payload = parsed;
      if (parsed && parsed.format === 'sga-local-db') {
        if (parsed.version !== 1) {
          throw new Error(`Versione archivio non supportata: ${parsed.version}.`);
        }
        payload = parsed.data;
      }
      if (!payload || !Array.isArray(payload.cadets) || payload.cadets.length === 0) {
        throw new Error('Il file archivio non contiene dati SGA validi.');
      }
      return payload;
    }

    function serializeDataFile() {
      return JSON.stringify({
        format: 'sga-local-db',
        version: 1,
        savedAt: new Date().toISOString(),
        data: state
      }, null, 2);
    }

    async function readDataFolderFile(handle) {
      let fileHandle;
      try {
        fileHandle = await handle.getFileHandle(DATA_FILE_NAME);
      } catch (error) {
        if (error.name === 'NotFoundError') return null;
        throw error;
      }
      const file = await fileHandle.getFile();
      if (file.size === 0) return null;
      let parsed;
      try {
        parsed = JSON.parse(await file.text());
      } catch (error) {
        throw new Error(`Il file ${DATA_FILE_NAME} non contiene JSON valido.`);
      }
      return getDataFilePayload(parsed);
    }

    async function writeDataFolderFile(handle, serializedData) {
      const fileHandle = await handle.getFileHandle(DATA_FILE_NAME, { create: true });
      const writable = await fileHandle.createWritable();
      try {
        await writable.write(serializedData);
        await writable.close();
      } catch (error) {
        await writable.abort();
        throw error;
      }
    }

    function scheduleDataFolderSave() {
      if (!dataFolderReady || !dataFolderHandle) return;
      clearTimeout(dataFolderSaveTimer);
      const targetHandle = dataFolderHandle;
      dataFolderSaveTimer = setTimeout(() => {
        const snapshot = serializeDataFile();
        updateSaveStatus('● Salvataggio cartella…', true);
        dataFolderSaveQueue = dataFolderSaveQueue
          .then(() => writeDataFolderFile(targetHandle, snapshot))
          .then(() => {
            if (dataFolderHandle === targetHandle) {
              updateSaveStatus(`● Salvato in ${DATA_FOLDER_NAME}`);
            }
          })
          .catch(error => {
            console.error('Errore salvataggio archivio locale:', error);
            if (dataFolderHandle === targetHandle) {
              updateSaveStatus('● Errore archivio locale');
              showToast(`Errore nel salvataggio in ${DATA_FILE_NAME}. La copia nel browser è ancora disponibile.`);
            }
          });
      }, 350);
    }

    async function flushDataFolderSave() {
      if (dataFolderSaveTimer) {
        clearTimeout(dataFolderSaveTimer);
        dataFolderSaveTimer = null;
      }
      if (!dataFolderReady || !dataFolderHandle) return;
      const targetHandle = dataFolderHandle;
      const snapshot = serializeDataFile();
      dataFolderSaveQueue = dataFolderSaveQueue.then(() => writeDataFolderFile(targetHandle, snapshot));
      await dataFolderSaveQueue;
      if (dataFolderHandle === targetHandle) {
        updateSaveStatus(`● Salvato in ${DATA_FOLDER_NAME}`);
      }
    }

    function renderDataPersistence() {
      const button = document.getElementById('btnDataFolder');
      if (button) {
        button.textContent = dataFolderReady ? `📂 ${DATA_FOLDER_NAME}` : '📁 Cartella dati';
      }
    }

    async function restoreSavedDataFolder() {
      if (!window.indexedDB || !window.showDirectoryPicker) return;
      const handle = await getStoredDataFolderHandle();
      if (!handle) {
        updateSaveStatus('● Solo browser');
        return;
      }
      dataFolderHandle = handle;
      const permission = await handle.queryPermission({ mode: 'readwrite' });
      if (permission !== 'granted') {
        updateSaveStatus('● Ricollega cartella');
        showToast('Ricollega la cartella dati per caricare e salvare il file locale.');
        return;
      }
      const payload = await readDataFolderFile(handle);
      if (payload) {
        applyLoadedData(payload);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch (error) {
          console.error('Impossibile aggiornare la copia nel browser:', error);
          showToast('Archivio caricato dalla cartella, ma la copia nel browser non è stata aggiornata.');
        }
      }
      dataFolderReady = true;
      if (!payload) await flushDataFolderSave();
      updateSaveStatus(`● Salvato in ${DATA_FOLDER_NAME}`);
      renderDataPersistence();
    }

    async function selectDataFolder() {
      if (!window.showDirectoryPicker) {
        showToast('Il browser non supporta la scrittura diretta nelle cartelle. Usa Chrome o Edge aggiornati.');
        return;
      }
      try {
        await flushDataFolderSave();
        const parentHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
        const handle = parentHandle.name === DATA_FOLDER_NAME
          ? parentHandle
          : await parentHandle.getDirectoryHandle(DATA_FOLDER_NAME, { create: true });
        const permission = await handle.requestPermission({ mode: 'readwrite' });
        if (permission !== 'granted') {
          showToast('Permesso di scrittura negato: la cartella dati non è stata collegata.');
          return;
        }

        const payload = await readDataFolderFile(handle);
        if (payload && !window.confirm(`La cartella ${DATA_FOLDER_NAME} contiene già un archivio. Vuoi caricarlo? I dati attualmente aperti nel browser saranno sostituiti.`)) {
          return;
        }

        await storeDataFolderHandle(handle);
        dataFolderHandle = handle;
        dataFolderReady = true;
        if (payload) {
          const currentCache = localStorage.getItem(STORAGE_KEY);
          if (currentCache) localStorage.setItem(`${STORAGE_KEY}_BEFORE_FOLDER_IMPORT`, currentCache);
          applyLoadedData(payload);
          saveState();
          await flushDataFolderSave();
        } else {
          await flushDataFolderSave();
        }

        renderDataPersistence();
        renderHub();
        renderBoard();
        renderRoster();
        renderGuardView();
        renderConsegneView();
        showToast(`Archivio collegato: tutti i dati sono salvati in ${DATA_FOLDER_NAME}/${DATA_FILE_NAME}.`);
      } catch (error) {
        if (error.name === 'AbortError') return;
        console.error('Errore collegamento cartella dati:', error);
        dataFolderReady = false;
        updateSaveStatus('● Errore cartella dati');
        showToast(`Impossibile collegare la cartella dati: ${error.message || 'errore di accesso'}. La copia nel browser è conservata.`);
      }
    }

    async function syncFromDatabase() {
      if (!getAuthToken()) return;
      if (dataFolderReady && dataFolderHandle) {
        const payload = await readDataFolderFile(dataFolderHandle);
        if (!payload) throw new Error(`Il file ${DATA_FILE_NAME} non contiene dati.`);
        applyLoadedData(payload);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } else {
        loadState();
      }
      renderHub();
      renderBoard();
      renderRoster();
      renderGuardView();
      renderConsegneView();
      updateSaveStatus(dataFolderReady ? `● Archivio ${DATA_FOLDER_NAME}` : '● Solo browser');
      showToast(dataFolderReady ? 'Dati ricaricati dalla cartella locale.' : 'Dati aggiornati dalla memoria locale del browser.');
    }

    async function manualSyncFromDatabase() {
      try {
        await syncFromDatabase();
      } catch (error) {
        console.error('Errore sincronizzazione archivio locale:', error);
        showToast(`Impossibile ricaricare i dati: ${error.message || 'errore di lettura'}.`);
      }
    }

    function saveState() {
      let browserSaved = false;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        browserSaved = true;
      } catch (error) {
        console.error('Errore salvataggio copia browser:', error);
        showToast('Impossibile salvare la copia nel browser.');
      }
      if (dataFolderReady && dataFolderHandle) {
        scheduleDataFolderSave();
      } else if (browserSaved) {
        updateSaveStatus('● Salvato nel browser');
      }
    }

    /* ================= NAVIGAZIONE, OROLOGIO E STAMPA ================= */
    function updateClock() {
      const now = new Date();
      const str = now.toLocaleDateString('it-IT', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }) +
                  ' • ' + now.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const el = document.getElementById('clockDisplay');
      if (el) el.textContent = str.toUpperCase();
    }

    function switchTab(tabName) {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tabName));
      document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + tabName));
      if (tabName === 'report') generateReportText();
      if (tabName === 'anagrafica') renderRoster();
      if (tabName === 'lavagna') renderBoard();
      if (tabName === 'hub') renderHub();
      if (tabName === 'guardie') renderGuardView();
      if (tabName === 'consegne') renderConsegneView();
    }

    function printSection(sectionName) {
      document.body.classList.remove('print-lavagna', 'print-guardie', 'print-consegne');
      document.body.classList.add('print-' + sectionName);
      window.print();
    }

    /* ================= STATO ALLIEVI E HUB ================= */
    function getColMap() {
      const map = {};
      state.columns.forEach(c => map[c.id] = c);
      return map;
    }

    function getCadetSquad(cadetId) {
      for (const sqName of SQUAD_NAMES) {
        if (state.squads[sqName] && state.squads[sqName].includes(cadetId)) {
          return sqName;
        }
      }
      return '—';
    }

    function getCadetStatus(cadetId) {
      const colMap = getColMap();
      const cadetEntries = state.entries.filter(e => e.cadetId === cadetId);
      if (cadetEntries.length === 0) {
        return { type: 'PRESENT', label: 'Presente in Sede', entries: [] };
      }
      const isAbsent = cadetEntries.some(e => colMap[e.colId] && colMap[e.colId].deducts);
      const labels = cadetEntries.map(e => {
        const col = colMap[e.colId];
        return (col ? col.title : e.colId) + (e.note ? ' (' + e.note + ')' : '');
      });
      return {
        type: isAbsent ? 'ABSENT' : 'INTERNAL',
        label: labels.join(' | '),
        entries: cadetEntries
      };
    }

    function renderHub() {
      const total = state.cadets.length;
      let absentCount = 0;
      let internalCount = 0;

      const catStats = {};
      state.cadets.forEach(c => {
        if (!catStats[c.categoria]) {
          catStats[c.categoria] = { total: 0, present: 0, absent: 0, internal: 0 };
        }
        catStats[c.categoria].total++;
        const st = getCadetStatus(c.id);
        if (st.type === 'ABSENT') {
          absentCount++;
          catStats[c.categoria].absent++;
        } else if (st.type === 'INTERNAL') {
          internalCount++;
          catStats[c.categoria].internal++;
          catStats[c.categoria].present++;
        } else {
          catStats[c.categoria].present++;
        }
      });

      const presentCount = total - absentCount;
      const pct = total > 0 ? ((presentCount / total) * 100).toFixed(1) : '0.0';

      document.getElementById('kpiTotal').textContent = total;
      document.getElementById('kpiPresent').textContent = presentCount;
      document.getElementById('kpiPresentSub').textContent = pct + '% della forza effettiva';
      document.getElementById('kpiAbsent').textContent = absentCount;
      document.getElementById('kpiInternal').textContent = internalCount;

      const tbody = document.getElementById('catSummaryBody');
      tbody.innerHTML = '';
      Object.keys(catStats).sort().forEach(cat => {
        const s = catStats[cat];
        const availPct = s.total > 0 ? Math.round((s.present / s.total) * 100) : 100;
        const tr = document.createElement('tr');
        tr.className = 'cat-row';
        tr.onclick = () => {
          document.getElementById('rosterCatFilter').value = cat;
          switchTab('anagrafica');
        };
        tr.innerHTML = `
          <td><span class="badge badge-cat">${escapeHtml(cat)}</span></td>
          <td style="font-family:var(--font-mono); font-weight:700;">${s.total}</td>
          <td style="font-family:var(--font-mono); color:var(--green); font-weight:700;">${s.present}</td>
          <td style="font-family:var(--font-mono); color:${s.absent > 0 ? 'var(--red)' : 'var(--text-muted)'}; font-weight:700;">${s.absent}</td>
          <td style="font-family:var(--font-mono); color:${s.internal > 0 ? 'var(--amber)' : 'var(--text-muted)'};">${s.internal}</td>
          <td style="font-family:var(--font-mono); font-size:12px;">${availPct}%</td>
        `;
        tbody.appendChild(tr);
      });

      const summaryBox = document.getElementById('hubBoardSummary');
      if (state.entries.length === 0) {
        summaryBox.innerHTML = '<div style="padding:10px 0; color:var(--text-muted);">Nessun allievo registrato sulla lavagna. Tutti i ' + total + ' allievi risultano presenti in sede.</div>';
      } else {
        const grouped = {};
        state.entries.forEach(e => {
          grouped[e.colId] = (grouped[e.colId] || 0) + 1;
        });
        let html = '<div style="display:flex; flex-wrap:wrap; gap:8px;">';
        state.columns.forEach(col => {
          if (grouped[col.id]) {
            html += `<div style="background:var(--navy-850); border:1px solid var(--border); padding:6px 10px; border-radius:6px; font-size:12px;">
              <strong style="color:${col.deducts ? 'var(--red)' : 'var(--amber)'}">${escapeHtml(col.title)}:</strong>
              <span style="font-family:var(--font-mono); font-weight:700;">${grouped[col.id]}</span>
            </div>`;
          }
        });
        html += '</div>';
        summaryBox.innerHTML = html;
      }

      renderHubSearch();
    }

    function renderHubSearch() {
      const q = document.getElementById('hubQuickSearch').value.trim().toLowerCase();
      const container = document.getElementById('hubSearchResults');
      if (q.length < 2) {
        container.innerHTML = '<div style="font-size:12px; color:var(--text-muted); padding:6px 2px;">Inserisci almeno 2 caratteri per cercare un allievo e registrarlo sulla lavagna.</div>';
        return;
      }
      const matches = state.cadets.filter(c =>
        c.cognome.toLowerCase().includes(q) ||
        c.nome.toLowerCase().includes(q) ||
        c.categoria.toLowerCase().includes(q) ||
        (c.matricola && c.matricola.toLowerCase().includes(q))
      ).slice(0, 8);

      if (matches.length === 0) {
        container.innerHTML = '<div style="font-size:12px; color:var(--text-muted); padding:6px 2px;">Nessun allievo trovato.</div>';
        return;
      }

      container.innerHTML = matches.map(c => {
        const st = getCadetStatus(c.id);
        const badgeClass = st.type === 'ABSENT' ? 'badge-absent' : (st.type === 'INTERNAL' ? 'badge-internal' : 'badge-present');
        return `
          <div class="search-item">
            <div>
              <span class="badge badge-cat">${escapeHtml(c.categoria)}</span>
              <strong style="margin-left:6px;">${escapeHtml(c.cognome)} ${escapeHtml(c.nome)}</strong>
              <span style="font-size:11px; color:var(--gold-400); margin-left:6px;">[Sq. ${getCadetSquad(c.id)}]</span>
              <div style="margin-top:4px;"><span class="badge ${badgeClass}">${escapeHtml(st.label)}</span></div>
            </div>
            <button class="btn btn-sm btn-gold" onclick="openAssignModal(${c.id})">+ Lavagna</button>
          </div>
        `;
      }).join('');
    }

    /* ================= LAVAGNA DIGITALE ================= */
    function renderBoard() {
      const filterQ = document.getElementById('boardFilterInput').value.trim().toLowerCase();
      const grid1 = document.getElementById('boardGrid1');
      const grid2 = document.getElementById('boardGrid2');
      grid1.innerHTML = '';
      grid2.innerHTML = '';

      const cadetMap = {};
      state.cadets.forEach(c => cadetMap[c.id] = c);

      state.columns.forEach(col => {
        const colEntries = state.entries.filter(e => e.colId === col.id).filter(e => {
          if (!filterQ) return true;
          const c = cadetMap[e.cadetId];
          if (!c) return false;
          return c.cognome.toLowerCase().includes(filterQ) ||
                 c.nome.toLowerCase().includes(filterQ) ||
                 c.categoria.toLowerCase().includes(filterQ) ||
                 (e.note && e.note.toLowerCase().includes(filterQ));
        });

        const card = document.createElement('div');
        card.className = 'board-col ' + (col.deducts ? 'deducts' : 'internal');

        let listHtml = '';
        if (colEntries.length === 0) {
          listHtml = '<div class="board-empty">Nessun nominativo</div>';
        } else {
          listHtml = colEntries.map(e => {
            const c = cadetMap[e.cadetId];
            const fullName = c ? `${c.cognome} ${c.nome}` : 'Allievo #' + e.cadetId;
            const cat = c ? c.categoria : '';
            return `
              <div class="entry-card">
                <div class="entry-top">
                  <span class="entry-name">${escapeHtml(fullName)}</span>
                  <span class="badge badge-cat">${escapeHtml(cat)}</span>
                </div>
                ${e.note ? `<div class="entry-note">${escapeHtml(e.note)}</div>` : ''}
                <div class="entry-actions">
                  <button class="btn btn-sm" onclick="openNoteModal('${e.id}')">Nota</button>
                  <button class="btn btn-sm btn-green" onclick="removeEntry('${e.id}')">✓ Rientro</button>
                </div>
              </div>
            `;
          }).join('');
        }

        card.innerHTML = `
          <div class="board-col-head">
            <span class="board-col-title">${escapeHtml(col.title)}</span>
            <span class="board-count">${colEntries.length}</span>
          </div>
          <div class="board-col-sub">
            <span>${escapeHtml(col.subtitle)}</span>
            <button class="deduct-toggle ${col.deducts ? 'active-red' : 'active-amber'}"
                    onclick="toggleColDeducts('${col.id}')">
              ${col.deducts ? 'Scala Forza' : 'Non Scala'}
            </button>
          </div>
          <div class="board-list">${listHtml}</div>
          <div class="board-col-foot">
            <button class="btn btn-sm" onclick="openAssignModal(null, '${col.id}')">+ Aggiungi Allievo</button>
          </div>
        `;

        if (col.section === 1) grid1.appendChild(card);
        else grid2.appendChild(card);
      });
    }

    function toggleColDeducts(colId) {
      const col = state.columns.find(c => c.id === colId);
      if (col) {
        col.deducts = !col.deducts;
        saveState();
        renderBoard();
        renderHub();
      }
    }

    function removeEntry(entryId) {
      state.entries = state.entries.filter(e => e.id !== entryId);
      saveState();
      renderBoard();
      renderHub();
      renderRoster();
      showToast('Rientro registrato sulla lavagna.');
    }

    function openNoteModal(entryId) {
      const entry = state.entries.find(e => e.id === entryId);
      if (!entry) return;
      document.getElementById('editNoteEntryId').value = entry.id;
      document.getElementById('editNoteInput').value = entry.note || '';
      document.getElementById('noteModal').classList.add('open');
      document.getElementById('editNoteInput').focus();
    }

    function saveEntryNote() {
      const entryId = document.getElementById('editNoteEntryId').value;
      const entry = state.entries.find(e => e.id === entryId);
      if (entry) {
        entry.note = document.getElementById('editNoteInput').value.trim();
        saveState();
        renderBoard();
        renderHub();
        showToast('Annotazione aggiornata.');
      }
      closeModal('noteModal');
    }

    function requestClearEntireBoard() {
      if (state.entries.length === 0) return;
      openConfirmModal('Confermi di voler svuotare completamente tutta la lavagna?', function() {
        state.entries = [];
        saveState();
        renderBoard();
        renderHub();
        renderRoster();
        showToast('Lavagna svuotata completamente.');
      });
    }

    function openAssignModal(preselectCadetId = null, preselectColId = null) {
      const colSelect = document.getElementById('assignColSelect');
      colSelect.innerHTML = state.columns.map(c =>
        `<option value="${c.id}">${escapeHtml(c.title)} (${c.deducts ? 'Scala Forza' : 'Non Scala'})</option>`
      ).join('');
      if (preselectColId) colSelect.value = preselectColId;

      document.getElementById('assignSearchInput').value = '';
      document.getElementById('assignNoteInput').value = '';
      filterAssignSelect(preselectCadetId);

      document.getElementById('assignModal').classList.add('open');
    }

    function filterAssignSelect(preselectCadetId = null) {
      const q = document.getElementById('assignSearchInput').value.trim().toLowerCase();
      const sel = document.getElementById('assignCadetSelect');
      const filtered = state.cadets.filter(c =>
        !q || c.cognome.toLowerCase().includes(q) || c.nome.toLowerCase().includes(q) || c.categoria.toLowerCase().includes(q)
      );
      sel.innerHTML = filtered.map(c =>
        `<option value="${c.id}">${escapeHtml(c.cognome)} ${escapeHtml(c.nome)} — [${escapeHtml(c.categoria)}]</option>`
      ).join('');
      if (preselectCadetId) {
        sel.value = String(preselectCadetId);
      } else if (filtered.length > 0) {
        sel.selectedIndex = 0;
      }
    }

    function saveAssignment() {
      const cadetId = parseInt(document.getElementById('assignCadetSelect').value, 10);
      const colId = document.getElementById('assignColSelect').value;
      const note = document.getElementById('assignNoteInput').value.trim();

      if (!cadetId || !colId) {
        showToast('Seleziona un allievo e una colonna della lavagna.');
        return;
      }

      state.entries.push({
        id: 'ent_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        cadetId: cadetId,
        colId: colId,
        note: note,
        createdAt: new Date().toISOString()
      });

      saveState();
      closeModal('assignModal');
      renderBoard();
      renderHub();
      renderRoster();
      showToast('Movimento registrato sulla lavagna.');
    }

    /* ================= ANAGRAFICA ================= */
    function populateCategoryFilters() {
      const cats = Array.from(new Set(state.cadets.map(c => c.categoria))).sort();
      const sel = document.getElementById('rosterCatFilter');
      const current = sel.value;
      sel.innerHTML = '<option value="ALL">Tutte le Categorie (' + cats.length + ')</option>' +
        cats.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
      if (cats.includes(current)) sel.value = current;

      const dl = document.getElementById('catDatalist');
      dl.innerHTML = cats.map(c => `<option value="${escapeHtml(c)}">`).join('');
    }

    function renderRoster() {
      populateCategoryFilters();
      const q = document.getElementById('rosterSearch').value.trim().toLowerCase();
      const catFilter = document.getElementById('rosterCatFilter').value;
      const statusFilter = document.getElementById('rosterStatusFilter').value;

      const filtered = state.cadets.filter(c => {
        if (catFilter !== 'ALL' && c.categoria !== catFilter) return false;
        const st = getCadetStatus(c.id);
        if (statusFilter !== 'ALL' && st.type !== statusFilter) return false;
        if (q) {
          const match = c.cognome.toLowerCase().includes(q) ||
                        c.nome.toLowerCase().includes(q) ||
                        c.categoria.toLowerCase().includes(q) ||
                        (c.matricola && c.matricola.toLowerCase().includes(q));
          if (!match) return false;
        }
        return true;
      });

      document.getElementById('rosterCount').textContent = filtered.length + ' / ' + state.cadets.length;

      const tbody = document.getElementById('rosterBody');
      tbody.innerHTML = filtered.map((c, idx) => {
        const st = getCadetStatus(c.id);
        const badgeClass = st.type === 'ABSENT' ? 'badge-absent' : (st.type === 'INTERNAL' ? 'badge-internal' : 'badge-present');
        return `
          <tr>
            <td style="font-family:var(--font-mono); color:var(--text-muted);">${idx + 1}</td>
            <td><span class="badge badge-cat">${escapeHtml(c.categoria)}</span></td>
            <td style="font-weight:700;">${escapeHtml(c.cognome)}</td>
            <td>${escapeHtml(c.nome)}</td>
            <td style="font-family:var(--font-mono); font-size:12px; color:${c.matricola ? 'var(--gold-400)' : 'var(--text-muted)'};">
              ${c.matricola ? escapeHtml(c.matricola) : '—'}
            </td>
            <td>
              <span class="badge badge-cat">${getCadetSquad(c.id)}</span>
              ${isCadetInquadratore(c.id) ? '<span class="role-tag-inq" title="Squadra Inquadratori">INQ</span>' : ''}
              ${isCadetBrevettatoPiscina(c.id) ? '<span class="role-tag-pisc" title="Brevettato Piscina">PISC</span>' : ''}
              ${isCadetInfermiere(c.id) ? '<span class="role-tag-inf" title="Specializzato Infermiere (SS/I)">INF</span>' : ''}
            </td>
            <td><span class="badge ${badgeClass}">${escapeHtml(st.label)}</span></td>
            <td style="text-align:right; white-space:nowrap;">
              <button class="btn btn-sm" onclick="openCadetModal(${c.id})">Modifica</button>
              <button class="btn btn-sm btn-gold" onclick="openAssignModal(${c.id})">+ Lavagna</button>
              <button class="btn btn-sm btn-red" onclick="requestDeleteCadet(${c.id})">✕</button>
            </td>
          </tr>
        `;
      }).join('');
    }

    function openCadetModal(cadetId = null) {
      populateCategoryFilters();
      if (cadetId) {
        const c = state.cadets.find(x => x.id === cadetId);
        if (!c) return;
        document.getElementById('cadetModalTitle').textContent = 'Modifica Scheda Allievo';
        document.getElementById('editCadetId').value = c.id;
        document.getElementById('editCadetCat').value = c.categoria;
        document.getElementById('editCadetSurname').value = c.cognome;
        document.getElementById('editCadetName').value = c.nome;
        document.getElementById('editCadetMatricola').value = c.matricola || '';
      } else {
        document.getElementById('cadetModalTitle').textContent = 'Inserisci Nuovo Allievo';
        document.getElementById('editCadetId').value = '';
        document.getElementById('editCadetCat').value = '';
        document.getElementById('editCadetSurname').value = '';
        document.getElementById('editCadetName').value = '';
        document.getElementById('editCadetMatricola').value = '';
      }
      document.getElementById('cadetModal').classList.add('open');
    }

    function saveCadet() {
      const idRaw = document.getElementById('editCadetId').value;
      const categoria = document.getElementById('editCadetCat').value.trim().toUpperCase();
      const cognome = document.getElementById('editCadetSurname').value.trim();
      const nome = document.getElementById('editCadetName').value.trim();
      const matricola = document.getElementById('editCadetMatricola').value.trim().toUpperCase();

      if (!categoria || !cognome || !nome) {
        showToast('Categoria, Cognome e Nome sono obbligatori.');
        return;
      }

      if (idRaw) {
        const c = state.cadets.find(x => x.id === parseInt(idRaw, 10));
        if (c) {
          c.categoria = categoria;
          c.cognome = cognome;
          c.nome = nome;
          c.matricola = matricola;
        }
      } else {
        const maxId = state.cadets.reduce((m, x) => Math.max(m, x.id), 0);
        state.cadets.push({ id: maxId + 1, categoria, cognome, nome, matricola });
      }

      saveState();
      closeModal('cadetModal');
      renderRoster();
      renderHub();
      showToast('Scheda allievo salvata.');
    }

    function requestDeleteCadet(cadetId) {
      const c = state.cadets.find(x => x.id === cadetId);
      if (!c) return;
      openConfirmModal(`Eliminare dall'elenco l'allievo ${c.cognome} ${c.nome} (${c.categoria})?`, function() {
        state.cadets = state.cadets.filter(x => x.id !== cadetId);
        state.entries = state.entries.filter(e => e.cadetId !== cadetId);
        SQUAD_NAMES.forEach(sq => {
          state.squads[sq] = (state.squads[sq] || []).filter(id => id !== cadetId);
        });
        state.inquadratori = (state.inquadratori || []).filter(id => id !== cadetId);
        state.piscinaBrevettati = (state.piscinaBrevettati || []).filter(id => id !== cadetId);
        state.infermieri = (state.infermieri || []).filter(id => id !== cadetId);
        saveState();
        renderRoster();
        renderHub();
        renderBoard();
        showToast('Allievo rimosso dal ruolo.');
      });
    }

    /* ================= SEZIONE 4: GUARDIE & SQUADRE FISSE ================= */
    function getGuardWeekKey(sheet) {
      return sheet.id || `${sheet.startDate || ''}|${sheet.endDate || ''}|${sheet.variant || ''}`;
    }

    function getGuardWeekEntries() {
      const weeksById = new Map();
      state.guardArchive.forEach(sheet => {
        if (sheet) weeksById.set(getGuardWeekKey(sheet), sheet);
      });
      if (state.currentGuard) {
        weeksById.set(getGuardWeekKey(state.currentGuard), state.currentGuard);
      }
      return Array.from(weeksById.values()).sort((a, b) =>
        (a.startDate || '').localeCompare(b.startDate || '') ||
        (a.endDate || '').localeCompare(b.endDate || '')
      );
    }

    function getDisplayedGuardSheet() {
      if (!guardViewingSheetId) return state.currentGuard;
      return getGuardWeekEntries().find(sheet => getGuardWeekKey(sheet) === guardViewingSheetId) || state.currentGuard;
    }

    function navigateGuardWeek(direction) {
      const weeks = getGuardWeekEntries();
      const displayed = getDisplayedGuardSheet();
      if (!displayed) return;
      const currentIndex = weeks.findIndex(sheet => getGuardWeekKey(sheet) === getGuardWeekKey(displayed));
      const target = weeks[currentIndex + direction];
      if (!target) return;
      guardViewingSheetId = getGuardWeekKey(target);
      renderGuardSheet();
    }

    function renderGuardWeekNavigation(sheet) {
      const weeks = getGuardWeekEntries();
      const currentIndex = weeks.findIndex(item => getGuardWeekKey(item) === getGuardWeekKey(sheet));
      const isCurrent = sheet === state.currentGuard;
      document.getElementById('guardWeekPrevious').disabled = currentIndex <= 0;
      document.getElementById('guardWeekNext').disabled = currentIndex < 0 || currentIndex >= weeks.length - 1;
      document.getElementById('guardWeekLabel').textContent =
        `${formatDateIT(sheet.startDate)} – ${formatDateIT(sheet.endDate)} · ${isCurrent ? 'FOGLIO ATTIVO' : 'ARCHIVIO · SOLA LETTURA'}`;
      document.getElementById('btnCreateNextGuard').disabled = !isCurrent;
      document.getElementById('btnSaveCurrentGuard').disabled = !isCurrent;
      document.getElementById('btnClearGuardCells').disabled = !isCurrent;
      document.getElementById('guardVarInput').disabled = !isCurrent;
      document.getElementById('guardArgomentoInput').disabled = !isCurrent;
      document.getElementById('guardSignerInput').disabled = !isCurrent;
    }

    function switchGuardSubView(sub) {
      ['sheet', 'squads', 'archive', 'counts'].forEach(s => {
        document.getElementById('guardSub-' + s).style.display = (s === sub) ? 'block' : 'none';
      });
      document.getElementById('btnSubGuardSheet').classList.toggle('btn-gold', sub === 'sheet');
      document.getElementById('btnSubGuardSquads').classList.toggle('btn-gold', sub === 'squads');
      document.getElementById('btnSubGuardArchive').classList.toggle('btn-gold', sub === 'archive');
      document.getElementById('btnSubGuardCounts').classList.toggle('btn-gold', sub === 'counts');
      document.getElementById('guardSheetActions').style.display = (sub === 'sheet') ? 'flex' : 'none';

      if (sub === 'squads') renderSquadsEditor();
      if (sub === 'archive') renderGuardArchive();
      if (sub === 'sheet') renderGuardSheet();
      if (sub === 'counts') renderGuardCounts();
    }

    function renderGuardView() {
      document.getElementById('guardArchiveCount').textContent = state.guardArchive.length;
      renderGuardSheet();
    }

    function renderGuardCounts() {
      const q = document.getElementById('guardCountsSearch').value.trim().toLowerCase();
      const roles = GUARD_ROLES
        .map((role, rowIdx) => ({ role, rowIdx }))
        .filter(item => getGuardRoleCategory(item.rowIdx) === 'STANDARD');
      const counts = getArchivedGuardRoleCounts();
      const filtered = state.cadets.filter(c => {
        if (!q) return true;
        return c.cognome.toLowerCase().includes(q) ||
          c.nome.toLowerCase().includes(q) ||
          (c.categoria || '').toLowerCase().includes(q) ||
          (c.matricola || '').toLowerCase().includes(q);
      });

      document.getElementById('guardCountsSummary').textContent =
        `${state.guardArchive.length} fogli archiviati · conteggio dei ruoli ordinari`;
      document.getElementById('guardCountsHead').innerHTML = `
        <tr>
          <th>N.</th>
          <th>Allievo</th>
          <th>Categoria</th>
          <th>Totale</th>
          ${roles.map(item => `<th title="${escapeHtml(item.role.role)}">${escapeHtml(item.role.role)}</th>`).join('')}
        </tr>
      `;
      document.getElementById('guardCountsBody').innerHTML = filtered.map((c, idx) => {
        const cadetCounts = counts.get(c.id) || [];
        const total = roles.reduce((sum, item) => sum + (cadetCounts[item.rowIdx] || 0), 0);
        return `
          <tr>
            <td>${idx + 1}</td>
            <td style="font-weight:700; white-space:nowrap;">${escapeHtml(c.cognome)} ${escapeHtml(c.nome)}</td>
            <td>${escapeHtml(c.categoria)}</td>
            <td class="guard-count-total">${total}</td>
            ${roles.map(item => `<td class="guard-count-cell">${cadetCounts[item.rowIdx] || 0}</td>`).join('')}
          </tr>
        `;
      }).join('');
    }

    function renderGuardSheet() {
      const g = getDisplayedGuardSheet();
      if (!g) return;
      const isEditable = g === state.currentGuard;

      if (!g.startDate) g.startDate = '2026-12-01';
      if (!g.endDate) g.endDate = '2026-12-07';
      if (g.variant === undefined) g.variant = 'VAR. 1';

      renderGuardWeekNavigation(g);
      document.getElementById('guardStartDateInput').value = g.startDate;
      document.getElementById('guardStartDateDisplay').textContent = formatDateIT(g.startDate);
      document.getElementById('guardEndDateInput').value = g.endDate;
      document.getElementById('guardEndDateDisplay').textContent = formatDateIT(g.endDate);
      document.getElementById('guardVarInput').value = g.variant;
      document.getElementById('guardArgomentoInput').value = g.argomento;
      document.getElementById('guardArgomentoDisplay').textContent = g.argomento;
      document.getElementById('guardSignerInput').value = g.signer;
      document.getElementById('guardSignerDisplay').innerHTML = escapeHtml(g.signer).replace(/\n/g, '<br>');

      const numCols = g.days.length;
      const thead = document.getElementById('guardMatrixHead');
      let headHtml = '<tr><th colspan="2" style="background:#fff !important;"></th>';
      g.days.forEach((d, idx) => {
        headHtml += `<th>
          <select class="no-print" style="font-size:10px; padding:1px 3px; background:#fff; color:#000; border:1px solid #666;"
                  onchange="changeGuardDaySquad(${idx}, this.value)" ${isEditable ? '' : 'disabled'}>
            ${SQUAD_NAMES.map(s => `<option value="${s}" ${s === d.squad ? 'selected' : ''}>SQUADRA ${s}</option>`).join('')}
          </select>
          <div class="only-print-squad">SQUADRA ${escapeHtml(d.squad)}</div>
          <div>${escapeHtml(d.date)}</div>
          <div>${escapeHtml(d.weekday)}</div>
        </th>`;
      });
      headHtml += '</tr>';
      thead.innerHTML = headHtml;

      const tbody = document.getElementById('guardMatrixBody');
      let bodyHtml = '';
      GUARD_ROLES.forEach((rObj, rIdx) => {
        bodyHtml += '<tr>';
        if (rIdx === 0) {
          bodyHtml += `<td class="role-group" rowspan="3">C.d.G.<br>PAL. ALL. 2</td>`;
        } else if (rIdx > 2) {
          const groupLabel = rObj.group.replace(/\s+/g, ' ').trim();
          const roleLabel = rObj.role.replace(/\s+/g, ' ').trim();
          if (groupLabel === roleLabel) {
            bodyHtml += `<td class="role-name" colspan="2">${escapeHtml(roleLabel)}</td>`;
          } else {
            bodyHtml += `<td class="role-group">${escapeHtml(rObj.group).replace(/\n/g, '<br>')}</td>`;
            bodyHtml += `<td class="role-name">${escapeHtml(rObj.role)}</td>`;
          }
        }
        if (rIdx <= 2) {
          bodyHtml += `<td class="role-name">${escapeHtml(rObj.role)}</td>`;
        }

        for (let cIdx = 0; cIdx < numCols; cIdx++) {
          const val = (g.matrix[rIdx] && g.matrix[rIdx][cIdx]) ? g.matrix[rIdx][cIdx] : '';
          const isND = val.trim().toUpperCase() === '#N/D';
          if (isND) {
            bodyHtml += isEditable
              ? `<td class="guard-cell-no" style="cursor:pointer;" onclick="openGuardCellPicker(${rIdx}, ${cIdx})" title="Clicca per modificare o rimuovere #N/D">#N/D</td>`
              : '<td class="guard-cell-no">#N/D</td>';
          } else if (!isEditable) {
            bodyHtml += `<td>${val ? escapeHtml(val) : ''}</td>`;
          } else {
            bodyHtml += `<td>
              <div class="guard-cell-input" onclick="openGuardCellPicker(${rIdx}, ${cIdx})" title="Clicca per scegliere un allievo della Squadra ${escapeHtml(g.days[cIdx].squad)} o impostare #N/D">
                ${val ? escapeHtml(val) : '<span class="no-print" style="color:#bbb; font-weight:400;">+</span>'}
              </div>
            </td>`;
          }
        }
        bodyHtml += '</tr>';
      });
      tbody.innerHTML = bodyHtml;
    }

    function updateGuardPeriodFromBar(changedField) {
      if (!state.currentGuard) return;
      let startIso = document.getElementById('guardStartDateInput').value;
      let endIso = document.getElementById('guardEndDateInput').value;
      const variant = document.getElementById('guardVarInput').value;

      if (!startIso) return;
      if (!endIso) {
        endIso = startIso;
        document.getElementById('guardEndDateInput').value = endIso;
      } else if (endIso < startIso) {
        if (changedField === 'end') {
          startIso = endIso;
          document.getElementById('guardStartDateInput').value = startIso;
        } else {
          endIso = startIso;
          document.getElementById('guardEndDateInput').value = endIso;
        }
      }

      const oldDays = state.currentGuard.days || [];
      const oldMatrix = state.currentGuard.matrix || [];
      const newDays = buildDaysArrayFromRange(startIso, endIso, oldDays);
      const newMatrix = buildEmptyGuardMatrix(newDays);
      const oldColumnsByDate = new Map();
      oldDays.forEach((day, colIdx) => {
        const dateIso = day && day.iso ? day.iso : getGuardDayIso(state.currentGuard, colIdx);
        if (dateIso) oldColumnsByDate.set(dateIso, colIdx);
      });

      for (let r = 0; r < GUARD_ROLES.length; r++) {
        for (let c = 0; c < newDays.length; c++) {
          const oldColIdx = oldColumnsByDate.get(newDays[c].iso);
          if (oldColIdx !== undefined && oldMatrix[r] && oldMatrix[r][oldColIdx]) {
            newMatrix[r][c] = oldMatrix[r][oldColIdx];
          }
        }
      }

      state.currentGuard.startDate = startIso;
      state.currentGuard.endDate = endIso;
      state.currentGuard.variant = variant;
      state.currentGuard.days = newDays;
      state.currentGuard.matrix = newMatrix;
      state.currentGuard.argomento = buildGuardArgomento(startIso, endIso, variant);

      saveState();
      renderGuardSheet();
    }

    function updateGuardMeta() {
      if (!state.currentGuard) return;
      state.currentGuard.argomento = document.getElementById('guardArgomentoInput').value;
      state.currentGuard.signer = document.getElementById('guardSignerInput').value;
      document.getElementById('guardArgomentoDisplay').textContent = state.currentGuard.argomento;
      document.getElementById('guardSignerDisplay').innerHTML = escapeHtml(state.currentGuard.signer).replace(/\n/g, '<br>');
      saveState();
    }

    function changeGuardDaySquad(dayIdx, newSquad) {
      if (!state.currentGuard) return;
      const hasAssignments = GUARD_ROLES.some((_, rIdx) => {
        const v = state.currentGuard.matrix[rIdx][dayIdx];
        return v && v !== '#N/D';
      });

      const applyChange = () => {
        state.currentGuard.days[dayIdx].squad = newSquad;
        for (let rIdx = 0; rIdx < GUARD_ROLES.length; rIdx++) {
          if (state.currentGuard.matrix[rIdx][dayIdx] !== '#N/D') {
            state.currentGuard.matrix[rIdx][dayIdx] = '';
          }
        }
        saveState();
        renderGuardSheet();
        showToast(`Giorno impostato su SQUADRA ${newSquad} (caselle svuotate).`);
      };

      if (hasAssignments) {
        openConfirmModal(`Cambiando la squadra del giorno in SQUADRA ${newSquad}, le guardie già assegnate in questa colonna verranno svuotate. Continuare?`, applyChange);
        renderGuardSheet();
      } else {
        applyChange();
      }
    }

    function requestClearGuardCells() {
      if (!state.currentGuard) return;
      openConfirmModal('Vuoi svuotare tutte le caselle assegnate del foglio guardie corrente?', function() {
        state.currentGuard.matrix = buildEmptyGuardMatrix(state.currentGuard.days);
        saveState();
        renderGuardSheet();
        showToast('Tutte le caselle del foglio guardie sono state svuotate.');
      });
    }

    /* ================= SELETTORE INTERATTIVO CASELLA GUARDIA ================= */
    function openGuardCellPicker(rowIdx, colIdx) {
      if (!state.currentGuard) return;
      activeGuardPick = { rowIdx, colIdx };
      const dayObj = state.currentGuard.days[colIdx];
      const roleObj = GUARD_ROLES[rowIdx];
      const roleCat = getGuardRoleCategory(rowIdx);
      const currentVal = state.currentGuard.matrix[rowIdx][colIdx] || '';
      const cycleHint = roleCat === 'STANDARD'
        ? `<br><span style="color:var(--gold-400);">Ciclo suggerito: gli allievi al turno per questo ruolo saranno evidenziati; puoi comunque scegliere altri nominativi.</span>`
        : '';

      let constraintBadge = '';
      if (roleCat === 'INQUADRATORE') {
        constraintBadge = `<div style="margin-top:5px; padding:4px 8px; border-radius:4px; background:rgba(212,175,55,0.16); border:1px solid rgba(212,175,55,0.5); color:var(--gold-400); font-weight:700;">
          🔒 VINCOLO ATTIVO: Solo personale appartenente alle Squadre Inquadratori (${(state.inquadratori || []).length} abilitati).
        </div>`;
      } else if (roleCat === 'PISCINA') {
        constraintBadge = `<div style="margin-top:5px; padding:4px 8px; border-radius:4px; background:rgba(56,189,248,0.16); border:1px solid rgba(56,189,248,0.5); color:var(--blue); font-weight:700;">
          🔒 VINCOLO ATTIVO: Solo personale Brevettato Piscina (${(state.piscinaBrevettati || []).length} abilitati).
        </div>`;
      } else if (roleCat === 'INFERMIERE') {
        constraintBadge = `<div style="margin-top:5px; padding:4px 8px; border-radius:4px; background:rgba(34,197,94,0.16); border:1px solid rgba(34,197,94,0.5); color:var(--green); font-weight:700;">
          🔒 VINCOLO ATTIVO: Solo personale specializzato Infermiere — SS/I (${(state.infermieri || []).length} abilitati).
        </div>`;
      }

      document.getElementById('gpModalTitle').textContent = `${roleObj.role}`;
      document.getElementById('gpContextInfo').innerHTML = `
        <strong>Giorno:</strong> ${escapeHtml(dayObj.weekday)} ${escapeHtml(dayObj.date)} &nbsp;•&nbsp;
        <strong>Squadra Ordinaria:</strong> <span style="color:var(--gold-400); font-weight:700;">SQUADRA ${escapeHtml(dayObj.squad)}</span><br>
        <strong>Attualmente assegnato:</strong> ${currentVal ? `<span style="color:var(--green); font-weight:700;">${escapeHtml(currentVal)}</span>` : '<em>Nessuno (casella vuota)</em>'}
        ${constraintBadge}${cycleHint}
      `;
      document.getElementById('gpSearchInput').value = '';
      document.getElementById('gpSubSearchInput').value = '';
      document.getElementById('gpCustomInput').value = currentVal;
      document.getElementById('gpClearBtn').style.display = currentVal ? 'inline-flex' : 'none';

      const primaryLabel = document.getElementById('gpPrimaryListLabel');
      const subLabel = document.getElementById('gpSubSectionLabel');
      if (roleCat === 'INQUADRATORE') {
        primaryLabel.textContent = '1. Elenco Ufficiale Squadre Inquadratori (Unici Abilitati)';
        subLabel.textContent = '2. Cambio Guardia tra Inquadratori Abilitati';
      } else if (roleCat === 'PISCINA') {
        primaryLabel.textContent = '1. Elenco Ufficiale Brevettati Piscina (Unici Abilitati)';
        subLabel.textContent = '2. Cambio Guardia tra Brevettati Piscina Abilitati';
      } else if (roleCat === 'INFERMIERE') {
        primaryLabel.textContent = '1. Elenco Ufficiale Infermieri SS/I (Unici Abilitati)';
        subLabel.textContent = '2. Cambio Guardia tra Infermieri Abilitati';
      } else {
        primaryLabel.textContent = `1. Allievi Disponibili della SQUADRA ${dayObj.squad}`;
        subLabel.textContent = '2. Cambio Guardia (Sostituzione con qualsiasi allievo del 28° Corso)';
      }

      renderGuardPickerList();
      renderGuardSubstituteList();
      document.getElementById('guardPickerModal').classList.add('open');
      document.getElementById('gpSearchInput').focus();
    }

    function getAssignedLabelsForDay(colIdx, excludeRowIdx) {
      const assigned = new Set();
      for (let r = 0; r < GUARD_ROLES.length; r++) {
        if (r === excludeRowIdx) continue;
        const val = (state.currentGuard.matrix[r][colIdx] || '').trim().toUpperCase();
        if (val && val !== '#N/D') {
          assigned.add(val);
        }
      }
      return assigned;
    }

    function renderGuardPickerList() {
      const { rowIdx, colIdx } = activeGuardPick;
      const dayObj = state.currentGuard.days[colIdx];
      const roleCat = getGuardRoleCategory(rowIdx);
      const q = document.getElementById('gpSearchInput').value.trim().toLowerCase();
      const alreadyAssignedLabels = getAssignedLabelsForDay(colIdx, rowIdx);
      const expectedRoles = roleCat === 'STANDARD' ? getExpectedGuardRolesForCell(rowIdx, colIdx) : new Map();

      let sourceIds = [];
      let emptyHint = '';
      if (roleCat === 'INQUADRATORE') {
        sourceIds = state.inquadratori || [];
        emptyHint = `Nessun allievo inserito nelle <strong>Squadre Inquadratori</strong> (o tutti già impiegati oggi). Vai nella scheda <strong>Composizione Squadre Fisse</strong> per configurare l'aliquota Inquadratori.`;
      } else if (roleCat === 'PISCINA') {
        sourceIds = state.piscinaBrevettati || [];
        emptyHint = `Nessun allievo inserito nei <strong>Brevettati Piscina</strong> (o tutti già impiegati oggi). Vai nella scheda <strong>Composizione Squadre Fisse</strong> per configurare gli allievi brevettati.`;
      } else if (roleCat === 'INFERMIERE') {
        sourceIds = state.infermieri || [];
        emptyHint = `Nessun allievo inserito negli <strong>Infermieri (SS/I)</strong> (o tutti già impiegati oggi). Vai nella scheda <strong>Composizione Squadre Fisse</strong> per configurare gli infermieri.`;
      } else {
        sourceIds = state.squads[dayObj.squad] || [];
        emptyHint = `Nessun allievo disponibile rimasto in <strong>SQUADRA ${escapeHtml(dayObj.squad)}</strong>. Usa il box <strong>Cambio Guardia</strong> qui sotto per scegliere un sostituto.`;
      }

      const eligibleCadets = sourceIds
        .map(id => state.cadets.find(c => c.id === id))
        .filter(Boolean)
        .filter(c => {
          const shortLabel = formatCadetShort(c).toUpperCase();
          if (alreadyAssignedLabels.has(shortLabel)) return false;
          if (!q) return true;
          return c.cognome.toLowerCase().includes(q) ||
                 c.nome.toLowerCase().includes(q) ||
                 c.categoria.toLowerCase().includes(q);
        })
        .sort((a, b) => {
          if (roleCat === 'STANDARD') {
            const aOnCycle = expectedRoles.get(a.id) === rowIdx;
            const bOnCycle = expectedRoles.get(b.id) === rowIdx;
            if (aOnCycle !== bOnCycle) return aOnCycle ? -1 : 1;
          }
          return a.cognome.localeCompare(b.cognome) || a.nome.localeCompare(b.nome);
        });

      const container = document.getElementById('gpAvailableList');
      if (eligibleCadets.length === 0) {
        container.innerHTML = `<div style="font-size:12px; color:var(--text-muted); text-align:center; padding:12px; line-height:1.45;">
          ${emptyHint}
        </div>`;
        return;
      }

      container.innerHTML = eligibleCadets.map(c => {
        const shortLabel = formatCadetShort(c);
        const st = getCadetStatus(c.id);
        let statusTag = '';
        if (st.type === 'ABSENT') {
          statusTag = `<span class="badge badge-absent" style="margin-left:6px;">ASSENTE: ${escapeHtml(st.label)}</span>`;
        } else if (st.type === 'INTERNAL') {
          statusTag = `<span class="badge badge-internal" style="margin-left:6px;">${escapeHtml(st.label)}</span>`;
        }
        const roleTag = roleCat === 'INQUADRATORE'
          ? '<span class="role-tag-inq">INQUADRATORE</span>'
          : (roleCat === 'PISCINA'
            ? '<span class="role-tag-pisc">BREV. PISCINA</span>'
            : (roleCat === 'INFERMIERE' ? '<span class="role-tag-inf">INFERMIERE SS/I</span>' : ''));
        const expectedRoleIdx = expectedRoles.get(c.id);
        const cycleTag = roleCat === 'STANDARD'
          ? `<span style="font-size:10px; font-weight:700; color:${expectedRoleIdx === rowIdx ? 'var(--green)' : 'var(--text-muted)'}; margin-left:6px;">
              ${expectedRoleIdx === rowIdx ? 'TURNO CICLO' : `Prossimo: ${escapeHtml(GUARD_ROLES[expectedRoleIdx].role)}`}
            </span>`
          : '';
        return `
          <div class="guard-picker-item" onclick="selectCadetForGuardCell('${escapeHtml(shortLabel)}', false)">
            <div>
              <strong>${escapeHtml(c.cognome)} ${escapeHtml(c.nome)}</strong>
              <span class="badge badge-cat" style="margin-left:6px;">${escapeHtml(c.categoria)}</span>
              ${roleTag}
              ${cycleTag}
              ${statusTag}
            </div>
            <span style="font-size:11px; color:var(--gold-400); font-weight:700;">Assegna →</span>
          </div>
        `;
      }).join('');
    }

    function renderGuardSubstituteList() {
      const { rowIdx, colIdx } = activeGuardPick;
      const roleCat = getGuardRoleCategory(rowIdx);
      const q = document.getElementById('gpSubSearchInput').value.trim().toLowerCase();
      const container = document.getElementById('gpSubstituteList');

      if (q.length < 2) {
        const msg = roleCat === 'INQUADRATORE'
          ? 'Ricerca filtrata esclusivamente tra gli allievi delle Squadre Inquadratori...'
          : (roleCat === 'PISCINA'
            ? 'Ricerca filtrata esclusivamente tra gli allievi Brevettati Piscina...'
            : (roleCat === 'INFERMIERE'
              ? 'Ricerca filtrata esclusivamente tra gli allievi specializzati Infermieri (SS/I)...'
              : 'Digita almeno 2 lettere del cognome o nome per cercare un sostituto in tutto il corso...'));
        container.innerHTML = `<div style="font-size:11px; color:var(--text-muted); padding:6px 4px;">${msg}</div>`;
        return;
      }

      const alreadyAssignedLabels = getAssignedLabelsForDay(colIdx, rowIdx);
      const expectedRoles = roleCat === 'STANDARD' ? getExpectedGuardRolesForCell(rowIdx, colIdx) : new Map();
      const matches = state.cadets
        .filter(c => {
          if (roleCat === 'INQUADRATORE' && !isCadetInquadratore(c.id)) return false;
          if (roleCat === 'PISCINA' && !isCadetBrevettatoPiscina(c.id)) return false;
          if (roleCat === 'INFERMIERE' && !isCadetInfermiere(c.id)) return false;

          const shortLabel = formatCadetShort(c).toUpperCase();
          if (alreadyAssignedLabels.has(shortLabel)) return false;
          return c.cognome.toLowerCase().includes(q) ||
                 c.nome.toLowerCase().includes(q) ||
                 c.categoria.toLowerCase().includes(q);
        })
        .sort((a, b) => {
          if (roleCat === 'STANDARD') {
            const aOnCycle = expectedRoles.get(a.id) === rowIdx;
            const bOnCycle = expectedRoles.get(b.id) === rowIdx;
            if (aOnCycle !== bOnCycle) return aOnCycle ? -1 : 1;
          }
          return a.cognome.localeCompare(b.cognome) || a.nome.localeCompare(b.nome);
        })
        .slice(0, 15);

      if (matches.length === 0) {
        const blockNotice = roleCat === 'INQUADRATORE'
          ? ' (solo personale della Squadra Inquadratori può sostituire questo ruolo)'
          : (roleCat === 'PISCINA'
            ? ' (solo personale Brevettato Piscina può sostituire questo ruolo)'
            : (roleCat === 'INFERMIERE' ? ' (solo personale specializzato Infermiere SS/I può sostituire questo ruolo)' : ''));
        container.innerHTML = `<div style="font-size:11px; color:var(--text-muted); padding:8px; text-align:center;">
          Nessun allievo abilitato trovato con "${escapeHtml(q)}"${blockNotice}.
        </div>`;
        return;
      }

      container.innerHTML = matches.map(c => {
        const shortLabel = formatCadetShort(c);
        const sq = getCadetSquad(c.id);
        const st = getCadetStatus(c.id);
        let statusTag = '';
        if (st.type === 'ABSENT') {
          statusTag = `<span class="badge badge-absent" style="margin-left:5px;">ASSENTE</span>`;
        } else if (st.type === 'INTERNAL') {
          statusTag = `<span class="badge badge-internal" style="margin-left:5px;">${escapeHtml(st.label)}</span>`;
        }
        const expectedRoleIdx = expectedRoles.get(c.id);
        const cycleTag = roleCat === 'STANDARD'
          ? `<span style="font-size:10px; font-weight:700; color:${expectedRoleIdx === rowIdx ? 'var(--green)' : 'var(--text-muted)'}; margin-left:6px;">
              ${expectedRoleIdx === rowIdx ? 'TURNO CICLO' : `Prossimo: ${escapeHtml(GUARD_ROLES[expectedRoleIdx].role)}`}
            </span>`
          : '';
        return `
          <div class="guard-picker-item" style="border-left:3px solid var(--blue);" onclick="selectCadetForGuardCell('${escapeHtml(shortLabel)}', true)">
            <div>
              <strong>${escapeHtml(c.cognome)} ${escapeHtml(c.nome)}</strong>
              <span class="badge badge-cat" style="margin-left:5px;">${escapeHtml(c.categoria)}</span>
              <span style="font-size:11px; color:var(--blue); font-weight:700; margin-left:5px;">[Sq. ${escapeHtml(sq)}]</span>
              ${cycleTag}
              ${statusTag}
            </div>
            <span style="font-size:11px; color:var(--blue); font-weight:700;">Cambio Guardia →</span>
          </div>
        `;
      }).join('');
    }

    function selectCadetForGuardCell(shortLabel, isSubstitution = false) {
      const { rowIdx, colIdx } = activeGuardPick;
      const oldVal = state.currentGuard.matrix[rowIdx][colIdx] || '';
      const newVal = shortLabel.toUpperCase();
      state.currentGuard.matrix[rowIdx][colIdx] = newVal;
      saveState();
      closeModal('guardPickerModal');
      renderGuardSheet();
      if (isSubstitution && oldVal && oldVal !== newVal) {
        showToast(`Cambio guardia registrato: ${newVal} al posto di ${oldVal}.`);
      } else if (isSubstitution) {
        showToast(`Sostituto assegnato: ${newVal}.`);
      }
    }

    function assignCustomGuardValue() {
      const { rowIdx, colIdx } = activeGuardPick;
      const val = (document.getElementById('gpCustomInput').value || '').trim().toUpperCase();
      if (!val) {
        showToast('Inserisci un nominativo o una nota valida.');
        return;
      }
      state.currentGuard.matrix[rowIdx][colIdx] = val;
      saveState();
      closeModal('guardPickerModal');
      renderGuardSheet();
      showToast('Voce manuale assegnata alla guardia.');
    }

    function setGuardCellND() {
      const { rowIdx, colIdx } = activeGuardPick;
      state.currentGuard.matrix[rowIdx][colIdx] = '#N/D';
      saveState();
      closeModal('guardPickerModal');
      renderGuardSheet();
      showToast('Casella impostata su #N/D (Non Previsto).');
    }

    function clearPickedGuardCell() {
      const { rowIdx, colIdx } = activeGuardPick;
      state.currentGuard.matrix[rowIdx][colIdx] = '';
      saveState();
      closeModal('guardPickerModal');
      renderGuardSheet();
      showToast('Casella guardia svuotata.');
    }

    function openNewGuardModal() {
      const startIso = getNextGuardStartDate();
      const endIso = addDaysToIsoDate(startIso, 6);

      document.getElementById('ngStartDate').value = startIso;
      document.getElementById('ngEndDate').value = endIso;
      document.getElementById('ngVariant').value = 'VAR. 1';
      syncNewGuardModalDays();
      document.getElementById('newGuardModal').classList.add('open');
    }

    function syncNewGuardModalDays(changedField) {
      let startIso = document.getElementById('ngStartDate').value;
      let endIso = document.getElementById('ngEndDate').value;
      if (!startIso) return;
      if (!endIso) {
        endIso = startIso;
        document.getElementById('ngEndDate').value = endIso;
      } else if (endIso < startIso) {
        if (changedField === 'end') {
          startIso = endIso;
          document.getElementById('ngStartDate').value = startIso;
        } else {
          endIso = startIso;
          document.getElementById('ngEndDate').value = endIso;
        }
      }
      document.getElementById('ngStartDateDisplay').textContent = formatDateIT(startIso);
      document.getElementById('ngEndDateDisplay').textContent = formatDateIT(endIso);
      syncNewGuardModalBanner();

      const days = buildDaysArrayFromRange(startIso, endIso, [], getNextGuardSquad());
      const grid = document.getElementById('ngDaySquadsGrid');
      if (!grid) return;

      grid.innerHTML = days.map((d, idx) => `
        <div style="background:var(--navy-850); border:1px solid var(--border); border-radius:6px; padding:6px 8px; display:flex; align-items:center; justify-content:space-between; gap:6px;">
          <span style="font-size:11px; color:var(--text-main); font-weight:600;">${escapeHtml(d.weekday.slice(0, 3))} ${escapeHtml(d.date)}</span>
          <select id="ngDaySq_${idx}" style="font-size:11px; padding:3px 6px;">
            ${SQUAD_NAMES.map(sq => `<option value="${sq}" ${sq === d.squad ? 'selected' : ''}>SQ. ${sq}</option>`).join('')}
          </select>
        </div>
      `).join('');
    }

    function syncNewGuardModalBanner() {
      const startIso = document.getElementById('ngStartDate').value;
      const endIso = document.getElementById('ngEndDate').value || startIso;
      const variant = document.getElementById('ngVariant').value;
      const argEl = document.getElementById('ngArgomento');
      if (argEl && startIso) {
        argEl.value = buildGuardArgomento(startIso, endIso, variant);
      }
    }

    function confirmCreateGuardSheet() {
      const startIso = document.getElementById('ngStartDate').value;
      const endIso = document.getElementById('ngEndDate').value || startIso;
      const variant = document.getElementById('ngVariant').value;
      const expectedStartIso = getNextGuardStartDate();
      const expectedEndIso = addDaysToIsoDate(expectedStartIso, 6);
      if (startIso !== expectedStartIso || endIso !== expectedEndIso) {
        showToast('Il periodo del nuovo foglio deve proseguire per 7 giorni dal termine del foglio corrente.');
        return;
      }
      const argomento = document.getElementById('ngArgomento').value.trim() || buildGuardArgomento(startIso, endIso, variant);

      const days = buildDaysArrayFromRange(startIso, endIso, [], getNextGuardSquad());
      if (days.length !== 7) {
        showToast('Impossibile creare il foglio: il periodo deve contenere 7 giorni consecutivi.');
        return;
      }
      const daySquads = days.map((d, idx) => {
        const sel = document.getElementById('ngDaySq_' + idx);
        return sel ? sel.value : d.squad;
      });

      const currentSigner = state.currentGuard ? state.currentGuard.signer : 'IL COMANDANTE ALLA CLASSE\n(C.C. Gianluca PISANI)';
      const previousGuard = state.currentGuard;
      const nextGuard = buildGuardSheetFromConfig(argomento, startIso, endIso, variant, daySquads, currentSigner);
      nextGuard.matrix = buildRotatedGuardMatrix(previousGuard, nextGuard.days);
      const archivedPrevious = !!previousGuard;
      if (previousGuard) archiveGuardSheet(previousGuard);
      state.currentGuard = nextGuard;
      guardViewingSheetId = null;
      saveState();
      document.getElementById('guardArchiveCount').textContent = state.guardArchive.length;
      closeModal('newGuardModal');
      renderGuardSheet();
      showToast(archivedPrevious
        ? 'Settimana successiva creata: guardie ordinarie scalate e foglio precedente archiviato. Puoi modificare le assegnazioni.'
        : 'Settimana successiva creata. Puoi modificare liberamente le assegnazioni.');
    }

    function archiveGuardSheet(sheet) {
      const copy = JSON.parse(JSON.stringify(sheet));
      copy.updatedAt = new Date().toISOString();
      const idx = state.guardArchive.findIndex(item => item.id === copy.id);
      if (idx >= 0) {
        state.guardArchive[idx] = copy;
      } else {
        state.guardArchive.unshift(copy);
      }
    }

    function saveCurrentGuardSheet() {
      if (!state.currentGuard) return;
      archiveGuardSheet(state.currentGuard);
      saveState();
      document.getElementById('guardArchiveCount').textContent = state.guardArchive.length;
      showToast('Foglio Guardie salvato in archivio!');
    }

    function renderGuardArchive() {
      const list = document.getElementById('guardArchiveList');
      if (!list) return;
      if (state.guardArchive.length === 0) {
        list.innerHTML = '<div style="font-size:13px; color:var(--text-muted);">Nessun foglio guardie ancora archiviato. Clicca su "Archivia / Salva Foglio" per conservarlo.</div>';
        return;
      }
      list.innerHTML = state.guardArchive.map((item, idx) => `
        <div class="search-item">
          <div>
            <strong style="color:var(--gold-400);">${escapeHtml(item.argomento)}</strong>
            <div style="font-size:11px; color:var(--text-muted); margin-top:3px;">
              Periodo: ${escapeHtml(formatDateIT(item.startDate))} – ${escapeHtml(formatDateIT(item.endDate))} • Archiviato il ${new Date(item.updatedAt).toLocaleString('it-IT')}
            </div>
          </div>
          <div style="display:flex; gap:6px;">
            <button class="btn btn-sm btn-gold" onclick="loadGuardFromArchive(${idx})">Apri / Modifica</button>
            <button class="btn btn-sm btn-red" onclick="requestDeleteGuardFromArchive(${idx})">Elimina</button>
          </div>
        </div>
      `).join('');
    }

    function loadGuardFromArchive(idx) {
      const item = state.guardArchive[idx];
      if (!item) return;
      state.currentGuard = JSON.parse(JSON.stringify(item));
      guardViewingSheetId = null;
      saveState();
      switchGuardSubView('sheet');
      showToast('Foglio guardie caricato dall\'archivio.');
    }

    function requestDeleteGuardFromArchive(idx) {
      openConfirmModal('Eliminare definitivamente questo foglio guardie dall\'archivio?', function() {
        if (state.guardArchive[idx] && getGuardWeekKey(state.guardArchive[idx]) === guardViewingSheetId) {
          guardViewingSheetId = null;
        }
        state.guardArchive.splice(idx, 1);
        saveState();
        document.getElementById('guardArchiveCount').textContent = state.guardArchive.length;
        renderGuardArchive();
        showToast('Foglio guardie rimosso dall\'archivio.');
      });
    }

    function renderSpecialUnitsEditor() {
      const container = document.getElementById('specialUnitsContainer');
      if (!container) return;

      const sortedCadets = [...state.cadets].sort((a, b) => a.cognome.localeCompare(b.cognome) || a.nome.localeCompare(b.nome));

      const units = [
        {
          key: 'inquadratori',
          title: 'SQUADRE INQUADRATORI (Ruoli Inquadratore 1–5)',
          color: 'var(--gold-500)',
          badgeText: 'INQ',
          emptyText: 'Nessun allievo inquadratore configurato. Seleziona gli allievi dal menu sopra.'
        },
        {
          key: 'piscinaBrevettati',
          title: 'BREVETTATI PISCINA (Ruoli Piscina 1–2)',
          color: 'var(--blue)',
          badgeText: 'PISC',
          emptyText: 'Nessun allievo brevettato piscina configurato. Seleziona gli allievi abilitati dal menu sopra.'
        },
        {
          key: 'infermieri',
          title: 'INFERMIERI SS/I (Ruoli Infermiere 1–3)',
          color: 'var(--green)',
          badgeText: 'INF',
          emptyText: 'Nessun allievo infermiere configurato. Seleziona gli allievi specializzati dal menu sopra.'
        }
      ];

      container.innerHTML = units.map(u => {
        const listIds = state[u.key] || [];
        const availableToAdd = sortedCadets.filter(c => !listIds.includes(c.id));
        const rowsHtml = listIds.length === 0
          ? `<div style="font-size:12px; color:var(--text-muted); font-style:italic; padding:12px 4px; text-align:center;">${u.emptyText}</div>`
          : listIds.map((cid, idx) => {
              const c = state.cadets.find(x => x.id === cid);
              if (!c) return '';
              return `
                <div class="squad-member-row">
                  <div class="squad-member-info">
                    <span style="color:var(--text-muted); font-family:var(--font-mono);">${idx + 1}.</span>
                    <strong>${escapeHtml(c.cognome)} ${escapeHtml(c.nome)}</strong>
                    <span class="badge badge-cat">${escapeHtml(c.categoria)}</span>
                    <span style="font-size:10px; color:var(--text-muted);">[Sq. ${getCadetSquad(c.id)}]</span>
                  </div>
                  <div class="squad-member-actions">
                    <button class="btn btn-sm" onclick="moveSpecialUnitMember('${u.key}', ${idx}, -1)" title="Sposta su">↑</button>
                    <button class="btn btn-sm" onclick="moveSpecialUnitMember('${u.key}', ${idx}, 1)" title="Sposta giù">↓</button>
                    <button class="btn btn-sm btn-red" onclick="removeSpecialUnitMember('${u.key}', ${cid})" title="Rimuovi dall'aliquota">✕</button>
                  </div>
                </div>
              `;
            }).join('');

        return `
          <div class="squad-card" style="border-top-color:${u.color};">
            <div class="squad-card-head">
              <strong style="color:${u.color}; font-size:12.5px; letter-spacing:0.3px;">${u.title}</strong>
              <span class="board-count">${listIds.length} abilitati</span>
            </div>
            <div class="squad-add-row">
              <select id="addSpecialSelect_${u.key}" style="font-size:11px; padding:5px 7px;">
                <option value="">+ Aggiungi allievo abilitato (${availableToAdd.length})...</option>
                ${availableToAdd.map(c => `<option value="${c.id}">${escapeHtml(c.cognome)} ${escapeHtml(c.nome)} [${escapeHtml(c.categoria)} — Sq. ${getCadetSquad(c.id)}]</option>`).join('')}
              </select>
              <button class="btn btn-sm btn-gold" onclick="addSpecialUnitMember('${u.key}')">Aggiungi</button>
            </div>
            <div class="squad-member-list" style="max-height:240px;">${rowsHtml}</div>
          </div>
        `;
      }).join('');
    }

    function addSpecialUnitMember(unitKey) {
      const sel = document.getElementById('addSpecialSelect_' + unitKey);
      if (!sel || !sel.value) return;
      const cid = parseInt(sel.value, 10);
      if (!cid) return;

      if (!Array.isArray(state[unitKey])) state[unitKey] = [];
      if (!state[unitKey].includes(cid)) {
        state[unitKey].push(cid);
      }
      saveState();
      renderSpecialUnitsEditor();
      renderRoster();
      const toastMap = {
        inquadratori: 'Allievo aggiunto alle Squadre Inquadratori.',
        piscinaBrevettati: 'Allievo aggiunto ai Brevettati Piscina.',
        infermieri: 'Allievo aggiunto agli Infermieri SS/I.'
      };
      showToast(toastMap[unitKey] || 'Aliquota speciale aggiornata.');
    }

    function removeSpecialUnitMember(unitKey, cid) {
      state[unitKey] = (state[unitKey] || []).filter(id => id !== cid);
      saveState();
      renderSpecialUnitsEditor();
      renderRoster();
    }

    function moveSpecialUnitMember(unitKey, idx, dir) {
      const arr = state[unitKey];
      if (!arr) return;
      const target = idx + dir;
      if (target < 0 || target >= arr.length) return;
      [arr[idx], arr[target]] = [arr[target], arr[idx]];
      saveState();
      renderSpecialUnitsEditor();
    }

    function renderSquadsEditor() {
      renderSpecialUnitsEditor();
      const container = document.getElementById('squadsContainer');
      if (!container) return;

      const assignedElsewhere = new Map();
      SQUAD_NAMES.forEach(sq => {
        (state.squads[sq] || []).forEach(id => assignedElsewhere.set(id, sq));
      });

      const unassignedCadets = state.cadets
        .filter(c => !assignedElsewhere.has(c.id))
        .sort((a, b) => a.cognome.localeCompare(b.cognome) || a.nome.localeCompare(b.nome));

      container.innerHTML = SQUAD_NAMES.map(sqName => {
        const memberIds = state.squads[sqName] || [];
        const membersHtml = memberIds.length === 0
          ? '<div style="font-size:12px; color:var(--text-muted); font-style:italic; padding:10px 4px; text-align:center;">Nessun allievo assegnato</div>'
          : memberIds.map((cid, idx) => {
              const c = state.cadets.find(x => x.id === cid);
              if (!c) return '';
              return `
                <div class="squad-member-row">
                  <div class="squad-member-info">
                    <span style="color:var(--text-muted); font-family:var(--font-mono);">${idx + 1}.</span>
                    <strong>${escapeHtml(c.cognome)} ${escapeHtml(c.nome)}</strong>
                    <span class="badge badge-cat">${escapeHtml(c.categoria)}</span>
                  </div>
                  <div class="squad-member-actions">
                    <button class="btn btn-sm" onclick="moveSquadMember('${sqName}', ${idx}, -1)" title="Sposta su">↑</button>
                    <button class="btn btn-sm" onclick="moveSquadMember('${sqName}', ${idx}, 1)" title="Sposta giù">↓</button>
                    <button class="btn btn-sm btn-red" onclick="removeSquadMember('${sqName}', ${cid})" title="Rimuovi dalla squadra">✕</button>
                  </div>
                </div>
              `;
            }).join('');

        return `
          <div class="squad-card">
            <div class="squad-card-head">
              <strong style="color:var(--gold-400); font-size:13.5px; letter-spacing:0.4px;">SQUADRA ${sqName}</strong>
              <span class="board-count">${memberIds.length} allievi</span>
            </div>
            <div class="squad-add-row">
              <select id="addSqSelect_${sqName}" style="font-size:11px; padding:5px 7px;">
                <option value="">+ Aggiungi allievo libero (${unassignedCadets.length})...</option>
                ${unassignedCadets.map(c => `<option value="${c.id}">${escapeHtml(c.cognome)} ${escapeHtml(c.nome)} [${escapeHtml(c.categoria)}]</option>`).join('')}
              </select>
              <button class="btn btn-sm btn-gold" onclick="addSquadMember('${sqName}')">Aggiungi</button>
            </div>
            <div class="squad-member-list">${membersHtml}</div>
          </div>
        `;
      }).join('');
    }

    function addSquadMember(sqName) {
      const sel = document.getElementById('addSqSelect_' + sqName);
      if (!sel || !sel.value) return;
      const cid = parseInt(sel.value, 10);
      if (!cid) return;

      SQUAD_NAMES.forEach(s => {
        state.squads[s] = (state.squads[s] || []).filter(id => id !== cid);
      });
      state.squads[sqName].push(cid);
      saveState();
      renderSquadsEditor();
      renderRoster();
      showToast(`Allievo aggiunto a SQUADRA ${sqName}.`);
    }

    function removeSquadMember(sqName, cid) {
      state.squads[sqName] = (state.squads[sqName] || []).filter(id => id !== cid);
      saveState();
      renderSquadsEditor();
    }

    function moveSquadMember(sqName, idx, dir) {
      const arr = state.squads[sqName];
      if (!arr) return;
      const target = idx + dir;
      if (target < 0 || target >= arr.length) return;
      [arr[idx], arr[target]] = [arr[target], arr[idx]];
      saveState();
      renderSquadsEditor();
    }

    function requestClearAllSquads() {
      openConfirmModal('Vuoi svuotare completamente tutte le squadre di guardia (da ALFA a HOTEL)?', function() {
        state.squads = buildEmptySquads();
        saveState();
        renderSquadsEditor();
        renderRoster();
        showToast('Tutte le squadre (ALFA–HOTEL) sono state svuotate.');
      });
    }

    function requestReloadDefaultSquads() {
      openConfirmModal('Vuoi ricaricare l\'organico predefinito delle 8 squadre di guardia (da ALFA a HOTEL)?', function() {
        state.squads = buildDefaultSquads();
        saveState();
        renderSquadsEditor();
        renderRoster();
        showToast('Organico predefinito delle 8 squadre (ALFA–HOTEL) caricato!');
      });
    }

    /* ================= SEZIONE 5: CONSEGNE GIORNALIERE ================= */
    function switchConsSubView(sub) {
      document.getElementById('consSub-editor').style.display = (sub === 'editor') ? 'block' : 'none';
      document.getElementById('consSub-archive').style.display = (sub === 'archive') ? 'block' : 'none';
      document.getElementById('btnSubConsEditor').classList.toggle('btn-gold', sub === 'editor');
      document.getElementById('btnSubConsArchive').classList.toggle('btn-gold', sub === 'archive');
      document.getElementById('consEditorActions').style.display = (sub === 'editor') ? 'flex' : 'none';

      if (sub === 'archive') renderConsegneArchive();
      if (sub === 'editor') renderConsegneView();
    }

    function renderConsegneView() {
      document.getElementById('consArchiveCount').textContent = state.consegneArchive.length;
      renderConsegnePreview();
    }

    function renderConsegnePreview() {
      const c = state.currentConsegne;
      if (!c) return;

      document.getElementById('prevConsArea').value = c.area;
      document.getElementById('prevConsDate').value = c.dateLabel;
      document.getElementById('prevConsSub').value = c.subtitle;
      document.getElementById('prevConsNotes').value = c.notes;
      document.getElementById('prevConsPermanent').value = c.permanent;
      document.getElementById('prevConsSigner').value = c.signer;
      autoResizeConsField(document.getElementById('prevConsNotes'));
      autoResizeConsField(document.getElementById('prevConsPermanent'));
      autoResizeConsField(document.getElementById('prevConsSigner'));

      const prevBody = document.getElementById('prevConsRowsBody');
      prevBody.innerHTML = c.rows.map((r, idx) => {
        const actions = `<td class="cons-row-actions no-print">
          <button class="btn btn-sm" onclick="moveConsegneRow(${idx}, -1)" aria-label="Sposta riga su" title="Sposta su">↑</button>
          <button class="btn btn-sm" onclick="moveConsegneRow(${idx}, 1)" aria-label="Sposta riga giù" title="Sposta giù">↓</button>
          <button class="btn btn-sm btn-red" onclick="deleteConsegneRow(${idx})" aria-label="Elimina riga" title="Elimina">✕</button>
        </td>`;
        if (r.type === 'banner') {
          return `<tr class="cons-banner-row">
            <td><input class="cons-edit-field" type="text" value="${escapeHtml(r.time)}" aria-label="Orario fascia" oninput="updateConsegneRow(${idx}, 'time', this.value)"></td>
            <td colspan="3"><input class="cons-edit-field cons-edit-banner" type="text" value="${escapeHtml(r.activity)}" aria-label="Descrizione fascia" oninput="updateConsegneRow(${idx}, 'activity', this.value)"></td>
            ${actions}
          </tr>`;
        }
        return `<tr>
          <td><input class="cons-edit-field" type="text" value="${escapeHtml(r.time)}" aria-label="Orario attività" oninput="updateConsegneRow(${idx}, 'time', this.value)"></td>
          <td><input class="cons-edit-field" type="text" value="${escapeHtml(r.activity)}" aria-label="Attività" oninput="updateConsegneRow(${idx}, 'activity', this.value)"></td>
          <td><input class="cons-edit-field" type="text" value="${escapeHtml(r.participants)}" aria-label="Partecipanti" oninput="updateConsegneRow(${idx}, 'participants', this.value)"></td>
          <td><input class="cons-edit-field" type="text" value="${escapeHtml(r.location)}" aria-label="Luogo o note" oninput="updateConsegneRow(${idx}, 'location', this.value)"></td>
          ${actions}
        </tr>`;
      }).join('');

      const prevFut = document.getElementById('prevConsFutureBody');
      prevFut.innerHTML = c.future.map((f, idx) => `
        <tr>
          <td><input class="cons-edit-field" type="text" value="${escapeHtml(f.date)}" aria-label="Data attività futura" oninput="updateFutureRow(${idx}, 'date', this.value)"></td>
          <td><input class="cons-edit-field" type="text" value="${escapeHtml(f.personnel)}" aria-label="Personale attività futura" oninput="updateFutureRow(${idx}, 'personnel', this.value)"></td>
          <td><input class="cons-edit-field" type="text" value="${escapeHtml(f.activity)}" aria-label="Descrizione attività futura" oninput="updateFutureRow(${idx}, 'activity', this.value)"></td>
          <td class="cons-row-actions no-print">
            <button class="btn btn-sm btn-red" onclick="deleteFutureRow(${idx})" aria-label="Elimina attività futura" title="Elimina">✕</button>
          </td>
        </tr>
      `).join('');
    }

    function updateConsField(field, val) {
      if (!state.currentConsegne) return;
      state.currentConsegne[field] = val;
      saveState();
    }

    function autoResizeConsField(field) {
      field.style.height = 'auto';
      field.style.height = field.scrollHeight + 'px';
    }

    function addConsegneRow(type) {
      if (!state.currentConsegne) return;
      state.currentConsegne.rows.push({
        type: type,
        time: '08:00',
        activity: type === 'banner' ? 'PAUSA / RANCIO' : 'NUOVA ATTIVITÀ',
        participants: type === 'banner' ? '' : 'TUTTO IL CORSO',
        location: type === 'banner' ? '' : 'P.A.2'
      });
      saveState();
      renderConsegneView();
    }

    function updateConsegneRow(idx, field, val) {
      if (!state.currentConsegne || !state.currentConsegne.rows[idx]) return;
      state.currentConsegne.rows[idx][field] = val;
      saveState();
    }

    function moveConsegneRow(idx, dir) {
      const rows = state.currentConsegne.rows;
      const target = idx + dir;
      if (target < 0 || target >= rows.length) return;
      [rows[idx], rows[target]] = [rows[target], rows[idx]];
      saveState();
      renderConsegneView();
    }

    function deleteConsegneRow(idx) {
      state.currentConsegne.rows.splice(idx, 1);
      saveState();
      renderConsegneView();
    }

    function addFutureActivityRow() {
      state.currentConsegne.future.push({ date: '01 DIC', personnel: 'TUTTO IL CORSO', activity: 'NUOVA ATTIVITÀ PROGRAMMATA' });
      saveState();
      renderConsegneView();
    }

    function updateFutureRow(idx, field, val) {
      if (!state.currentConsegne || !state.currentConsegne.future[idx]) return;
      state.currentConsegne.future[idx][field] = val;
      saveState();
    }

    function deleteFutureRow(idx) {
      state.currentConsegne.future.splice(idx, 1);
      saveState();
      renderConsegneView();
    }

    function createNewConsegneSheet(duplicateCurrent) {
      if (duplicateCurrent && state.currentConsegne) {
        const copy = JSON.parse(JSON.stringify(state.currentConsegne));
        copy.id = 'cns_' + Date.now();
        copy.dateLabel = 'Nuova Data (modifica)';
        copy.updatedAt = new Date().toISOString();
        state.currentConsegne = copy;
        showToast('Foglio duplicato: modifica la data e le righe.');
      } else {
        state.currentConsegne = {
          id: 'cns_' + Date.now(),
          area: 'AREA MARESCIALLI',
          dateLabel: new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
          subtitle: '28° N.MRS - CONSEGNE GIORNALIERE - ANUBIS',
          signer: state.currentConsegne ? state.currentConsegne.signer : 'IL COMANDANTE ALLA CLASSE\n(C.C. Gianluca PISANI)',
          rows: [
            { type: 'normal', time: '06:45', activity: 'SVEGLIA', participants: 'TUTTO IL CORSO', location: 'P.A.2' }
          ],
          future: [],
          notes: state.currentConsegne ? state.currentConsegne.notes : '',
          permanent: state.currentConsegne ? state.currentConsegne.permanent : '',
          updatedAt: new Date().toISOString()
        };
        showToast('Creato nuovo foglio consegne vuoto.');
      }
      saveState();
      renderConsegneView();
    }

    function saveCurrentConsegneSheet() {
      if (!state.currentConsegne) return;
      state.currentConsegne.updatedAt = new Date().toISOString();
      const idx = state.consegneArchive.findIndex(x => x.id === state.currentConsegne.id);
      const copy = JSON.parse(JSON.stringify(state.currentConsegne));
      if (idx >= 0) {
        state.consegneArchive[idx] = copy;
      } else {
        state.consegneArchive.unshift(copy);
      }
      saveState();
      document.getElementById('consArchiveCount').textContent = state.consegneArchive.length;
      showToast('Foglio Consegne salvato in archivio!');
    }

    function renderConsegneArchive() {
      const list = document.getElementById('consArchiveList');
      if (state.consegneArchive.length === 0) {
        list.innerHTML = '<div style="font-size:13px; color:var(--text-muted);">Nessun foglio consegne ancora archiviato. Clicca su "Archivia / Salva Consegne" per conservarlo.</div>';
        return;
      }
      list.innerHTML = state.consegneArchive.map((item, idx) => `
        <div class="search-item">
          <div>
            <strong style="color:var(--gold-400);">${escapeHtml(item.dateLabel)} — ${escapeHtml(item.subtitle)}</strong>
            <div style="font-size:11px; color:var(--text-muted); margin-top:3px;">
              ${item.rows.length} righe attività • Archiviato il ${new Date(item.updatedAt).toLocaleString('it-IT')}
            </div>
          </div>
          <div style="display:flex; gap:6px;">
            <button class="btn btn-sm btn-gold" onclick="loadConsegneFromArchive(${idx})">Apri / Modifica</button>
            <button class="btn btn-sm btn-red" onclick="requestDeleteConsegneFromArchive(${idx})">Elimina</button>
          </div>
        </div>
      `).join('');
    }

    function loadConsegneFromArchive(idx) {
      const item = state.consegneArchive[idx];
      if (!item) return;
      state.currentConsegne = JSON.parse(JSON.stringify(item));
      saveState();
      switchConsSubView('editor');
      showToast('Foglio consegne caricato dall\'archivio.');
    }

    function requestDeleteConsegneFromArchive(idx) {
      openConfirmModal('Eliminare definitivamente questo foglio consegne dall\'archivio?', function() {
        state.consegneArchive.splice(idx, 1);
        saveState();
        document.getElementById('consArchiveCount').textContent = state.consegneArchive.length;
        renderConsegneArchive();
        showToast('Foglio consegne rimosso dall\'archivio.');
      });
    }

    /* ================= MATTINALE, ESPORTAZIONE E BACKUP ================= */
    function generateReportText() {
      const now = new Date();
      const dateStr = now.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
      const timeStr = now.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });

      const total = state.cadets.length;
      let absent = 0;
      let internal = 0;
      const catStats = {};

      state.cadets.forEach(c => {
        if (!catStats[c.categoria]) catStats[c.categoria] = { tot: 0, pres: 0, ass: 0 };
        catStats[c.categoria].tot++;
        const st = getCadetStatus(c.id);
        if (st.type === 'ABSENT') {
          absent++;
          catStats[c.categoria].ass++;
        } else {
          catStats[c.categoria].pres++;
          if (st.type === 'INTERNAL') internal++;
        }
      });

      const present = total - absent;
      const cadetMap = {};
      state.cadets.forEach(c => cadetMap[c.id] = c);

      let lines = [];
      lines.push('========================================================');
      lines.push('MARINA MILITARE — 28° CORSO ALLIEVI MARESCIALLI');
      lines.push(`SITUAZIONE FORZA E MOVIMENTI DEL ${dateStr} ORE ${timeStr}`);
      lines.push('========================================================');
      lines.push(`FORZA EFFETTIVA : ${total}`);
      lines.push(`PRESENTI IN SEDE: ${present}`);
      lines.push(`ASSENTI / FUORI : ${absent}`);
      lines.push(`ESENTI / INTERNI: ${internal}`);
      lines.push('--------------------------------------------------------');
      lines.push('DETTAGLIO PER CATEGORIA:');
      Object.keys(catStats).sort().forEach(cat => {
        const s = catStats[cat];
        lines.push(`  • ${cat.padEnd(10, ' ')} -> Forza: ${String(s.tot).padStart(2,' ')} | Presenti: ${String(s.pres).padStart(2,' ')} | Assenti: ${String(s.ass).padStart(2,' ')}`);
      });
      lines.push('--------------------------------------------------------');
      lines.push('DETTAGLIO NOMINATIVO LAVAGNA:');

      let hasAny = false;
      state.columns.forEach(col => {
        const items = state.entries.filter(e => e.colId === col.id);
        if (items.length > 0) {
          hasAny = true;
          lines.push(`\n[${col.title}] (${items.length}):`);
          items.forEach(e => {
            const c = cadetMap[e.cadetId];
            const name = c ? `${c.cognome} ${c.nome} [${c.categoria}]` : 'ID ' + e.cadetId;
            lines.push(`  - ${name}${e.note ? ' -> ' + e.note : ''}`);
          });
        }
      });

      if (!hasAny) {
        lines.push('  Nessun movimento registrato (tutti presenti in sede).');
      }
      lines.push('========================================================');

      const ta = document.getElementById('reportOutput');
      if (ta) ta.value = lines.join('\n');
    }

    function copyReport() {
      generateReportText();
      const ta = document.getElementById('reportOutput');
      ta.select();
      document.execCommand('copy');
      showToast('Mattinale copiato negli appunti!');
    }

    function exportBackupJSON() {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'SGA_28Corso_Completo_' + new Date().toISOString().slice(0, 10) + '.json';
      a.click();
      URL.revokeObjectURL(url);
    }

    function importBackupJSON(event) {
      const file = event.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function(e) {
        try {
          const parsed = JSON.parse(e.target.result);
          const payload = getDataFilePayload(parsed);
          if (payload && Array.isArray(payload.cadets)) {
            state.cadets = payload.cadets;
            state.columns = payload.columns || JSON.parse(JSON.stringify(BOARD_COLUMNS));
            state.entries = payload.entries || [];
            state.squads = buildDefaultSquads();
            if (payload.squads) {
              SQUAD_NAMES.forEach(sq => {
                if (Array.isArray(payload.squads[sq])) state.squads[sq] = payload.squads[sq];
              });
            }
            state.inquadratori = Array.isArray(payload.inquadratori) ? payload.inquadratori : [];
            state.piscinaBrevettati = Array.isArray(payload.piscinaBrevettati) ? payload.piscinaBrevettati : [];
            state.infermieri = Array.isArray(payload.infermieri) ? payload.infermieri : buildDefaultInfermieri(state.cadets);
            if (payload.currentGuard) state.currentGuard = payload.currentGuard;
            if (Array.isArray(payload.guardArchive)) state.guardArchive = payload.guardArchive;
            if (payload.currentConsegne) state.currentConsegne = payload.currentConsegne;
            if (Array.isArray(payload.consegneArchive)) state.consegneArchive = payload.consegneArchive;
            saveState();
            renderHub();
            renderBoard();
            renderRoster();
            renderGuardView();
            renderConsegneView();
            showToast('Backup completo caricato con successo!');
          } else {
            showToast('File JSON non valido.');
          }
        } catch (err) {
          showToast('Errore durante la lettura del file JSON.');
        }
      };
      reader.readAsText(file);
    }

    function exportCSV() {
      const rows = [['N.', 'Categoria', 'Cognome', 'Nome', 'Matricola', 'Squadra Guardia', 'Posizione Attuale']];
      state.cadets.forEach((c, i) => {
        const st = getCadetStatus(c.id);
        rows.push([i + 1, c.categoria, c.cognome, c.nome, c.matricola || '', getCadetSquad(c.id), st.label]);
      });
      const csv = rows.map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(';')).join('\n');
      const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Elenco_28Corso_SGA_' + new Date().toISOString().slice(0, 10) + '.csv';
      a.click();
      URL.revokeObjectURL(url);
    }

    function requestResetToDefault() {
      openConfirmModal('Ripristinare tutti i dati originali e svuotare lavagna e archivi anche nei dati locali?', function() {
        localStorage.removeItem(STORAGE_KEY);
        initDefaultState();
        renderHub();
        renderBoard();
        renderRoster();
        renderGuardView();
        renderConsegneView();
        generateReportText();
        saveState(true);
        showToast('Dati originali ripristinati e salvati localmente.');
      });
    }

    function closeModal(id) {
      document.getElementById(id).classList.remove('open');
    }

    function escapeHtml(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    /* ================= AVVIO BLINDATO DELL'APPLICAZIONE ================= */
    async function bootstrapApp() {
      try {
        checkAuthGate();
        loadState();
        renderDataPersistence();
        try {
          await restoreSavedDataFolder();
        } catch (error) {
          console.error('Errore caricamento cartella dati:', error);
          updateSaveStatus('● Errore lettura cartella');
          showToast(`Impossibile leggere l’archivio locale: ${error.message || 'errore di accesso'}. Uso la copia del browser.`);
        }
        renderCourseCrests();
        updateClock();
        setInterval(updateClock, 1000);
        renderHub();
        renderBoard();
        renderRoster();
        renderGuardView();
        renderConsegneView();

      } catch (err) {
        console.error('Errore avvio SGA:', err);
      }
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bootstrapApp);
    } else {
      bootstrapApp();
    }
