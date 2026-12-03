      // Program verzió és tárolt adat verzió elkülönített kezelése
      // Felületen "vX" formátum (__APP_VERSION__), fájlnévben "vxxxx" formátum (__APP_FILE_VERSION__)
      const APP_VERSION_NUM = /* @build:APP_VERSION_NUM */ 0;
      const APP_VERSION = `v${APP_VERSION_NUM}`;
      const APP_FILE_VERSION = `v${String(APP_VERSION_NUM).padStart(4, '0')}`;
      const DATA_VERSION_NUM = 11;
      const DATA_VERSION = `v${DATA_VERSION_NUM}`;
      const MIN_SUPPORTED_DATA_VERSION_NUM = 11;

      const STORAGE_KEY = `penzugyi_tervezo_state_${DATA_VERSION}`;
      const TARGET_SAVINGS_EFT = 0; // Kezdeti havi rendszeres befektetés (0 eFt)
      const DEFAULT_SAVINGS_GOAL_NOTE = 'Havi rendszerességű befizetés a hosszú távú megtakarításba';
      const MAX_PERIOD_DIGITS = 5;
      const MAX_PERIOD_AMOUNT = 99999; // Terv mező (gyakorisághoz tartozó összeg, max. 5 jegyű eFt)
      const MAX_ACTUAL_DIGITS = 5;
      const MAX_ACTUAL_AMOUNT = 99999; // Tény mező (a Terv-vel azonos gyakoriságú valós mért adat, max. 5 jegyű eFt)

      const FREQUENCY_OPTIONS = [
        { value: 'monthly', label: 'Havi', divisor: 1 },
        { value: 'quarterly', label: 'Negyedéves', divisor: 3 },
        { value: 'semiannual', label: 'Féléves', divisor: 6 },
        { value: 'annual', label: 'Éves', divisor: 12 }
      ];
      const FREQUENCY_MAP = FREQUENCY_OPTIONS.reduce((acc, opt) => {
        acc[opt.value] = opt;
        return acc;
      }, {});

      function normalizeFrequency(freq) {
        return FREQUENCY_MAP[freq] ? freq : 'monthly';
      }

      function getFrequencyLabel(freq) {
        const meta = FREQUENCY_MAP[normalizeFrequency(freq)];
        return meta ? meta.label : 'Havi';
      }

      function computeMonthlyPlanEft(periodAmount, frequency) {
        const meta = FREQUENCY_MAP[normalizeFrequency(frequency)];
        const val = Math.max(0, Number(periodAmount) || 0);
        return Math.round(val / meta.divisor);
      }

      function renderFrequencyOptionsHtml(selectedFreq) {
        const current = normalizeFrequency(selectedFreq);
        return FREQUENCY_OPTIONS.map(opt =>
          `<option value="${opt.value}"${opt.value === current ? ' selected' : ''}>${opt.label}</option>`
        ).join('');
      }

      function sanitizeCashflowAmount(rawValue, maxDigits, maxValue) {
        const digitsOnly = String(rawValue == null ? '' : rawValue).replace(/[^\d]/g, '');
        if (!digitsOnly) return { display: '', numeric: 0 };
        const trimmed = digitsOnly.slice(0, maxDigits);
        const numeric = Math.min(maxValue, Math.max(0, parseInt(trimmed, 10) || 0));
        return { display: String(numeric), numeric };
      }

      function sanitizeOptionalCashflowAmount(rawValue, maxDigits, maxValue) {
        if (rawValue === null || rawValue === undefined || String(rawValue).trim() === '') {
          return { display: '', numeric: null };
        }
        const digitsOnly = String(rawValue).replace(/[^\d]/g, '');
        if (!digitsOnly) return { display: '', numeric: null };
        const trimmed = digitsOnly.slice(0, maxDigits);
        const numeric = Math.min(maxValue, Math.max(0, parseInt(trimmed, 10) || 0));
        return { display: String(numeric), numeric };
      }

      function extractDataVersionNum(obj) {
        if (!obj || typeof obj !== 'object') return 0;
        if (Number.isFinite(Number(obj.dataVersionNumber)) && Number(obj.dataVersionNumber) > 0) {
          return Number(obj.dataVersionNumber);
        }
        const rawVer = String(obj.dataVersion || '').trim();
        const m = rawVer.match(/(\d+)/);
        return m ? (parseInt(m[1], 10) || 0) : 0;
      }

      const FIXED_EXPENSE_GROUP_KEYS = ['housing', 'transport'];
      const FIXED_EXPENSE_GROUP_SPECS = [
        { systemKey: 'housing', defaultName: 'Lakhatás és alapvető megélhetés' },
        { systemKey: 'transport', defaultName: 'Közlekedés' }
      ];
      const CAR_LINK_ITEMS_SPEC = [
        { carLinkKey: 'fuel', defaultName: 'Üzemanyag', frequency: 'monthly', summaryField: 'fuelMonthlyEft' },
        { carLinkKey: 'fixed', defaultName: 'Fix fenntartás', frequency: 'annual', summaryField: 'fixedAnnualEft' },
        { carLinkKey: 'service', defaultName: 'Szerviz tartalék', frequency: 'annual', summaryField: 'serviceAnnualEft' },
        { carLinkKey: 'loan', defaultName: 'Autóhitel', frequency: 'monthly', summaryField: 'loanMonthlyEft' }
      ];
      const CAR_LINK_SPEC_MAP = CAR_LINK_ITEMS_SPEC.reduce((acc, spec) => {
        acc[spec.carLinkKey] = spec;
        return acc;
      }, {});

      function isFixedExpenseGroup(group) {
        return Boolean(group && FIXED_EXPENSE_GROUP_KEYS.includes(group.systemKey));
      }

      function isCarLinkedExpenseItem(item) {
        return Boolean(item && item.carLinkKey && CAR_LINK_SPEC_MAP[item.carLinkKey]);
      }

      function createCarLinkedCashflowItem(carLinkKey) {
        const spec = CAR_LINK_SPEC_MAP[carLinkKey];
        return {
          id: generateId('exp'),
          enabled: true,
          name: spec ? spec.defaultName : '',
          frequency: spec ? spec.frequency : 'monthly',
          periodAmount: 0,
          amount: 0,
          actual: null,
          note: '',
          carLinkKey,
          linked: true
        };
      }

      function normalizeCashflowItem(raw, idPrefix) {
        const rawCarLinkKey = (idPrefix === 'exp' && raw && typeof raw.carLinkKey === 'string' && CAR_LINK_SPEC_MAP[raw.carLinkKey])
          ? raw.carLinkKey
          : null;
        const linked = rawCarLinkKey ? (raw.linked !== false) : false;
        const spec = rawCarLinkKey ? CAR_LINK_SPEC_MAP[rawCarLinkKey] : null;
        const frequency = (rawCarLinkKey && linked && spec)
          ? spec.frequency
          : normalizeFrequency(raw && raw.frequency);
        const rawPeriod = (raw && raw.periodAmount !== undefined && raw.periodAmount !== null && raw.periodAmount !== '')
          ? raw.periodAmount
          : (raw ? raw.amount : 0);
        const periodAmount = Math.min(MAX_PERIOD_AMOUNT, Math.round(Math.max(0, Number(rawPeriod) || 0)));
        const monthlyPlan = computeMonthlyPlanEft(periodAmount, frequency);
        const rawActual = raw ? raw.actual : null;
        const item = {
          id: (raw && raw.id) || generateId(idPrefix),
          enabled: !raw || raw.enabled !== false,
          name: String((raw && raw.name) || ''),
          frequency,
          periodAmount,
          amount: monthlyPlan,
          actual: sanitizeOptionalCashflowAmount(rawActual, MAX_ACTUAL_DIGITS, MAX_ACTUAL_AMOUNT).numeric,
          note: String((raw && raw.note) || '')
        };
        if (idPrefix === 'inc') {
          item.bankAccepted = !raw || raw.bankAccepted !== false;
        }
        if (rawCarLinkKey) {
          item.carLinkKey = rawCarLinkKey;
          item.linked = linked;
        }
        return item;
      }

      function ensureFixedExpenseStructure(rawGroups) {
        const groups = Array.isArray(rawGroups) ? rawGroups.slice() : [];
        const used = new Set();

        const pickGroup = (systemKey, nameRegex) => {
          let found = groups.find(g => g && !used.has(g) && g.systemKey === systemKey);
          if (!found) {
            found = groups.find(g => g && !used.has(g) && nameRegex.test(String(g.name || '').trim()));
          }
          if (found) used.add(found);
          return found || null;
        };

        const housingRaw = pickGroup('housing', /^lakhat/i);
        const transportRaw = pickGroup('transport', /^közleked/i);

        const buildFixedGroup = (raw, spec) => ({
          id: (raw && raw.id) || generateId('grp'),
          systemKey: spec.systemKey,
          name: (raw && typeof raw.name === 'string' && raw.name.trim()) ? raw.name : spec.defaultName,
          enabled: true,
          collapsed: Boolean(raw && raw.collapsed),
          items: Array.isArray(raw && raw.items) ? raw.items.map(it => normalizeCashflowItem(it, 'exp')) : []
        });

        const housingGroup = buildFixedGroup(housingRaw, FIXED_EXPENSE_GROUP_SPECS[0]);
        const transportGroup = buildFixedGroup(transportRaw, FIXED_EXPENSE_GROUP_SPECS[1]);

        // Közlekedés első 4 sora: linkelt gépjármű sarokszámok fix sorrendben
        const existingByCarKey = {};
        const otherTransportItems = [];
        transportGroup.items.forEach((it) => {
          if (isCarLinkedExpenseItem(it) && !existingByCarKey[it.carLinkKey]) {
            existingByCarKey[it.carLinkKey] = it;
          } else {
            otherTransportItems.push(it);
          }
        });
        const carItems = CAR_LINK_ITEMS_SPEC.map((spec) => {
          const existing = existingByCarKey[spec.carLinkKey];
          if (existing) {
            existing.carLinkKey = spec.carLinkKey;
            existing.linked = existing.linked !== false;
            if (existing.linked) {
              existing.frequency = spec.frequency;
              existing.amount = computeMonthlyPlanEft(existing.periodAmount, existing.frequency);
            }
            return existing;
          }
          return createCarLinkedCashflowItem(spec.carLinkKey);
        });
        transportGroup.items = [...carItems, ...otherTransportItems];

        const remainingGroups = groups
          .filter(g => g && !used.has(g))
          .map(grp => ({
            id: grp.id || generateId('grp'),
            name: String(grp.name || 'Kiadási csoport'),
            enabled: grp.enabled !== false,
            collapsed: Boolean(grp.collapsed),
            items: Array.isArray(grp.items)
              ? grp.items.map(it => {
                  const normalized = normalizeCashflowItem(it, 'exp');
                  delete normalized.carLinkKey;
                  delete normalized.linked;
                  return normalized;
                })
              : []
          }));

        return [housingGroup, transportGroup, ...remainingGroups];
      }

      const CASHFLOW_ROW_BASE_CLASS = 'px-2.5 sm:px-5 py-2.5 transition-colors flex flex-col lg:flex-row lg:flex-wrap xl:flex-nowrap lg:items-center gap-2 lg:gap-x-2.5 lg:gap-y-1.5';

      // Terv vs. Tény minősítése (azonos gyakoriságban; színkódolás közvetlenül a Tény mezőn)
      // Kiadásnál: Tény <= Terv zöld, Tény > Terv piros; Bevételnél fordítva
      function computeVarianceMeta(planValue, actualValue, kind, frequency) {
        const freqLabel = getFrequencyLabel(frequency);
        if (actualValue === null || actualValue === undefined || actualValue === '') {
          return {
            title: `${freqLabel} tény adat még nincs megadva`,
            tone: 'empty'
          };
        }
        const plan = Math.max(0, Number(planValue) || 0);
        const actual = Math.max(0, Number(actualValue) || 0);
        const diff = actual - plan;

        if (diff === 0) {
          return {
            title: `Megegyezik a tervvel (${freqLabel}: ${plan} eFt)`,
            tone: 'good'
          };
        }

        const isHigher = diff > 0;
        const isUnfavorable = (kind === 'income' || kind === 'savings') ? !isHigher : isHigher;
        const diffSign = diff > 0 ? '+' : '−';
        return {
          title: `Eltérés: ${diffSign}${Math.abs(diff)} eFt (${freqLabel} terv: ${plan} eFt → Tény: ${actual} eFt)`,
          tone: isUnfavorable ? 'bad' : 'good'
        };
      }

      function getCashflowRowClass(isEnabled, kind) {
        if (!isEnabled) {
          const opacityCls = kind === 'expense' ? 'opacity-55' : 'opacity-60';
          return `${CASHFLOW_ROW_BASE_CLASS} bg-slate-50/95 ${opacityCls}`;
        }
        return `${CASHFLOW_ROW_BASE_CLASS} bg-white hover:bg-slate-50/80`;
      }

      function getActualInputClass(isEnabled, varianceTone) {
        const base = 'w-full text-sm sm:text-[15px] font-bold text-right pl-1.5 pr-7 sm:pr-8 py-1.5 rounded-lg border focus:outline-none placeholder:text-slate-300 transition tabular-nums';
        if (!isEnabled) {
          return `${base} bg-slate-50/80 border-slate-200/80 focus:border-sky-500 line-through text-slate-400`;
        }
        if (varianceTone === 'good') {
          return `${base} bg-emerald-50 hover:bg-emerald-50/90 focus:bg-emerald-50 border-emerald-400 focus:border-emerald-600 text-emerald-700`;
        }
        if (varianceTone === 'bad') {
          return `${base} bg-rose-50 hover:bg-rose-50/90 focus:bg-rose-50 border-rose-400 focus:border-rose-600 text-rose-700`;
        }
        return `${base} bg-white hover:bg-slate-50 focus:bg-white border-slate-200/90 focus:border-sky-500 text-slate-900`;
      }

      function getMonthlyPlanDisplayClass(isEnabled, frequency) {
        if (normalizeFrequency(frequency) === 'monthly') {
          return 'w-full min-h-[34px] flex items-center justify-end px-2 py-1.5 text-sm sm:text-[14px] font-bold tabular-nums whitespace-nowrap select-none';
        }
        const tone = isEnabled
          ? 'text-slate-700 bg-slate-50/90 border-slate-200/70'
          : 'line-through text-slate-400 bg-slate-50/70 border-slate-200/60';
        return `w-full min-h-[34px] flex items-center justify-end px-2 py-1.5 rounded-lg border text-sm sm:text-[14px] font-bold tabular-nums whitespace-nowrap select-none ${tone}`;
      }

      function updateRowActualFeedback(rowEl, periodPlan, monthlyPlan, actualValue, kind, isEnabled, frequency) {
        if (!rowEl) return;
        const isMonthly = normalizeFrequency(frequency) === 'monthly';
        const planEl = rowEl.querySelector('[data-monthly-plan]');
        if (planEl) {
          planEl.textContent = isMonthly ? '' : formatEft(monthlyPlan);
          planEl.className = getMonthlyPlanDisplayClass(isEnabled, frequency);
          planEl.title = isMonthly ? '' : 'A gyakoriságból automatikusan havira számolt terv';
        }
        const planWrapEl = rowEl.querySelector('[data-monthly-plan-wrap]');
        if (planWrapEl) {
          planWrapEl.classList.toggle('hidden', isMonthly);
          planWrapEl.classList.toggle('lg:block', isMonthly);
        }
        const planLabelEl = rowEl.querySelector('[data-monthly-plan-label]');
        if (planLabelEl) {
          planLabelEl.classList.toggle('hidden', isMonthly);
        }
        const meta = computeVarianceMeta(periodPlan, actualValue, kind, frequency);
        const actualInput = rowEl.querySelector('input[data-field="actual"]');
        if (actualInput) {
          actualInput.className = getActualInputClass(isEnabled, meta.tone);
          actualInput.title = meta.title;
        }
      }

      function formatExpenseGroupHeaderText(gs) {
        const name = (gs && gs.name) ? gs.name : 'Névtelen csoport';
        const planned = gs ? gs.sum : 0;
        if (!gs || !gs.actualFilledCount) {
          return `${name} (tervezett havi ${formatEft(planned)})`;
        }
        const comparedPlan = gs.actualPlannedSum !== undefined ? gs.actualPlannedSum : planned;
        const diff = gs.actualSum - comparedPlan;
        if (diff > 0) {
          return `${name} (tervezett havi ${formatEft(planned)}, túllépve ${formatEft(diff)}-tal)`;
        }
        return `${name} (tervezett havi ${formatEft(planned)}, megmaradt ${formatEft(comparedPlan - gs.actualSum)})`;
      }

      function formatExpenseGroupHeaderHtml(gs) {
        const name = escapeHtml((gs && gs.name) ? gs.name : 'Névtelen csoport');
        const planned = gs ? gs.sum : 0;
        if (!gs || !gs.actualFilledCount) {
          return `${name} <span class="font-semibold text-slate-600">(tervezett havi ${formatEft(planned)})</span>`;
        }
        const comparedPlan = gs.actualPlannedSum !== undefined ? gs.actualPlannedSum : planned;
        const diff = gs.actualSum - comparedPlan;
        if (diff > 0) {
          return `${name} <span class="font-semibold text-slate-600">(tervezett havi ${formatEft(planned)}, <span class="text-rose-700 font-bold">túllépve ${formatEft(diff)}-tal</span>)</span>`;
        }
        return `${name} <span class="font-semibold text-slate-600">(tervezett havi ${formatEft(planned)}, <span class="text-emerald-700 font-bold">megmaradt ${formatEft(comparedPlan - gs.actualSum)}</span>)</span>`;
      }

      // Csoportokhoz rendelt üzleti színpaletta (Tailwind + HEX a PDF generáláshoz)
      const GROUP_PALETTE = [
        { bg: 'bg-sky-600', dot: 'bg-sky-600', hex: '#0284c7' },
        { bg: 'bg-indigo-600', dot: 'bg-indigo-600', hex: '#4f46e5' },
        { bg: 'bg-amber-500', dot: 'bg-amber-500', hex: '#f59e0b' },
        { bg: 'bg-violet-600', dot: 'bg-violet-600', hex: '#7c3aed' },
        { bg: 'bg-teal-600', dot: 'bg-teal-600', hex: '#0d9488' },
        { bg: 'bg-rose-600', dot: 'bg-rose-600', hex: '#e11d48' },
        { bg: 'bg-cyan-600', dot: 'bg-cyan-600', hex: '#0891b2' },
        { bg: 'bg-orange-600', dot: 'bg-orange-600', hex: '#ea580c' }
      ];

      function createDefaultCashflowItem(prefix, name, monthlyEft = 0) {
        const item = {
          id: generateId(prefix),
          enabled: true,
          name,
          frequency: 'monthly',
          periodAmount: monthlyEft,
          amount: monthlyEft,
          actual: null,
          note: ''
        };
        if (prefix === 'inc') {
          item.bankAccepted = true;
        }
        return item;
      }

      // Alapértelmezett kiindulási adatok (megegyezik az Adatok törlése utáni tiszta sablonnal)
      function getDefaultData() {
        return {
          appVersion: APP_VERSION,
          dataVersion: DATA_VERSION,
          clientName: '',
          monthlySavingsGoalEft: 0,
          monthlySavingsGoalActual: null,
          monthlySavingsGoalNote: DEFAULT_SAVINGS_GOAL_NOTE,
          incomes: [
            createDefaultCashflowItem('inc', 'Munkabér (nettó)', 0),
            createDefaultCashflowItem('inc', 'Egyéb jövedelem', 0)
          ],
          expenseGroups: [
            {
              id: generateId('grp'),
              systemKey: 'housing',
              name: 'Lakhatás és alapvető megélhetés',
              enabled: true,
              collapsed: false,
              items: [
                createDefaultCashflowItem('exp', 'Albérleti díj', 0),
                createDefaultCashflowItem('exp', 'Rezsi', 0),
                createDefaultCashflowItem('exp', 'Élelmiszer, tisztálkodás', 0)
              ]
            },
            {
              id: generateId('grp'),
              systemKey: 'transport',
              name: 'Közlekedés',
              enabled: true,
              collapsed: false,
              items: [
                createCarLinkedCashflowItem('fuel'),
                createCarLinkedCashflowItem('fixed'),
                createCarLinkedCashflowItem('service'),
                createCarLinkedCashflowItem('loan'),
                createDefaultCashflowItem('exp', 'Havi bérlet', 0)
              ]
            },
            {
              id: generateId('grp'),
              name: 'Családi kiadások',
              enabled: true,
              collapsed: false,
              items: [
                createDefaultCashflowItem('exp', 'Beiskolázás', 0),
                createDefaultCashflowItem('exp', 'Szakkör / magántanár', 0),
                createDefaultCashflowItem('exp', 'Születésnap, névnap', 0)
              ]
            },
            {
              id: generateId('grp'),
              name: 'Hozzátartozó támogatása',
              enabled: true,
              collapsed: false,
              items: [
                createDefaultCashflowItem('exp', 'Idősgondozás', 0),
                createDefaultCashflowItem('exp', 'Tartásdíj', 0),
                createDefaultCashflowItem('exp', 'Zsebpénz', 0)
              ]
            },
            {
              id: generateId('grp'),
              name: 'Telekommunikáció és előfizetések',
              enabled: true,
              collapsed: false,
              items: [
                createDefaultCashflowItem('exp', 'Mobiltelefon előfizetés havidíja', 0),
                createDefaultCashflowItem('exp', 'Netflix', 0),
                createDefaultCashflowItem('exp', 'Spotify', 0),
                createDefaultCashflowItem('exp', 'YouTube', 0),
                createDefaultCashflowItem('exp', 'Google', 0),
                createDefaultCashflowItem('exp', 'Apple', 0),
                createDefaultCashflowItem('exp', 'Microsoft', 0)
              ]
            },
            {
              id: generateId('grp'),
              name: 'Szórakozás, sport és szabadidő',
              enabled: true,
              collapsed: false,
              items: [
                createDefaultCashflowItem('exp', 'Karácsonyi ajándékok', 0),
                createDefaultCashflowItem('exp', 'Húsvéti ajándékok', 0),
                createDefaultCashflowItem('exp', 'Születésnap, névnap', 0),
                createDefaultCashflowItem('exp', 'Kondibérlet', 0),
                createDefaultCashflowItem('exp', 'Klubtagság', 0),
                createDefaultCashflowItem('exp', 'Nyaralás', 0)
              ]
            }
          ]
        };
      }

      // Adatok betöltése localStorage-ből (tiszta lap: Adat v11+)
      function loadState() {
        try {
          const raw = localStorage.getItem(STORAGE_KEY);
          if (!raw) return getDefaultData();
          const parsed = JSON.parse(raw);
          if (!parsed || !Array.isArray(parsed.incomes) || !Array.isArray(parsed.expenseGroups)) {
            return getDefaultData();
          }
          if (extractDataVersionNum(parsed) < MIN_SUPPORTED_DATA_VERSION_NUM) {
            return getDefaultData();
          }
          if (typeof parsed.clientName !== 'string') {
            parsed.clientName = '';
          }
          if (typeof parsed.monthlySavingsGoalEft !== 'number' || parsed.monthlySavingsGoalEft < 0) {
            parsed.monthlySavingsGoalEft = TARGET_SAVINGS_EFT;
          }
          parsed.monthlySavingsGoalActual = (parsed.monthlySavingsGoalActual !== null && parsed.monthlySavingsGoalActual !== undefined && String(parsed.monthlySavingsGoalActual).trim() !== '')
            ? sanitizeOptionalCashflowAmount(parsed.monthlySavingsGoalActual, MAX_ACTUAL_DIGITS, MAX_ACTUAL_AMOUNT).numeric
            : null;
          parsed.monthlySavingsGoalNote = typeof parsed.monthlySavingsGoalNote === 'string'
            ? parsed.monthlySavingsGoalNote
            : DEFAULT_SAVINGS_GOAL_NOTE;
          parsed.incomes = parsed.incomes.map(inc => normalizeCashflowItem(inc, 'inc'));
          parsed.expenseGroups = ensureFixedExpenseStructure(parsed.expenseGroups.map(grp => ({
            id: grp.id || generateId('grp'),
            systemKey: grp.systemKey,
            name: String(grp.name || 'Kiadási csoport'),
            enabled: grp.enabled !== false,
            collapsed: Boolean(grp.collapsed),
            items: Array.isArray(grp.items) ? grp.items.map(item => normalizeCashflowItem(item, 'exp')) : []
          })));
          parsed.appVersion = APP_VERSION;
          parsed.appVersionNumber = APP_VERSION_NUM;
          parsed.dataVersion = DATA_VERSION;
          parsed.dataVersionNumber = DATA_VERSION_NUM;
          return parsed;
        } catch (e) {
          return getDefaultData();
        }
      }

      const CLIENT_DATA_KEY = `penzugyi_tervezo_client_data_${DATA_VERSION}`;

      function getDefaultClientData() {
        return {
          fullName: '',
          birthDate: '',
          maritalStatus: '',
          education: '',
          occupation: '',
          employmentStartDate: '',
          employmentType: '',
          noticePeriod: '',
          plannedChildrenCount: 0,
          plannedChildren: [],
          childrenCount: 0,
          children: [],
          notes: ''
        };
      }

      function loadClientData() {
        try {
          const raw = localStorage.getItem(CLIENT_DATA_KEY);
          if (!raw) return getDefaultClientData();
          const parsed = JSON.parse(raw);
          return { ...getDefaultClientData(), ...parsed };
        } catch (e) {
          return getDefaultClientData();
        }
      }

      function saveClientData() {
        try {
          localStorage.setItem(CLIENT_DATA_KEY, JSON.stringify(clientData));
        } catch (e) { /* silent */ }
        if (appState) {
          appState.clientDetails = cloneData(clientData);
          saveState();
        }
      }

      let clientData = loadClientData();

      let appState = loadState();
      const VALID_TAB_IDS = new Set(['tab-adatok', 'tab-gepjarmu', 'tab-cashflow', 'tab-megtakaritas', 'tab-hitel']);
      let activeTabId = VALID_TAB_IDS.has(appState.activeTabId) ? appState.activeTabId : 'tab-adatok';
      let undoSnapshot = null;
      let undoTimer = null;
      let undoRaf = null;
      let infoToastTimer = null;
      let isHydratingState = true;
      let saveStateTimer = null;
      let hasPendingSave = false;
      const SAVE_STATE_DEBOUNCE_MS = 200;

      function saveStateNow() {
        if (saveStateTimer) {
          clearTimeout(saveStateTimer);
          saveStateTimer = null;
        }
        hasPendingSave = false;
        if (isHydratingState) return;
        try {
          appState.appVersion = APP_VERSION;
          appState.appVersionNumber = APP_VERSION_NUM;
          appState.dataVersion = DATA_VERSION;
          appState.dataVersionNumber = DATA_VERSION_NUM;
          appState.activeTabId = activeTabId;
          appState.clientDetails = cloneData(clientData);
          if (window.MegtakaritasModule) {
            appState.megtakaritasData = cloneData(window.MegtakaritasModule.getState());
          }
          if (window.HitelModule) {
            appState.hitelData = cloneData(window.HitelModule.getState());
          }
          if (window.GepjarmuModule) {
            appState.gepjarmuData = cloneData(window.GepjarmuModule.getState());
          }
          localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
        } catch (e) {
          // Csendes hibatűrés
        }
      }

      function saveState() {
        if (isHydratingState) return;
        hasPendingSave = true;
        if (saveStateTimer) clearTimeout(saveStateTimer);
        saveStateTimer = setTimeout(() => {
          saveStateNow();
        }, SAVE_STATE_DEBOUNCE_MS);
      }

      function flushPendingSave() {
        if (hasPendingSave) {
          saveStateNow();
        }
      }

      window.addEventListener('pagehide', flushPendingSave);
      window.addEventListener('beforeunload', flushPendingSave);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flushPendingSave();
      });

      // Ügyfél név és verziók megjelenítése és szinkronizálása
      function getEffectiveClientName() {
        if (typeof clientData !== 'undefined' && clientData && typeof clientData.fullName === 'string' && clientData.fullName.trim()) {
          return clientData.fullName.trim();
        }
        if (typeof appState !== 'undefined' && appState && typeof appState.clientName === 'string' && appState.clientName.trim()) {
          return appState.clientName.trim();
        }
        return '';
      }

      function getDisplayClientName() {
        const trimmed = getEffectiveClientName();
        return trimmed.length > 0 ? trimmed : 'Névtelen ügyfél';
      }

      function syncVersionUI() {
        // Hamburger menü alsó statikus szekciója
        const menuAppVerEl = document.getElementById('menuAppVersion');
        if (menuAppVerEl) menuAppVerEl.textContent = APP_VERSION;

        const menuDataVerEl = document.getElementById('menuDataVersion');
        if (menuDataVerEl) menuDataVerEl.textContent = DATA_VERSION;

        // Szerviz menü lábléce
        const serviceMenuAppVerEl = document.getElementById('serviceMenuAppVersion');
        if (serviceMenuAppVerEl) serviceMenuAppVerEl.textContent = APP_VERSION;

        const serviceMenuDataVerEl = document.getElementById('serviceMenuDataVersion');
        if (serviceMenuDataVerEl) serviceMenuDataVerEl.textContent = DATA_VERSION;

        // Láblécben a program verzió és a tárolt adat verzió is megjelenik
        const footerAppVerEl = document.getElementById('footerAppVersion');
        if (footerAppVerEl) footerAppVerEl.textContent = APP_VERSION;

        const footerDataVerEl = document.getElementById('footerDataVersion');
        if (footerDataVerEl) footerDataVerEl.textContent = DATA_VERSION;
      }

      function syncClientNameUI() {
        syncVersionUI();
        const name = getEffectiveClientName();
        const display = name.length > 0 ? name : 'Új ügyfél';
        document.title = `Pénzügyi Tervező (${APP_VERSION}) – ${display}`;

        const displayNameText = name.length > 0 ? name : '—';

        const headerNameEl = document.getElementById('headerClientName');
        if (headerNameEl) {
          headerNameEl.textContent = displayNameText;
        }

        const tabBarNameEl = document.getElementById('tabBarClientName');
        if (tabBarNameEl) {
          tabBarNameEl.textContent = displayNameText;
        }

        const footerNameEl = document.getElementById('footerClientName');
        if (footerNameEl) {
          footerNameEl.textContent = displayNameText;
        }
      }

      function showInfoToast(message, position = 'bottom-left') {
        const el = document.getElementById('infoToast');
        if (!el) return;
        el.classList.remove('bottom-5', 'left-5', 'top-20', 'left-1/2', '-translate-x-1/2');
        if (position === 'top-center') {
          el.classList.add('top-20', 'left-1/2', '-translate-x-1/2');
        } else {
          el.classList.add('bottom-5', 'left-5');
        }
        el.textContent = message;
        el.classList.remove('hidden');
        if (infoToastTimer) clearTimeout(infoToastTimer);
        infoToastTimer = setTimeout(() => {
          el.classList.add('hidden');
        }, 3800);
      }

      // Visszavonás (Undo) sáv (8 másodpercig látható törlés / import után)
      function triggerUndoBanner(snapshot, message) {
        undoSnapshot = snapshot;
        const banner = document.getElementById('undoBanner');
        const msgEl = document.getElementById('undoMessage');
        const barEl = document.getElementById('undoProgressBar');

        msgEl.textContent = message;
        banner.classList.remove('hidden');

        if (undoTimer) clearTimeout(undoTimer);
        if (undoRaf) cancelAnimationFrame(undoRaf);

        const duration = 8000;
        const startTime = performance.now();

        function animateProgress(now) {
          const elapsed = now - startTime;
          const remainingPct = Math.max(0, 100 - (elapsed / duration) * 100);
          barEl.style.width = `${remainingPct}%`;
          if (elapsed < duration) {
            undoRaf = requestAnimationFrame(animateProgress);
          }
        }
        undoRaf = requestAnimationFrame(animateProgress);

        undoTimer = setTimeout(() => {
          hideUndoBanner();
        }, duration);
      }

      function hideUndoBanner() {
        const banner = document.getElementById('undoBanner');
        banner.classList.add('hidden');
        undoSnapshot = null;
        if (undoTimer) clearTimeout(undoTimer);
        if (undoRaf) cancelAnimationFrame(undoRaf);
      }

      function autoResizeTextarea(el) {
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = Math.max(38, el.scrollHeight) + 'px';
      }

      function autoResizeAllTextareas() {
        document.querySelectorAll('textarea.note-field').forEach(autoResizeTextarea);
      }
