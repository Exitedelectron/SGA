    /* ================= COSTANTI E STEMMA ================= */
    const LEGACY_STORAGE_KEY = 'SGA_MM_28_DATA_V3';
    const LEGACY_AUTH_KEYS = [
      'SGA_MM_28_AUTH_TOKEN_V1',
      'SGA_MM_28_AUTH_USER_V1',
      'SGA_MM_28_LOCAL_CREDS_V1'
    ];
    const DATA_TABLE = 'sga_app_data';
    const DATA_ROW_ID = 'shared';
    const ROSTER_TABLE = 'allievi';
    const OFFICIAL_CREST_URL = '8431dbf5-f107-4a07-83ac-aab3895e554a.jpg';

    let supabaseClient = null;
    let currentUser = null;
    let remoteDataReady = false;
    let legacyStateFound = false;
    let remoteSaveTimer = null;
    let remoteSaveQueue = Promise.resolve();
    let remoteSaveError = null;
    let cadetSaveInProgress = false;

    function initializeSupabase() {
      const config = window.SGA_SUPABASE_CONFIG;
      if (!window.supabase || !config || !config.url || !config.publishableKey) {
        updateSaveStatus('● Configura Supabase');
        return false;
      }
      supabaseClient = window.supabase.createClient(config.url, config.publishableKey);
      return true;
    }

    function checkAuthGate(isAuthenticated) {
      const gate = document.getElementById('authGate');
      if (!gate) return;
      if (isAuthenticated) {
        gate.classList.add('hidden');
      } else {
        gate.classList.remove('hidden');
        const loginForm = document.getElementById('authLoginForm');
        const initialDataStep = document.getElementById('initialDataStep');
        if (loginForm) loginForm.style.display = '';
        if (initialDataStep) initialDataStep.style.display = 'none';
        const userField = document.getElementById('loginUserInput');
        if (userField) setTimeout(() => userField.focus(), 50);
      }
    }

    function showInitialDataStep() {
      const loginForm = document.getElementById('authLoginForm');
      const initialDataStep = document.getElementById('initialDataStep');
      const errorBox = document.getElementById('authErrorBox');
      if (loginForm) loginForm.style.display = 'none';
      if (initialDataStep) initialDataStep.style.display = 'block';
      if (errorBox) errorBox.style.display = 'none';
    }

    function clearLegacyAuthData() {
      try {
        LEGACY_AUTH_KEYS.forEach(key => {
          localStorage.removeItem(key);
          sessionStorage.removeItem(key);
        });
      } catch (error) {
        console.warn('Impossibile rimuovere le vecchie credenziali locali:', error);
      }
    }

    async function handleLoginSubmit(event) {
      event.preventDefault();
      const userField = document.getElementById('loginUserInput');
      const passwordField = document.getElementById('loginPassInput');
      const userVal = userField ? userField.value || '' : '';
      const passVal = passwordField ? passwordField.value || '' : '';
      const errBox = document.getElementById('authErrorBox');
      const submitBtn = event.target.querySelector('button[type="submit"]');

      if (!supabaseClient) {
        if (errBox) {
          errBox.textContent = 'Supabase non è configurato. Segui le istruzioni di configurazione.';
          errBox.style.display = 'block';
        }
        if (passwordField) passwordField.value = '';
        return;
      }

      if (!window.SGA_AUTH_UTILS) {
        if (errBox) {
          errBox.textContent = 'Il modulo di accesso non è caricato. Aggiorna la pagina e riprova.';
          errBox.style.display = 'block';
        }
        if (passwordField) passwordField.value = '';
        return;
      }

      let loginEmail;
      try {
        loginEmail = window.SGA_AUTH_UTILS.loginEmailForIdentifier(userVal);
      } catch (error) {
        if (errBox) {
          errBox.textContent = error.message;
          errBox.style.display = 'block';
        }
        if (passwordField) passwordField.value = '';
        if (userField) userField.focus();
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Verifica in corso...';
      }
      if (errBox) errBox.style.display = 'none';

      let signInCompleted = false;
      try {
        const { data, error } = await supabaseClient.auth.signInWithPassword({
          email: loginEmail,
          password: passVal
        });
        signInCompleted = true;
        if (error) {
          console.error('Errore accesso Supabase:', error);
          remoteDataReady = false;
          if (errBox) {
            errBox.textContent = 'Nome utente o password non validi, oppure account non confermato.';
            errBox.style.display = 'block';
          }
          return;
        }
        currentUser = data && data.user;
        if (!currentUser) {
          if (errBox) {
            errBox.textContent = 'Nome utente o password non validi, oppure account non confermato.';
            errBox.style.display = 'block';
          }
          return;
        }

        const hasData = await syncFromDatabase(true);
        clearLegacyAuthData();
        if (hasData) {
          checkAuthGate(true);
          showToast('Accesso effettuato. Dati sincronizzati con Supabase.');
        } else {
          showInitialDataStep();
        }
      } catch (error) {
        console.error('Errore accesso o caricamento dati Supabase:', error);
        remoteDataReady = false;
        const hadAuthenticatedUser = Boolean(currentUser);
        if (currentUser) {
          try {
            const { error: signOutError } = await supabaseClient.auth.signOut();
            if (signOutError) console.error('Errore chiusura sessione dopo il login:', signOutError);
          } catch (signOutError) {
            console.error('Errore chiusura sessione dopo il login:', signOutError);
          }
          currentUser = null;
        }
        if (errBox) {
          errBox.textContent = hadAuthenticatedUser
            ? 'Accesso riuscito, ma i dati applicativi non sono disponibili. Riprova.'
            : signInCompleted
              ? 'Nome utente o password non validi, oppure account non confermato.'
              : 'Impossibile raggiungere Supabase. Verifica la connessione e riprova.';
          errBox.style.display = 'block';
        }
      } finally {
        if (passwordField) passwordField.value = '';
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Accedi al Sistema';
        }
        if (errBox && errBox.style.display === 'block' && passwordField) {
          passwordField.focus();
        }
      }
    }

    async function logoutSession() {
      try {
        await flushDatabaseSave();
      } catch (error) {
        console.error('Errore salvataggio prima della disconnessione:', error);
        showToast('Disconnessione annullata: le ultime modifiche non sono state salvate.');
        return;
      }
      if (supabaseClient) {
        const { error } = await supabaseClient.auth.signOut();
        if (error) {
          console.error('Errore chiusura sessione Supabase:', error);
          showToast(`Impossibile chiudere la sessione: ${error.message}`);
          return;
        }
      }
      currentUser = null;
      remoteDataReady = false;
      checkAuthGate(false);
      showToast('Sessione chiusa.');
    }

    function renderCourseCrests() {
      const markup = `<img src="${OFFICIAL_CREST_URL}" alt="Stemma 28° Corso ANUBIS">`;
      const hEl = document.getElementById('headerCrestContainer');
      const cEl = document.getElementById('consegneCrestContainer');
      if (hEl) hEl.innerHTML = markup;
      if (cEl) cEl.innerHTML = markup;
    }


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
      franchiSheets: [],
      currentGuard: null,
      guardArchive: [],
      currentConsegne: null,
      consegneArchive: []
    };

    let activeGuardPick = { rowIdx: 0, colIdx: 0 };
    let guardViewingSheetId = null;
    let franchiViewingDate = '';
    let guardImportDraft = null;
    let guardOcrScriptPromise = null;
    let guardImportDaySquads = [];
    let guardImportRunId = 0;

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
      return (cadetsList || [])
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

    function parseGuardOcrTsv(tsv) {
      const lines = String(tsv || '').trim().split(/\r?\n/);
      if (lines.length < 2) return [];
      const headers = lines[0].split('\t');
      const columnIndex = name => headers.indexOf(name);
      const indexes = {
        level: columnIndex('level'),
        left: columnIndex('left'),
        top: columnIndex('top'),
        width: columnIndex('width'),
        height: columnIndex('height'),
        confidence: columnIndex('conf'),
        text: columnIndex('text')
      };
      if (Object.values(indexes).some(index => index < 0)) {
        throw new Error('Il risultato OCR non contiene le coordinate delle parole.');
      }

      return lines.slice(1).map(line => {
        const values = line.split('\t');
        return {
          level: Number(values[indexes.level]),
          x0: Number(values[indexes.left]),
          y0: Number(values[indexes.top]),
          width: Number(values[indexes.width]),
          height: Number(values[indexes.height]),
          confidence: Number(values[indexes.confidence]),
          text: values.slice(indexes.text).join('\t').trim()
        };
      }).filter(word =>
        word.level === 5 &&
        word.text &&
        Number.isFinite(word.x0) &&
        Number.isFinite(word.y0) &&
        Number.isFinite(word.width) &&
        Number.isFinite(word.height)
      ).map(word => Object.assign(word, {
        x1: word.x0 + word.width,
        y1: word.y0 + word.height
      }));
    }

    function medianNumber(values) {
      if (values.length === 0) return 0;
      const sorted = values.slice().sort((a, b) => a - b);
      const middle = Math.floor(sorted.length / 2);
      return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
    }

    function fitGuardOcrLine(points) {
      const slopes = [];
      for (let i = 0; i < points.length; i++) {
        for (let j = i + 1; j < points.length; j++) {
          if (points[j].x !== points[i].x) {
            slopes.push((points[j].y - points[i].y) / (points[j].x - points[i].x));
          }
        }
      }
      const slope = medianNumber(slopes);
      return {
        slope,
        intercept: medianNumber(points.map(point => point.y - slope * point.x))
      };
    }

    function clusterGuardOcrColumns(words, columnCount, imageWidth) {
      if (words.length < columnCount * 3) {
        throw new Error('Non sono state riconosciute abbastanza parole nella griglia.');
      }
      const values = words.map(word => (word.x0 + word.x1) / 2).sort((a, b) => a - b);
      let centers = Array.from({ length: columnCount }, (_, index) =>
        values[Math.min(values.length - 1, Math.floor((index + 0.5) * values.length / columnCount))]
      );

      for (let iteration = 0; iteration < 40; iteration++) {
        const clusters = Array.from({ length: columnCount }, () => []);
        values.forEach(value => {
          let closest = 0;
          for (let index = 1; index < centers.length; index++) {
            if (Math.abs(value - centers[index]) < Math.abs(value - centers[closest])) closest = index;
          }
          clusters[closest].push(value);
        });
        if (clusters.some(cluster => cluster.length === 0)) {
          throw new Error('Non riesco a distinguere le sette colonne del foglio.');
        }
        const nextCenters = clusters.map(cluster =>
          cluster.reduce((sum, value) => sum + value, 0) / cluster.length
        );
        if (nextCenters.every((center, index) => Math.abs(center - centers[index]) < 0.25)) {
          centers = nextCenters;
          break;
        }
        centers = nextCenters;
      }

      centers.sort((a, b) => a - b);
      const gaps = centers.slice(1).map((center, index) => center - centers[index]);
      if (gaps.some(gap => gap < imageWidth * 0.035 || gap > imageWidth * 0.16)) {
        throw new Error('La griglia delle colonne non è stata rilevata con sufficiente chiarezza.');
      }
      return centers;
    }

    function mapGuardOcrWordsToCells(words, imageWidth, imageHeight, rowCount = GUARD_ROLES.length) {
      const bodyWords = words.filter(word => {
        const x = (word.x0 + word.x1) / 2;
        const y = (word.y0 + word.y1) / 2;
        return word.text &&
          Number(word.confidence) >= 10 &&
          x >= imageWidth * 0.20 &&
          x <= imageWidth * 0.95 &&
          y >= imageHeight * 0.22 &&
          y <= imageHeight * 0.67;
      });
      const columnCenters = clusterGuardOcrColumns(bodyWords, 7, imageWidth);
      const wordsByColumn = Array.from({ length: 7 }, () => []);
      bodyWords.forEach(word => {
        const x = (word.x0 + word.x1) / 2;
        const colIdx = columnCenters.reduce((closest, center, index) =>
          Math.abs(x - center) < Math.abs(x - columnCenters[closest]) ? index : closest
        , 0);
        wordsByColumn[colIdx].push(word);
      });
      if (wordsByColumn.some(column => column.length < Math.max(4, rowCount * 0.2))) {
        throw new Error('Una o più colonne non contengono abbastanza testo per ricostruire il foglio.');
      }

      const topLine = fitGuardOcrLine(wordsByColumn.map((column, colIdx) => ({
        x: colIdx,
        y: Math.min(...column.map(word => (word.y0 + word.y1) / 2))
      })));
      const bottomLine = fitGuardOcrLine(wordsByColumn.map((column, colIdx) => ({
        x: colIdx,
        y: Math.max(...column.map(word => (word.y0 + word.y1) / 2))
      })));
      const rowStep = (bottomLine.intercept - topLine.intercept) / Math.max(1, rowCount - 1);
      if (!Number.isFinite(rowStep) || rowStep < imageHeight * 0.003 || rowStep > imageHeight * 0.04) {
        throw new Error('Non riesco a rilevare le righe della tabella. Usa una foto frontale e completa.');
      }

      const cells = Array.from({ length: rowCount }, () =>
        Array.from({ length: 7 }, () => ({ words: [], confidence: [] }))
      );
      bodyWords.forEach(word => {
        const x = (word.x0 + word.x1) / 2;
        const y = (word.y0 + word.y1) / 2;
        const colIdx = columnCenters.reduce((closest, center, index) =>
          Math.abs(x - center) < Math.abs(x - columnCenters[closest]) ? index : closest
        , 0);
        const expectedTop = topLine.intercept + topLine.slope * colIdx;
        const rowIdx = Math.round((y - expectedTop) / rowStep);
        if (rowIdx < 0 || rowIdx >= rowCount) return;
        cells[rowIdx][colIdx].words.push(word);
        cells[rowIdx][colIdx].confidence.push(Number(word.confidence));
      });

      return cells.map(row => row.map(cell => {
        const sortedWords = cell.words.sort((a, b) => a.x0 - b.x0);
        return {
          raw: sortedWords.map(word => word.text).join(' ').trim(),
          confidence: cell.confidence.length
            ? cell.confidence.reduce((sum, value) => sum + value, 0) / cell.confidence.length
            : 0
        };
      }));
    }

    function normalizeGuardOcrText(value) {
      return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');
    }

    function guardOcrNameSimilarity(left, right) {
      if (!left || !right) return 0;
      const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
      for (let i = 1; i <= left.length; i++) {
        let diagonal = previous[0];
        previous[0] = i;
        for (let j = 1; j <= right.length; j++) {
          const above = previous[j];
          previous[j] = Math.min(
            previous[j] + 1,
            previous[j - 1] + 1,
            diagonal + (left[i - 1] === right[j - 1] ? 0 : 1)
          );
          diagonal = above;
        }
      }
      return 1 - previous[right.length] / Math.max(left.length, right.length);
    }

    function matchGuardOcrCadetName(raw) {
      const normalized = normalizeGuardOcrText(raw);
      if (!normalized) return { matched: true, value: '' };
      if (normalized === 'ND') return { matched: true, value: '#N/D' };

      const candidates = state.cadets.map(cadet => {
        const surname = normalizeGuardOcrText(cadet.cognome);
        const shortName = normalizeGuardOcrText(formatCadetShort(cadet));
        const fullName = normalizeGuardOcrText(`${cadet.cognome} ${cadet.nome}`);
        const exact = normalized === surname || normalized === shortName || normalized === fullName;
        const containedSurname = surname.length >= 4 && normalized.length >= 4 &&
          (normalized.includes(surname) || surname.includes(normalized));
        const score = exact
          ? 1
          : containedSurname
            ? 0.93
            : Math.max(
              guardOcrNameSimilarity(normalized, surname),
              guardOcrNameSimilarity(normalized, shortName),
              guardOcrNameSimilarity(normalized, fullName)
            );
        return { cadet, score, exact };
      }).sort((a, b) => b.score - a.score);

      const best = candidates[0];
      const next = candidates[1];
      if (
        best &&
        (best.exact || best.score >= 0.82) &&
        (!next || best.score - next.score >= 0.12 || (best.exact && best.score > next.score))
      ) {
        return { matched: true, value: formatCadetShort(best.cadet), cadetId: best.cadet.id };
      }
      return { matched: false, value: String(raw || '').trim() };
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

    function formatMovementPeriod(entry) {
      if (!entry || !entry.periodStartDate || !entry.periodEndDate) return '';
      return `${formatDateIT(entry.periodStartDate)} - ${formatDateIT(entry.periodEndDate)}`;
    }

    const FRANCHI_WEEKDAYS = [0, 2, 4, 6];

    function isFranchiDate(isoDate) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate || '')) return false;
      const date = new Date(`${isoDate}T12:00:00`);
      const [year, month, day] = isoDate.split('-').map(Number);
      return date.getFullYear() === year &&
        date.getMonth() + 1 === month &&
        date.getDate() === day &&
        FRANCHI_WEEKDAYS.includes(date.getDay());
    }

    function getNextFranchiDate(fromDate = new Date()) {
      for (let offset = 0; offset < 7; offset++) {
        const candidate = new Date(
          fromDate.getFullYear(),
          fromDate.getMonth(),
          fromDate.getDate() + offset,
          12
        );
        const isoDate = [
          candidate.getFullYear(),
          String(candidate.getMonth() + 1).padStart(2, '0'),
          String(candidate.getDate()).padStart(2, '0')
        ].join('-');
        if (isFranchiDate(isoDate)) return isoDate;
      }
      return '';
    }

    function isMovementActiveOnDate(entry, isoDate) {
      if (entry && entry.effectiveStartDate && Number.isSafeInteger(Number(entry.durationDays))) {
        const endDate = addDaysToIsoDate(entry.effectiveStartDate, Number(entry.durationDays) - 1);
        return Boolean(endDate && isoDate >= entry.effectiveStartDate && isoDate <= endDate);
      }
      return true;
    }

    function isCadetAssignedToGuardOnDate(cadetId, isoDate) {
      const cadet = state.cadets.find(item => item.id === cadetId);
      if (!cadet) return false;
      const label = normalizeGuardLabel(formatCadetShort(cadet));
      const matchingCadets = state.cadets.filter(item =>
        normalizeGuardLabel(formatCadetShort(item)) === label
      );
      if (!label || matchingCadets.length !== 1) return false;

      const sheets = [...state.guardArchive, state.currentGuard].filter(Boolean);
      return sheets.some(sheet => {
        if (!Array.isArray(sheet.days) || !Array.isArray(sheet.matrix)) return false;
        const colIdx = sheet.days.findIndex((_, index) => getGuardDayIso(sheet, index) === isoDate);
        if (colIdx < 0) return false;
        return sheet.matrix.some(row =>
          Array.isArray(row) && normalizeGuardLabel(row[colIdx]) === label
        );
      });
    }

    function getFranchiNoteForCadet(cadetId, isoDate) {
      if (isCadetAssignedToGuardOnDate(cadetId, isoDate)) return 'Guardia';
      const entries = state.entries.filter(entry =>
        entry.cadetId === cadetId && isMovementActiveOnDate(entry, isoDate)
      );
      if (entries.length === 0) return 'Franco';

      const notes = entries.map(entry => {
        const column = state.columns.find(item => item.id === entry.colId);
        const note = String(entry.note || '').trim();
        return note || (column ? column.title : entry.colId) || 'Movimento';
      }).filter(Boolean);
      return Array.from(new Set(notes)).join(' / ') || 'Franco';
    }

    function buildFranchiSheet(isoDate) {
      if (!isFranchiDate(isoDate)) {
        throw new Error('Il foglio franchi si può creare solo di martedì, giovedì, sabato o domenica.');
      }
      const rows = state.cadets
        .slice()
        .sort((a, b) =>
          a.cognome.localeCompare(b.cognome, 'it') ||
          a.nome.localeCompare(b.nome, 'it')
        )
        .map(cadet => ({
          matricola: cadet.matricola || '',
          categoria: cadet.categoria || '',
          cognome: cadet.cognome || '',
          nome: cadet.nome || '',
          note: getFranchiNoteForCadet(cadet.id, isoDate),
          anticipiRitardi: '0',
          uscita: ''
        }));
      return {
        date: isoDate,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        rows
      };
    }

    function formatFranchiDate(isoDate) {
      if (!isoDate) return '';
      return new Date(`${isoDate}T12:00:00`).toLocaleDateString('it-IT', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      });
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

    function calculateMovementDateRange(startDate, durationInput) {
      const durationText = durationInput == null ? '' : String(durationInput).trim();
      if (!startDate && !durationText) return null;
      if (!startDate || !durationText) {
        throw new Error('Inserisci sia la data d’inizio sia la durata in giorni.');
      }

      const parsedStart = new Date(`${startDate}T12:00:00`);
      const [year, month, day] = startDate.split('-').map(Number);
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
        Number.isNaN(parsedStart.getTime()) ||
        parsedStart.getFullYear() !== year ||
        parsedStart.getMonth() + 1 !== month ||
        parsedStart.getDate() !== day
      ) {
        throw new Error('Inserisci una data d’inizio valida.');
      }

      const durationDays = Number(durationText);
      if (!Number.isSafeInteger(durationDays) || durationDays < 1) {
        throw new Error('La durata deve essere un numero intero di giorni maggiore di zero.');
      }

      const periodStartDate = addDaysToIsoDate(startDate, -1);
      const periodEndDate = addDaysToIsoDate(startDate, durationDays - 1);
      if (!periodStartDate || !periodEndDate) {
        throw new Error('Il periodo inserito non è valido.');
      }

      return { effectiveStartDate: startDate, durationDays, periodStartDate, periodEndDate };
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
        signer: signer || '',
        days,
        matrix,
        updatedAt: new Date().toISOString()
      };
    }

    function buildEmptyConsegneSheet() {
      return {
        id: 'cns_' + Date.now(),
        area: '',
        dateLabel: '',
        subtitle: '',
        signer: '',
        rows: [],
        future: [],
        notes: '',
        permanent: '',
        updatedAt: new Date().toISOString()
      };
    }

    /* ================= CARICAMENTO DATI E MIGRAZIONE ================= */
    function normalizeCadetId(id) {
      if (id === null || id === undefined || String(id).trim() === '') {
        throw new Error('Trovato un ID allievo vuoto.');
      }
      const value = String(id).trim();
      if (!/^-?\d+$/.test(value)) {
        throw new Error('Trovato un ID allievo non compatibile con il tipo bigint.');
      }
      try {
        return BigInt(value).toString();
      } catch (error) {
        throw new Error('Trovato un ID allievo non compatibile con il tipo bigint.');
      }
    }

    function normalizeCadetRecord(cadet) {
      return {
        id: normalizeCadetId(cadet.id_text !== undefined ? cadet.id_text : cadet.id),
        categoria: cadet.categoria == null ? '' : String(cadet.categoria),
        cognome: cadet.cognome == null ? '' : String(cadet.cognome),
        nome: cadet.nome == null ? '' : String(cadet.nome),
        matricola: cadet.matricola == null ? '' : String(cadet.matricola)
      };
    }

    function cadetMatricolaKey(value) {
      const matricola = String(value == null ? '' : value).trim().toUpperCase();
      return matricola || null;
    }

    function remapCadetReferences(parsed, roster) {
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('I dati applicativi Supabase non sono validi.');
      }
      const payload = JSON.parse(JSON.stringify(parsed));
      const legacyCadets = Array.isArray(payload.cadets) ? payload.cadets : [];
      const rosterById = new Map(roster.map(cadet => [cadet.id, cadet.id]));
      const rosterByMatricola = new Map();
      const rosterMatricolaCounts = new Map();
      roster.forEach(cadet => {
        const key = cadetMatricolaKey(cadet.matricola);
        if (!key) return;
        rosterMatricolaCounts.set(key, (rosterMatricolaCounts.get(key) || 0) + 1);
        rosterByMatricola.set(key, cadet.id);
      });

      const legacyIdCounts = new Map();
      const legacyMatricolaCounts = new Map();
      legacyCadets.forEach(cadet => {
        const id = normalizeCadetId(cadet.id);
        legacyIdCounts.set(id, (legacyIdCounts.get(id) || 0) + 1);
        const key = cadetMatricolaKey(cadet.matricola);
        if (key) legacyMatricolaCounts.set(key, (legacyMatricolaCounts.get(key) || 0) + 1);
      });

      const idMap = new Map();
      legacyCadets.forEach(cadet => {
        const oldId = normalizeCadetId(cadet.id);
        const originalIdIsExact = typeof cadet.id !== 'number' || Number.isSafeInteger(cadet.id);
        if (originalIdIsExact && rosterById.has(oldId)) {
          idMap.set(oldId, oldId);
          return;
        }
        const matricola = cadetMatricolaKey(cadet.matricola);
        if (
          legacyIdCounts.get(oldId) === 1 &&
          legacyMatricolaCounts.get(matricola) === 1 &&
          rosterMatricolaCounts.get(matricola) === 1
        ) {
          idMap.set(oldId, rosterByMatricola.get(matricola));
        }
      });

      const unresolved = new Set();
      const remapId = id => {
        if (id === null || id === undefined || id === '') return id;
        const oldId = normalizeCadetId(id);
        if (idMap.has(oldId)) return idMap.get(oldId);
        const referenceIdIsExact = typeof id !== 'number' || Number.isSafeInteger(id);
        if (referenceIdIsExact && rosterById.has(oldId)) return oldId;
        if (!referenceIdIsExact || legacyCadets.length > 0) unresolved.add(oldId);
        return oldId;
      };

      if (Array.isArray(payload.entries)) {
        payload.entries = payload.entries.map(entry => (
          entry && entry.cadetId != null
            ? Object.assign({}, entry, { cadetId: remapId(entry.cadetId) })
            : entry
        ));
      }
      if (payload.squads && typeof payload.squads === 'object') {
        Object.keys(payload.squads).forEach(squad => {
          if (Array.isArray(payload.squads[squad])) {
            payload.squads[squad] = payload.squads[squad].map(remapId);
          }
        });
      }
      ['inquadratori', 'piscinaBrevettati', 'infermieri'].forEach(key => {
        if (Array.isArray(payload[key])) payload[key] = payload[key].map(remapId);
      });

      if (unresolved.size > 0) {
        throw new Error(
          `Migrazione roster bloccata: ${unresolved.size} ID allievo collegati ai dati applicativi non corrispondono in modo univoco a public.allievi. Verifica gli ID o le matricole prima di continuare.`
        );
      }
      delete payload.cadets;
      return payload;
    }

    function createSharedDataSnapshot(source = state) {
      const snapshot = JSON.parse(JSON.stringify(source));
      delete snapshot.cadets;
      return snapshot;
    }

    function applyLoadedData(parsed, roster = null) {
      if (!parsed) return;
      const rosterSource = Array.isArray(roster)
        ? roster
        : (Array.isArray(parsed.cadets) ? parsed.cadets : []);
      state.cadets = rosterSource.map(normalizeCadetRecord);
      state.columns = parsed.columns && parsed.columns.length ? parsed.columns : JSON.parse(JSON.stringify(BOARD_COLUMNS));
      state.entries = Array.isArray(parsed.entries)
        ? parsed.entries.map(entry => (
            entry && entry.cadetId != null
              ? Object.assign({}, entry, { cadetId: normalizeCadetId(entry.cadetId) })
              : entry
          ))
        : [];
      if (parsed.squadsVersion === 'V3_PHOTO_EXACT' && parsed.squads) {
        state.squads = buildEmptySquads();
        SQUAD_NAMES.forEach(sq => {
          if (Array.isArray(parsed.squads[sq])) {
            state.squads[sq] = parsed.squads[sq].map(normalizeCadetId);
          }
        });
      } else {
        state.squads = buildEmptySquads();
      }
      state.inquadratori = Array.isArray(parsed.inquadratori)
        ? parsed.inquadratori.map(normalizeCadetId)
        : [];
      state.piscinaBrevettati = Array.isArray(parsed.piscinaBrevettati)
        ? parsed.piscinaBrevettati.map(normalizeCadetId)
        : [];
      state.infermieri = Array.isArray(parsed.infermieri) && parsed.infermieri.length > 0
        ? parsed.infermieri.map(normalizeCadetId)
        : buildDefaultInfermieri(state.cadets);
      state.franchiSheets = Array.isArray(parsed.franchiSheets) ? parsed.franchiSheets : [];
      state.squadsVersion = 'V3_PHOTO_EXACT';
      const startDate = new Date().toISOString().slice(0, 10);
      state.currentGuard = parsed.currentGuard || buildGuardSheetFromConfig(
        null,
        startDate,
        addDaysToIsoDate(startDate, 6),
        '',
        SQUAD_NAMES,
        ''
      );
      if (state.currentGuard && Array.isArray(state.currentGuard.matrix)) {
        const numCols = state.currentGuard.days.length;
        while (state.currentGuard.matrix.length < GUARD_ROLES.length) {
          state.currentGuard.matrix.push(Array(numCols).fill(''));
        }
      }
      state.guardArchive = Array.isArray(parsed.guardArchive) ? parsed.guardArchive : [];
      state.currentConsegne = parsed.currentConsegne || buildEmptyConsegneSheet();
      state.consegneArchive = Array.isArray(parsed.consegneArchive) ? parsed.consegneArchive : [];
    }

    function initDefaultState() {
      const startDate = new Date().toISOString().slice(0, 10);
      state.cadets = [];
      state.columns = JSON.parse(JSON.stringify(BOARD_COLUMNS));
      state.entries = [];
      state.squads = buildEmptySquads();
      state.inquadratori = [];
      state.piscinaBrevettati = [];
      state.infermieri = [];
      state.franchiSheets = [];
      state.squadsVersion = 'V3_PHOTO_EXACT';
      state.currentGuard = buildGuardSheetFromConfig(
        null,
        startDate,
        addDaysToIsoDate(startDate, 6),
        '',
        SQUAD_NAMES,
        ''
      );
      state.guardArchive = [];
      state.currentConsegne = buildEmptyConsegneSheet();
      state.consegneArchive = [];
    }

    function loadState() {
      legacyStateFound = false;
      try {
        const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.cadets) && parsed.cadets.length > 0) {
            applyLoadedData(parsed);
            legacyStateFound = true;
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

    function getDataFilePayload(parsed) {
      let payload = parsed;
      if (parsed && parsed.format === 'sga-local-db') {
        if (parsed.version !== 1) {
          throw new Error(`Versione archivio non supportata: ${parsed.version}.`);
        }
        payload = parsed.data;
      }
      if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
          (payload.cadets !== undefined && !Array.isArray(payload.cadets))) {
        throw new Error('Il file archivio non contiene dati SGA validi.');
      }
      return payload;
    }

    async function readSharedState() {
      const { data, error } = await supabaseClient
        .from(DATA_TABLE)
        .select('data,updated_at')
        .eq('id', DATA_ROW_ID)
        .maybeSingle();
      if (error) throw error;
      return data;
    }

    async function readRosterFromDatabase() {
      const { data, error } = await supabaseClient
        .from(ROSTER_TABLE)
        .select('id_text:id::text,categoria,cognome,nome,matricola')
        .order('id', { ascending: true });
      if (error) throw error;
      return (data || []).map(normalizeCadetRecord);
    }

    async function removeEmbeddedRoster(row, payload) {
      const { data, error } = await supabaseClient
        .from(DATA_TABLE)
        .update({
          data: payload,
          updated_at: new Date().toISOString()
        })
        .eq('id', DATA_ROW_ID)
        .eq('updated_at', row.updated_at)
        .select('id')
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        throw new Error('I dati condivisi sono cambiati durante la migrazione. Sincronizza e riprova.');
      }
    }

    async function syncFromDatabase(migrateIfEmpty = false) {
      if (!supabaseClient || !currentUser) {
        throw new Error('Effettua l’accesso a Supabase prima di sincronizzare.');
      }
      updateSaveStatus('● Lettura database…', true);
      const roster = await readRosterFromDatabase();
      let row = await readSharedState();
      if (!row && migrateIfEmpty && legacyStateFound) {
        const legacyState = remapCadetReferences(state, roster);
        const { error } = await supabaseClient.from(DATA_TABLE).insert({
          id: DATA_ROW_ID,
          data: legacyState
        });
        if (error && error.code !== '23505') throw error;
        row = await readSharedState();
        if (!row) throw new Error('Impossibile inizializzare l’archivio condiviso.');
      }
      if (!row && migrateIfEmpty) {
        remoteDataReady = false;
        updateSaveStatus('● Importa archivio iniziale');
        showInitialDataStep();
        renderHub();
        renderBoard();
        renderRoster();
        renderGuardView();
        renderConsegneView();
        return false;
      }
      if (!row || !row.data || typeof row.data !== 'object' || Array.isArray(row.data)) {
        throw new Error('Archivio Supabase vuoto o non valido.');
      }
      const hadEmbeddedRoster = Object.prototype.hasOwnProperty.call(row.data, 'cadets');
      const applicationData = remapCadetReferences(row.data, roster);
      applyLoadedData(applicationData, roster);
      if (hadEmbeddedRoster) {
        await removeEmbeddedRoster(row, applicationData);
      }
      remoteDataReady = true;
      try {
        localStorage.removeItem(LEGACY_STORAGE_KEY);
      } catch (error) {
        console.warn('Impossibile rimuovere la vecchia cache locale:', error);
      }
      renderHub();
      renderBoard();
      renderRoster();
      renderGuardView();
      renderConsegneView();
      updateSaveStatus('● Supabase');
      if (!migrateIfEmpty) showToast('Dati aggiornati da Supabase.');
      return true;
    }

    async function initializeEmptySharedData() {
      const errorBox = document.getElementById('authErrorBox');
      const button = document.getElementById('initializeEmptyDataButton');
      if (!supabaseClient || !currentUser) {
        if (errorBox) {
          errorBox.textContent = 'Effettua l’accesso a Supabase prima di inizializzare i dati.';
          errorBox.style.display = 'block';
        }
        return;
      }

      if (button) {
        button.disabled = true;
        button.textContent = 'Inizializzazione in corso...';
      }
      if (errorBox) errorBox.style.display = 'none';

      try {
        const roster = await readRosterFromDatabase();
        const applicationData = remapCadetReferences(createSharedDataSnapshot(state), roster);
        const { error } = await supabaseClient.from(DATA_TABLE).insert({
          id: DATA_ROW_ID,
          data: applicationData
        });
        if (error && error.code !== '23505') throw error;

        const loaded = await syncFromDatabase();
        if (!loaded) throw new Error('Impossibile inizializzare l’archivio condiviso.');
        clearLegacyAuthData();
        checkAuthGate(true);
        showToast(error
          ? 'Archivio già presente: dati caricati senza sovrascriverli.'
          : 'Archivio vuoto inizializzato; roster letto da public.allievi.');
      } catch (error) {
        console.error('Errore inizializzazione archivio Supabase:', error);
        if (errorBox) {
          errorBox.textContent = error.message || 'Impossibile inizializzare l’archivio condiviso.';
          errorBox.style.display = 'block';
        }
      } finally {
        if (button) {
          button.disabled = false;
          button.textContent = 'Inizia con archivio vuoto';
        }
      }
    }

    async function importInitialDataset(event) {
      const file = event.target.files[0];
      if (!file) return;
      const errorBox = document.getElementById('authErrorBox');
      try {
        if (!supabaseClient || !currentUser) {
          throw new Error('Effettua l’accesso a Supabase prima di importare il dataset.');
        }
        const payload = getDataFilePayload(JSON.parse(await file.text()));
        const roster = await readRosterFromDatabase();
        const applicationData = remapCadetReferences(payload, roster);
        const { error } = await supabaseClient.from(DATA_TABLE).insert({
          id: DATA_ROW_ID,
          data: applicationData
        });
        if (error && error.code === '23505') {
          await syncFromDatabase();
          clearLegacyAuthData();
          checkAuthGate(true);
          showToast('Il database era già inizializzato: il dataset non è stato importato né sovrascritto.');
          return;
        }
        if (error) throw error;
        const loaded = await syncFromDatabase();
        if (!loaded) throw new Error('Il dataset è stato caricato ma non è stato possibile rileggerlo.');
        clearLegacyAuthData();
        checkAuthGate(true);
        showToast('Dati applicativi importati; roster letto da public.allievi.');
      } catch (error) {
        console.error('Errore importazione iniziale Supabase:', error);
        if (errorBox) {
          errorBox.textContent = error.message || 'Impossibile importare il dataset iniziale.';
          errorBox.style.display = 'block';
        }
      } finally {
        event.target.value = '';
      }
    }

    async function manualSyncFromDatabase() {
      try {
        await flushDatabaseSave();
        await syncFromDatabase();
      } catch (error) {
        console.error('Errore sincronizzazione Supabase:', error);
        showToast(`Impossibile sincronizzare i dati: ${error.message || 'errore di lettura'}.`);
      }
    }

    function enqueueDatabaseSave(snapshot) {
      const applicationData = createSharedDataSnapshot(snapshot);
      const write = remoteSaveQueue.then(async () => {
        const { error } = await supabaseClient.from(DATA_TABLE).upsert({
          id: DATA_ROW_ID,
          data: applicationData,
          updated_at: new Date().toISOString()
        }, { onConflict: 'id' });
        if (error) throw error;
        remoteSaveError = null;
        updateSaveStatus('● Salvato su Supabase');
      });
      remoteSaveQueue = write.catch(error => {
        remoteSaveError = error;
        console.error('Errore salvataggio Supabase:', error);
        updateSaveStatus('● Errore database');
        showToast(`Errore nel salvataggio su Supabase: ${error.message || 'errore di connessione'}.`);
      });
      return write;
    }

    async function flushDatabaseSave() {
      if (remoteSaveTimer) {
        clearTimeout(remoteSaveTimer);
        remoteSaveTimer = null;
        if (remoteDataReady) {
          await enqueueDatabaseSave(JSON.parse(JSON.stringify(state)));
        }
      } else {
        await remoteSaveQueue;
        if (remoteSaveError) throw remoteSaveError;
      }
    }

    function saveState() {
      if (!remoteDataReady || !supabaseClient) {
        updateSaveStatus('● Database non pronto');
        return;
      }
      clearTimeout(remoteSaveTimer);
      updateSaveStatus('● Salvataggio Supabase…', true);
      remoteSaveTimer = setTimeout(() => {
        remoteSaveTimer = null;
        enqueueDatabaseSave(JSON.parse(JSON.stringify(state))).catch(() => {});
      }, 350);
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
      if (tabName === 'franchi') renderFranchiView();
      if (tabName === 'consegne') renderConsegneView();
    }

    function printSection(sectionName) {
      document.body.classList.remove('print-lavagna', 'print-guardie', 'print-franchi', 'print-consegne');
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
        const details = [formatMovementPeriod(e), e.note].filter(Boolean).join(' — ');
        return (col ? col.title : e.colId) + (details ? ' (' + details + ')' : '');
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
            <button class="btn btn-sm btn-gold" onclick="openAssignModal('${escapeHtml(c.id)}')">+ Lavagna</button>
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
            const period = formatMovementPeriod(e);
            return `
              <div class="entry-card">
                <div class="entry-top">
                  <span class="entry-name">${escapeHtml(fullName)}</span>
                  <span class="badge badge-cat">${escapeHtml(cat)}</span>
                </div>
                ${period
                  ? `<div class="entry-note"><strong>Periodo:</strong> ${escapeHtml(period)}</div>`
                  : ''}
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
      document.getElementById('assignStartDateInput').value = '';
      document.getElementById('assignDurationInput').value = '';
      updateAssignmentDatePreview();
      filterAssignSelect(preselectCadetId);

      document.getElementById('assignModal').classList.add('open');
    }

    function updateAssignmentDatePreview() {
      const startDate = document.getElementById('assignStartDateInput').value;
      const duration = document.getElementById('assignDurationInput').value;
      const preview = document.getElementById('assignDateRangePreview');
      if (!preview) return;

      try {
        const range = calculateMovementDateRange(startDate, duration);
        preview.textContent = range
          ? `Periodo in lavagna: ${formatDateIT(range.periodStartDate)} - ${formatDateIT(range.periodEndDate)}`
          : 'Facoltativo: inserisci data d’inizio e durata per calcolare il periodo.';
        preview.style.color = 'var(--text-muted)';
      } catch (error) {
        preview.textContent = error.message;
        preview.style.color = 'var(--red)';
      }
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
      if (preselectCadetId !== null && preselectCadetId !== undefined) {
        sel.value = String(preselectCadetId);
      } else if (filtered.length > 0) {
        sel.selectedIndex = 0;
      }
    }

    function saveAssignment() {
      const cadetId = document.getElementById('assignCadetSelect').value;
      const colId = document.getElementById('assignColSelect').value;
      const note = document.getElementById('assignNoteInput').value.trim();

      if (!cadetId || !colId) {
        showToast('Seleziona un allievo e una colonna della lavagna.');
        return;
      }

      let dateRange;
      try {
        dateRange = calculateMovementDateRange(
          document.getElementById('assignStartDateInput').value,
          document.getElementById('assignDurationInput').value
        );
      } catch (error) {
        showToast(error.message);
        return;
      }

      const entry = {
        id: 'ent_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        cadetId: cadetId,
        colId: colId,
        note: note,
        createdAt: new Date().toISOString()
      };
      if (dateRange) Object.assign(entry, dateRange);
      state.entries.push(entry);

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
              <button class="btn btn-sm" onclick="openCadetModal('${escapeHtml(c.id)}')">Modifica</button>
              <button class="btn btn-sm btn-gold" onclick="openAssignModal('${escapeHtml(c.id)}')">+ Lavagna</button>
              <button class="btn btn-sm btn-red" onclick="requestDeleteCadet('${escapeHtml(c.id)}')">✕</button>
            </td>
          </tr>
        `;
      }).join('');
    }

    function openCadetModal(cadetId = null) {
      populateCategoryFilters();
      if (cadetId !== null && cadetId !== undefined) {
        const c = state.cadets.find(x => x.id === normalizeCadetId(cadetId));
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

    async function saveCadet() {
      if (cadetSaveInProgress) return;
      const idRaw = document.getElementById('editCadetId').value;
      const categoria = document.getElementById('editCadetCat').value.trim().toUpperCase();
      const cognome = document.getElementById('editCadetSurname').value.trim();
      const nome = document.getElementById('editCadetName').value.trim();
      const matricola = document.getElementById('editCadetMatricola').value.trim().toUpperCase();

      if (!categoria || !cognome || !nome) {
        showToast('Categoria, Cognome e Nome sono obbligatori.');
        return;
      }

      if (!supabaseClient || !currentUser || !remoteDataReady) {
        showToast('Accedi a Supabase prima di salvare l’allievo.');
        return;
      }

      cadetSaveInProgress = true;
      try {
        const values = {
          categoria,
          cognome,
          nome,
          matricola: matricola || null
        };
        if (idRaw) {
          const cadetId = normalizeCadetId(idRaw);
          const { data, error } = await supabaseClient
            .from(ROSTER_TABLE)
            .update(values)
            .eq('id', cadetId)
            .select('id_text:id::text')
            .maybeSingle();
          if (error) throw error;
          if (!data) throw new Error('Allievo non trovato nella tabella public.allievi.');
        } else {
          const maxId = state.cadets.reduce((max, cadet) => {
            const id = BigInt(cadet.id);
            return id > max ? id : max;
          }, BigInt(0));
          const id = (maxId + BigInt(1)).toString();
          const { error } = await supabaseClient
            .from(ROSTER_TABLE)
            .insert(Object.assign({ id }, values));
          if (error) throw error;
        }

        state.cadets = await readRosterFromDatabase();
        closeModal('cadetModal');
        renderRoster();
        renderHub();
        renderBoard();
        showToast('Scheda allievo salvata.');
      } catch (error) {
        console.error('Errore salvataggio allievo su Supabase:', error);
        showToast(`Impossibile salvare l’allievo: ${error.message || 'errore di database'}.`);
      } finally {
        cadetSaveInProgress = false;
      }
    }

    function requestDeleteCadet(cadetId) {
      const normalizedId = normalizeCadetId(cadetId);
      const c = state.cadets.find(x => x.id === normalizedId);
      if (!c) return;
      openConfirmModal(`Eliminare dall'elenco l'allievo ${c.cognome} ${c.nome} (${c.categoria})?`, async function() {
        try {
          const { data, error } = await supabaseClient
            .from(ROSTER_TABLE)
            .delete()
            .eq('id', normalizedId)
            .select('id_text:id::text')
            .maybeSingle();
          if (error) throw error;
          if (!data) throw new Error('Allievo non trovato nella tabella public.allievi.');

          state.cadets = state.cadets.filter(x => x.id !== normalizedId);
          state.entries = state.entries.filter(e => e.cadetId !== normalizedId);
          SQUAD_NAMES.forEach(sq => {
            state.squads[sq] = (state.squads[sq] || []).filter(id => id !== normalizedId);
          });
          state.inquadratori = (state.inquadratori || []).filter(id => id !== normalizedId);
          state.piscinaBrevettati = (state.piscinaBrevettati || []).filter(id => id !== normalizedId);
          state.infermieri = (state.infermieri || []).filter(id => id !== normalizedId);
          saveState();
          renderRoster();
          renderHub();
          renderBoard();
          showToast('Allievo rimosso dal ruolo.');
        } catch (error) {
          console.error('Errore eliminazione allievo da Supabase:', error);
          showToast(`Impossibile eliminare l’allievo: ${error.message || 'errore di database'}.`);
        }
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

    function renderFranchiView() {
      const dateInput = document.getElementById('franchiDateInput');
      const printButton = document.getElementById('franchiPrintButton');
      const printArea = document.getElementById('franchiPrintArea');
      const emptyState = document.getElementById('franchiEmptyState');
      if (!dateInput || !printButton || !printArea || !emptyState) return;
      if (!dateInput.value) dateInput.value = getNextFranchiDate();

      const sheet = dateInput.value === franchiViewingDate
        ? state.franchiSheets.find(item => item.date === franchiViewingDate)
        : null;
      if (!sheet) {
        printArea.style.display = 'none';
        emptyState.style.display = 'block';
        printButton.disabled = true;
        return;
      }

      emptyState.style.display = 'none';
      printArea.style.display = 'block';
      printButton.disabled = false;
      document.getElementById('franchiDateTitle').textContent =
        `REGISTRO FRANCHI DEL ${formatFranchiDate(sheet.date).toUpperCase()}`;
      document.getElementById('franchiTotal').textContent = sheet.rows.length;
      document.getElementById('franchiRows').innerHTML = sheet.rows.map((row, index) => `
        <tr>
          <td>${escapeHtml(row.matricola || '')}</td>
          <td>${escapeHtml(row.categoria || '')}</td>
          <td>${escapeHtml(row.cognome || '')}</td>
          <td>${escapeHtml(row.nome || '')}</td>
          <td><input type="text" value="${escapeHtml(row.note || '')}" onchange="updateFranchiRow(${index}, 'note', this.value)" aria-label="Nota per ${escapeHtml(row.cognome || '')}"></td>
          <td><input type="text" value="${escapeHtml(row.anticipiRitardi == null ? '0' : row.anticipiRitardi)}" onchange="updateFranchiRow(${index}, 'anticipiRitardi', this.value)" aria-label="Anticipi o ritardi per ${escapeHtml(row.cognome || '')}"></td>
          <td><input type="time" value="${escapeHtml(row.uscita || '')}" onchange="updateFranchiRow(${index}, 'uscita', this.value)" aria-label="Orario di uscita per ${escapeHtml(row.cognome || '')}"></td>
          <td></td>
          <td></td>
          <td></td>
        </tr>
      `).join('');
    }

    function openFranchiSheet() {
      const dateInput = document.getElementById('franchiDateInput');
      const isoDate = dateInput ? dateInput.value : '';
      if (!isFranchiDate(isoDate)) {
        showToast('Scegli una data di martedì, giovedì, sabato o domenica.');
        return;
      }

      let sheet = state.franchiSheets.find(item => item.date === isoDate);
      if (!sheet) {
        sheet = buildFranchiSheet(isoDate);
        state.franchiSheets.push(sheet);
        saveState();
      }
      franchiViewingDate = isoDate;
      renderFranchiView();
    }

    function updateFranchiRow(rowIndex, field, value) {
      if (!['note', 'anticipiRitardi', 'uscita'].includes(field)) return;
      const sheet = state.franchiSheets.find(item => item.date === franchiViewingDate);
      const row = sheet && sheet.rows[rowIndex];
      if (!row) return;
      row[field] = String(value == null ? '' : value);
      sheet.updatedAt = new Date().toISOString();
      saveState();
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

    function isValidGuardImportDate(value) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
      const date = new Date(`${value}T12:00:00`);
      return !Number.isNaN(date.getTime()) &&
        date.getFullYear() === Number(value.slice(0, 4)) &&
        date.getMonth() + 1 === Number(value.slice(5, 7)) &&
        date.getDate() === Number(value.slice(8, 10));
    }

    function setGuardImportStatus(message) {
      const status = document.getElementById('guardImportStatus');
      if (status) status.textContent = message;
    }

    function openGuardImportModal() {
      guardImportRunId++;
      guardImportDraft = null;
      guardImportDaySquads = [];
      document.getElementById('guardImportFile').value = '';
      document.getElementById('guardImportStartDate').value = getNextGuardStartDate();
      document.getElementById('guardImportVariant').value = 'VAR. 1';
      document.getElementById('guardImportPreviewContainer').hidden = true;
      document.getElementById('guardImportConfirmButton').disabled = true;
      document.getElementById('guardImportAnalyzeButton').disabled = false;
      setGuardImportStatus('L’OCR verrà caricato solo quando premi “Leggi foto”.');
      renderGuardImportSquads();
      document.getElementById('guardImportModal').classList.add('open');
    }

    function closeGuardImportModal() {
      guardImportRunId++;
      guardImportDraft = null;
      closeModal('guardImportModal');
    }

    function resetGuardImportPreview() {
      guardImportDraft = null;
      document.getElementById('guardImportPreviewContainer').hidden = true;
      document.getElementById('guardImportConfirmButton').disabled = true;
      setGuardImportStatus('Foto selezionata. Premi “Leggi foto” per creare un’anteprima modificabile.');
    }

    function renderGuardImportSquads() {
      const startIso = document.getElementById('guardImportStartDate').value;
      const container = document.getElementById('guardImportSquads');
      if (!isValidGuardImportDate(startIso)) {
        container.innerHTML = '';
        return;
      }
      const days = buildDaysArrayFromRange(startIso, addDaysToIsoDate(startIso, 6), [], getNextGuardSquad());
      if (guardImportDaySquads.length !== 7) {
        guardImportDaySquads = days.map(day => day.squad);
      }
      container.innerHTML = days.map((day, index) => `
        <label class="guard-import-squad">
          <span>${escapeHtml(day.weekday.slice(0, 3))} ${escapeHtml(day.date)}</span>
          <select aria-label="Squadra del ${escapeHtml(day.date)}" onchange="updateGuardImportSquad(${index}, this.value)">
            ${SQUAD_NAMES.map(squad => `<option value="${escapeHtml(squad)}" ${guardImportDaySquads[index] === squad ? 'selected' : ''}>SQ. ${escapeHtml(squad)}</option>`).join('')}
          </select>
        </label>
      `).join('');
      if (guardImportDraft) guardImportDraft.daySquads = guardImportDaySquads.slice();
    }

    function updateGuardImportSquad(index, squad) {
      if (index < 0 || index >= 7 || !SQUAD_NAMES.includes(squad)) return;
      guardImportDaySquads[index] = squad;
      if (guardImportDraft) guardImportDraft.daySquads = guardImportDaySquads.slice();
    }

    function renderGuardImportPreview() {
      renderGuardImportSquads();
      if (!guardImportDraft) return;
      const startIso = document.getElementById('guardImportStartDate').value;
      const endIso = isValidGuardImportDate(startIso) ? addDaysToIsoDate(startIso, 6) : '';
      const days = isValidGuardImportDate(startIso)
        ? buildDaysArrayFromRange(startIso, endIso, [], getNextGuardSquad())
        : [];
      const head = document.getElementById('guardImportTableHead');
      const body = document.getElementById('guardImportTableBody');
      head.innerHTML = `<tr><th>Ruolo</th>${days.map(day =>
        `<th>${escapeHtml(day.weekday.slice(0, 3))}<br>${escapeHtml(day.date)}</th>`
      ).join('')}</tr>`;
      body.innerHTML = GUARD_ROLES.map((role, rowIdx) => `
        <tr>
          <th>${escapeHtml(role.role)}</th>
          ${guardImportDraft.matrix[rowIdx].map((cell, colIdx) => {
            const value = cell.matched ? cell.value : cell.raw;
            const unresolvedClass = cell.raw && !cell.matched ? 'guard-import-unresolved' : '';
            const lowConfidenceClass = cell.raw && cell.confidence > 0 && cell.confidence < 45
              ? 'guard-import-low-confidence'
              : '';
            const title = cell.raw && !cell.matched
              ? 'Nominativo non associato a un solo allievo: correggilo.'
              : (cell.confidence > 0 && cell.confidence < 45 ? 'Confidenza OCR bassa: verifica questo valore.' : '');
            return `<td><input type="text" data-guard-import-row="${rowIdx}" data-guard-import-col="${colIdx}"
              class="${unresolvedClass} ${lowConfidenceClass}" value="${escapeHtml(value)}"
              aria-label="${escapeHtml(role.role)}, ${escapeHtml(days[colIdx] ? days[colIdx].date : '')}"
              title="${escapeHtml(title)}" onchange="updateGuardImportCell(${rowIdx}, ${colIdx}, this.value)"></td>`;
          }).join('')}
        </tr>
      `).join('');

      const cells = guardImportDraft.matrix.flat();
      const assigned = cells.filter(cell => cell.raw).length;
      const unresolved = cells.filter(cell => cell.raw && !cell.matched).length;
      const lowConfidence = cells.filter(cell => cell.raw && cell.confidence > 0 && cell.confidence < 45).length;
      document.getElementById('guardImportSummary').textContent =
        `${assigned} caselle lette • ${unresolved} da correggere • ${lowConfidence} con confidenza OCR bassa. ` +
        'Le caselle vuote restano vuote.';
      document.getElementById('guardImportPreviewContainer').hidden = false;
      document.getElementById('guardImportConfirmButton').disabled = unresolved > 0 || days.length !== 7;
      guardImportDraft.daySquads = guardImportDaySquads.slice();
    }

    function updateGuardImportCell(rowIdx, colIdx, value) {
      if (!guardImportDraft || !guardImportDraft.matrix[rowIdx] || !guardImportDraft.matrix[rowIdx][colIdx]) return;
      const raw = String(value || '').trim();
      const match = matchGuardOcrCadetName(raw);
      guardImportDraft.matrix[rowIdx][colIdx] = {
        raw,
        value: match.value,
        matched: match.matched,
        confidence: guardImportDraft.matrix[rowIdx][colIdx].confidence
      };
      renderGuardImportPreview();
    }

    function loadGuardOcrLibrary() {
      if (window.Tesseract) return Promise.resolve(window.Tesseract);
      if (guardOcrScriptPromise) return guardOcrScriptPromise;
      guardOcrScriptPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
        script.async = true;
        script.crossOrigin = 'anonymous';
        script.onload = () => {
          if (window.Tesseract) resolve(window.Tesseract);
          else reject(new Error('La libreria OCR è stata caricata ma non è disponibile.'));
        };
        script.onerror = () => reject(new Error('Impossibile caricare il motore OCR. Verifica la connessione e riprova.'));
        document.head.appendChild(script);
      }).catch(error => {
        guardOcrScriptPromise = null;
        throw error;
      });
      return guardOcrScriptPromise;
    }

    async function createGuardOcrCanvas(file) {
      let image;
      if (typeof window.createImageBitmap === 'function') {
        image = await window.createImageBitmap(file);
      } else {
        image = await new Promise((resolve, reject) => {
          const imageElement = new Image();
          const objectUrl = URL.createObjectURL(file);
          imageElement.onload = () => {
            URL.revokeObjectURL(objectUrl);
            resolve(imageElement);
          };
          imageElement.onerror = () => {
            URL.revokeObjectURL(objectUrl);
            reject(new Error('Impossibile leggere il file immagine selezionato.'));
          };
          imageElement.src = objectUrl;
        });
      }
      const scale = Math.min(2, 2800 / image.width, 3600 / image.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Il browser non supporta l’elaborazione locale dell’immagine.');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      if (typeof image.close === 'function') image.close();
      return canvas;
    }

    async function analyzeGuardImportImage() {
      const file = document.getElementById('guardImportFile').files[0];
      const startIso = document.getElementById('guardImportStartDate').value;
      if (!file) {
        setGuardImportStatus('Seleziona prima una foto del foglio.');
        return;
      }
      if (!isValidGuardImportDate(startIso)) {
        setGuardImportStatus('Inserisci una data iniziale valida.');
        return;
      }
      if (!state.cadets.length) {
        setGuardImportStatus('Prima carica l’elenco allievi dal database: serve per associare i nominativi.');
        return;
      }
      const supportedType = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
        /\.(jpe?g|png|webp)$/i.test(file.name);
      if (!supportedType || file.size > 15 * 1024 * 1024) {
        setGuardImportStatus('Usa un file JPG, PNG o WebP fino a 15 MB.');
        return;
      }

      const runId = ++guardImportRunId;
      const button = document.getElementById('guardImportAnalyzeButton');
      button.disabled = true;
      document.getElementById('guardImportConfirmButton').disabled = true;
      setGuardImportStatus('Caricamento motore OCR… l’immagine resta in questo browser.');
      let worker = null;
      try {
        const tesseract = await loadGuardOcrLibrary();
        if (runId !== guardImportRunId) return;
        const canvas = await createGuardOcrCanvas(file);
        worker = await tesseract.createWorker('ita', 1, {
          logger: message => {
            if (runId !== guardImportRunId) return;
            const progress = Number.isFinite(message.progress)
              ? ` ${Math.round(message.progress * 100)}%`
              : '';
            setGuardImportStatus(`OCR: ${message.status || 'elaborazione'}${progress}`);
          }
        });
        await worker.setParameters({ preserve_interword_spaces: '1' });
        const result = await worker.recognize(canvas, {}, { tsv: true });
        if (runId !== guardImportRunId) return;
        const words = parseGuardOcrTsv(result.data.tsv);
        const cells = mapGuardOcrWordsToCells(words, canvas.width, canvas.height);
        guardImportDraft = {
          matrix: cells.map(row => row.map(cell => {
            const match = matchGuardOcrCadetName(cell.raw);
            return {
              raw: cell.raw,
              value: match.value,
              matched: match.matched,
              confidence: cell.confidence
            };
          })),
          daySquads: guardImportDaySquads.slice()
        };
        renderGuardImportPreview();
        setGuardImportStatus('Lettura completata. Verifica la tabella e correggi i valori evidenziati prima di importare.');
      } catch (error) {
        if (runId !== guardImportRunId) return;
        console.error('Errore durante l’importazione OCR del foglio guardie:', error);
        setGuardImportStatus(error.message || 'Lettura OCR non riuscita.');
      } finally {
        if (worker) {
          try {
            await worker.terminate();
          } catch (error) {
            console.error('Errore durante la chiusura del motore OCR:', error);
          }
        }
        if (runId === guardImportRunId) button.disabled = false;
      }
    }

    function confirmGuardImport() {
      if (!guardImportDraft) return;
      const startIso = document.getElementById('guardImportStartDate').value;
      const endIso = isValidGuardImportDate(startIso) ? addDaysToIsoDate(startIso, 6) : '';
      const variant = document.getElementById('guardImportVariant').value.trim() || 'VAR. 1';
      if (!isValidGuardImportDate(startIso) || !isValidGuardImportDate(endIso)) {
        setGuardImportStatus('Inserisci una data iniziale valida.');
        return;
      }
      if (guardImportDraft.matrix.length !== GUARD_ROLES.length ||
          guardImportDraft.matrix.some(row => row.length !== 7)) {
        setGuardImportStatus('L’anteprima non ha la struttura prevista: ripeti la lettura della foto.');
        return;
      }

      document.querySelectorAll('#guardImportTableBody input[data-guard-import-row]').forEach(input => {
        const rowIdx = Number(input.dataset.guardImportRow);
        const colIdx = Number(input.dataset.guardImportCol);
        if (guardImportDraft.matrix[rowIdx] && guardImportDraft.matrix[rowIdx][colIdx]) {
          guardImportDraft.matrix[rowIdx][colIdx].raw = input.value.trim();
        }
      });
      const unresolved = [];
      const matrix = guardImportDraft.matrix.map((row, rowIdx) => row.map((cell, colIdx) => {
        const match = matchGuardOcrCadetName(cell.raw);
        if (!match.matched) unresolved.push(`${GUARD_ROLES[rowIdx].role}, giorno ${colIdx + 1}: ${cell.raw}`);
        return match.value;
      }));
      if (unresolved.length) {
        setGuardImportStatus(`Correggi i ${unresolved.length} nominativi non riconosciuti: ${unresolved.slice(0, 3).join('; ')}.`);
        return;
      }
      if (guardImportDaySquads.length !== 7 ||
          guardImportDaySquads.some(squad => !SQUAD_NAMES.includes(squad))) {
        setGuardImportStatus('Seleziona una squadra valida per ciascun giorno.');
        return;
      }

      const current = state.currentGuard;
      const samePeriodArchive = state.guardArchive.find(sheet =>
        sheet.startDate === startIso && sheet.endDate === endIso &&
        (!current || sheet.id !== current.id)
      );
      if (samePeriodArchive) {
        setGuardImportStatus('Esiste già un foglio archiviato per questo periodo. Aprilo dall’archivio invece di creare un duplicato.');
        return;
      }

      const newSheet = buildGuardSheetFromConfig(
        '',
        startIso,
        endIso,
        variant,
        guardImportDaySquads,
        current ? current.signer : ''
      );
      newSheet.id = `grd_${Date.now()}_photo`;
      newSheet.matrix = matrix;
      if (current) {
        const samePeriod = current.startDate === startIso && current.endDate === endIso;
        const alreadyArchived = state.guardArchive.some(sheet => sheet.id === current.id);
        if (!samePeriod || !alreadyArchived) archiveGuardSheet(current);
      }
      state.currentGuard = newSheet;
      guardViewingSheetId = null;
      saveState();
      document.getElementById('guardArchiveCount').textContent = state.guardArchive.length;
      closeGuardImportModal();
      renderGuardSheet();
      showToast(current
        ? 'Foglio importato. Il foglio attivo precedente è stato conservato nell’archivio.'
        : 'Foglio importato come foglio attivo.');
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

      const currentSigner = state.currentGuard ? state.currentGuard.signer : '';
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
                    <button class="btn btn-sm btn-red" onclick="removeSpecialUnitMember('${u.key}', '${escapeHtml(cid)}')" title="Rimuovi dall'aliquota">✕</button>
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
      const cid = sel.value;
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
      const normalizedId = normalizeCadetId(cid);
      state[unitKey] = (state[unitKey] || []).filter(id => id !== normalizedId);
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
                    <button class="btn btn-sm btn-red" onclick="removeSquadMember('${sqName}', '${escapeHtml(cid)}')" title="Rimuovi dalla squadra">✕</button>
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
      const cid = sel.value;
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
      const normalizedId = normalizeCadetId(cid);
      state.squads[sqName] = (state.squads[sqName] || []).filter(id => id !== normalizedId);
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
        state.squads = buildEmptySquads();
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
          signer: state.currentConsegne ? state.currentConsegne.signer : '',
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
            const details = [formatMovementPeriod(e), e.note].filter(Boolean).join(' — ');
            lines.push(`  - ${name}${details ? ' -> ' + details : ''}`);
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

    async function exportBackupJSON() {
      try {
        await flushDatabaseSave();
      } catch (error) {
        console.error('Errore salvataggio prima del backup:', error);
        showToast('Backup annullato: le ultime modifiche non sono state salvate su Supabase.');
        return;
      }
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'SGA_28Corso_Completo_' + new Date().toISOString().slice(0, 10) + '.json';
      a.click();
      URL.revokeObjectURL(url);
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
      openConfirmModal('Svuotare i dati applicativi condivisi? Il roster in public.allievi resterà invariato.', async function() {
        const roster = state.cadets;
        initDefaultState();
        state.cadets = roster;
        renderHub();
        renderBoard();
        renderRoster();
        renderGuardView();
        renderConsegneView();
        generateReportText();
        saveState();
        try {
          await flushDatabaseSave();
          showToast('Dati applicativi svuotati; roster Supabase invariato.');
        } catch (error) {
          console.error('Errore ripristino dati Supabase:', error);
          showToast(`Ripristino non salvato su Supabase: ${error.message || 'errore di connessione'}.`);
        }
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
        checkAuthGate(false);
        loadState();
        const isConfigured = initializeSupabase();
        if (isConfigured) {
          supabaseClient.auth.onAuthStateChange((event, session) => {
            currentUser = session ? session.user : null;
            if (event === 'SIGNED_OUT') {
              remoteDataReady = false;
              checkAuthGate(false);
            }
          });
          const { data, error } = await supabaseClient.auth.getSession();
          if (error) throw error;
          if (data.session) {
            currentUser = data.session.user;
            try {
              const hasData = await syncFromDatabase(true);
              clearLegacyAuthData();
              if (hasData) checkAuthGate(true);
            } catch (error) {
              currentUser = null;
              remoteDataReady = false;
              console.error('Errore caricamento dati Supabase:', error);
              updateSaveStatus('● Errore database');
              showToast(`Impossibile caricare i dati da Supabase: ${error.message || 'errore di connessione'}.`);
            }
          }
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
        updateSaveStatus('● Errore database');
        showToast(`Impossibile avviare la connessione Supabase: ${err.message || 'errore di configurazione'}.`);
      }
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bootstrapApp);
    } else {
      bootstrapApp();
    }
