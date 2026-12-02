  // ═══════════════════════════════════════════════════════════════════════
  // MEGTAKARÍTÁS TERVEZŐ MODUL
  // ═══════════════════════════════════════════════════════════════════════
  const MegtakaritasModule = (function () {

    // --- Kezdeti alapállapot (megegyezik az Adatok törlése utáni tiszta állapottal) ---
    const VALID_INTEREST_PERIODS = [1, 3, 6, 12];
    function createCleanSavingsState() {
      const now = new Date();
      const nowYear = Math.min(2050, Math.max(2025, now.getFullYear()));
      const nowMonth = now.getMonth() + 1;
      return {
        clientName: '',
        savingsGoalName: '',
        initialCapital: 0,
        monthlyDeposit: 0,
        monthlyDepositLinked: true,
        annualRate: 0,
        interestPeriodMonths: 12,
        startYear: nowYear,
        startMonth: nowMonth,
        endYear: nowYear,
        endMonth: nowMonth,
        firstCreditYear: Math.min(2051, nowYear + 1),
        firstCreditMonth: nowMonth,
        basePropertyPriceM: 0,
        inflationRates: { optimistic: 0, realistic: 0, pessimistic: 0 },
        minYear: 2025,
        maxYear: 2050
      };
    }
    const INITIAL_STATE = createCleanSavingsState();
    let isInitialized = false;

    // --- Alkalmazás állapot ---
    const state = {
      clientName: INITIAL_STATE.clientName,
      savingsGoalName: INITIAL_STATE.savingsGoalName,
      initialCapital: INITIAL_STATE.initialCapital,
      monthlyDeposit: INITIAL_STATE.monthlyDeposit,
      monthlyDepositLinked: INITIAL_STATE.monthlyDepositLinked,
      annualRate: INITIAL_STATE.annualRate,
      interestPeriodMonths: INITIAL_STATE.interestPeriodMonths,
      startYear: INITIAL_STATE.startYear,
      startMonth: INITIAL_STATE.startMonth,
      endYear: INITIAL_STATE.endYear,
      endMonth: INITIAL_STATE.endMonth,
      firstCreditYear: INITIAL_STATE.firstCreditYear,
      firstCreditMonth: INITIAL_STATE.firstCreditMonth,
      basePropertyPriceM: INITIAL_STATE.basePropertyPriceM,
      inflationRates: { ...INITIAL_STATE.inflationRates },
      oneTimeItems: [], // { id, year, month, type: 'deposit' | 'withdrawal', amountEft, enabled }
      nextOneTimeId: 1,
      xAxisDensity: 'auto', // 'auto' | 'all' | 'yearly'
      hiddenDatasets: new Set()
    };

    let savingsChart = null;
    let latestSimData = null;
    let activeHoverIndex = null;

    // --- Segédfüggvények ---
    function formatFt(val) {
      const rounded = Math.round(val);
      return rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' Ft';
    }

    function formatSignedFt(val) {
      const rounded = Math.round(val);
      const absStr = Math.abs(rounded).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
      if (rounded > 0) return `+${absStr} Ft`;
      if (rounded < 0) return `−${absStr} Ft`;
      return `0 Ft`;
    }

    function formatShortEft(val) {
      const eft = Math.round(val / 1000);
      const absStr = Math.abs(eft).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
      return (eft >= 0 ? '+' : '−') + absStr + ' eFt';
    }

    function formatMillionFt(val) {
      const m = val / 1000000;
      if (Math.abs(m) >= 10) {
        return m.toFixed(1).replace('.', ',') + ' M Ft';
      }
      return m.toFixed(2).replace('.', ',') + ' M Ft';
    }

    function pad2(n) {
      return n < 10 ? '0' + n : '' + n;
    }

    function toAbsoluteMonth(year, month) {
      return year * 12 + (month - 1);
    }

    function fromAbsoluteMonth(abs) {
      return {
        year: Math.floor(abs / 12),
        month: ((abs % 12) + 12) % 12 + 1
      };
    }

    function getValidInterestPeriod(val) {
      const n = parseInt(val, 10);
      return VALID_INTEREST_PERIODS.includes(n) ? n : 12;
    }

    function getInterestPeriodLabels(period) {
      switch (period) {
        case 1: return { adj: 'havi', adjCap: 'Havi', short: '1 hó', full: 'havi (1 hó)' };
        case 3: return { adj: 'negyedéves', adjCap: 'Negyedéves', short: '3 hó', full: 'negyedéves (3 hó)' };
        case 6: return { adj: 'féléves', adjCap: 'Féléves', short: '6 hó', full: 'féléves (6 hó)' };
        default: return { adj: 'éves', adjCap: 'Éves', short: '12 hó', full: 'éves (12 hó)' };
      }
    }

    function getClientBirthYear() {
      const birthStr = (typeof clientData !== 'undefined' && clientData && typeof clientData.birthDate === 'string')
        ? clientData.birthDate.trim()
        : '';
      if (!birthStr) return null;
      const match = birthStr.match(/^(\d{4})-/);
      if (!match) return null;
      const year = parseInt(match[1], 10);
      if (!Number.isFinite(year) || year < 1900 || year > 2100) return null;
      return year;
    }

    function getPeriodYearBounds() {
      const birthYear = getClientBirthYear();
      const maxYear = Math.max(
        INITIAL_STATE.maxYear,
        birthYear !== null ? birthYear : INITIAL_STATE.maxYear,
        Number.isFinite(state.endYear) ? state.endYear : INITIAL_STATE.maxYear
      );
      const minYear = birthYear !== null
        ? Math.min(birthYear, maxYear)
        : Math.min(INITIAL_STATE.minYear, state.startYear, state.endYear);
      return { minYear, maxYear };
    }

    function clampPeriodToBirthYear() {
      const birthYear = getClientBirthYear();
      if (birthYear === null) return false;
      let changed = false;
      if (state.startYear < birthYear) {
        state.startYear = birthYear;
        changed = true;
      }
      const startAbs = toAbsoluteMonth(state.startYear, state.startMonth);
      const endAbs = toAbsoluteMonth(state.endYear, state.endMonth);
      if (endAbs < startAbs) {
        state.endYear = state.startYear;
        state.endMonth = state.startMonth;
        changed = true;
      }
      return changed;
    }

    function getFirstCreditBounds() {
      const startAbs = toAbsoluteMonth(state.startYear, state.startMonth);
      const endAbs = toAbsoluteMonth(state.endYear, state.endMonth);
      const period = getValidInterestPeriod(state.interestPeriodMonths);
      const minAbs = startAbs + 1;
      const { maxYear } = getPeriodYearBounds();
      const hardMaxAbs = toAbsoluteMonth(maxYear + 1, 12);
      const maxAbs = Math.min(hardMaxAbs, Math.max(endAbs, startAbs + period, startAbs + 12));
      return { minAbs, maxAbs };
    }

    function clampFirstCreditToBounds() {
      const { minAbs, maxAbs } = getFirstCreditBounds();
      const curAbs = toAbsoluteMonth(state.firstCreditYear, state.firstCreditMonth);
      const clampedAbs = Math.min(maxAbs, Math.max(minAbs, curAbs));
      const { year, month } = fromAbsoluteMonth(clampedAbs);
      state.firstCreditYear = year;
      state.firstCreditMonth = month;
    }

    function formatDurationText(totalMonths) {
      if (totalMonths === 0) return '0 hónap';
      const years = Math.floor(totalMonths / 12);
      const remMonths = totalMonths % 12;
      const parts = [];
      if (years > 0) parts.push(`${years} év`);
      if (remMonths > 0) parts.push(`${remMonths} hónap`);
      return `${parts.join(' ')} (${totalMonths} hó)`;
    }

    function isPeriodPointInRange(year, month) {
      const abs = toAbsoluteMonth(year, month);
      const startAbs = toAbsoluteMonth(state.startYear, state.startMonth);
      const endAbs = toAbsoluteMonth(state.endYear, state.endMonth);
      return abs >= startAbs && abs <= endAbs;
    }

    function getAllowedMonthsForYear(year) {
      const months = [];
      for (let m = 1; m <= 12; m++) {
        if (isPeriodPointInRange(year, m)) {
          months.push(m);
        }
      }
      return months;
    }

    // --- Időtartam és kamatforduló legördülők inicializálása és szinkronizálása ---
    function populatePeriodSelectors() {
      const startYearSel = document.getElementById('selectStartYear');
      const endYearSel = document.getElementById('selectEndYear');
      const startMonthSel = document.getElementById('selectStartMonth');
      const endMonthSel = document.getElementById('selectEndMonth');

      if (!startYearSel || !endYearSel || !startMonthSel || !endMonthSel) return;

      const { minYear, maxYear } = getPeriodYearBounds();
      let yearOptions = '';
      for (let y = minYear; y <= maxYear; y++) {
        yearOptions += `<option value="${y}">${y}</option>`;
      }
      startYearSel.innerHTML = yearOptions;
      endYearSel.innerHTML = yearOptions;

      let monthOptions = '';
      for (let m = 1; m <= 12; m++) {
        monthOptions += `<option value="${m}">${pad2(m)}</option>`;
      }
      startMonthSel.innerHTML = monthOptions;
      endMonthSel.innerHTML = monthOptions;
    }

    function populateFirstCreditSelectors() {
      const yearSel = document.getElementById('selectFirstCreditYear');
      const monthSel = document.getElementById('selectFirstCreditMonth');
      if (!yearSel || !monthSel) return;

      clampFirstCreditToBounds();
      const { minAbs, maxAbs } = getFirstCreditBounds();
      const minDate = fromAbsoluteMonth(minAbs);
      const maxDate = fromAbsoluteMonth(maxAbs);

      let yearOptions = '';
      for (let y = minDate.year; y <= maxDate.year; y++) {
        yearOptions += `<option value="${y}">${y}</option>`;
      }
      yearSel.innerHTML = yearOptions;
      yearSel.value = state.firstCreditYear;

      let monthOptions = '';
      for (let m = 1; m <= 12; m++) {
        const abs = toAbsoluteMonth(state.firstCreditYear, m);
        const disabledAttr = (abs >= minAbs && abs <= maxAbs) ? '' : 'disabled';
        monthOptions += `<option value="${m}" ${disabledAttr}>${pad2(m)}</option>`;
      }
      monthSel.innerHTML = monthOptions;
      monthSel.value = state.firstCreditMonth;
    }

    function syncPeriodSelectors() {
      const startYearSel = document.getElementById('selectStartYear');
      const endYearSel = document.getElementById('selectEndYear');
      const startMonthSel = document.getElementById('selectStartMonth');
      const endMonthSel = document.getElementById('selectEndMonth');
      if (!startYearSel || !endYearSel || !startMonthSel || !endMonthSel) return;
      startYearSel.value = state.startYear;
      startMonthSel.value = state.startMonth;
      endYearSel.value = state.endYear;
      endMonthSel.value = state.endMonth;
    }

    function handlePeriodChange(changedEnd) {
      const oldStartAbs = toAbsoluteMonth(state.startYear, state.startMonth);
      const oldFirstAbs = toAbsoluteMonth(state.firstCreditYear, state.firstCreditMonth);
      const period = getValidInterestPeriod(state.interestPeriodMonths);

      let sY = parseInt(document.getElementById('selectStartYear').value, 10);
      let sM = parseInt(document.getElementById('selectStartMonth').value, 10);
      let eY = parseInt(document.getElementById('selectEndYear').value, 10);
      let eM = parseInt(document.getElementById('selectEndMonth').value, 10);

      const startAbs = toAbsoluteMonth(sY, sM);
      const endAbs = toAbsoluteMonth(eY, eM);

      if (endAbs < startAbs) {
        if (changedEnd) {
          sY = eY;
          sM = eM;
        } else {
          eY = sY;
          eM = sM;
        }
      }

      state.startYear = sY;
      state.startMonth = sM;
      state.endYear = eY;
      state.endMonth = eM;

      const newStartAbs = toAbsoluteMonth(state.startYear, state.startMonth);
      if (newStartAbs !== oldStartAbs) {
        let targetFirstAbs = oldFirstAbs;
        if (oldFirstAbs === oldStartAbs + period) {
          targetFirstAbs = newStartAbs + period;
        } else if (oldFirstAbs < newStartAbs + 1) {
          const stepsNeeded = Math.ceil((newStartAbs + 1 - oldFirstAbs) / period);
          targetFirstAbs = oldFirstAbs + stepsNeeded * period;
        }
        const nextFirst = fromAbsoluteMonth(targetFirstAbs);
        state.firstCreditYear = nextFirst.year;
        state.firstCreditMonth = nextFirst.month;
      }

      syncPeriodSelectors();
      populateFirstCreditSelectors();
      renderOneTimeList();
      recalculateAll();
      saveState();
    }

    function handleInterestPeriodChange() {
      const periodSel = document.getElementById('selectInterestPeriod');
      if (!periodSel) return;
      const oldPeriod = getValidInterestPeriod(state.interestPeriodMonths);
      const newPeriod = getValidInterestPeriod(periodSel.value);
      const startAbs = toAbsoluteMonth(state.startYear, state.startMonth);
      const oldFirstAbs = toAbsoluteMonth(state.firstCreditYear, state.firstCreditMonth);

      state.interestPeriodMonths = newPeriod;

      let targetFirstAbs = oldFirstAbs;
      if (oldFirstAbs === startAbs + oldPeriod) {
        targetFirstAbs = startAbs + newPeriod;
      } else if (oldFirstAbs > startAbs + newPeriod) {
        while (targetFirstAbs - newPeriod >= startAbs + 1) {
          targetFirstAbs -= newPeriod;
        }
      }
      const nextFirst = fromAbsoluteMonth(targetFirstAbs);
      state.firstCreditYear = nextFirst.year;
      state.firstCreditMonth = nextFirst.month;

      populateFirstCreditSelectors();
      recalculateAll();
      saveState();
    }

    function handleFirstCreditChange(changedYear) {
      const yearSel = document.getElementById('selectFirstCreditYear');
      const monthSel = document.getElementById('selectFirstCreditMonth');
      if (!yearSel || !monthSel) return;

      const fcY = parseInt(yearSel.value, 10);
      let fcM = parseInt(monthSel.value, 10);
      const { minAbs, maxAbs } = getFirstCreditBounds();

      if (changedYear) {
        const allowedMonths = [];
        for (let m = 1; m <= 12; m++) {
          const abs = toAbsoluteMonth(fcY, m);
          if (abs >= minAbs && abs <= maxAbs) allowedMonths.push(m);
        }
        if (allowedMonths.length > 0 && !allowedMonths.includes(fcM)) {
          fcM = fcM < allowedMonths[0] ? allowedMonths[0] : allowedMonths[allowedMonths.length - 1];
        }
      }

      state.firstCreditYear = fcY;
      state.firstCreditMonth = fcM;
      populateFirstCreditSelectors();
      recalculateAll();
      saveState();
    }

    // --- Eseti be- és kifizetések (eFt) kezelése ---
    function addOneTimeItem(type = 'deposit') {
      const startAbs = toAbsoluteMonth(state.startYear, state.startMonth);
      const endAbs = toAbsoluteMonth(state.endYear, state.endMonth);
      const midAbs = Math.floor((startAbs + endAbs) / 2);
      const defaultYear = Math.floor(midAbs / 12);
      const defaultMonth = (midAbs % 12) + 1;

      state.oneTimeItems.push({
        id: state.nextOneTimeId++,
        year: defaultYear,
        month: defaultMonth,
        type: type,
        amountEft: type === 'deposit' ? 500 : 300,
        enabled: true
      });
      renderOneTimeList();
      recalculateAll();
      saveState();
    }

    function removeOneTimeItem(id) {
      state.oneTimeItems = state.oneTimeItems.filter(item => item.id !== id);
      renderOneTimeList();
      recalculateAll();
      saveState();
    }

    function toggleOneTimeItemEnabled(id) {
      const item = state.oneTimeItems.find(i => i.id === id);
      if (!item) return;
      item.enabled = !item.enabled;
      renderOneTimeList();
      recalculateAll();
      saveState();
    }

    const MAX_ONETIME_DIGITS = 5;
    const MAX_ONETIME_AMOUNT = 99999;

    function formatSavingsIntWithSpaces(num) {
      const n = Math.max(0, Math.round(Number(num) || 0));
      return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    }

    function countDigitsBefore(str, index) {
      let count = 0;
      const limit = Math.min(index, str.length);
      for (let i = 0; i < limit; i++) {
        if (str[i] >= '0' && str[i] <= '9') count++;
      }
      return count;
    }

    function setCaretByDigitOffset(inputEl, digitOffset) {
      if (!inputEl || document.activeElement !== inputEl) return;
      const val = inputEl.value;
      if (digitOffset <= 0) {
        inputEl.setSelectionRange(0, 0);
        return;
      }
      let seen = 0;
      for (let i = 0; i < val.length; i++) {
        if (val[i] >= '0' && val[i] <= '9') {
          seen++;
          if (seen === digitOffset) {
            inputEl.setSelectionRange(i + 1, i + 1);
            return;
          }
        }
      }
      inputEl.setSelectionRange(val.length, val.length);
    }

    function sanitizeOneTimeAmount(rawValue) {
      const digitsOnly = String(rawValue ?? '').replace(/\D/g, '').slice(0, MAX_ONETIME_DIGITS);
      if (!digitsOnly) return { display: '', numeric: 0 };
      const numeric = Math.min(MAX_ONETIME_AMOUNT, parseInt(digitsOnly, 10) || 0);
      return { display: formatSavingsIntWithSpaces(numeric), numeric };
    }

    function updateOneTimeItem(id, field, rawValue) {
      const item = state.oneTimeItems.find(i => i.id === id);
      if (!item) return;

      if (field === 'year') {
        item.year = parseInt(rawValue, 10);
        const allowed = getAllowedMonthsForYear(item.year);
        if (allowed.length > 0 && !allowed.includes(item.month)) {
          item.month = item.month < allowed[0] ? allowed[0] : allowed[allowed.length - 1];
        }
        renderOneTimeList();
      } else if (field === 'month') {
        item.month = parseInt(rawValue, 10);
        renderOneTimeList();
      } else if (field === 'amountEft') {
        item.amountEft = sanitizeOneTimeAmount(rawValue).numeric;
      }
      recalculateAll();
      saveState();
    }

    function updatePeriodOutOfRangeWarning() {
      const box = document.getElementById('periodOutOfRangeWarning');
      const textEl = document.getElementById('periodOutOfRangeWarningText');
      if (!box || !textEl) return;

      const outOfRangeItems = state.oneTimeItems.filter(item => !isPeriodPointInRange(item.year, item.month));
      if (outOfRangeItems.length === 0) {
        box.classList.add('hidden');
        textEl.textContent = '';
        return;
      }

      const datesLabel = outOfRangeItems.map(i => `${i.year}.${pad2(i.month)}`).join(', ');
      if (outOfRangeItems.length === 1) {
        textEl.textContent = `1 eseti tétel (${datesLabel}) kívül esik a választott időszakon – nem számít bele a kalkulációba.`;
      } else {
        textEl.textContent = `${outOfRangeItems.length} eseti tétel (${datesLabel}) kívül esik a választott időszakon – ezek nem számítanak bele a kalkulációba.`;
      }
      box.classList.remove('hidden');
    }

    function renderOneTimeList() {
      updatePeriodOutOfRangeWarning();

      const container = document.getElementById('oneTimeList');
      if (!container) return;

      if (state.oneTimeItems.length === 0) {
        container.innerHTML = `
          <div class="text-[11px] text-slate-400 bg-white border border-dashed border-slate-200 rounded-xl p-2.5 text-center">
            Nincs eseti be- vagy kifizetés rögzítve
          </div>
        `;
        return;
      }

      container.innerHTML = state.oneTimeItems.map(item => {
        const isWithdrawal = item.type === 'withdrawal';
        const isEnabled = item.enabled;
        const isOutOfRange = !isPeriodPointInRange(item.year, item.month);

        let yearOptions = '';
        if (item.year < state.startYear) {
          yearOptions += `<option value="${item.year}" selected>${item.year}</option>`;
        }
        for (let y = state.startYear; y <= state.endYear; y++) {
          yearOptions += `<option value="${y}" ${item.year === y ? 'selected' : ''}>${y}</option>`;
        }
        if (item.year > state.endYear) {
          yearOptions += `<option value="${item.year}" selected>${item.year}</option>`;
        }

        const allowedMonths = getAllowedMonthsForYear(item.year);
        let monthOptions = '';
        for (let m = 1; m <= 12; m++) {
          const isSelected = item.month === m;
          const disabledAttr = (!isSelected && !allowedMonths.includes(m)) ? 'disabled' : '';
          monthOptions += `<option value="${m}" ${isSelected ? 'selected' : ''} ${disabledAttr}>${pad2(m)}</option>`;
        }

        const rowBgClass = isOutOfRange
          ? (isEnabled ? 'bg-amber-50/85 border-amber-300' : 'bg-amber-50/60 border-amber-300 opacity-65')
          : (!isEnabled
            ? 'bg-slate-100/80 border-slate-200 opacity-60'
            : (isWithdrawal ? 'bg-rose-50/70 border-rose-200/90' : 'bg-emerald-50/60 border-emerald-200/80'));

        const inputBorderClass = isOutOfRange
          ? 'border-amber-300 focus:border-amber-500'
          : (isWithdrawal ? 'border-rose-200 focus:border-rose-500' : 'border-emerald-200 focus:border-emerald-500');
        const dateBorderClass = isOutOfRange ? 'border-amber-400 text-amber-900' : 'border-slate-200 text-slate-800';
        const signColorClass = isWithdrawal ? 'text-rose-600' : 'text-emerald-600';
        const signSymbol = isWithdrawal ? '−' : '+';
        const safeAmount = sanitizeOneTimeAmount(item.amountEft).numeric;
        const formattedAmount = formatSavingsIntWithSpaces(safeAmount);
        const rowTitleAttr = isOutOfRange ? ' title="Időszakon kívül esik – nem számít bele a kalkulációba"' : '';

        return `
          <div class="p-1.5 rounded-xl border ${rowBgClass} text-xs transition"${rowTitleAttr}>
            <div class="flex items-center gap-1.5">
              <input type="checkbox" ${isEnabled ? 'checked' : ''}
                data-action="toggle-enabled" data-id="${item.id}"
                title="Tétel engedélyezése / tiltása a számításban"
                class="w-3.5 h-3.5 rounded accent-slate-800 cursor-pointer shrink-0" />

              <select data-action="year" data-id="${item.id}" aria-label="Eseti tétel éve"
                class="bg-white font-semibold px-1.5 py-1 rounded-lg border ${dateBorderClass} focus:outline-none focus:border-slate-500 cursor-pointer">
                ${yearOptions}
              </select>

              <select data-action="month" data-id="${item.id}" aria-label="Eseti tétel hónapja"
                class="bg-white font-semibold px-1.5 py-1 rounded-lg border ${dateBorderClass} focus:outline-none focus:border-slate-500 cursor-pointer">
                ${monthOptions}
              </select>

              <div class="relative w-[108px] shrink-0">
                <span class="absolute left-2 top-1/2 -translate-y-1/2 text-xs font-bold ${signColorClass} pointer-events-none select-none">${signSymbol}</span>
                <input type="text" inputmode="numeric" pattern="[0-9 ]*" maxlength="6" autocomplete="off" value="${formattedAmount}"
                  data-action="amountEft" data-id="${item.id}" aria-label="Összeg ezer forintban (legfeljebb 5 számjegy)"
                  class="w-full bg-white text-slate-900 font-bold text-right pr-7 pl-5 py-1 rounded-lg border ${inputBorderClass} focus:outline-none tabular-nums ${isOutOfRange ? 'line-through text-slate-500' : ''}" />
                <span class="absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-slate-500 pointer-events-none">eFt</span>
              </div>

              <button type="button" data-action="remove" data-id="${item.id}" title="Tétel törlése" aria-label="Tétel törlése"
                class="ml-auto p-1 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-100/70 transition cursor-pointer shrink-0">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>
        `;
      }).join('');
    }

    // --- Pénzügyi szimulációs motor ---
    function runFinancialSimulation() {
      const startAbs = toAbsoluteMonth(state.startYear, state.startMonth);
      const endAbs = toAbsoluteMonth(state.endYear, state.endMonth);
      const totalMonths = Math.max(0, endAbs - startAbs);

      const oneTimeByMonth = new Map();
      state.oneTimeItems.forEach(item => {
        if (!item.enabled) return;
        const abs = toAbsoluteMonth(item.year, item.month);
        if (abs >= startAbs && abs <= endAbs) {
          const sign = item.type === 'withdrawal' ? -1 : 1;
          const amountFt = sign * (Number(item.amountEft) || 0) * 1000;
          if (!oneTimeByMonth.has(abs)) {
            oneTimeByMonth.set(abs, { netFt: 0, depositFt: 0, withdrawalFt: 0, count: 0 });
          }
          const entry = oneTimeByMonth.get(abs);
          entry.netFt += amountFt;
          if (amountFt > 0) entry.depositFt += amountFt;
          if (amountFt < 0) entry.withdrawalFt += Math.abs(amountFt);
          entry.count += 1;
        }
      });

      const labels = [];
      const metaPoints = [];
      const balanceSeries = [];
      const principalSeries = [];
      const optimisticTargetSeries = [];
      const realisticTargetSeries = [];
      const pessimisticTargetSeries = [];
      const oneTimeMarkers = [];

      const baseTargetFt = state.basePropertyPriceM * 1000000;
      const optAnnualRate = (Number(state.inflationRates.optimistic) || 0) / 100;
      const realAnnualRate = (Number(state.inflationRates.realistic) || 0) / 100;
      const pessAnnualRate = (Number(state.inflationRates.pessimistic) || 0) / 100;
      const annualRate = state.annualRate / 100;
      const interestPeriodMonths = getValidInterestPeriod(state.interestPeriodMonths);
      const firstCreditAbs = toAbsoluteMonth(state.firstCreditYear, state.firstCreditMonth);
      let creditCount = 0;
      let firstActualCreditLabel = null;
      let lastActualCreditLabel = null;

      const startEvent = oneTimeByMonth.get(startAbs) || { netFt: 0, depositFt: 0, withdrawalFt: 0, count: 0 };
      let currentBalance = Math.max(0, state.initialCapital + startEvent.netFt);
      let netPrincipal = state.initialCapital + startEvent.netFt;
      let accruedUncreditedInterest = 0;

      for (let m = 0; m <= totalMonths; m++) {
        const curAbs = startAbs + m;
        const curYear = Math.floor(curAbs / 12);
        const curMonth = (curAbs % 12) + 1;
        const label = `${curYear}.${pad2(curMonth)}`;
        const isCreditMonth = (m > 0 && curAbs >= firstCreditAbs && ((curAbs - firstCreditAbs) % interestPeriodMonths === 0));

        let monthlyDepositApplied = 0;
        let monthEvent = { netFt: 0, depositFt: 0, withdrawalFt: 0, count: 0 };
        let creditedThisMonth = 0;

        if (m === 0) {
          monthEvent = startEvent;
        } else {
          const monthlyInterest = Math.max(0, currentBalance) * (annualRate / 12);
          accruedUncreditedInterest += monthlyInterest;

          monthlyDepositApplied = state.monthlyDeposit;
          currentBalance += monthlyDepositApplied;
          netPrincipal += monthlyDepositApplied;

          if (oneTimeByMonth.has(curAbs)) {
            monthEvent = oneTimeByMonth.get(curAbs);
            currentBalance += monthEvent.netFt;
            netPrincipal += monthEvent.netFt;
          }

          if (isCreditMonth) {
            creditedThisMonth = accruedUncreditedInterest;
            currentBalance += creditedThisMonth;
            accruedUncreditedInterest = 0;
            creditCount++;
            if (!firstActualCreditLabel) firstActualCreditLabel = label;
            lastActualCreditLabel = label;
          }
        }

        const totalWithAccrued = currentBalance + accruedUncreditedInterest;
        const yearsElapsed = m / 12;

        labels.push(label);
        balanceSeries.push(Math.round(currentBalance));
        principalSeries.push(Math.round(netPrincipal));
        optimisticTargetSeries.push(Math.round(baseTargetFt * Math.pow(1 + optAnnualRate, yearsElapsed)));
        realisticTargetSeries.push(Math.round(baseTargetFt * Math.pow(1 + realAnnualRate, yearsElapsed)));
        pessimisticTargetSeries.push(Math.round(baseTargetFt * Math.pow(1 + pessAnnualRate, yearsElapsed)));

        oneTimeMarkers.push(monthEvent.count > 0 ? Math.round(currentBalance) : null);

        metaPoints.push({
          step: m,
          year: curYear,
          month: curMonth,
          label,
          isCreditMonth,
          creditedThisMonth,
          accruedUncreditedInterest,
          totalWithAccrued,
          monthlyDepositApplied,
          oneTimeNetFt: monthEvent.netFt,
          oneTimeDepositFt: monthEvent.depositFt,
          oneTimeWithdrawalFt: monthEvent.withdrawalFt,
          oneTimeCount: monthEvent.count
        });
      }

      const finalBalance = balanceSeries[balanceSeries.length - 1] || 0;
      const finalPrincipal = principalSeries[principalSeries.length - 1] || 0;
      const finalTotalWithAccrued = metaPoints[metaPoints.length - 1]?.totalWithAccrued || finalBalance;
      const totalCreditedInterest = finalBalance - finalPrincipal;
      const uncreditedRemainder = finalTotalWithAccrued - finalBalance;

      let totalOneTimeDeposit = 0;
      let totalOneTimeWithdrawal = 0;
      let activeOneTimeCount = 0;
      state.oneTimeItems.forEach(item => {
        if (!item.enabled) return;
        const abs = toAbsoluteMonth(item.year, item.month);
        if (abs < startAbs || abs > endAbs) return;
        activeOneTimeCount++;
        const ft = (Number(item.amountEft) || 0) * 1000;
        if (item.type === 'withdrawal') totalOneTimeWithdrawal += ft;
        else totalOneTimeDeposit += ft;
      });

      return {
        totalMonths,
        interestPeriodMonths,
        firstCreditAbs,
        monthsToFirstCredit: firstCreditAbs - startAbs,
        creditCount,
        firstActualCreditLabel,
        lastActualCreditLabel,
        labels,
        metaPoints,
        balanceSeries,
        principalSeries,
        optimisticTargetSeries,
        realisticTargetSeries,
        pessimisticTargetSeries,
        oneTimeMarkers,
        finalBalance,
        finalPrincipal,
        finalTotalWithAccrued,
        totalCreditedInterest,
        uncreditedRemainder,
        totalOneTimeDeposit,
        totalOneTimeWithdrawal,
        netOneTimeFt: totalOneTimeDeposit - totalOneTimeWithdrawal,
        activeOneTimeCount
      };
    }

    // --- KPI-k és szövegek frissítése ---
    function updateKPIs(sim) {
      const startLabel = `${state.startYear}.${pad2(state.startMonth)}`;
      const endLabel = `${state.endYear}.${pad2(state.endMonth)}`;

      const goalMftVal = Number(state.basePropertyPriceM) || 0;
      document.getElementById('kpiSavingsGoalAmount').textContent = `${goalMftVal.toFixed(1).replace('.', ',')} MFt`;
      const trimmedGoalName = (state.savingsGoalName || '').trim();
      const goalNameWrapEl = document.getElementById('kpiSavingsGoalNameWrap');
      const goalNameTextEl = document.getElementById('kpiSavingsGoalNameText');
      const goalIconEl = document.getElementById('kpiSavingsGoalIcon');
      if (goalNameWrapEl && goalNameTextEl) {
        if (trimmedGoalName) {
          goalNameTextEl.textContent = trimmedGoalName;
          goalNameWrapEl.title = trimmedGoalName;
          goalNameWrapEl.className = 'flex items-center gap-2 w-full min-w-0 px-3 py-1 rounded-xl border border-emerald-300/90 bg-gradient-to-r from-amber-50 via-emerald-50 to-teal-50 text-emerald-950 text-sm sm:text-base font-extrabold tracking-tight shadow-2xs';
          if (goalIconEl) {
            goalIconEl.className = 'w-4 h-4 text-amber-500 shrink-0';
            goalIconEl.setAttribute('fill', 'currentColor');
          }
        } else {
          goalNameTextEl.textContent = '—';
          goalNameWrapEl.removeAttribute('title');
          goalNameWrapEl.className = 'flex items-center gap-2 w-full min-w-0 px-3 py-1 rounded-xl border border-slate-200 bg-slate-50 text-slate-400 text-sm font-semibold';
          if (goalIconEl) {
            goalIconEl.className = 'w-4 h-4 text-slate-400 shrink-0';
            goalIconEl.setAttribute('fill', 'none');
          }
        }
      }

      document.getElementById('kpiEndDateTitle').textContent = `2. Várható megtakarítás (${endLabel})`;
      document.getElementById('chartMainTitle').textContent =
        `Megtakarítási egyenleg és befizetett tőke alakulása (${startLabel} – ${endLabel})`;

      const rateStr = state.annualRate.toFixed(1).replace('.', ',');
      const periodLabels = getInterestPeriodLabels(sim.interestPeriodMonths);
      const firstCreditLabel = `${state.firstCreditYear}.${pad2(state.firstCreditMonth)}`;
      const endAbs = toAbsoluteMonth(state.endYear, state.endMonth);
      const firstCreditBeyondEnd = sim.firstCreditAbs > endAbs;

      const creditRangeText = sim.creditCount > 0
        ? (sim.creditCount === 1
          ? `(${sim.firstActualCreditLabel}, 1 alkalom)`
          : `(${sim.firstActualCreditLabel}–${sim.lastActualCreditLabel}, ${sim.creditCount} alkalom)`)
        : '(a futamidőn belül nincs kamatjóváírás)';

      document.getElementById('chartSubtitle').textContent =
        `Éves ${rateStr}% hozam, havonta időarányosan gyűlő kamattal, ${periodLabels.full} jóváírással • Első forduló: ${firstCreditLabel} ${creditRangeText}`;

      const uncreditedNote = sim.uncreditedRemainder >= 1
        ? ` • Még jóvá nem írt: +${formatFt(sim.uncreditedRemainder)}`
        : '';
      document.getElementById('annualCreditFooterLabel').textContent =
        `${periodLabels.adjCap} (${periodLabels.short}) kamatjóváírás • Első forduló: ${firstCreditLabel}${uncreditedNote}`;

      const firstCreditHintEl = document.getElementById('valFirstCreditHint');
      if (firstCreditHintEl) {
        if (firstCreditBeyondEnd) {
          firstCreditHintEl.textContent = 'futamidőn túl';
          firstCreditHintEl.className = 'text-[10px] font-semibold text-amber-700 tabular-nums';
        } else {
          firstCreditHintEl.textContent = `${sim.monthsToFirstCredit} hó`;
          firstCreditHintEl.className = 'text-[10px] font-semibold text-emerald-700 tabular-nums';
        }
      }

      const labelInitEl = document.getElementById('labelInitialCapital');
      if (labelInitEl) labelInitEl.textContent = `Kezdőtőke (${startLabel})`;
      document.getElementById('valRate').textContent = rateStr + '%';
      updateYieldSummary();
      const durEl = document.getElementById('valDurationSummary');
      if (durEl) durEl.textContent = formatDurationText(sim.totalMonths);

      document.getElementById('kpiBaseFinal').textContent = formatFt(sim.finalBalance);
      document.getElementById('kpiBasePrincipal').textContent = formatFt(sim.finalPrincipal);

      const roundedInterest = Math.round(sim.totalCreditedInterest);
      const plusInterestText = roundedInterest >= 0 ? `+${formatFt(roundedInterest)}` : formatSignedFt(roundedInterest);
      const kpiBaseFinalInterestEl = document.getElementById('kpiBaseFinalInterest');
      if (kpiBaseFinalInterestEl) {
        kpiBaseFinalInterestEl.textContent = plusInterestText;
      }

      const lastIdx = Math.max(0, (sim.balanceSeries || []).length - 1);
      const formatRateShort = (r) => {
        const num = Number(r) || 0;
        const txt = Number.isInteger(num) ? String(num) : num.toFixed(1).replace('.', ',');
        return `(${txt}%)`;
      };
      const goalCoverageScenarios = [
        {
          rate: state.inflationRates.optimistic,
          targetFt: (sim.optimisticTargetSeries && sim.optimisticTargetSeries[lastIdx]) || 0,
          rateId: 'kpiGoalPctOptRate',
          valId: 'kpiGoalPctOpt',
          rowId: 'kpiGoalPctOptRow'
        },
        {
          rate: state.inflationRates.realistic,
          targetFt: (sim.realisticTargetSeries && sim.realisticTargetSeries[lastIdx]) || 0,
          rateId: 'kpiGoalPctRealRate',
          valId: 'kpiGoalPctReal',
          rowId: 'kpiGoalPctRealRow'
        },
        {
          rate: state.inflationRates.pessimistic,
          targetFt: (sim.pessimisticTargetSeries && sim.pessimisticTargetSeries[lastIdx]) || 0,
          rateId: 'kpiGoalPctPessRate',
          valId: 'kpiGoalPctPess',
          rowId: 'kpiGoalPctPessRow'
        }
      ];
      const formatGoalCoverageText = (balanceFt, targetFt) => {
        if (!(targetFt > 0)) return '—';
        const pctInt = Math.round((balanceFt / targetFt) * 100);
        const diffFt = balanceFt - targetFt;
        const absMft1 = Math.round((Math.abs(diffFt) / 1000000) * 10) / 10;
        const absMftStr = absMft1.toFixed(1).replace('.', ',');
        if (diffFt < 0) return `${pctInt}% teljesült, ${absMftStr} MFt hiányzik`;
        return absMft1 > 0 ? `${pctInt}% teljesült, ${absMftStr} MFt többlet` : `${pctInt}% teljesült`;
      };
      goalCoverageScenarios.forEach((sc) => {
        const rateEl = document.getElementById(sc.rateId);
        if (rateEl) rateEl.textContent = formatRateShort(sc.rate);
        const valEl = document.getElementById(sc.valId);
        const rowEl = document.getElementById(sc.rowId);
        if (sc.targetFt > 0) {
          const pct = (sim.finalBalance / sc.targetFt) * 100;
          if (valEl) {
            valEl.textContent = formatGoalCoverageText(sim.finalBalance, sc.targetFt);
            valEl.className = 'text-[11px] sm:text-xs font-semibold tabular-nums text-right text-slate-900 leading-tight';
          }
          if (rowEl) {
            rowEl.title = `Várható megtakarítás: ${formatFt(sim.finalBalance)} / Inflált cél a futamidő végén: ${formatFt(sc.targetFt)} (${pct.toFixed(1).replace('.', ',')}%)`;
          }
        } else {
          if (valEl) {
            valEl.textContent = '—';
            valEl.className = 'text-xs font-semibold tabular-nums text-right text-slate-400';
          }
          if (rowEl) {
            rowEl.title = 'Nincs megadva megtakarítási cél';
          }
        }
      });

      const kpiOneTimeNetEl = document.getElementById('kpiOneTimeNet');
      const kpiEmptyDashEl = document.getElementById('kpiOneTimeEmptyDash');
      const kpiValuesWrapEl = document.getElementById('kpiOneTimeValuesWrap');
      const kpiDepositEl = document.getElementById('kpiOneTimeDepositVal');
      const kpiWithdrawalEl = document.getElementById('kpiOneTimeWithdrawalVal');
      const depEft = Math.round(sim.totalOneTimeDeposit / 1000);
      const witEft = Math.round(sim.totalOneTimeWithdrawal / 1000);
      const hasAnyOneTime = depEft > 0 || witEft > 0;
      const formatNumSpace = (n) => Math.abs(Math.round(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
      if (kpiEmptyDashEl && kpiValuesWrapEl) {
        kpiEmptyDashEl.classList.toggle('hidden', hasAnyOneTime);
        kpiValuesWrapEl.classList.toggle('hidden', !hasAnyOneTime);
      }
      if (hasAnyOneTime) {
        if (kpiDepositEl) {
          kpiDepositEl.textContent = `+${formatNumSpace(depEft)}`;
          kpiDepositEl.className = depEft > 0 ? 'text-emerald-700' : 'text-slate-900';
        }
        if (kpiWithdrawalEl) {
          kpiWithdrawalEl.textContent = `−${formatNumSpace(witEft)}`;
          kpiWithdrawalEl.className = witEft > 0 ? 'text-rose-700' : 'text-slate-900';
        }
      }
      if (kpiOneTimeNetEl) {
        kpiOneTimeNetEl.title = hasAnyOneTime
          ? `Befizetések: ${formatFt(sim.totalOneTimeDeposit)} | Kifizetések: ${formatFt(sim.totalOneTimeWithdrawal)}`
          : 'Nincs aktív eseti be- vagy kifizetés';
      }
    }

    function updateInflationTargets(sim) {
      const years = sim.totalMonths / 12;
      const baseTargetFt = state.basePropertyPriceM * 1000000;
      const scenarios = [
        { key: 'optimistic', id: 'inflationDeltaOptimistic' },
        { key: 'realistic', id: 'inflationDeltaRealistic' },
        { key: 'pessimistic', id: 'inflationDeltaPessimistic' }
      ];

      scenarios.forEach(({ key, id }) => {
        const el = document.getElementById(id);
        if (!el) return;
        const rate = (Number(state.inflationRates[key]) || 0) / 100;
        const targetFt = baseTargetFt * Math.pow(1 + rate, years);
        el.textContent = formatMillionFt(targetFt);
      });
    }

    // --- Fix grafikon adat-kijelző sáv frissítése ---
    function updateChartReadout(idx) {
      if (!latestSimData || !latestSimData.metaPoints || latestSimData.metaPoints.length === 0) return;
      const isHover = (idx !== null && idx >= 0 && idx < latestSimData.metaPoints.length);
      const targetIdx = isHover ? idx : latestSimData.metaPoints.length - 1;
      const pt = latestSimData.metaPoints[targetIdx];
      if (!pt) return;

      const dateEl = document.getElementById('readoutDate');
      const stepTagEl = document.getElementById('readoutStepTag');
      const balanceEl = document.getElementById('readoutBalance');
      const principalEl = document.getElementById('readoutPrincipal');
      const interestLabelEl = document.getElementById('readoutInterestLabel');
      const interestEl = document.getElementById('readoutInterest');
      const optEl = document.getElementById('readoutOptimistic');
      const realEl = document.getElementById('readoutRealistic');
      const pessEl = document.getElementById('readoutPessimistic');
      const oneTimeEl = document.getElementById('readoutOneTime');

      if (dateEl) dateEl.textContent = pt.label;
      if (stepTagEl) {
        if (!isHover) {
          stepTagEl.textContent = 'Záró';
          stepTagEl.className = 'text-[10px] font-semibold text-slate-400 truncate';
        } else if (pt.isCreditMonth) {
          const periodLabels = getInterestPeriodLabels(latestSimData.interestPeriodMonths);
          stepTagEl.textContent = `${periodLabels.adjCap} forduló`;
          stepTagEl.className = 'text-[10px] font-semibold text-emerald-700 truncate';
        } else {
          stepTagEl.textContent = `${pt.step}. hó`;
          stepTagEl.className = 'text-[10px] font-semibold text-slate-500 truncate';
        }
      }

      if (balanceEl) balanceEl.textContent = formatFt(latestSimData.balanceSeries[targetIdx] || 0);
      if (principalEl) principalEl.textContent = formatFt(latestSimData.principalSeries[targetIdx] || 0);

      if (interestLabelEl && interestEl) {
        if (pt.isCreditMonth && pt.creditedThisMonth > 0) {
          interestLabelEl.textContent = 'Jóváírt kamat';
          interestEl.textContent = `+${formatFt(pt.creditedThisMonth)}`;
          interestEl.className = 'mt-0.5 text-[13px] font-bold text-emerald-700 tabular-nums whitespace-nowrap';
        } else if (pt.accruedUncreditedInterest > 0) {
          interestLabelEl.textContent = 'Gyűlő kamat';
          interestEl.textContent = `+${formatFt(pt.accruedUncreditedInterest)}`;
          interestEl.className = 'mt-0.5 text-[13px] font-bold text-amber-700 tabular-nums whitespace-nowrap';
        } else {
          interestLabelEl.textContent = 'Kamat';
          interestEl.textContent = '—';
          interestEl.className = 'mt-0.5 text-[13px] font-bold text-slate-400 tabular-nums whitespace-nowrap';
        }
      }

      if (optEl) optEl.textContent = formatFt(latestSimData.optimisticTargetSeries[targetIdx] || 0);
      if (realEl) realEl.textContent = formatFt(latestSimData.realisticTargetSeries[targetIdx] || 0);
      if (pessEl) pessEl.textContent = formatFt(latestSimData.pessimisticTargetSeries[targetIdx] || 0);

      if (oneTimeEl) {
        if (pt.oneTimeCount > 0) {
          oneTimeEl.textContent = formatSignedFt(pt.oneTimeNetFt);
          oneTimeEl.className = pt.oneTimeNetFt > 0
            ? 'mt-0.5 text-[13px] font-bold text-emerald-700 tabular-nums whitespace-nowrap'
            : (pt.oneTimeNetFt < 0
              ? 'mt-0.5 text-[13px] font-bold text-rose-700 tabular-nums whitespace-nowrap'
              : 'mt-0.5 text-[13px] font-bold text-slate-700 tabular-nums whitespace-nowrap');
        } else {
          oneTimeEl.textContent = '—';
          oneTimeEl.className = 'mt-0.5 text-[13px] font-bold text-slate-400 tabular-nums whitespace-nowrap';
        }
      }
    }

    // --- Chart.js Grafikon ---
    function mapRotatedClientPointToChart(clientX, clientY, chart) {
      const canvas = chart && chart.canvas;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      const x = ((clientY - rect.top) / rect.height) * chart.width;
      const y = ((rect.right - clientX) / rect.width) * chart.height;
      return { x, y };
    }

    const verticalCrosshairPlugin = {
      id: 'verticalCrosshairPlugin',
      beforeEvent(chart, args) {
        if (!isChartLandscapeRotated) return;
        const evt = args.event;
        const nativeEvt = evt && evt.native;
        if (!nativeEvt || evt.type === 'mouseout') return;
        const pt = (nativeEvt.touches && nativeEvt.touches[0])
          || (nativeEvt.changedTouches && nativeEvt.changedTouches[0])
          || nativeEvt;
        if (typeof pt.clientX !== 'number' || typeof pt.clientY !== 'number') return;
        const mapped = mapRotatedClientPointToChart(pt.clientX, pt.clientY, chart);
        if (!mapped) return;
        evt.x = mapped.x;
        evt.y = mapped.y;
        const ca = chart.chartArea;
        if (ca) {
          args.inChartArea = mapped.x >= ca.left && mapped.x <= ca.right && mapped.y >= ca.top && mapped.y <= ca.bottom;
        }
      },
      afterEvent(chart, args) {
        const evt = args.event;
        if (!evt) return;
        const ca = chart.chartArea;
        const inArea = isChartLandscapeRotated && ca && Number.isFinite(evt.x) && Number.isFinite(evt.y)
          ? (evt.x >= ca.left && evt.x <= ca.right && evt.y >= ca.top && evt.y <= ca.bottom)
          : args.inChartArea;
        if (evt.type === 'mouseout' || !inArea) {
          if (activeHoverIndex !== null) {
            activeHoverIndex = null;
            updateChartReadout(null);
            if (isChartLandscapeRotated) {
              chart.setActiveElements([]);
            }
            args.changed = true;
          }
          return;
        }
        let nextIdx = null;
        if (isChartLandscapeRotated && chart.scales && chart.scales.x && latestSimData && latestSimData.metaPoints.length > 0) {
          const rawIdx = chart.scales.x.getValueForPixel(evt.x);
          if (Number.isFinite(rawIdx)) {
            nextIdx = Math.max(0, Math.min(latestSimData.metaPoints.length - 1, Math.round(rawIdx)));
          }
        } else {
          const elems = chart.getElementsAtEventForMode(
            evt,
            'index',
            { axis: 'x', intersect: false },
            false
          );
          nextIdx = elems && elems.length > 0 ? elems[0].index : null;
        }
        if (nextIdx !== activeHoverIndex) {
          activeHoverIndex = nextIdx;
          updateChartReadout(activeHoverIndex);
          if (isChartLandscapeRotated && nextIdx !== null) {
            const activeEls = [];
            chart.data.datasets.forEach((ds, dsIdx) => {
              const meta = chart.getDatasetMeta(dsIdx);
              if (meta && !meta.hidden && meta.data && meta.data[nextIdx]) {
                activeEls.push({ datasetIndex: dsIdx, index: nextIdx });
              }
            });
            chart.setActiveElements(activeEls);
          }
          args.changed = true;
        }
      },
      afterDatasetsDraw(chart) {
        if (activeHoverIndex === null || !latestSimData) return;
        const { ctx, chartArea, scales } = chart;
        if (!chartArea || !scales || !scales.x) return;
        if (activeHoverIndex < 0 || activeHoverIndex >= latestSimData.metaPoints.length) return;
        const x = scales.x.getPixelForValue(activeHoverIndex);
        if (!Number.isFinite(x) || x < chartArea.left - 1 || x > chartArea.right + 1) return;

        ctx.save();
        ctx.beginPath();
        const alignedX = Math.round(x) + 0.5;
        ctx.moveTo(alignedX, chartArea.top);
        ctx.lineTo(alignedX, chartArea.bottom);
        ctx.lineWidth = 1.25;
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
        ctx.stroke();
        ctx.restore();
      }
    };

    const oneTimeMarkerLabelPlugin = {
      id: 'oneTimeMarkerLabelPlugin',
      afterDatasetsDraw(chart) {
        const { ctx } = chart;
        const markerMeta = chart.getDatasetMeta(5);
        if (!markerMeta || markerMeta.hidden || !latestSimData) return;

        ctx.save();
        ctx.font = '700 10px "IBM Plex Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';

        markerMeta.data.forEach((element, idx) => {
          const pointInfo = latestSimData.metaPoints[idx];
          if (!pointInfo || pointInfo.oneTimeCount === 0) return;

          const labelStr = formatShortEft(pointInfo.oneTimeNetFt);
          const isNeg = pointInfo.oneTimeNetFt < 0;
          const textWidth = ctx.measureText(labelStr).width;
          const padX = 5;
          const boxW = textWidth + padX * 2;
          const boxH = 16;
          const x = element.x;
          const y = element.y - 10;

          ctx.fillStyle = isNeg ? 'rgba(225, 29, 72, 0.92)' : 'rgba(5, 150, 105, 0.92)';
          ctx.beginPath();
          if (ctx.roundRect) {
            ctx.roundRect(x - boxW / 2, y - boxH, boxW, boxH, 4);
          } else {
            ctx.rect(x - boxW / 2, y - boxH, boxW, boxH);
          }
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          ctx.fillText(labelStr, x, y - 3);
        });

        ctx.restore();
      }
    };

    const birthdayMilestonePlugin = {
      id: 'birthdayMilestonePlugin',
      beforeDatasetsDraw(chart) {
        if (!latestSimData) return;
        const milestones = getSavingsAgeMilestones(latestSimData, clientData && clientData.birthDate);
        if (!milestones.length) return;
        const { ctx, chartArea, scales } = chart;
        if (!chartArea || !scales || !scales.x) return;

        ctx.save();
        ctx.lineWidth = 1.25;
        ctx.strokeStyle = 'rgba(99, 102, 241, 0.42)';
        ctx.setLineDash([4, 4]);

        milestones.forEach(ms => {
          const x = scales.x.getPixelForValue(ms.index);
          if (!Number.isFinite(x) || x < chartArea.left - 1 || x > chartArea.right + 1) return;
          const alignedX = Math.round(x) + 0.5;
          ctx.beginPath();
          ctx.moveTo(alignedX, chartArea.top);
          ctx.lineTo(alignedX, chartArea.bottom);
          ctx.stroke();
        });

        ctx.restore();
      },
      afterDatasetsDraw(chart) {
        if (!latestSimData) return;
        const milestones = getSavingsAgeMilestones(latestSimData, clientData && clientData.birthDate);
        if (!milestones.length) return;
        const { ctx, chartArea, scales } = chart;
        if (!chartArea || !scales || !scales.x) return;

        ctx.save();
        ctx.font = '700 10px "IBM Plex Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const boxH = 16;
        const boxY = Math.max(2, chartArea.top - boxH - 4);
        let lastRight = -Infinity;

        milestones.forEach(ms => {
          const x = scales.x.getPixelForValue(ms.index);
          if (!Number.isFinite(x) || x < chartArea.left - 1 || x > chartArea.right + 1) return;
          const alignedX = Math.round(x) + 0.5;
          const textW = ctx.measureText(ms.label).width;
          const boxW = Math.ceil(textW) + 12;
          const boxX = Math.max(chartArea.left, Math.min(chartArea.right - boxW, x - boxW / 2));

          if (boxX < lastRight + 3) return;
          lastRight = boxX + boxW;

          if (alignedX >= boxX + 3 && alignedX <= boxX + boxW - 3) {
            ctx.beginPath();
            ctx.moveTo(alignedX, boxY + boxH);
            ctx.lineTo(alignedX, chartArea.top);
            ctx.lineWidth = 1;
            ctx.strokeStyle = 'rgba(129, 140, 248, 0.75)';
            ctx.stroke();
          }

          ctx.fillStyle = 'rgba(238, 242, 255, 0.96)';
          ctx.strokeStyle = 'rgba(129, 140, 248, 0.78)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          if (ctx.roundRect) {
            ctx.roundRect(boxX, boxY, boxW, boxH, 4);
          } else {
            ctx.rect(boxX, boxY, boxW, boxH);
          }
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#4338ca';
          ctx.fillText(ms.label, boxX + boxW / 2, boxY + boxH / 2 + 0.5);
        });

        ctx.restore();
      }
    };

    function renderChart(sim) {
      const ctx = document.getElementById('savingsChart').getContext('2d');

      const gradientBalance = ctx.createLinearGradient(0, 0, 0, 320);
      gradientBalance.addColorStop(0, 'rgba(5, 150, 105, 0.22)');
      gradientBalance.addColorStop(1, 'rgba(5, 150, 105, 0.01)');

      const pointRadii = sim.metaPoints.map((pt, idx) => {
        if (idx === 0 || idx === sim.metaPoints.length - 1) return 4;
        if (pt.isCreditMonth) {
          if (sim.interestPeriodMonths === 1) return sim.totalMonths > 48 ? 0 : 2;
          if (sim.interestPeriodMonths === 3 && sim.totalMonths > 120) return 2;
          return 3.2;
        }
        return 0;
      });

      const oneTimeRadii = sim.metaPoints.map(pt => (pt.oneTimeCount > 0 ? 6.5 : 0));
      const oneTimeColors = sim.metaPoints.map(pt =>
        pt.oneTimeNetFt < 0 ? '#e11d48' : '#059669'
      );

      const datasets = [
        {
          label: 'Teljes megtakarítás',
          data: sim.balanceSeries,
          borderColor: '#059669',
          backgroundColor: gradientBalance,
          borderWidth: 2.8,
          fill: true,
          tension: 0.12,
          pointRadius: pointRadii,
          pointHoverRadius: 6,
          pointBackgroundColor: '#059669',
          pointBorderColor: '#ffffff',
          pointBorderWidth: 1.5,
          hidden: state.hiddenDatasets.has(0),
          order: 2
        },
        {
          label: 'Nettó befizetett tőke',
          data: sim.principalSeries,
          borderColor: '#475569',
          backgroundColor: 'transparent',
          borderWidth: 2,
          borderDash: [5, 4],
          fill: false,
          tension: 0.08,
          pointRadius: 0,
          pointHoverRadius: 5,
          pointBackgroundColor: '#475569',
          hidden: state.hiddenDatasets.has(1),
          order: 3
        },
        {
          label: 'Optimista cél',
          data: sim.optimisticTargetSeries,
          borderColor: '#059669',
          backgroundColor: 'transparent',
          borderWidth: 1.8,
          borderDash: [7, 5],
          fill: false,
          tension: 0,
          pointRadius: 0,
          pointHoverRadius: 4,
          pointBackgroundColor: '#059669',
          order: 4
        },
        {
          label: 'Realista cél',
          data: sim.realisticTargetSeries,
          borderColor: '#1e293b',
          backgroundColor: 'transparent',
          borderWidth: 1.8,
          borderDash: [7, 5],
          fill: false,
          tension: 0,
          pointRadius: 0,
          pointHoverRadius: 4,
          pointBackgroundColor: '#1e293b',
          order: 5
        },
        {
          label: 'Pesszimista cél',
          data: sim.pessimisticTargetSeries,
          borderColor: '#e11d48',
          backgroundColor: 'transparent',
          borderWidth: 1.8,
          borderDash: [7, 5],
          fill: false,
          tension: 0,
          pointRadius: 0,
          pointHoverRadius: 4,
          pointBackgroundColor: '#e11d48',
          order: 6
        },
        {
          label: 'Eseti be/kifizetés',
          data: sim.oneTimeMarkers,
          borderColor: '#ffffff',
          backgroundColor: oneTimeColors,
          borderWidth: 1.8,
          showLine: false,
          pointStyle: 'rectRot',
          pointRadius: oneTimeRadii,
          pointHoverRadius: 8,
          order: 1
        }
      ];

      if (savingsChart) {
        savingsChart.data.labels = sim.labels;
        savingsChart.data.datasets = datasets;
        savingsChart.update('none');
        return;
      }

      const canvasEl = document.getElementById('savingsChart');
      if (canvasEl && !canvasEl.dataset.crosshairBound) {
        canvasEl.dataset.crosshairBound = '1';
        canvasEl.addEventListener('mouseleave', () => {
          if (activeHoverIndex !== null) {
            activeHoverIndex = null;
            updateChartReadout(null);
            if (savingsChart) {
              savingsChart.setActiveElements([]);
              savingsChart.update('none');
            }
          }
        });
      }

      savingsChart = new Chart(ctx, {
        type: 'line',
        data: {
          labels: sim.labels,
          datasets: datasets
        },
        plugins: [birthdayMilestonePlugin, oneTimeMarkerLabelPlugin, verticalCrosshairPlugin],
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: {
            mode: 'index',
            axis: 'x',
            intersect: false
          },
          layout: {
            padding: {
              top: 26,
              right: 8,
              left: 2,
              bottom: 0
            }
          },
          plugins: {
            legend: {
              display: false
            },
            tooltip: {
              enabled: false
            }
          },
          scales: {
            x: {
              grid: {
                color: function (context) {
                  if (!latestSimData || !context.tick) return 'rgba(226, 232, 240, 0.45)';
                  const idx = context.index;
                  const pt = latestSimData.metaPoints[idx];
                  if (pt && pt.month === state.startMonth) {
                    return 'rgba(148, 163, 184, 0.45)';
                  }
                  return 'rgba(226, 232, 240, 0.28)';
                },
                drawTicks: true
              },
              ticks: {
                maxRotation: 50,
                minRotation: 35,
                autoSkip: false,
                font: function (context) {
                  const idx = context.index;
                  const pt = latestSimData && latestSimData.metaPoints[idx];
                  const isAnniversary = pt && pt.month === state.startMonth;
                  return {
                    family: 'IBM Plex Sans',
                    size: isAnniversary ? 11 : 10,
                    weight: isAnniversary ? '700' : '500'
                  };
                },
                color: function (context) {
                  const idx = context.index;
                  const pt = latestSimData && latestSimData.metaPoints[idx];
                  const isAnniversary = pt && pt.month === state.startMonth;
                  return isAnniversary ? '#0f172a' : '#64748b';
                },
                callback: function (value, index) {
                  if (!latestSimData) return this.getLabelForValue(value);
                  const total = latestSimData.metaPoints.length;
                  const pt = latestSimData.metaPoints[index];
                  if (!pt) return '';

                  if (state.xAxisDensity === 'all') {
                    return pt.label;
                  }
                  if (state.xAxisDensity === 'yearly') {
                    if (index === 0 || index === total - 1 || pt.month === state.startMonth) {
                      return pt.label;
                    }
                    return '';
                  }

                  let step = 1;
                  if (total > 180) step = 12;
                  else if (total > 110) step = 6;
                  else if (total > 60) step = 3;
                  else if (total > 32) step = 2;

                  if (index === 0 || index === total - 1 || pt.month === state.startMonth || index % step === 0) {
                    return pt.label;
                  }
                  return '';
                }
              }
            },
            y: {
              beginAtZero: true,
              border: {
                display: false
              },
              grid: {
                color: 'rgba(226, 232, 240, 0.7)'
              },
              ticks: {
                font: {
                  family: 'IBM Plex Sans',
                  size: 11,
                  weight: '500'
                },
                color: '#475569',
                callback: function (value) {
                  if (value === 0) return '0 Ft';
                  return formatMillionFt(value);
                }
              }
            }
          }
        }
      });
    }

    function recalculateAll() {
      latestSimData = runFinancialSimulation();
      if (activeHoverIndex !== null && (!latestSimData.metaPoints || activeHoverIndex >= latestSimData.metaPoints.length)) {
        activeHoverIndex = null;
      }
      updateKPIs(latestSimData);
      updateInflationTargets(latestSimData);
      updateChartReadout(activeHoverIndex);
      renderChart(latestSimData);
      if (window.HitelModule && typeof window.HitelModule.syncFromSavings === 'function') {
        const realSeries = latestSimData && Array.isArray(latestSimData.realisticTargetSeries) ? latestSimData.realisticTargetSeries : [];
        const finalRealTargetFt = realSeries.length > 0 ? realSeries[realSeries.length - 1] : 0;
        const finalExpectedSavingsFt = Math.max(0, Number(latestSimData && latestSimData.finalBalance) || 0);
        window.HitelModule.syncFromSavings({
          realisticGoalFt: finalRealTargetFt,
          expectedSavingsFt: finalExpectedSavingsFt,
          endYear: state.endYear,
          endMonth: state.endMonth
        });
      }
    }

    const MAX_SAVINGS_EFT_DIGITS = 5;
    const MAX_SAVINGS_EFT = 99999;

    function ftToSavingsEft(ft) {
      const numeric = Math.round((Number(ft) || 0) / 1000);
      return Math.min(MAX_SAVINGS_EFT, Math.max(0, numeric));
    }

    function sanitizeSavingsEftInput(rawValue) {
      const digitsOnly = String(rawValue ?? '').replace(/\D/g, '').slice(0, MAX_SAVINGS_EFT_DIGITS);
      if (!digitsOnly) return { display: '', numeric: 0 };
      const numeric = Math.min(MAX_SAVINGS_EFT, parseInt(digitsOnly, 10) || 0);
      return { display: formatSavingsIntWithSpaces(numeric), numeric };
    }

    function applyFormattedSavingsEft(inputEl, rawValue, digitsBefore, onNumericEftChange) {
      const sanitized = sanitizeSavingsEftInput(rawValue);
      if (inputEl.value !== sanitized.display) {
        inputEl.value = sanitized.display;
      }
      if (typeof digitsBefore === 'number') {
        const clampedDigitsBefore = Math.min(digitsBefore, sanitized.display.replace(/\D/g, '').length);
        setCaretByDigitOffset(inputEl, clampedDigitsBefore);
      }
      onNumericEftChange(sanitized.numeric);
    }

    function handleGroupedDigitsKeydown(inputEl, e, onNumericEftChange) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const start = inputEl.selectionStart ?? inputEl.value.length;
      const end = inputEl.selectionEnd ?? inputEl.value.length;
      if (e.key === 'Backspace' && start === end && start > 0 && inputEl.value[start - 1] === ' ') {
        e.preventDefault();
        const nextRaw = inputEl.value.slice(0, Math.max(0, start - 2)) + inputEl.value.slice(start);
        const digitsBefore = countDigitsBefore(inputEl.value, Math.max(0, start - 2));
        applyFormattedSavingsEft(inputEl, nextRaw, digitsBefore, onNumericEftChange);
        return;
      }
      if (e.key === 'Delete' && start === end && start < inputEl.value.length && inputEl.value[start] === ' ') {
        e.preventDefault();
        const nextRaw = inputEl.value.slice(0, start) + inputEl.value.slice(start + 2);
        const digitsBefore = countDigitsBefore(inputEl.value, start);
        applyFormattedSavingsEft(inputEl, nextRaw, digitsBefore, onNumericEftChange);
        return;
      }
      const allowedKeys = ['Backspace', 'Delete', 'Tab', 'Escape', 'Enter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
      if (allowedKeys.includes(e.key)) return;
      if (!/^\d$/.test(e.key)) {
        e.preventDefault();
        return;
      }
      const totalDigits = inputEl.value.replace(/\D/g, '').length;
      const selectedDigits = inputEl.value.slice(start, end).replace(/\D/g, '').length;
      if (totalDigits - selectedDigits >= MAX_SAVINGS_EFT_DIGITS) {
        e.preventDefault();
      }
    }

    function bindSavingsEftInput(inputEl, onNumericEftChange) {
      if (!inputEl) return;
      inputEl.addEventListener('keydown', (e) => {
        if (inputEl.readOnly) return;
        handleGroupedDigitsKeydown(inputEl, e, onNumericEftChange);
      });
      inputEl.addEventListener('beforeinput', (e) => {
        if (inputEl.readOnly) {
          e.preventDefault();
          return;
        }
        if (e.inputType && e.inputType.startsWith('insert') && typeof e.data === 'string' && !/^\d+$/.test(e.data)) {
          e.preventDefault();
        }
      });
      inputEl.addEventListener('paste', (e) => {
        e.preventDefault();
        if (inputEl.readOnly) return;
        const text = (e.clipboardData || window.clipboardData)?.getData('text') || '';
        const digits = text.replace(/\D/g, '');
        const start = inputEl.selectionStart ?? inputEl.value.length;
        const end = inputEl.selectionEnd ?? inputEl.value.length;
        const digitsBefore = countDigitsBefore(inputEl.value, start) + digits.length;
        const nextRaw = inputEl.value.slice(0, start) + digits + inputEl.value.slice(end);
        applyFormattedSavingsEft(inputEl, nextRaw, digitsBefore, onNumericEftChange);
      });
      inputEl.addEventListener('focus', () => {
        if (inputEl.readOnly) return;
        inputEl.select();
      });
      inputEl.addEventListener('input', () => {
        if (inputEl.readOnly) return;
        const start = inputEl.selectionStart ?? inputEl.value.length;
        const digitsBefore = countDigitsBefore(inputEl.value, start);
        applyFormattedSavingsEft(inputEl, inputEl.value, digitsBefore, onNumericEftChange);
      });
      const finalize = () => {
        if (inputEl.readOnly) return;
        const sanitized = sanitizeSavingsEftInput(inputEl.value);
        inputEl.value = formatSavingsIntWithSpaces(sanitized.numeric);
        onNumericEftChange(sanitized.numeric);
      };
      inputEl.addEventListener('blur', finalize);
      inputEl.addEventListener('change', finalize);
    }

    function getCashflowCoverageSnapshot(precomputedTotals) {
      const totals = precomputedTotals || (typeof calculateTotals === 'function' ? calculateTotals() : null);
      if (!totals) {
        return {
          goalEft: 0,
          totalIncome: 0,
          totalExpense: 0,
          freeBalance: 0,
          hasBudgetActivity: false
        };
      }
      const goalEft = sanitizeSavingsEftInput(totals.monthlySavingsGoalEft).numeric;
      const totalIncome = Number(totals.totalIncome) || 0;
      const totalExpense = Number(totals.nonSavingsExpense !== undefined ? totals.nonSavingsExpense : totals.totalExpense) || 0;
      const freeBalance = Number(totals.freeBalance) || 0;
      return {
        goalEft,
        totalIncome,
        totalExpense,
        freeBalance,
        hasBudgetActivity: totalIncome > 0 || totalExpense > 0
      };
    }

    function isMonthlyDepositShortfall(depositEft, cashflowSnap) {
      const snap = cashflowSnap || getCashflowCoverageSnapshot();
      if (!snap.hasBudgetActivity) return false;
      return depositEft > 0 && depositEft > snap.freeBalance;
    }

    function updateMonthlyDepositLinkUI(precomputedTotals) {
      const btn = document.getElementById('btnToggleMonthlyDepositLink');
      const iconLinked = document.getElementById('iconMonthlyDepositLinked');
      const iconUnlinked = document.getElementById('iconMonthlyDepositUnlinked');
      const wrapEl = document.getElementById('monthlyDepositInputWrap');
      const inputEl = document.getElementById('inputMonthlyDeposit');
      const unitEl = document.getElementById('monthlyDepositUnit');

      const snap = getCashflowCoverageSnapshot(precomputedTotals);
      const depositEft = ftToSavingsEft(state.monthlyDeposit);
      const isLinked = Boolean(state.monthlyDepositLinked);
      const isShortfall = isMonthlyDepositShortfall(depositEft, snap);

      if (btn) {
        btn.setAttribute('aria-pressed', isLinked ? 'true' : 'false');
        btn.title = 'Összekapcsolja a mezőt a Bevétel / Kiadás tervező adatával';
        btn.className = isLinked
          ? 'no-print inline-flex items-center justify-center w-5 h-5 rounded-md text-slate-700 bg-slate-200/80 hover:bg-slate-200 border border-slate-300/90 shrink-0 transition cursor-pointer'
          : 'no-print inline-flex items-center justify-center w-5 h-5 rounded-md text-slate-400 bg-white hover:bg-slate-100 hover:text-slate-700 border border-slate-200 hover:border-slate-300 shrink-0 transition cursor-pointer';
      }
      if (iconLinked) iconLinked.classList.toggle('hidden', !isLinked);
      if (iconUnlinked) iconUnlinked.classList.toggle('hidden', isLinked);

      if (inputEl) {
        inputEl.readOnly = isLinked;
        inputEl.setAttribute('aria-readonly', isLinked ? 'true' : 'false');
        inputEl.className = isShortfall
          ? `w-[6.5ch] bg-transparent text-right text-xs font-bold text-rose-600 focus:outline-none tabular-nums${isLinked ? ' cursor-default' : ''}`
          : `w-[6.5ch] bg-transparent text-right text-xs font-bold text-slate-900 focus:outline-none tabular-nums${isLinked ? ' cursor-default' : ''}`;
      }
      if (unitEl) {
        unitEl.className = 'text-[11px] font-semibold text-slate-400 shrink-0 select-none';
      }
      if (wrapEl) {
        wrapEl.className = isLinked
          ? 'flex items-center gap-1 bg-slate-100/90 border border-slate-200 rounded-lg px-2 py-1 shrink-0 transition-colors'
          : 'flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 py-1 shrink-0 transition-colors focus-within:border-slate-400 focus-within:ring-2 focus-within:ring-slate-200';
        if (isShortfall) {
          const availRounded = Math.round(snap.freeBalance);
          const availFormatted = `${availRounded < 0 ? '−' : ''}${formatSavingsIntWithSpaces(Math.abs(availRounded))} eFt`;
          wrapEl.title = `Nincs fedezet: a havi befizetés (${formatSavingsIntWithSpaces(depositEft)} eFt) meghaladja a Bevétel és kiadás tervező által biztosított fedezetet (${availFormatted}).`;
        } else {
          wrapEl.title = isLinked
            ? 'A Bevétel és kiadás tervező „Rendszeres befektetés” mezőjéhez kapcsolva'
            : '';
        }
      }
    }

    function formatInflationSummaryValue(val) {
      const n = Number(val) || 0;
      return (Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ',')) + '%';
    }

    function updateInflationSummary() {
      const optEl = document.getElementById('valInflationSummaryOpt');
      const realEl = document.getElementById('valInflationSummaryReal');
      const pessEl = document.getElementById('valInflationSummaryPess');
      if (optEl) optEl.textContent = formatInflationSummaryValue(state.inflationRates.optimistic);
      if (realEl) realEl.textContent = formatInflationSummaryValue(state.inflationRates.realistic);
      if (pessEl) pessEl.textContent = formatInflationSummaryValue(state.inflationRates.pessimistic);
    }

    function setInflationExpanded(expanded) {
      const btn = document.getElementById('btnToggleInflation');
      const body = document.getElementById('inflationPanelBody');
      const summary = document.getElementById('inflationCollapsedSummary');
      const icon = document.getElementById('iconToggleInflation');
      const isExpanded = Boolean(expanded);
      if (btn) btn.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
      if (body) body.classList.toggle('hidden', !isExpanded);
      if (summary) summary.classList.toggle('hidden', isExpanded);
      if (icon) icon.classList.toggle('rotate-180', isExpanded);
    }

    function updateYieldSummary() {
      const rateEl = document.getElementById('valYieldSummaryRate');
      const periodEl = document.getElementById('valYieldSummaryPeriod');
      const rateVal = Number(state.annualRate) || 0;
      const periodMonths = getValidInterestPeriod(state.interestPeriodMonths);
      if (rateEl) rateEl.textContent = rateVal.toFixed(1).replace('.', ',') + '%';
      if (periodEl) periodEl.textContent = `${periodMonths} hó`;
    }

    function setYieldExpanded(expanded) {
      const btn = document.getElementById('btnToggleYield');
      const body = document.getElementById('yieldPanelBody');
      const summary = document.getElementById('yieldCollapsedSummary');
      const icon = document.getElementById('iconToggleYield');
      const isExpanded = Boolean(expanded);
      if (btn) btn.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
      if (body) body.classList.toggle('hidden', !isExpanded);
      if (summary) summary.classList.toggle('hidden', isExpanded);
      if (icon) icon.classList.toggle('rotate-180', isExpanded);
    }

    function setParamsPanelCollapsed(collapsed) {
      const card = document.getElementById('savingsParamsCard');
      const expandedBody = document.getElementById('savingsParamsExpanded');
      const btnCollapse = document.getElementById('btnCollapseParamsPanel');
      const btnExpand = document.getElementById('btnExpandParamsPanel');
      const isCollapsed = Boolean(collapsed);

      if (expandedBody) expandedBody.classList.toggle('hidden', isCollapsed);
      if (btnExpand) {
        btnExpand.classList.toggle('hidden', !isCollapsed);
        btnExpand.classList.toggle('flex', isCollapsed);
        btnExpand.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
      }
      if (btnCollapse) btnCollapse.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');

      if (card) {
        card.classList.toggle('lg:w-[33.333%]', !isCollapsed);
        card.classList.toggle('lg:w-11', isCollapsed);
        card.classList.toggle('p-3.5', !isCollapsed);
        card.classList.toggle('sm:p-4', !isCollapsed);
        card.classList.toggle('p-2', isCollapsed);
        card.classList.toggle('hover:bg-slate-50', isCollapsed);
        card.classList.toggle('hover:border-slate-300', isCollapsed);
      }

      requestAnimationFrame(() => {
        if (savingsChart) {
          savingsChart.resize();
          savingsChart.update('none');
        }
      });
    }

    let isChartFullscreen = false;
    let isChartLandscapeRotated = false;

    function shouldUseLandscapeChartFullscreen() {
      return window.innerWidth < 768 && window.innerHeight > window.innerWidth;
    }

    function applyChartFullscreenLayout() {
      const card = document.getElementById('savingsChartCard');
      const useLandscape = isChartFullscreen && shouldUseLandscapeChartFullscreen();
      isChartLandscapeRotated = useLandscape;

      if (card) {
        card.classList.toggle('chart-fs-landscape', useLandscape);
        card.classList.toggle('fixed', isChartFullscreen && !useLandscape);
        card.classList.toggle('inset-0', isChartFullscreen && !useLandscape);
        card.classList.toggle('z-[60]', isChartFullscreen && !useLandscape);
        card.classList.toggle('w-screen', isChartFullscreen && !useLandscape);
        card.classList.toggle('h-dvh', isChartFullscreen && !useLandscape);
        card.classList.toggle('overflow-y-auto', isChartFullscreen && !useLandscape);
        card.classList.toggle('rounded-none', isChartFullscreen);
        card.classList.toggle('border-0', isChartFullscreen);
        card.classList.toggle('sm:p-5', isChartFullscreen && !useLandscape);
        card.classList.toggle('rounded-2xl', !isChartFullscreen);
        card.classList.toggle('border', !isChartFullscreen);
        card.classList.toggle('border-slate-200/90', !isChartFullscreen);
        card.classList.toggle('shadow-2xs', !isChartFullscreen);
        card.classList.toggle('min-h-[380px]', !isChartFullscreen);
        card.classList.toggle('lg:min-h-[600px]', !isChartFullscreen);
        if (useLandscape) {
          const vpW = Math.max(240, Math.round(document.documentElement.clientWidth || window.innerWidth));
          const vpH = Math.max(320, Math.round(document.documentElement.clientHeight || window.innerHeight));
          card.style.width = `${vpH}px`;
          card.style.height = `${vpW}px`;
        } else {
          card.style.width = '';
          card.style.height = '';
        }
      }

      if (savingsChart) {
        savingsChart.options.responsive = !useLandscape;
        if (savingsChart.options.layout && savingsChart.options.layout.padding) {
          savingsChart.options.layout.padding.top = useLandscape ? 18 : 26;
        }
      }

      const triggerChartResize = () => {
        if (!savingsChart) return;
        const container = document.getElementById('chartContainer');
        if (isChartLandscapeRotated && container) {
          const w = Math.floor(container.clientWidth);
          const h = Math.floor(container.clientHeight);
          if (w > 20 && h > 20) {
            savingsChart.resize(w, h);
            savingsChart.canvas.style.width = `${w}px`;
            savingsChart.canvas.style.height = `${h}px`;
            savingsChart.update('none');
          }
        } else {
          savingsChart.canvas.style.width = '';
          savingsChart.canvas.style.height = '';
          savingsChart.resize();
          savingsChart.update('none');
        }
      };
      requestAnimationFrame(triggerChartResize);
      setTimeout(triggerChartResize, 60);
      setTimeout(triggerChartResize, 180);
    }

    function setChartFullscreen(expanded) {
      const btn = document.getElementById('btnToggleChartFullscreen');
      const iconExpand = document.getElementById('iconChartExpand');
      const iconCollapse = document.getElementById('iconChartCollapse');
      const next = Boolean(expanded);
      isChartFullscreen = next;

      if (!next && activeHoverIndex !== null) {
        activeHoverIndex = null;
        updateChartReadout(null);
        if (savingsChart) savingsChart.setActiveElements([]);
      }

      applyChartFullscreenLayout();
      document.body.classList.toggle('overflow-hidden', next);

      if (btn) {
        const label = next ? 'Kilépés a teljes képernyős grafikonból' : 'Grafikon kinagyítása teljes képernyőre';
        btn.title = label;
        btn.setAttribute('aria-label', label);
        btn.setAttribute('aria-pressed', next ? 'true' : 'false');
      }
      if (iconExpand) iconExpand.classList.toggle('hidden', next);
      if (iconCollapse) iconCollapse.classList.toggle('hidden', !next);
    }

    function syncInputsFromState() {
      const goalName = document.getElementById('inputSavingsGoalName');
      if (goalName) goalName.value = state.savingsGoalName;
      const iInit = document.getElementById('inputInitialCapital');
      if (iInit) iInit.value = formatSavingsIntWithSpaces(ftToSavingsEft(state.initialCapital));
      const iMonth = document.getElementById('inputMonthlyDeposit');
      if (iMonth) iMonth.value = formatSavingsIntWithSpaces(ftToSavingsEft(state.monthlyDeposit));
      const sRate = document.getElementById('sliderSavingsRate');
      if (sRate) sRate.value = state.annualRate;
      const selInterestPeriod = document.getElementById('selectInterestPeriod');
      if (selInterestPeriod) selInterestPeriod.value = String(getValidInterestPeriod(state.interestPeriodMonths));
      const iBase = document.getElementById('inputBasePropertyPrice');
      if (iBase) iBase.value = state.basePropertyPriceM;
      const inflationInputs = {
        optimistic: 'inputInflationOptimistic',
        realistic: 'inputInflationRealistic',
        pessimistic: 'inputInflationPessimistic'
      };
      Object.entries(inflationInputs).forEach(([key, id]) => {
        const input = document.getElementById(id);
        if (input) input.value = state.inflationRates[key];
      });
      updateInflationSummary();
      updateYieldSummary();
      updateMonthlyDepositLinkUI();
    }

    return {
      init: function() {
        try {
          const initialInput = document.getElementById('inputInitialCapital');
          const monthlyInput = document.getElementById('inputMonthlyDeposit');
          const rateSlider = document.getElementById('sliderSavingsRate');
          const goalNameInput = document.getElementById('inputSavingsGoalName');
          const basePriceInput = document.getElementById('inputBasePropertyPrice');
          [
            ['selectStartYear', false],
            ['selectStartMonth', false],
            ['selectEndYear', true],
            ['selectEndMonth', true]
          ].forEach(([id, changedEnd]) => {
            const selector = document.getElementById(id);
            if (selector) {
              selector.addEventListener('change', () => handlePeriodChange(changedEnd));
            }
          });
          const interestPeriodSel = document.getElementById('selectInterestPeriod');
          if (interestPeriodSel) {
            interestPeriodSel.addEventListener('change', handleInterestPeriodChange);
          }
          const firstCreditYearSel = document.getElementById('selectFirstCreditYear');
          if (firstCreditYearSel) {
            firstCreditYearSel.addEventListener('change', () => handleFirstCreditChange(true));
          }
          const firstCreditMonthSel = document.getElementById('selectFirstCreditMonth');
          if (firstCreditMonthSel) {
            firstCreditMonthSel.addEventListener('change', () => handleFirstCreditChange(false));
          }
          if (goalNameInput) {
            goalNameInput.addEventListener('input', event => {
              state.savingsGoalName = event.target.value;
              if (latestSimData) updateKPIs(latestSimData);
              saveState();
            });
            goalNameInput.addEventListener('keydown', event => {
              if (event.key === 'Enter' || event.key === 'Escape') {
                event.preventDefault();
                goalNameInput.blur();
              }
            });
          }
          if (basePriceInput) {
            basePriceInput.addEventListener('focus', () => {
              basePriceInput.select();
            });
            basePriceInput.addEventListener('input', event => {
              const raw = String(event.target.value).replace(',', '.');
              if (raw === '') {
                state.basePropertyPriceM = 0;
                recalculateAll();
                saveState();
                return;
              }
              const value = Number(raw);
              if (Number.isFinite(value) && value >= 0) {
                state.basePropertyPriceM = Math.min(500, Math.round(value * 10) / 10);
                recalculateAll();
                saveState();
              }
            });
            basePriceInput.addEventListener('change', event => {
              const raw = String(event.target.value).replace(',', '.');
              const value = Number(raw);
              if (Number.isFinite(value) && value >= 0) {
                state.basePropertyPriceM = Math.min(500, Math.round(value * 10) / 10);
              } else {
                state.basePropertyPriceM = 0;
              }
              event.target.value = state.basePropertyPriceM;
              recalculateAll();
              saveState();
            });
            basePriceInput.addEventListener('keydown', event => {
              if (event.key === 'Enter' || event.key === 'Escape') {
                event.preventDefault();
                basePriceInput.blur();
              }
            });
          }
          const btnToggleInflation = document.getElementById('btnToggleInflation');
          if (btnToggleInflation) {
            btnToggleInflation.addEventListener('click', () => {
              const isExpanded = btnToggleInflation.getAttribute('aria-expanded') === 'true';
              setInflationExpanded(!isExpanded);
            });
          }
          setInflationExpanded(false);

          const btnToggleYield = document.getElementById('btnToggleYield');
          if (btnToggleYield) {
            btnToggleYield.addEventListener('click', () => {
              const isExpanded = btnToggleYield.getAttribute('aria-expanded') === 'true';
              setYieldExpanded(!isExpanded);
            });
          }
          setYieldExpanded(false);

          const btnCollapseParamsPanel = document.getElementById('btnCollapseParamsPanel');
          if (btnCollapseParamsPanel) {
            btnCollapseParamsPanel.addEventListener('click', () => {
              setParamsPanelCollapsed(true);
            });
          }
          const btnExpandParamsPanel = document.getElementById('btnExpandParamsPanel');
          if (btnExpandParamsPanel) {
            btnExpandParamsPanel.addEventListener('click', () => {
              setParamsPanelCollapsed(false);
            });
          }
          setParamsPanelCollapsed(false);

          const btnToggleChartFullscreen = document.getElementById('btnToggleChartFullscreen');
          if (btnToggleChartFullscreen) {
            btnToggleChartFullscreen.addEventListener('click', () => {
              setChartFullscreen(!isChartFullscreen);
            });
          }
          document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && isChartFullscreen) {
              setChartFullscreen(false);
            }
          });
          window.addEventListener('beforeprint', () => {
            if (isChartFullscreen) setChartFullscreen(false);
          });
          const handleChartFullscreenViewportChange = () => {
            if (isChartFullscreen) applyChartFullscreenLayout();
          };
          window.addEventListener('resize', handleChartFullscreenViewportChange);
          window.addEventListener('orientationchange', handleChartFullscreenViewportChange);

          const inflationInputs = {
            optimistic: 'inputInflationOptimistic',
            realistic: 'inputInflationRealistic',
            pessimistic: 'inputInflationPessimistic'
          };
          Object.entries(inflationInputs).forEach(([key, id]) => {
            const input = document.getElementById(id);
            if (!input) return;
            input.addEventListener('input', event => {
              const raw = event.target.value.replace(',', '.');
              if (raw === '') return;
              const value = Number(raw);
              if (Number.isFinite(value)) {
                const clamped = Math.min(30, Math.max(0, value));
                state.inflationRates[key] = clamped;
                if (value < 0 || value > 30) {
                  event.target.value = clamped;
                }
                updateInflationSummary();
                recalculateAll();
                saveState();
              }
            });
            input.addEventListener('change', event => {
              const value = Number(event.target.value.replace(',', '.'));
              const clamped = Number.isFinite(value) ? Math.min(30, Math.max(0, value)) : 0;
              state.inflationRates[key] = clamped;
              event.target.value = clamped;
              updateInflationSummary();
              recalculateAll();
              saveState();
            });
          });
          bindSavingsEftInput(initialInput, (eftVal) => {
            state.initialCapital = eftVal * 1000;
            recalculateAll();
            saveState();
          });
          bindSavingsEftInput(monthlyInput, (eftVal) => {
            if (state.monthlyDepositLinked) return;
            state.monthlyDeposit = eftVal * 1000;
            updateMonthlyDepositLinkUI();
            recalculateAll();
            saveState();
          });
          const btnToggleMonthlyLink = document.getElementById('btnToggleMonthlyDepositLink');
          if (btnToggleMonthlyLink) {
            btnToggleMonthlyLink.addEventListener('click', () => {
              state.monthlyDepositLinked = !state.monthlyDepositLinked;
              if (state.monthlyDepositLinked) {
                const snap = getCashflowCoverageSnapshot();
                state.monthlyDeposit = snap.goalEft * 1000;
                syncInputsFromState();
                recalculateAll();
                saveState();
              } else {
                updateMonthlyDepositLinkUI();
                saveState();
                if (monthlyInput) {
                  monthlyInput.focus();
                  monthlyInput.select();
                }
              }
            });
          }
          if (rateSlider) {
            rateSlider.addEventListener('input', event => {
              state.annualRate = Math.min(40, Math.max(0, Number(event.target.value) || 0));
              recalculateAll();
              saveState();
            });
          }

          const btnAddDeposit = document.getElementById('btnAddDeposit');
          const btnAddWithdrawal = document.getElementById('btnAddWithdrawal');
          const oneTimeListEl = document.getElementById('oneTimeList');

          if (btnAddDeposit) {
            btnAddDeposit.addEventListener('click', () => addOneTimeItem('deposit'));
          }
          if (btnAddWithdrawal) {
            btnAddWithdrawal.addEventListener('click', () => addOneTimeItem('withdrawal'));
          }
          if (oneTimeListEl) {
            oneTimeListEl.addEventListener('click', event => {
              const actionBtn = event.target.closest('button[data-action="remove"]');
              if (!actionBtn) return;
              const id = parseInt(actionBtn.dataset.id, 10);
              if (isNaN(id)) return;
              removeOneTimeItem(id);
            });
            oneTimeListEl.addEventListener('focusin', event => {
              const target = event.target.closest('input[data-action="amountEft"]');
              if (target) target.select();
            });
            oneTimeListEl.addEventListener('keydown', event => {
              const target = event.target.closest('input[data-action="amountEft"]');
              if (!target) return;
              const id = parseInt(target.dataset.id, 10);
              if (isNaN(id)) return;
              handleGroupedDigitsKeydown(target, event, (num) => updateOneTimeItem(id, 'amountEft', num));
            });
            oneTimeListEl.addEventListener('beforeinput', event => {
              const target = event.target.closest('input[data-action="amountEft"]');
              if (!target) return;
              if (event.inputType && event.inputType.startsWith('insert') && typeof event.data === 'string' && !/^\d+$/.test(event.data)) {
                event.preventDefault();
              }
            });
            oneTimeListEl.addEventListener('paste', event => {
              const target = event.target.closest('input[data-action="amountEft"]');
              if (!target) return;
              const id = parseInt(target.dataset.id, 10);
              if (isNaN(id)) return;
              event.preventDefault();
              const text = (event.clipboardData || window.clipboardData)?.getData('text') || '';
              const digits = text.replace(/\D/g, '');
              const start = target.selectionStart ?? target.value.length;
              const end = target.selectionEnd ?? target.value.length;
              const digitsBefore = countDigitsBefore(target.value, start) + digits.length;
              const nextRaw = target.value.slice(0, start) + digits + target.value.slice(end);
              applyFormattedSavingsEft(target, nextRaw, digitsBefore, (num) => updateOneTimeItem(id, 'amountEft', num));
            });
            oneTimeListEl.addEventListener('change', event => {
              const target = event.target.closest('[data-action]');
              if (!target) return;
              const id = parseInt(target.dataset.id, 10);
              if (isNaN(id)) return;
              const action = target.dataset.action;
              if (action === 'toggle-enabled') {
                toggleOneTimeItemEnabled(id);
              } else if (action === 'year' || action === 'month') {
                updateOneTimeItem(id, action, target.value);
              } else if (action === 'amountEft') {
                const sanitized = sanitizeOneTimeAmount(target.value);
                target.value = formatSavingsIntWithSpaces(sanitized.numeric);
                updateOneTimeItem(id, 'amountEft', sanitized.numeric);
              }
            });
            oneTimeListEl.addEventListener('focusout', event => {
              const target = event.target.closest('input[data-action="amountEft"]');
              if (!target) return;
              const id = parseInt(target.dataset.id, 10);
              if (isNaN(id)) return;
              const sanitized = sanitizeOneTimeAmount(target.value);
              target.value = formatSavingsIntWithSpaces(sanitized.numeric);
              updateOneTimeItem(id, 'amountEft', sanitized.numeric);
            });
            oneTimeListEl.addEventListener('input', event => {
              const target = event.target.closest('input[data-action="amountEft"]');
              if (!target) return;
              const id = parseInt(target.dataset.id, 10);
              if (isNaN(id)) return;
              const start = target.selectionStart ?? target.value.length;
              const digitsBefore = countDigitsBefore(target.value, start);
              applyFormattedSavingsEft(target, target.value, digitsBefore, (num) => updateOneTimeItem(id, 'amountEft', num));
            });
          }

          const axisButtons = document.querySelectorAll('#panel-megtakaritas .axis-mode-btn');
          axisButtons.forEach(btn => {
            btn.addEventListener('click', () => {
              const mode = btn.dataset.axisMode;
              if (!mode) return;
              state.xAxisDensity = mode;
              axisButtons.forEach(b => {
                const isActive = b.dataset.axisMode === mode;
                b.className = isActive
                  ? 'axis-mode-btn px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white text-slate-900 shadow-2xs transition cursor-pointer'
                  : 'axis-mode-btn px-2.5 py-1 rounded-lg text-[11px] font-semibold text-slate-600 hover:text-slate-900 transition cursor-pointer';
              });
              recalculateAll();
              saveState();
            });
          });

          const legendButtons = document.querySelectorAll('#panel-megtakaritas .legend-toggle');
          legendButtons.forEach(btn => {
            btn.addEventListener('click', () => {
              const dsIdx = parseInt(btn.dataset.datasetIndex, 10);
              if (isNaN(dsIdx)) return;
              if (state.hiddenDatasets.has(dsIdx)) {
                state.hiddenDatasets.delete(dsIdx);
                btn.classList.remove('opacity-45', 'line-through');
              } else {
                state.hiddenDatasets.add(dsIdx);
                btn.classList.add('opacity-45', 'line-through');
              }
              recalculateAll();
            });
          });

          isInitialized = true;
          if (state.monthlyDepositLinked) {
            state.monthlyDeposit = getCashflowCoverageSnapshot().goalEft * 1000;
          }
          clampPeriodToBirthYear();
          populatePeriodSelectors();
          syncPeriodSelectors();
          populateFirstCreditSelectors();
          syncInputsFromState();
          renderOneTimeList();
          recalculateAll();
        } catch(e) {
          console.error("MegtakaritasModule init error:", e);
        }
      },
      resizeChart: function() {
        if (isChartFullscreen) {
          applyChartFullscreenLayout();
          return;
        }
        if (savingsChart) {
          savingsChart.resize();
          savingsChart.update('none');
        } else {
          recalculateAll();
        }
      },
      refreshChart: function() {
        if (savingsChart && latestSimData) {
          savingsChart.update('none');
        } else {
          recalculateAll();
        }
      },
      syncPeriodBoundsFromClient: function() {
        const changed = clampPeriodToBirthYear();
        populatePeriodSelectors();
        syncPeriodSelectors();
        if (changed) {
          populateFirstCreditSelectors();
          renderOneTimeList();
          recalculateAll();
          saveState();
        } else if (savingsChart && latestSimData) {
          savingsChart.update('none');
        } else {
          recalculateAll();
        }
      },
      syncFromCashflow: function(precomputedTotals) {
        if (!isInitialized) return;
        const snap = getCashflowCoverageSnapshot(precomputedTotals);
        let depositChanged = false;
        if (state.monthlyDepositLinked) {
          const targetFt = snap.goalEft * 1000;
          if (state.monthlyDeposit !== targetFt) {
            state.monthlyDeposit = targetFt;
            depositChanged = true;
          }
        }
        const iMonth = document.getElementById('inputMonthlyDeposit');
        if (depositChanged && iMonth) {
          iMonth.value = formatSavingsIntWithSpaces(ftToSavingsEft(state.monthlyDeposit));
        }
        updateMonthlyDepositLinkUI(precomputedTotals);
        if (depositChanged) {
          recalculateAll();
        }
      },
      getExpectedSavingsFt: function() {
        const sim = latestSimData || runFinancialSimulation();
        return Math.max(0, Number(sim && sim.finalBalance) || 0);
      },
      getRealisticInflatedGoalFt: function() {
        const sim = latestSimData || runFinancialSimulation();
        const series = sim && Array.isArray(sim.realisticTargetSeries) ? sim.realisticTargetSeries : [];
        const lastVal = series.length > 0 ? series[series.length - 1] : 0;
        return Math.max(0, Number(lastVal) || 0);
      },
      getEndYearMonth: function() {
        return {
          year: Number(state.endYear) || new Date().getFullYear(),
          month: Number(state.endMonth) || (new Date().getMonth() + 1)
        };
      },
      getState: function() {
        return {
          clientName: state.clientName,
          savingsGoalName: state.savingsGoalName,
          initialCapital: state.initialCapital,
          monthlyDeposit: state.monthlyDeposit,
          monthlyDepositLinked: Boolean(state.monthlyDepositLinked),
          annualRate: state.annualRate,
          interestPeriodMonths: getValidInterestPeriod(state.interestPeriodMonths),
          startYear: state.startYear,
          startMonth: state.startMonth,
          endYear: state.endYear,
          endMonth: state.endMonth,
          firstCreditYear: state.firstCreditYear,
          firstCreditMonth: state.firstCreditMonth,
          basePropertyPriceM: state.basePropertyPriceM,
          inflationRates: { ...state.inflationRates },
          oneTimeItems: JSON.parse(JSON.stringify(state.oneTimeItems)),
          xAxisDensity: state.xAxisDensity
        };
      },
      getReportData: function() {
        const sim = runFinancialSimulation();
        const startLabel = `${state.startYear}.${pad2(state.startMonth)}`;
        const endLabel = `${state.endYear}.${pad2(state.endMonth)}`;
        const firstCreditLabel = `${state.firstCreditYear}.${pad2(state.firstCreditMonth)}`;
        return {
          state: {
            savingsGoalName: state.savingsGoalName,
            initialCapital: state.initialCapital,
            monthlyDeposit: state.monthlyDeposit,
            annualRate: state.annualRate,
            interestPeriodMonths: getValidInterestPeriod(state.interestPeriodMonths),
            startYear: state.startYear,
            startMonth: state.startMonth,
            endYear: state.endYear,
            endMonth: state.endMonth,
            firstCreditYear: state.firstCreditYear,
            firstCreditMonth: state.firstCreditMonth,
            basePropertyPriceM: state.basePropertyPriceM,
            inflationRates: { ...state.inflationRates },
            oneTimeItems: JSON.parse(JSON.stringify(state.oneTimeItems))
          },
          sim,
          startLabel,
          endLabel,
          firstCreditLabel,
          subtitleText: (document.getElementById('chartSubtitle')?.textContent || '').trim(),
          footerLabel: (document.getElementById('annualCreditFooterLabel')?.textContent || '').trim()
        };
      },
      loadState: function(saved) {
        if (!saved) return;
        if (typeof saved.clientName === 'string') state.clientName = saved.clientName;
        if (typeof saved.savingsGoalName === 'string') state.savingsGoalName = saved.savingsGoalName;
        if (typeof saved.initialCapital === 'number') state.initialCapital = saved.initialCapital;
        if (typeof saved.monthlyDeposit === 'number') state.monthlyDeposit = saved.monthlyDeposit;
        const cashflowSnap = getCashflowCoverageSnapshot();
        if (typeof saved.monthlyDepositLinked === 'boolean') {
          state.monthlyDepositLinked = saved.monthlyDepositLinked;
        } else {
          // Régi mentés (v93 vagy régebbi): csak akkor marad kapcsolt, ha a két érték egyezik
          state.monthlyDepositLinked = ftToSavingsEft(state.monthlyDeposit) === cashflowSnap.goalEft;
        }
        if (state.monthlyDepositLinked) {
          state.monthlyDeposit = cashflowSnap.goalEft * 1000;
        }
        if (typeof saved.annualRate === 'number') state.annualRate = saved.annualRate;
        if (typeof saved.startYear === 'number') state.startYear = saved.startYear;
        if (typeof saved.startMonth === 'number') state.startMonth = saved.startMonth;
        if (typeof saved.endYear === 'number') state.endYear = saved.endYear;
        if (typeof saved.endMonth === 'number') state.endMonth = saved.endMonth;
        state.interestPeriodMonths = getValidInterestPeriod(saved.interestPeriodMonths);
        if (typeof saved.firstCreditYear === 'number' && typeof saved.firstCreditMonth === 'number') {
          state.firstCreditYear = saved.firstCreditYear;
          state.firstCreditMonth = saved.firstCreditMonth;
        } else {
          const fallbackFirst = fromAbsoluteMonth(toAbsoluteMonth(state.startYear, state.startMonth) + state.interestPeriodMonths);
          state.firstCreditYear = fallbackFirst.year;
          state.firstCreditMonth = fallbackFirst.month;
        }
        if (typeof saved.basePropertyPriceM === 'number' && saved.basePropertyPriceM >= 0) state.basePropertyPriceM = saved.basePropertyPriceM;
        if (saved.inflationRates && typeof saved.inflationRates === 'object') {
          if (typeof saved.inflationRates.optimistic === 'number') state.inflationRates.optimistic = saved.inflationRates.optimistic;
          if (typeof saved.inflationRates.realistic === 'number') state.inflationRates.realistic = saved.inflationRates.realistic;
          if (typeof saved.inflationRates.pessimistic === 'number') state.inflationRates.pessimistic = saved.inflationRates.pessimistic;
        }
        if (Array.isArray(saved.oneTimeItems)) {
          state.oneTimeItems = saved.oneTimeItems.map((item, idx) => ({
            id: idx + 1,
            year: item.year,
            month: item.month,
            type: item.type === 'withdrawal' ? 'withdrawal' : 'deposit',
            amountEft: sanitizeOneTimeAmount(item.amountEft).numeric,
            enabled: item.enabled !== false
          }));
          state.nextOneTimeId = state.oneTimeItems.length + 1;
        }
        clampPeriodToBirthYear();
        populatePeriodSelectors();
        syncPeriodSelectors();
        populateFirstCreditSelectors();
        syncInputsFromState();
        renderOneTimeList();
        recalculateAll();
      },
      resetState: function() {
        const clean = createCleanSavingsState();
        state.clientName = clean.clientName;
        state.savingsGoalName = clean.savingsGoalName;
        state.initialCapital = clean.initialCapital;
        state.monthlyDepositLinked = clean.monthlyDepositLinked;
        state.monthlyDeposit = state.monthlyDepositLinked
          ? getCashflowCoverageSnapshot().goalEft * 1000
          : clean.monthlyDeposit;
        state.annualRate = clean.annualRate;
        state.interestPeriodMonths = clean.interestPeriodMonths;
        state.startYear = clean.startYear;
        state.startMonth = clean.startMonth;
        state.endYear = clean.endYear;
        state.endMonth = clean.endMonth;
        state.firstCreditYear = clean.firstCreditYear;
        state.firstCreditMonth = clean.firstCreditMonth;
        state.basePropertyPriceM = clean.basePropertyPriceM;
        state.inflationRates = { ...clean.inflationRates };
        state.oneTimeItems = [];
        state.nextOneTimeId = 1;
        populatePeriodSelectors();
        syncPeriodSelectors();
        populateFirstCreditSelectors();
        syncInputsFromState();
        renderOneTimeList();
        recalculateAll();
      }
    };
  })();

