  // ═══════════════════════════════════════════════════════════════════════
  // LAKÁSHITEL KALKULÁTOR MODUL
  // ═══════════════════════════════════════════════════════════════════════
  const HitelModule = (function () {
      // --- Üres kiindulási állapot ---
      function createBlankState() {
        const now = new Date();
        const nextAbs = (now.getFullYear() * 12 + now.getMonth()) + 1;
        return {
          clientName: '',
          purchaseYear: Math.floor(nextAbs / 12),
          purchaseMonth: (nextAbs % 12) + 1,
          purchaseDateLinked: true,
          propertyPrice: 0,
          propertyPriceLinked: true,
          equityAmount: 0,
          equityLinked: true,
          equityMode: 'pure',
          interestRate: 6,
          termYears: 25,
          ratePeriod: 'fixed_10',
          maxBankAge: 70,
          buyerAge: 0,
          buyerAgeLinked: true,
          appraisalDiscountPct: 10,
          officialIncome: 0,
          officialIncomeLinked: true,
          cashIncome: 0,
          cashIncomeLinked: true,
          livingExpenses: 0,
          livingExpensesLinked: true,
          bankJtmBufferPct: 45,
          monthlyExtraActive: false,
          monthlyExtraAmount: 0,
          oneOffCosts: [
            {
              id: 'duty',
              name: 'Vagyonszerzési illeték',
              builtIn: true,
              active: true,
              mode: 'percent',
              value: 4,
              note: '',
              payIn12Installments: false
            },
            {
              id: 'lawyer',
              name: 'Ügyvédi munkadíj',
              builtIn: true,
              active: true,
              mode: 'fixed',
              value: 200000,
              note: ''
            },
            {
              id: 'appraisal',
              name: 'Értékbecslés',
              builtIn: true,
              active: true,
              mode: 'fixed',
              value: 0,
              note: ''
            },
            {
              id: 'disbursement',
              name: 'Hitel folyósítási díj',
              builtIn: true,
              active: true,
              mode: 'fixed',
              value: 0,
              note: ''
            },
            {
              id: 'notary',
              name: 'Közjegyzői okirat díja',
              builtIn: true,
              active: true,
              mode: 'fixed',
              value: 110000,
              note: ''
            }
          ]
        };
      }

      const MAX_ONE_OFF_EFT_DIGITS = 5;
      const MAX_ONE_OFF_EFT = 99999;
      const MAX_INCOME_EFT_DIGITS = 4;
      const MAX_INCOME_EFT = 9999;
      const FACTORY_ONE_OFF_DEFS = [
        {
          id: 'duty',
          name: 'Vagyonszerzési illeték',
          mode: 'percent',
          value: 4,
          note: '',
          payIn12Installments: false
        },
        {
          id: 'lawyer',
          name: 'Ügyvédi munkadíj',
          mode: 'fixed',
          value: 200000,
          note: ''
        },
        {
          id: 'appraisal',
          name: 'Értékbecslés',
          mode: 'fixed',
          value: 0,
          note: ''
        },
        {
          id: 'disbursement',
          name: 'Hitel folyósítási díj',
          mode: 'fixed',
          value: 0,
          note: ''
        },
        {
          id: 'notary',
          name: 'Közjegyzői okirat díja',
          mode: 'fixed',
          value: 110000,
          note: ''
        }
      ];
      const FACTORY_ONE_OFF_IDS = new Set(FACTORY_ONE_OFF_DEFS.map(d => d.id));

      function isFactoryOneOff(item) {
        return Boolean(item && FACTORY_ONE_OFF_IDS.has(item.id));
      }

      function ftToEftClamped(ftVal, maxVal = MAX_ONE_OFF_EFT) {
        return Math.min(maxVal, Math.max(0, Math.round((Number(ftVal) || 0) / 1000)));
      }

      function parseEftInput(str, maxDigits = MAX_ONE_OFF_EFT_DIGITS) {
        const maxVal = Math.pow(10, maxDigits) - 1;
        const digits = String(str || '').replace(/[^\d]/g, '').slice(0, maxDigits);
        const num = digits ? Math.min(maxVal, parseInt(digits, 10)) : 0;
        return { digits, num };
      }

      function normalizeOneOffCosts(items) {
        const src = Array.isArray(items) ? items : [];
        const byId = new Map();
        const customItems = [];
        let legacyBankUpfront = null;

        src.forEach(raw => {
          if (!raw || typeof raw !== 'object') return;
          if (raw.id === 'bank_upfront') {
            legacyBankUpfront = raw;
            return;
          }
          if (FACTORY_ONE_OFF_IDS.has(raw.id)) {
            byId.set(raw.id, raw);
          } else {
            const mode = raw.mode === 'percent' ? 'percent' : 'fixed';
            const val = mode === 'percent'
              ? (Number(raw.value) || 0)
              : ftToEftClamped(raw.value) * 1000;
            customItems.push({
              id: raw.id || ('custom_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
              name: String(raw.name || 'Egyéb eseti költség'),
              builtIn: false,
              active: raw.active !== false,
              mode,
              value: val,
              note: ''
            });
          }
        });

        // Korábbi összevont "Banki induló díjak" tétel szétbontása Értékbecslés + Folyósítás tételekre
        if (legacyBankUpfront && !byId.has('appraisal') && !byId.has('disbursement')) {
          const totalFt = legacyBankUpfront.mode === 'fixed'
            ? Math.max(0, Math.round(Number(legacyBankUpfront.value) || 0))
            : 0;
          const appraisalFt = totalFt >= 150000 ? 50000 : Math.min(50000, totalFt);
          const disbursementFt = Math.max(0, totalFt - appraisalFt);
          byId.set('appraisal', {
            id: 'appraisal',
            active: legacyBankUpfront.active !== false,
            mode: 'fixed',
            value: ftToEftClamped(appraisalFt) * 1000
          });
          byId.set('disbursement', {
            id: 'disbursement',
            active: legacyBankUpfront.active !== false,
            mode: 'fixed',
            value: ftToEftClamped(disbursementFt) * 1000
          });
        }

        const factoryItems = FACTORY_ONE_OFF_DEFS.map(def => {
          const existing = byId.get(def.id);
          const mode = existing ? (existing.mode === 'percent' ? 'percent' : 'fixed') : def.mode;
          const rawVal = existing ? Number(existing.value) : def.value;
          const value = mode === 'percent'
            ? (isNaN(rawVal) ? def.value : Math.max(0, rawVal))
            : ftToEftClamped(rawVal) * 1000;
          const normalized = {
            id: def.id,
            name: def.name,
            builtIn: true,
            active: existing ? (existing.active !== false) : true,
            mode,
            value,
            note: def.note
          };
          if (def.id === 'duty') {
            normalized.payIn12Installments = Boolean(existing && existing.payIn12Installments);
          }
          return normalized;
        });

        return [...factoryItems, ...customItems];
      }

      let state = createBlankState();
      let isInitialized = false;

      // --- Segédfüggvények ---
      function formatFt(val, suffix = ' Ft') {
        return formatFtAmount(val, suffix);
      }

      function formatSignedFt(val, suffix = ' Ft') {
        return formatSignedFtAmount(val, suffix, '-');
      }

      function formatEftVal(ftVal, suffix = ' eFt') {
        const eft = Math.round((Number(ftVal) || 0) / 1000);
        return formatFt(eft, suffix);
      }

      function formatOneOffInlineAmount(ftVal) {
        const cleanFt = Math.max(0, Number(ftVal) || 0);
        const eft = Math.round(cleanFt / 1000);
        if (eft >= 1000) {
          return `${formatMft1(cleanFt)} MFt`;
        }
        return formatFt(eft, ' eFt');
      }

      function formatSignedEftVal(ftVal, suffix = ' eFt') {
        const eft = Math.round((Number(ftVal) || 0) / 1000);
        return formatSignedFt(eft, suffix);
      }

      function formatShortMillion(val) {
        const m = (Number(val) || 0) / 1000000;
        return m.toFixed(1).replace('.', ',') + 'M Ft';
      }

      function parseFormattedInt(str) {
        if (typeof str === 'number') return Math.max(0, Math.round(str));
        const cleaned = String(str || '').replace(/[^\d]/g, '');
        return cleaned ? parseInt(cleaned, 10) : 0;
      }

      function showToast(msg) {
        showInfoToast(msg);
      }

      // --- Annuitásos hitelképletek ---
      function calcMonthlyInstallment(principal, annualRatePct, termYears) {
        if (principal <= 0 || termYears <= 0) return 0;
        const n = termYears * 12;
        if (annualRatePct <= 0) return principal / n;
        const r = (annualRatePct / 100) / 12;
        const factor = Math.pow(1 + r, n);
        return principal * (r * factor) / (factor - 1);
      }

      function calcMaxLoanFromInstallment(maxMonthlyInstallment, annualRatePct, termYears) {
        if (maxMonthlyInstallment <= 0 || termYears <= 0) return 0;
        const n = termYears * 12;
        if (annualRatePct <= 0) return maxMonthlyInstallment * n;
        const r = (annualRatePct / 100) / 12;
        const factor = Math.pow(1 + r, n);
        return maxMonthlyInstallment * (factor - 1) / (r * factor);
      }

      // --- MNB JTM (Jövedelemarányos Törlesztőrészlet Mutató) jogszabályi korlát ---
      function getMnbJtmLimitPct(officialIncome, ratePeriod) {
        const highIncome = officialIncome >= 800000;
        if (ratePeriod === 'fixed_all' || ratePeriod === 'fixed_10') {
          return highIncome ? 60 : 50;
        }
        if (ratePeriod === 'fixed_5') {
          return highIncome ? 40 : 35;
        }
        return highIncome ? 30 : 25;
      }

      function buildMnbJtmDesc(officialIncome, ratePeriod, mnbJtmLimitPct, asHtml = false) {
        const highIncome = officialIncome >= 800000;
        const b = (txt) => (asHtml ? `<strong>${txt}</strong>` : txt);
        if (ratePeriod === 'fixed_5') {
          return highIncome
            ? `5 évig fix kamatperiódusnál az MNB limit ${b(`${mnbJtmLimitPct}%`)} (800 eFt/hó-tól; alatta 35%). Legalább 10 éves vagy végig fix kamatnál ${b('60%')} (alatta 50%).`
            : `5 évig fix kamatperiódusnál az MNB limit ${b(`${mnbJtmLimitPct}%`)} (800 eFt/hó alatt; 800 eFt-tól 40%). Legalább 10 éves vagy végig fix kamatnál ${b('50%')} (800 eFt-tól 60%).`;
        }
        const periodLabel = ratePeriod === 'fixed_all' ? 'Végig fix' : '10 évig fix';
        return highIncome
          ? `${periodLabel} kamatperiódusnál az MNB limit ${b(`${mnbJtmLimitPct}%`)} (800 eFt/hó-tól; alatta 50%). 5 évig fix kamatnál ${b('40%')} (alatta 35%).`
          : `${periodLabel} kamatperiódusnál az MNB limit ${b(`${mnbJtmLimitPct}%`)} (800 eFt/hó alatt; 800 eFt-tól 60%). 5 évig fix kamatnál ${b('35%')} (800 eFt-tól 40%).`;
      }

      // --- Eseti költség tétel összegének kiszámítása ---
      function getOneOffItemAmount(item, propertyPrice) {
        if (!item.active) return 0;
        if (item.mode === 'percent') {
          return Math.round(propertyPrice * ((Number(item.value) || 0) / 100));
        }
        return Math.round(Number(item.value) || 0);
      }

      // --- Eseti költségek listájának renderelése (2. oszlop) ---
      function renderOneOffCosts() {
        const container = document.getElementById('oneOffCostsContainer');
        if (!container) return;

        container.innerHTML = state.oneOffCosts.map((item, idx) => {
          const computedFt = getOneOffItemAmount(item, state.propertyPrice);
          const isDuty = item.id === 'duty';
          const isLawyer = item.id === 'lawyer';
          const isFactory = isFactoryOneOff(item);
          const isPercent = item.mode === 'percent';
          const showInlineComputed = isDuty || isLawyer || (isFactory && isPercent);
          const inlineComputedText = showInlineComputed ? formatOneOffInlineAmount(computedFt) : '';
          const showBottomRow = !isFactory && isPercent;

          const cardToneClass = isFactory
            ? (item.active ? 'border-sky-200 bg-sky-50/50' : 'border-sky-200/60 bg-sky-50/30 opacity-65')
            : (item.active ? 'border-slate-200 bg-slate-50/70' : 'border-slate-200/60 bg-slate-50/30 opacity-65');
          const inputBorderClass = isFactory ? 'border-sky-200' : 'border-slate-300';

          return `
            <div class="p-2.5 rounded-xl border ${cardToneClass} transition">
              <div class="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
                <div class="flex items-center ${isFactory ? 'gap-2.5' : 'gap-2'} min-w-[160px] flex-1">
                  <button type="button" data-cost-idx="${idx}" data-action="toggle-active" role="switch" aria-checked="${item.active}"
                    aria-label="${escapeHtml(item.name)} engedélyezése"
                    class="relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-sky-500 focus:ring-offset-1 ${item.active ? 'bg-emerald-500' : 'bg-slate-300'}">
                    <span class="pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out ${item.active ? 'translate-x-4' : 'translate-x-0'}"></span>
                  </button>
                  ${isFactory ? (showInlineComputed ? `
                    <span class="w-full text-xs font-semibold text-slate-800 truncate select-none" title="${escapeHtml(item.name)} (${inlineComputedText})">${escapeHtml(item.name)} <span class="font-normal ${item.active ? 'text-slate-500' : 'text-slate-400 line-through'} tabular-nums">(<span data-cost-computed="inline">${inlineComputedText}</span>)</span></span>
                  ` : `
                    <span class="w-full text-xs font-semibold text-slate-800 truncate select-none">${escapeHtml(item.name)}</span>
                  `) : `
                    <input type="text" data-cost-idx="${idx}" data-action="edit-name" value="${escapeHtml(item.name)}"
                      class="w-full bg-transparent text-xs font-semibold text-slate-800 focus:bg-white focus:px-1.5 focus:py-0.5 focus:rounded focus:outline-none focus:ring-1 focus:ring-sky-400 truncate" />
                  `}
                </div>

                <div class="flex items-center gap-1.5 shrink-0 ml-auto sm:ml-0">
                  ${(isPercent || isDuty || isLawyer) ? `
                    <button type="button" data-cost-idx="${idx}" data-action="toggle-mode"
                      title="${isPercent ? 'Váltás fix összegre (eFt)' : 'Váltás %-os számításra'}"
                      class="px-1.5 py-0.5 rounded text-[10px] font-bold border transition cursor-pointer ${isPercent ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100' : 'bg-white text-sky-700 border-sky-200 hover:bg-sky-100'}">
                      ${isPercent ? '%' : 'eFt'}
                    </button>
                  ` : ''}

                  <div class="flex items-center bg-white border ${inputBorderClass} rounded-lg px-2 py-0.5 shrink-0">
                    ${isPercent ? `
                      <input type="text" inputmode="decimal" data-cost-idx="${idx}" data-action="edit-value"
                        value="${String(item.value).replace('.', ',')}"
                        class="w-14 text-right font-bold text-slate-900 focus:outline-none tabular-nums" />
                      <span class="text-xs text-slate-400 ml-1 shrink-0">%</span>
                    ` : `
                      <input type="text" inputmode="numeric" maxlength="${MAX_ONE_OFF_EFT_DIGITS}" data-cost-idx="${idx}" data-action="edit-value"
                        value="${ftToEftClamped(item.value)}"
                        class="w-16 text-right font-bold text-slate-900 focus:outline-none tabular-nums" />
                      ${(isDuty || isLawyer) ? `
                        <span class="text-xs text-slate-400 ml-1 shrink-0">eFt</span>
                      ` : `
                        <button type="button" data-cost-idx="${idx}" data-action="toggle-mode" title="Váltás %-os számításra"
                          class="text-xs text-slate-400 hover:text-sky-600 ml-1 shrink-0 cursor-pointer">eFt</button>
                      `}
                    `}
                  </div>

                  ${!isFactory ? `
                    <button type="button" data-cost-idx="${idx}" data-action="delete" title="Tétel törlése"
                      class="p-1 text-slate-400 hover:text-rose-600 rounded transition cursor-pointer">
                      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  ` : `
                    <span title="Alapértelmezett tétel, nem törölhető" aria-label="Nem törölhető tétel"
                      class="p-1 text-slate-400 select-none inline-flex items-center justify-center">
                      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
                      </svg>
                    </span>
                  `}
                </div>
              </div>

              ${showBottomRow ? `
                <div class="mt-1.5 flex items-center justify-between gap-2 pl-0 sm:pl-10">
                  <span class="text-[10px] text-slate-500 truncate">${isFactory ? escapeHtml(item.note || '') : ''}</span>
                  <span data-cost-computed="1" class="font-mono text-[11px] font-bold ${item.active ? 'text-slate-800' : 'text-slate-400 line-through'} shrink-0 tabular-nums">
                    ${formatEftVal(computedFt)}
                  </span>
                </div>
              ` : ''}

              ${isDuty ? `
                <div class="mt-1.5 pt-1.5 border-t border-sky-200/70 flex items-center justify-between gap-2">
                  <label class="inline-flex items-start gap-1.5 text-[10.5px] font-medium text-amber-800 leading-snug cursor-pointer">
                    <input type="checkbox" data-cost-idx="${idx}" data-action="toggle-duty-installment" ${item.payIn12Installments ? 'checked' : ''} class="mt-0.5 shrink-0 accent-amber-600 rounded" />
                    <span>NAV 12 havi részletfizetés (nem induló kiadás, de az 1. évben csökkenti a havi szabad egyenleget)</span>
                  </label>
                </div>
              ` : ''}
            </div>
          `;
        }).join('');
      }

      // --- Fő pénzügyi és jogszabályi számítási motor ---
      function recalculate(skipSave = false) {
        const P = Math.max(0, Number(state.propertyPrice) || 0);
        const E = Math.max(0, Number(state.equityAmount) || 0);
        const rate = Math.max(0, Number(state.interestRate) || 0);
        const term = Math.max(0, Number(state.termYears) || 0);
        const hasAge = state.buyerAge !== '' && state.buyerAge !== null && Number(state.buyerAge) > 0;
        const age = hasAge ? Number(state.buyerAge) : 0;
        const maxAge = Number(state.maxBankAge) || 70;
        const hbeDiscount = Math.min(40, Math.max(0, Number(state.appraisalDiscountPct) || 0));

        // 1. Eseti költségek összegzése
        let totalOneOffAll = 0;
        let upfrontOneOffCashNeeded = 0;
        let dutyMonthly12 = 0;

        state.oneOffCosts.forEach(item => {
          const amt = getOneOffItemAmount(item, P);
          totalOneOffAll += amt;
          if (item.id === 'duty' && item.active && item.payIn12Installments) {
            dutyMonthly12 = Math.round(amt / 12);
          } else {
            upfrontOneOffCashNeeded += amt;
          }
        });

        // 2. Effektív önerő, hitelösszeg és összes induló készpénzigény
        let effectiveEquity = E;
        let loanAmount = 0;
        let totalInitialCash = 0;

        if (state.equityMode === 'pure') {
          effectiveEquity = Math.min(P, E);
          loanAmount = Math.max(0, P - effectiveEquity);
          totalInitialCash = E + upfrontOneOffCashNeeded;
        } else {
          effectiveEquity = Math.max(0, Math.min(P, E - upfrontOneOffCashNeeded));
          loanAmount = Math.max(0, P - effectiveEquity);
          totalInitialCash = E;
        }

        // 3. Havi törlesztőrészlet és teljes visszafizetendő összeg
        const monthlyInstallment = calcMonthlyInstallment(loanAmount, rate, term);
        const totalMonths = term * 12;
        const totalRepayment = monthlyInstallment * totalMonths;
        const totalInterest = Math.max(0, totalRepayment - loanAmount);

        // 4. MNB HFM / LTV (Hitelbiztosítéki érték arány)
        const hbeAmount = Math.round(P * (1 - hbeDiscount / 100));
        const ltvPricePct = P > 0 ? (loanAmount / P) * 100 : 0;
        const ltvAppraisedPct = hbeAmount > 0 ? (loanAmount / hbeAmount) * 100 : (loanAmount > 0 ? 100 : 0);
        const maxLoanHfm = Math.round(hbeAmount * 0.80);
        const isHfmOk = loanAmount <= maxLoanHfm;

        // 5. MNB JTM & Banki Scoring
        const officialInc = Math.max(0, Number(state.officialIncome) || 0);
        const cashInc = Math.max(0, Number(state.cashIncome) || 0);
        const mnbJtmLimitPct = getMnbJtmLimitPct(officialInc, state.ratePeriod);
        const bankJtmLimitPct = Math.max(0, Math.min(70, Number(state.bankJtmBufferPct) || 0));

        const actualJtmPct = officialInc > 0 ? (monthlyInstallment / officialInc) * 100 : (monthlyInstallment > 0 ? 999 : 0);
        const maxLegalInstallment = officialInc * (mnbJtmLimitPct / 100);

        const maxLoanCurrentIncome = calcMaxLoanFromInstallment(maxLegalInstallment, rate, term);
        const maxLoanOverall = Math.min(maxLoanHfm, Math.round(maxLoanCurrentIncome));
        const isLoanOverMax = loanAmount > maxLoanOverall;
        const missingFunds = isLoanOverMax ? Math.max(0, loanAmount - maxLoanOverall) : 0;
        const reqIncomeMnb = mnbJtmLimitPct > 0 ? monthlyInstallment / (mnbJtmLimitPct / 100) : 0;
        const reqIncomeBank = bankJtmLimitPct > 0 ? monthlyInstallment / (bankJtmLimitPct / 100) : 0;

        const isBankJtmOverMnb = bankJtmLimitPct > mnbJtmLimitPct;
        const isJtmMnbOk = actualJtmPct <= mnbJtmLimitPct;
        const isJtmBankOk = isJtmMnbOk && (isBankJtmOverMnb || actualJtmPct <= bankJtmLimitPct);

        // 6. Életkori korlát lejáratkor
        const maturityAge = hasAge ? age + term : 0;
        const isAgeOk = !hasAge || maturityAge <= maxAge;
        const maxPossibleTermAtBank = hasAge ? Math.max(0, maxAge - age) : 30;
        const maxPossibleTermAt65 = hasAge ? Math.max(0, 65 - age) : 30;

        // 7. Valós háztartási Cash-Flow
        const totalRealIncome = officialInc + cashInc;
        const livingExp = Math.max(0, Number(state.livingExpenses) || 0);
        const monthlyExtra = state.monthlyExtraActive ? Math.max(0, Number(state.monthlyExtraAmount) || 0) : 0;
        const totalMonthlyOutflow = livingExp + monthlyInstallment + monthlyExtra + dutyMonthly12;
        const netRealCashflow = totalRealIncome - totalMonthlyOutflow;
        const isCashflowNeg = netRealCashflow < 0;

        // --- DOM frissítése: KPI Kártyák ---
        const kpiCardLoan = document.getElementById('kpiCardLoan');
        if (kpiCardLoan) {
          kpiCardLoan.className = `${(isHfmOk && !isCashflowNeg) ? 'bg-white border-slate-200/90' : 'bg-rose-50/65 border-rose-500'} rounded-2xl border shadow-2xs p-3 flex flex-col relative overflow-hidden transition-colors`;
        }
        document.getElementById('kpiLoanAmount').textContent = formatFt(loanAmount);
        document.getElementById('kpiEffectiveEquity').textContent = formatFt(effectiveEquity);
        const ltvBadge = document.getElementById('kpiLtvBadge');
        ltvBadge.textContent = formatPct(ltvAppraisedPct);
        ltvBadge.className = `font-semibold tabular-nums ${
          isHfmOk ? 'text-emerald-700' : 'text-rose-700'
        }`;

        const kpiCardMonthly = document.getElementById('kpiCardMonthly');
        if (kpiCardMonthly) {
          kpiCardMonthly.className = `${(isJtmMnbOk && !isCashflowNeg) ? 'bg-white border-slate-200/90' : 'bg-rose-50/65 border-rose-500'} rounded-2xl border shadow-2xs p-3 flex flex-col relative overflow-hidden transition-colors`;
        }
        document.getElementById('kpiMonthlyPayment').textContent = formatFt(monthlyInstallment, ' Ft/hó');
        document.getElementById('kpiMaxLegalInstallment').textContent = formatFt(maxLegalInstallment);
        const jtmBadge = document.getElementById('kpiJtmBadge');
        const dispJtm = actualJtmPct > 500 ? '>500%' : formatPct(actualJtmPct);
        jtmBadge.textContent = `${dispJtm} / ${mnbJtmLimitPct}%`;
        jtmBadge.className = `font-semibold tabular-nums ${
          isJtmBankOk
            ? 'text-emerald-700'
            : isJtmMnbOk
              ? 'text-amber-700'
              : 'text-rose-700'
        }`;

        const kpiCardInitialCash = document.getElementById('kpiCardInitialCash');
        if (kpiCardInitialCash) {
          kpiCardInitialCash.className = `${!isCashflowNeg ? 'bg-white border-slate-200/90' : 'bg-rose-50/65 border-rose-500'} rounded-2xl border shadow-2xs p-3 flex flex-col relative overflow-hidden transition-colors`;
        }
        document.getElementById('kpiTotalInitialCash').textContent = formatFt(totalInitialCash);
        document.getElementById('kpiOneOffBadge').textContent = `+${formatFt(upfrontOneOffCashNeeded)}`;
        document.getElementById('kpiEquityModeShort').textContent =
          state.equityMode === 'pure' ? 'További forrásból' : 'Megtakarításból';

        const kpiCardTotalRepayment = document.getElementById('kpiCardTotalRepayment');
        if (kpiCardTotalRepayment) {
          kpiCardTotalRepayment.className = `${!isCashflowNeg ? 'bg-white border-slate-200/90' : 'bg-rose-50/65 border-rose-500'} rounded-2xl border shadow-2xs p-3 flex flex-col relative overflow-hidden transition-colors`;
        }
        document.getElementById('kpiTotalRepayment').textContent = formatFt(totalRepayment);
        document.getElementById('kpiTotalInterestBadge').textContent = formatFt(totalInterest);
        document.getElementById('kpiTermMonthsShort').textContent = `${totalMonths} hónap`;

        // --- Oszlop 1 összegző jelvények ---
        const computedMaxLoanPill = document.getElementById('computedMaxLoanPill');
        if (computedMaxLoanPill) {
          computedMaxLoanPill.textContent = formatFt(maxLoanOverall);
        }
        const computedLoanBox = document.getElementById('computedLoanBox');
        const computedLoanLabel = document.getElementById('computedLoanLabel');
        const computedLoanPill = document.getElementById('computedLoanPill');
        computedLoanPill.textContent = formatFt(loanAmount);
        if (computedLoanBox) {
          computedLoanBox.className = `flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border transition-colors ${isLoanOverMax ? 'bg-rose-50/65 border-rose-500' : 'bg-white border-slate-200/90'}`;
        }
        if (computedLoanLabel) {
          computedLoanLabel.className = `font-semibold text-[11px] ${isLoanOverMax ? 'text-rose-700' : 'text-slate-600'}`;
        }
        computedLoanPill.className = `font-mono text-xs font-bold tabular-nums ${isLoanOverMax ? 'text-rose-700' : 'text-slate-900'}`;

        const computedMissingFundsBox = document.getElementById('computedMissingFundsBox');
        const computedMissingFundsPill = document.getElementById('computedMissingFundsPill');
        if (computedMissingFundsBox) {
          computedMissingFundsBox.classList.toggle('hidden', !isLoanOverMax);
        }
        if (computedMissingFundsPill) {
          computedMissingFundsPill.textContent = formatFt(missingFunds);
        }

        const inputTermEl = document.getElementById('inputTerm');
        if (inputTermEl) {
          inputTermEl.className = `w-16 text-right font-bold focus:outline-none tabular-nums transition-colors ${!isAgeOk ? 'text-rose-600' : 'text-slate-900'}`;
          inputTermEl.title = !isAgeOk
            ? `A lejáratkori életkor (${maturityAge} év) meghaladja a banki max. életkort (${maxAge} év; max. ${maxPossibleTermAtBank} év futamidő).`
            : '';
        }

        // --- Oszlop 2 összegző jelvények ---
        document.getElementById('col2HeaderSum').textContent = formatEftVal(totalOneOffAll);
        document.getElementById('valMonthlyExtraBadge').textContent = formatFt(ftToEftClamped(monthlyExtra), ' eFt/hó');

        // --- Oszlop 3: 1. HFM / LTV kártya ---
        const cardHfm = document.getElementById('cardHfm');
        const badgeHfm = document.getElementById('badgeHfm');
        cardHfm.className = `p-3 rounded-xl border space-y-1.5 ${isHfmOk ? 'border-emerald-200 bg-emerald-50/40' : 'border-rose-200 bg-rose-50/40'}`;
        badgeHfm.className = `px-2 py-0.5 rounded-full text-[10px] font-extrabold text-white ${isHfmOk ? 'bg-emerald-600' : 'bg-rose-600'}`;
        badgeHfm.textContent = isHfmOk ? 'MEGFELEL' : 'TÚLLÉPÉS (>80%)';

        document.getElementById('valLtvPrice').textContent = formatPct(ltvPricePct);
        document.getElementById('lblHbeRatio').textContent = `${100 - hbeDiscount}%`;
        const valLtvApp = document.getElementById('valLtvAppraised');
        valLtvApp.textContent = formatPct(ltvAppraisedPct);
        valLtvApp.className = `font-mono font-bold ${isHfmOk ? 'text-emerald-700' : 'text-rose-700'}`;
        document.getElementById('valMaxLoanHfm').textContent = formatEftVal(maxLoanHfm);
        document.getElementById('descHfm').innerHTML = isHfmOk
          ? `Diszkontált HBÉ érték: <strong class="font-mono">${formatEftVal(hbeAmount)}</strong>. A fedezeti arány a 80%-os MNB limit alatt van.`
          : `Diszkontált HBÉ érték: <strong class="font-mono">${formatEftVal(hbeAmount)}</strong>. <strong>${formatEftVal(loanAmount - maxLoanHfm)}</strong> többlet önerő vagy pótfedezet szükséges!`;

        // --- Oszlop 3: 2. JTM kártya ---
        const cardJtm = document.getElementById('cardJtm');
        const badgeJtm = document.getElementById('badgeJtm');
        const barJtmFill = document.getElementById('barJtmFill');
        const valJtmActual = document.getElementById('valJtmActual');

        if (isJtmBankOk) {
          cardJtm.className = 'p-3 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-1.5';
          badgeJtm.className = 'px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-600 text-white';
          badgeJtm.textContent = 'MEGFELEL';
          barJtmFill.className = 'h-full bg-emerald-500 transition-all duration-300';
          valJtmActual.className = 'font-mono text-emerald-700';
        } else if (isJtmMnbOk) {
          cardJtm.className = 'p-3 rounded-xl border border-amber-200 bg-amber-50/40 space-y-1.5';
          badgeJtm.className = 'px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500 text-white';
          badgeJtm.textContent = 'MNB OK / BANKI HATÁRES.';
          barJtmFill.className = 'h-full bg-amber-500 transition-all duration-300';
          valJtmActual.className = 'font-mono text-amber-700';
        } else {
          cardJtm.className = 'p-3 rounded-xl border border-rose-200 bg-rose-50/40 space-y-1.5';
          badgeJtm.className = 'px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-600 text-white';
          badgeJtm.textContent = 'NEM FELEL MEG';
          barJtmFill.className = 'h-full bg-rose-500 transition-all duration-300';
          valJtmActual.className = 'font-mono text-rose-700';
        }

        valJtmActual.textContent = dispJtm;
        document.getElementById('valJtmLimit').textContent = formatPct(mnbJtmLimitPct);
        document.getElementById('lblBankJtmLimit').textContent = `${bankJtmLimitPct}%`;
        barJtmFill.style.width = `${Math.min(100, (actualJtmPct / Math.max(1, mnbJtmLimitPct)) * 100)}%`;

        document.getElementById('lblCurrentMaxInst').textContent = formatEftVal(maxLegalInstallment);
        document.getElementById('valMaxLoanCurrent').textContent = formatEftVal(maxLoanCurrentIncome);
        document.getElementById('lblMnbPctShort').textContent = `${mnbJtmLimitPct}%`;
        document.getElementById('lblBankPctShort').textContent = `${bankJtmLimitPct}%`;
        document.getElementById('valReqIncomeMnb').textContent = formatEftVal(reqIncomeMnb, ' eFt/hó');
        document.getElementById('valReqIncomeBank').textContent = formatEftVal(reqIncomeBank, ' eFt/hó');

        // Ha a banki belső JTM limit meghaladja az MNB jogszabályi limitet:
        // 1) editbox piros kiemelés, 2) banki számítás áthúzása a JTM blokkban
        const bankJtmOverTip = isBankJtmOverMnb
          ? `A banki belső JTM limit (${bankJtmLimitPct}%) meghaladja a jogszabályi MNB limitet (${mnbJtmLimitPct}%), ezért az MNB korlát a mérvadó.`
          : '';
        const bankJtmWrapEl = document.getElementById('inputBankJtmBufferWrap');
        const bankJtmInputEl = document.getElementById('inputBankJtmBuffer');
        const bankJtmUnitEl = document.getElementById('inputBankJtmBufferUnit');
        if (bankJtmWrapEl) {
          bankJtmWrapEl.className = `flex items-center gap-1.5 border rounded-lg px-2.5 py-0.5 shrink-0 transition-colors ${
            isBankJtmOverMnb ? 'bg-rose-50/65 border-rose-500' : 'bg-white border-slate-300'
          }`;
          bankJtmWrapEl.title = bankJtmOverTip;
        }
        if (bankJtmInputEl) {
          bankJtmInputEl.className = `w-8 bg-transparent text-right font-bold focus:outline-none tabular-nums ${
            isBankJtmOverMnb ? 'text-rose-700' : 'text-slate-800'
          }`;
          bankJtmInputEl.title = bankJtmOverTip;
        }
        if (bankJtmUnitEl) {
          bankJtmUnitEl.className = `text-xs shrink-0 ${isBankJtmOverMnb ? 'text-rose-500' : 'text-slate-400'}`;
        }
        const wrapBankJtmLimitEl = document.getElementById('wrapBankJtmLimit');
        if (wrapBankJtmLimitEl) {
          wrapBankJtmLimitEl.className = `text-slate-400 font-normal${isBankJtmOverMnb ? ' line-through' : ''}`;
          wrapBankJtmLimitEl.title = bankJtmOverTip;
        }
        const rowReqIncomeBankEl = document.getElementById('rowReqIncomeBank');
        const lblReqIncomeBankRowEl = document.getElementById('lblReqIncomeBankRow');
        const valReqIncomeBankEl = document.getElementById('valReqIncomeBank');
        if (rowReqIncomeBankEl) {
          rowReqIncomeBankEl.className = `flex justify-between${isBankJtmOverMnb ? ' line-through text-slate-400 opacity-65' : ''}`;
          rowReqIncomeBankEl.title = bankJtmOverTip;
        }
        if (lblReqIncomeBankRowEl) {
          lblReqIncomeBankRowEl.className = isBankJtmOverMnb ? 'text-slate-400' : 'text-slate-600';
        }
        if (valReqIncomeBankEl) {
          valReqIncomeBankEl.className = `font-mono ${isBankJtmOverMnb ? 'text-slate-400' : 'text-amber-700'}`;
        }
        const descJtmEl = document.getElementById('descJtm');
        if (descJtmEl) {
          descJtmEl.innerHTML = buildMnbJtmDesc(officialInc, state.ratePeriod, mnbJtmLimitPct, true);
        }

        // --- Oszlop 3: 3. Életkori korlát kártya ---
        const cardAge = document.getElementById('cardAge');
        const badgeAge = document.getElementById('badgeAge');
        document.getElementById('ageStartDisp').textContent = hasAge ? `${age} év` : '—';
        document.getElementById('ageTermDisp').textContent = `${term} év`;
        document.getElementById('ageEndDisp').textContent = hasAge ? `${maturityAge} év` : '—';

        if (!hasAge) {
          cardAge.className = 'p-3 rounded-xl border border-slate-200 bg-slate-50/40 space-y-1.5';
          badgeAge.className = 'px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-400 text-white';
          badgeAge.textContent = 'NINCS MEGADVA';
          document.getElementById('descAge').innerHTML = `Add meg a születési dátumot az Adatok fülön vagy az életkort vásárláskor (banki limit: <strong>${maxAge} év</strong>).`;
        } else if (!isAgeOk) {
          cardAge.className = 'p-3 rounded-xl border border-rose-200 bg-rose-50/40 space-y-1.5';
          badgeAge.className = 'px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-600 text-white';
          badgeAge.textContent = `TÚLLÉPI (${maxAge} ÉV)`;
          document.getElementById('descAge').innerHTML = `A ${maxAge} éves banki korhatár miatt jelenleg legfeljebb <strong>${maxPossibleTermAtBank} év</strong> futamidő választható adóstárs nélkül.`;
        } else if (maturityAge > 65) {
          cardAge.className = 'p-3 rounded-xl border border-amber-200 bg-amber-50/40 space-y-1.5';
          badgeAge.className = 'px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500 text-white';
          badgeAge.textContent = 'BANKVÁLASZTÁS FONTOS';
          document.getElementById('descAge').innerHTML = `A 65 éves limitű bankoknál max. <strong>${maxPossibleTermAt65} év</strong> érhető el, míg a ${maxAge} éves limitű bankoknál (pl. CIB, OTP, Erste, K&H) működik a <strong>${term} év</strong>.`;
        } else {
          cardAge.className = 'p-3 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-1.5';
          badgeAge.className = 'px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-600 text-white';
          badgeAge.textContent = 'MEGFELEL';
          document.getElementById('descAge').innerHTML = `A lejáratkori életkor (${maturityAge} év) minden hazai bank életkori feltételének megfelel.`;
        }

        // --- Összevont blokk: Valós háztartási Cash-Flow ---
        const badgeCashflow = document.getElementById('badgeCashflow');
        badgeCashflow.textContent = formatSignedEftVal(netRealCashflow, ' eFt/hó');
        badgeCashflow.className = `px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border tabular-nums shrink-0 ${
          !isCashflowNeg
            ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
            : 'bg-rose-600 text-white border-rose-600'
        }`;
        const cardCashflow = document.getElementById('cardCashflow');
        if (cardCashflow) {
          cardCashflow.className = `lg:col-span-7 p-3 rounded-xl border space-y-2.5 flex flex-col justify-between transition-colors ${
            isCashflowNeg
              ? 'border-rose-200 bg-rose-50/40'
              : 'border-slate-200/80 bg-slate-50/80'
          }`;
        }
        const lblCashflowCardTitle = document.getElementById('lblCashflowCardTitle');
        if (lblCashflowCardTitle) {
          lblCashflowCardTitle.className = `text-[11px] font-bold uppercase tracking-wider ${
            isCashflowNeg ? 'text-rose-700' : 'text-slate-500'
          }`;
        }

        document.getElementById('cfTotalIncomeTop').textContent = `${formatEftVal(totalRealIncome)} (100%)`;
        document.getElementById('cfIncomeVal').textContent = `+${formatEftVal(totalRealIncome)}`;
        document.getElementById('cfLivingVal').textContent = `-${formatEftVal(livingExp)}`;
        document.getElementById('cfMortgageVal').textContent = `-${formatEftVal(monthlyInstallment)}`;
        document.getElementById('cfExtraVal').textContent = `-${formatEftVal(monthlyExtra)}`;

        const dutyRow = document.getElementById('cfDutyInstallmentRow');
        if (dutyMonthly12 > 0) {
          dutyRow.classList.remove('hidden');
          document.getElementById('cfDutyInstallmentVal').textContent = `-${formatEftVal(dutyMonthly12)}`;
        } else {
          dutyRow.classList.add('hidden');
        }

        const cfNetVal = document.getElementById('cfNetVal');
        cfNetVal.textContent = formatSignedEftVal(netRealCashflow, ' eFt/hó');
        cfNetVal.className = `font-mono ${netRealCashflow >= 0 ? 'text-emerald-700' : 'text-rose-600'}`;

        // Stacked bar arányok
        const baseForBar = Math.max(1, totalRealIncome, totalMonthlyOutflow);
        const pctLiving = (livingExp / baseForBar) * 100;
        const pctMortgage = (monthlyInstallment / baseForBar) * 100;
        const pctExtra = ((monthlyExtra + dutyMonthly12) / baseForBar) * 100;
        const pctFree = netRealCashflow > 0 ? (netRealCashflow / baseForBar) * 100 : 0;

        document.getElementById('barCfLiving').style.width = `${pctLiving}%`;
        document.getElementById('barCfMortgage').style.width = `${pctMortgage}%`;
        document.getElementById('barCfExtra').style.width = `${pctExtra}%`;
        document.getElementById('barCfFree').style.width = `${pctFree}%`;

        // --- Felső összegző státusz kapszula (3. oszlop fejléc) ---
        const overallPill = document.getElementById('overallStatusPill');
        if (isHfmOk && isJtmMnbOk && isAgeOk) {
          overallPill.textContent = isJtmBankOk ? 'Hitelképes' : 'Határeset (MNB OK)';
          overallPill.className = `px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
            isJtmBankOk
              ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
              : 'bg-amber-100 text-amber-800 border-amber-200'
          }`;
        } else {
          overallPill.textContent = 'Nem felel meg';
          overallPill.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200';
        }

        if (isInitialized && !skipSave) {
          saveState();
        }
      }

      function formatMft1(ftVal) {
        const mft = Math.max(0, Number(ftVal) || 0) / 1000000;
        const rounded = Math.round(mft * 10) / 10;
        return rounded.toFixed(1).replace('.', ',');
      }

      function parseMftToFt(rawStr) {
        const cleaned = String(rawStr == null ? '' : rawStr).replace(/\s+/g, '').replace(',', '.');
        const num = parseFloat(cleaned);
        if (!Number.isFinite(num) || num < 0) return 0;
        const roundedMft = Math.round(num * 10) / 10;
        return Math.round(roundedMft * 1000000);
      }

      function addOneMonth(year, month) {
        const y = Number(year);
        const m = Number(month);
        if (!Number.isFinite(y) || !Number.isFinite(m) || y < 1900 || m < 1 || m > 12) {
          const now = new Date();
          const abs = (now.getFullYear() * 12 + now.getMonth()) + 1;
          return { year: Math.floor(abs / 12), month: (abs % 12) + 1 };
        }
        return m === 12 ? { year: y + 1, month: 1 } : { year: y, month: m + 1 };
      }

      function getLinkedPurchaseYearMonth(overrideEnd) {
        if (overrideEnd && Number.isFinite(Number(overrideEnd.endYear)) && Number.isFinite(Number(overrideEnd.endMonth))) {
          return addOneMonth(overrideEnd.endYear, overrideEnd.endMonth);
        }
        if (window.MegtakaritasModule && typeof window.MegtakaritasModule.getEndYearMonth === 'function') {
          const end = window.MegtakaritasModule.getEndYearMonth();
          if (end) return addOneMonth(end.year, end.month);
        }
        const now = new Date();
        return addOneMonth(now.getFullYear(), now.getMonth() + 1);
      }

      function populatePurchaseDateSelectors() {
        const yearSel = document.getElementById('selectPurchaseYear');
        const monthSel = document.getElementById('selectPurchaseMonth');
        if (!yearSel || !monthSel) return;
        const curYear = new Date().getFullYear();
        const stateY = Number(state.purchaseYear) || curYear;
        const minYear = Math.min(2025, curYear, stateY);
        const maxYear = Math.max(curYear + 55, stateY + 5);
        let yearOptions = '';
        for (let y = minYear; y <= maxYear; y++) {
          yearOptions += `<option value="${y}">${y}</option>`;
        }
        yearSel.innerHTML = yearOptions;

        if (monthSel.options.length !== 12) {
          let monthOptions = '';
          for (let m = 1; m <= 12; m++) {
            monthOptions += `<option value="${m}">${pad2(m)}</option>`;
          }
          monthSel.innerHTML = monthOptions;
        }
      }

      function syncPurchaseDateSelectors() {
        const yearSel = document.getElementById('selectPurchaseYear');
        const monthSel = document.getElementById('selectPurchaseMonth');
        if (!yearSel || !monthSel) return;
        const y = Number(state.purchaseYear);
        const m = Number(state.purchaseMonth);
        if (Number.isFinite(y) && !yearSel.querySelector(`option[value="${y}"]`)) {
          populatePurchaseDateSelectors();
        }
        if (Number.isFinite(y)) yearSel.value = String(y);
        if (Number.isFinite(m) && m >= 1 && m <= 12) monthSel.value = String(m);
      }

      function updatePurchaseDateLinkUI() {
        const btn = document.getElementById('btnTogglePurchaseDateLink');
        const iconLinked = document.getElementById('iconPurchaseDateLinked');
        const iconUnlinked = document.getElementById('iconPurchaseDateUnlinked');
        const wrapEl = document.getElementById('purchaseDateWrap');
        const yearSel = document.getElementById('selectPurchaseYear');
        const monthSel = document.getElementById('selectPurchaseMonth');
        const isLinked = Boolean(state.purchaseDateLinked);

        if (btn) {
          btn.setAttribute('aria-pressed', isLinked ? 'true' : 'false');
          btn.title = 'Összekapcsolja a vásárlás időpontját a Megtakarítás tervező lejárata utáni első hónappal';
          btn.className = isLinked
            ? 'no-print inline-flex items-center justify-center w-5 h-5 rounded-md text-slate-700 bg-slate-200/80 hover:bg-slate-200 border border-slate-300/90 shrink-0 transition cursor-pointer'
            : 'no-print inline-flex items-center justify-center w-5 h-5 rounded-md text-slate-400 bg-white hover:bg-slate-100 hover:text-slate-700 border border-slate-200 hover:border-slate-300 shrink-0 transition cursor-pointer';
        }
        if (iconLinked) iconLinked.classList.toggle('hidden', !isLinked);
        if (iconUnlinked) iconUnlinked.classList.toggle('hidden', isLinked);

        const yearCls = isLinked
          ? 'bg-slate-100/90 text-slate-800 text-xs font-bold px-2 py-1 rounded-lg border border-slate-200 focus:outline-none tabular-nums cursor-default'
          : 'bg-white text-slate-900 text-xs font-bold px-2 py-1 rounded-lg border border-slate-300 focus:outline-none focus:border-emerald-500 tabular-nums cursor-pointer';
        const monthCls = isLinked
          ? 'w-14 bg-slate-100/90 text-slate-800 text-xs font-bold px-1.5 py-1 rounded-lg border border-slate-200 focus:outline-none tabular-nums cursor-default'
          : 'w-14 bg-white text-slate-900 text-xs font-bold px-1.5 py-1 rounded-lg border border-slate-300 focus:outline-none focus:border-emerald-500 tabular-nums cursor-pointer';

        if (yearSel) {
          yearSel.disabled = isLinked;
          yearSel.className = yearCls;
        }
        if (monthSel) {
          monthSel.disabled = isLinked;
          monthSel.className = monthCls;
        }
        if (wrapEl) {
          wrapEl.title = isLinked
            ? 'A Megtakarítás tervező lejárata utáni első hónaphoz kapcsolva'
            : '';
        }
      }

      function getLinkedPropertyPriceFt(overrideGoalFt) {
        const rawFt = Number.isFinite(overrideGoalFt)
          ? Math.max(0, overrideGoalFt)
          : (window.MegtakaritasModule && typeof window.MegtakaritasModule.getRealisticInflatedGoalFt === 'function'
              ? window.MegtakaritasModule.getRealisticInflatedGoalFt()
              : 0);
        return parseMftToFt(formatMft1(rawFt));
      }

      function updatePropertyPriceLinkUI() {
        const btn = document.getElementById('btnTogglePropertyPriceLink');
        const iconLinked = document.getElementById('iconPropertyPriceLinked');
        const iconUnlinked = document.getElementById('iconPropertyPriceUnlinked');
        const wrapEl = document.getElementById('inputPriceWrap');
        const inputEl = document.getElementById('inputPrice');
        const isLinked = Boolean(state.propertyPriceLinked);

        if (btn) {
          btn.setAttribute('aria-pressed', isLinked ? 'true' : 'false');
          btn.title = 'Összekapcsolja a vételárat a Megtakarítás tervező reális inflációval növelt megtakarítási céljával';
          btn.className = isLinked
            ? 'no-print inline-flex items-center justify-center w-5 h-5 rounded-md text-slate-700 bg-slate-200/80 hover:bg-slate-200 border border-slate-300/90 shrink-0 transition cursor-pointer'
            : 'no-print inline-flex items-center justify-center w-5 h-5 rounded-md text-slate-400 bg-white hover:bg-slate-100 hover:text-slate-700 border border-slate-200 hover:border-slate-300 shrink-0 transition cursor-pointer';
        }
        if (iconLinked) iconLinked.classList.toggle('hidden', !isLinked);
        if (iconUnlinked) iconUnlinked.classList.toggle('hidden', isLinked);

        if (inputEl) {
          inputEl.readOnly = isLinked;
          inputEl.setAttribute('aria-readonly', isLinked ? 'true' : 'false');
          inputEl.className = `w-20 sm:w-24 bg-transparent text-right font-bold text-slate-900 focus:outline-none tabular-nums${isLinked ? ' cursor-default' : ''}`;
        }
        if (wrapEl) {
          wrapEl.className = isLinked
            ? 'flex items-center gap-1.5 bg-slate-100/90 border border-slate-200 rounded-lg px-2 sm:px-2.5 py-1 shrink-0 transition-colors'
            : 'flex items-center gap-1.5 bg-white border border-slate-300 rounded-lg px-2 sm:px-2.5 py-1 focus-within:border-emerald-500 shrink-0 transition-colors';
          wrapEl.title = isLinked
            ? 'A Megtakarítás tervező reális inflációval növelt megtakarítási céljához kapcsolva'
            : '';
        }
      }

      function getLinkedSavingsEquityFt(overrideSavingsFt) {
        const rawFt = Number.isFinite(overrideSavingsFt)
          ? Math.max(0, overrideSavingsFt)
          : (window.MegtakaritasModule && typeof window.MegtakaritasModule.getExpectedSavingsFt === 'function'
              ? window.MegtakaritasModule.getExpectedSavingsFt()
              : 0);
        return parseMftToFt(formatMft1(rawFt));
      }

      function updateEquityLinkUI() {
        const btn = document.getElementById('btnToggleEquityLink');
        const iconLinked = document.getElementById('iconEquityLinked');
        const iconUnlinked = document.getElementById('iconEquityUnlinked');
        const wrapEl = document.getElementById('inputEquityWrap');
        const inputEl = document.getElementById('inputEquity');
        const isLinked = Boolean(state.equityLinked);

        if (btn) {
          btn.setAttribute('aria-pressed', isLinked ? 'true' : 'false');
          btn.title = 'Összekapcsolja a mezőt a Megtakarítás tervező várható megtakarítás összegével';
          btn.className = isLinked
            ? 'no-print inline-flex items-center justify-center w-5 h-5 rounded-md text-slate-700 bg-slate-200/80 hover:bg-slate-200 border border-slate-300/90 shrink-0 transition cursor-pointer'
            : 'no-print inline-flex items-center justify-center w-5 h-5 rounded-md text-slate-400 bg-white hover:bg-slate-100 hover:text-slate-700 border border-slate-200 hover:border-slate-300 shrink-0 transition cursor-pointer';
        }
        if (iconLinked) iconLinked.classList.toggle('hidden', !isLinked);
        if (iconUnlinked) iconUnlinked.classList.toggle('hidden', isLinked);

        if (inputEl) {
          inputEl.readOnly = isLinked;
          inputEl.setAttribute('aria-readonly', isLinked ? 'true' : 'false');
          inputEl.className = `w-20 sm:w-24 bg-transparent text-right font-bold text-emerald-700 focus:outline-none tabular-nums${isLinked ? ' cursor-default' : ''}`;
        }
        if (wrapEl) {
          wrapEl.className = isLinked
            ? 'flex items-center gap-1.5 bg-slate-100/90 border border-slate-200 rounded-lg px-2 sm:px-2.5 py-1 shrink-0 transition-colors'
            : 'flex items-center gap-1.5 bg-white border border-slate-300 rounded-lg px-2 sm:px-2.5 py-1 focus-within:border-emerald-500 shrink-0 transition-colors';
          wrapEl.title = isLinked
            ? 'A Megtakarítás tervező várható megtakarítás összegéhez kapcsolva'
            : '';
        }
      }

      function getLinkedClientAge() {
        const birthDate = clientData && clientData.birthDate;
        if (!birthDate) return 0;
        const pYear = Number(state.purchaseYear) || 0;
        const pMonth = Number(state.purchaseMonth) || 0;
        const age = (pYear > 0 && pMonth >= 1 && pMonth <= 12)
          ? calculateAgeAtYearMonth(birthDate, pYear, pMonth)
          : calculateAge(birthDate);
        return age !== null ? Math.min(85, Math.max(0, age)) : 0;
      }

      function updateAgeLinkUI() {
        const btn = document.getElementById('btnToggleAgeLink');
        const iconLinked = document.getElementById('iconAgeLinked');
        const iconUnlinked = document.getElementById('iconAgeUnlinked');
        const wrapEl = document.getElementById('inputAgeWrap');
        const inputEl = document.getElementById('inputAge');
        const isLinked = Boolean(state.buyerAgeLinked);

        if (btn) {
          btn.setAttribute('aria-pressed', isLinked ? 'true' : 'false');
          btn.title = 'Összekapcsolja a mezőt az Adatok modul születési dátuma és a Vásárlás időpontja alapján számított életkorral';
          btn.className = isLinked
            ? 'no-print inline-flex items-center justify-center w-5 h-5 rounded-md text-slate-700 bg-slate-200/80 hover:bg-slate-200 border border-slate-300/90 shrink-0 transition cursor-pointer'
            : 'no-print inline-flex items-center justify-center w-5 h-5 rounded-md text-slate-400 bg-white hover:bg-slate-100 hover:text-slate-700 border border-slate-200 hover:border-slate-300 shrink-0 transition cursor-pointer';
        }
        if (iconLinked) iconLinked.classList.toggle('hidden', !isLinked);
        if (iconUnlinked) iconUnlinked.classList.toggle('hidden', isLinked);

        if (inputEl) {
          inputEl.readOnly = isLinked;
          inputEl.setAttribute('aria-readonly', isLinked ? 'true' : 'false');
          inputEl.className = `w-16 bg-transparent text-right font-bold text-slate-900 focus:outline-none tabular-nums${isLinked ? ' cursor-default' : ''}`;
        }
        if (wrapEl) {
          wrapEl.className = isLinked
            ? 'flex items-center gap-1.5 bg-slate-100/90 border border-slate-200 rounded-lg px-2.5 py-0.5 shrink-0 transition-colors'
            : 'flex items-center gap-1.5 bg-white border border-slate-300 rounded-lg px-2.5 py-0.5 focus-within:border-emerald-500 shrink-0 transition-colors';
          wrapEl.title = isLinked
            ? 'Az Adatok modul születési dátumához és a Vásárlás időpontjához kapcsolva'
            : '';
        }
      }

      const CASHFLOW_LINK_FIELDS = [
        {
          stateKey: 'officialIncome',
          linkedKey: 'officialIncomeLinked',
          linkedValKey: 'officialIncomeFt',
          inputId: 'inputOfficialIncome',
          wrapId: 'inputOfficialIncomeWrap',
          btnId: 'btnToggleOfficialIncomeLink',
          iconLinkedId: 'iconOfficialIncomeLinked',
          iconUnlinkedId: 'iconOfficialIncomeUnlinked',
          textColorClass: 'text-emerald-700',
          btnTitle: 'Összekapcsolja a mezőt a Bevétel és kiadás tervező „Banki elfogadott” bevételeinek összegével',
          wrapLinkedTitle: 'A Bevétel és kiadás tervező „Banki elfogadott” bevételeihez kapcsolva'
        },
        {
          stateKey: 'cashIncome',
          linkedKey: 'cashIncomeLinked',
          linkedValKey: 'cashIncomeFt',
          inputId: 'inputCashIncome',
          wrapId: 'inputCashIncomeWrap',
          btnId: 'btnToggleCashIncomeLink',
          iconLinkedId: 'iconCashIncomeLinked',
          iconUnlinkedId: 'iconCashIncomeUnlinked',
          textColorClass: 'text-amber-700',
          btnTitle: 'Összekapcsolja a mezőt a Bevétel és kiadás tervező „Bank nem fogadja el” bevételeinek összegével',
          wrapLinkedTitle: 'A Bevétel és kiadás tervező „Bank nem fogadja el” bevételeihez kapcsolva'
        },
        {
          stateKey: 'livingExpenses',
          linkedKey: 'livingExpensesLinked',
          linkedValKey: 'livingExpensesFt',
          inputId: 'inputLivingExpenses',
          wrapId: 'inputLivingExpensesWrap',
          btnId: 'btnToggleLivingExpensesLink',
          iconLinkedId: 'iconLivingExpensesLinked',
          iconUnlinkedId: 'iconLivingExpensesUnlinked',
          textColorClass: 'text-slate-900',
          btnTitle: 'Összekapcsolja a mezőt a Bevétel és kiadás tervező havi kiadásaival (a Rendszeres befektetés nélkül)',
          wrapLinkedTitle: 'A Bevétel és kiadás tervező havi kiadásaihoz kapcsolva (Rendszeres befektetés nélkül)'
        }
      ];

      function getLinkedCashflowValues(precomputedTotals) {
        const totals = (precomputedTotals && typeof precomputedTotals === 'object')
          ? precomputedTotals
          : (typeof calculateTotals === 'function' ? calculateTotals() : null);
        if (!totals) {
          return { officialIncomeFt: 0, cashIncomeFt: 0, livingExpensesFt: 0 };
        }
        const officialEft = Math.min(MAX_INCOME_EFT, Math.max(0, Math.round(Number(totals.bankAcceptedIncome) || 0)));
        const cashEft = Math.min(MAX_INCOME_EFT, Math.max(0, Math.round(Number(totals.nonBankAcceptedIncome) || 0)));
        const livingEft = Math.min(MAX_INCOME_EFT, Math.max(0, Math.round(Number(totals.nonSavingsExpense) || 0)));
        return {
          officialIncomeFt: officialEft * 1000,
          cashIncomeFt: cashEft * 1000,
          livingExpensesFt: livingEft * 1000
        };
      }

      function updateCashflowFieldLinkUI(cfg) {
        const btn = document.getElementById(cfg.btnId);
        const iconLinked = document.getElementById(cfg.iconLinkedId);
        const iconUnlinked = document.getElementById(cfg.iconUnlinkedId);
        const wrapEl = document.getElementById(cfg.wrapId);
        const inputEl = document.getElementById(cfg.inputId);
        const isLinked = Boolean(state[cfg.linkedKey]);

        if (btn) {
          btn.setAttribute('aria-pressed', isLinked ? 'true' : 'false');
          btn.title = cfg.btnTitle;
          btn.className = isLinked
            ? 'no-print inline-flex items-center justify-center w-5 h-5 rounded-md text-slate-700 bg-slate-200/80 hover:bg-slate-200 border border-slate-300/90 shrink-0 transition cursor-pointer'
            : 'no-print inline-flex items-center justify-center w-5 h-5 rounded-md text-slate-400 bg-white hover:bg-slate-100 hover:text-slate-700 border border-slate-200 hover:border-slate-300 shrink-0 transition cursor-pointer';
        }
        if (iconLinked) iconLinked.classList.toggle('hidden', !isLinked);
        if (iconUnlinked) iconUnlinked.classList.toggle('hidden', isLinked);

        if (inputEl) {
          inputEl.readOnly = isLinked;
          inputEl.setAttribute('aria-readonly', isLinked ? 'true' : 'false');
          inputEl.className = `w-12 bg-transparent text-right font-bold ${cfg.textColorClass} focus:outline-none tabular-nums${isLinked ? ' cursor-default' : ''}`;
        }
        if (wrapEl) {
          wrapEl.className = isLinked
            ? 'flex items-center gap-1.5 bg-slate-100/90 border border-slate-200 rounded-lg px-2.5 py-0.5 shrink-0 transition-colors'
            : 'flex items-center gap-1.5 bg-white border border-slate-300 rounded-lg px-2.5 py-0.5 focus-within:border-emerald-500 shrink-0 transition-colors';
          wrapEl.title = isLinked ? cfg.wrapLinkedTitle : '';
        }
      }

      function updateAllCashflowLinkUI() {
        CASHFLOW_LINK_FIELDS.forEach(updateCashflowFieldLinkUI);
      }

      // --- Bemeneti mezők és csúszkák szinkronizálása az állapotból ---
      function syncInputsFromState() {
        syncPurchaseDateSelectors();
        updatePurchaseDateLinkUI();
        document.getElementById('inputPrice').value = formatMft1(state.propertyPrice);
        updatePropertyPriceLinkUI();
        document.getElementById('inputEquity').value = formatMft1(state.equityAmount);
        updateEquityLinkUI();

        document.querySelectorAll('input[name="equityMode"]').forEach(r => {
          r.checked = (r.value === state.equityMode);
        });
        const lblPure = document.getElementById('lblModePure');
        const lblInc = document.getElementById('lblModeInclusive');
        if (state.equityMode === 'pure') {
          lblPure.className = 'flex items-start gap-2 p-2 rounded-lg border cursor-pointer transition bg-white border-emerald-400 ring-1 ring-emerald-400/40';
          lblInc.className = 'flex items-start gap-2 p-2 rounded-lg border cursor-pointer transition bg-white border-slate-200 hover:border-slate-300';
        } else {
          lblInc.className = 'flex items-start gap-2 p-2 rounded-lg border cursor-pointer transition bg-white border-emerald-400 ring-1 ring-emerald-400/40';
          lblPure.className = 'flex items-start gap-2 p-2 rounded-lg border cursor-pointer transition bg-white border-slate-200 hover:border-slate-300';
        }

        document.getElementById('inputRate').value = state.interestRate;
        document.getElementById('sliderRate').value = Math.min(15, state.interestRate);

        document.getElementById('inputTerm').value = state.termYears;
        document.getElementById('sliderTerm').value = Math.min(30, Math.max(0, state.termYears));

        document.getElementById('selectRatePeriod').value = state.ratePeriod;
        document.getElementById('selectMaxBankAge').value = String(state.maxBankAge);
        document.getElementById('inputAge').value = state.buyerAge !== '' && state.buyerAge !== null ? state.buyerAge : '';
        updateAgeLinkUI();
        document.getElementById('inputAppraisalDiscount').value = state.appraisalDiscountPct;

        document.getElementById('inputOfficialIncome').value = String(ftToEftClamped(state.officialIncome, MAX_INCOME_EFT));
        document.getElementById('inputCashIncome').value = String(ftToEftClamped(state.cashIncome, MAX_INCOME_EFT));
        document.getElementById('inputLivingExpenses').value = String(ftToEftClamped(state.livingExpenses, MAX_INCOME_EFT));
        updateAllCashflowLinkUI();
        document.getElementById('inputBankJtmBuffer').value = String(Math.min(70, Math.max(0, Math.round(Number(state.bankJtmBufferPct) || 0))));

        const toggleExtra = document.getElementById('toggleMonthlyExtra');
        const dotExtra = toggleExtra.querySelector('span');
        toggleExtra.setAttribute('aria-checked', String(state.monthlyExtraActive));
        toggleExtra.className = `relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-sky-500 focus:ring-offset-1 ${state.monthlyExtraActive ? 'bg-emerald-500' : 'bg-slate-300'}`;
        dotExtra.className = `pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out ${state.monthlyExtraActive ? 'translate-x-4' : 'translate-x-0'}`;
        document.getElementById('inputMonthlyExtra').value = String(ftToEftClamped(state.monthlyExtraAmount));

        renderOneOffCosts();
      }

      // --- Eseménykezelők bekötése ---
      function bindEvents() {
        const selectPurchaseYear = document.getElementById('selectPurchaseYear');
        const selectPurchaseMonth = document.getElementById('selectPurchaseMonth');
        const handlePurchaseDateManualChange = () => {
          if (state.purchaseDateLinked) return;
          const y = parseInt(selectPurchaseYear.value, 10);
          const m = parseInt(selectPurchaseMonth.value, 10);
          if (Number.isFinite(y)) state.purchaseYear = y;
          if (Number.isFinite(m) && m >= 1 && m <= 12) state.purchaseMonth = m;
          if (state.buyerAgeLinked) {
            state.buyerAge = getLinkedClientAge();
            const ageInput = document.getElementById('inputAge');
            if (ageInput) ageInput.value = state.buyerAge !== '' && state.buyerAge !== null ? state.buyerAge : '';
          }
          recalculate();
        };
        if (selectPurchaseYear) selectPurchaseYear.addEventListener('change', handlePurchaseDateManualChange);
        if (selectPurchaseMonth) selectPurchaseMonth.addEventListener('change', handlePurchaseDateManualChange);

        const btnTogglePurchaseDateLink = document.getElementById('btnTogglePurchaseDateLink');
        if (btnTogglePurchaseDateLink) {
          btnTogglePurchaseDateLink.addEventListener('click', () => {
            state.purchaseDateLinked = !state.purchaseDateLinked;
            if (state.purchaseDateLinked) {
              const linkedDate = getLinkedPurchaseYearMonth();
              state.purchaseYear = linkedDate.year;
              state.purchaseMonth = linkedDate.month;
              if (state.buyerAgeLinked) {
                state.buyerAge = getLinkedClientAge();
              }
              syncInputsFromState();
              recalculate();
            } else {
              updatePurchaseDateLinkUI();
              saveState();
              if (selectPurchaseYear) selectPurchaseYear.focus();
            }
          });
        }

        const inputPrice = document.getElementById('inputPrice');
        inputPrice.addEventListener('input', () => {
          if (state.propertyPriceLinked) return;
          state.propertyPrice = parseMftToFt(inputPrice.value);
          renderOneOffCosts();
          recalculate();
        });
        inputPrice.addEventListener('change', () => {
          if (state.propertyPriceLinked) return;
          state.propertyPrice = parseMftToFt(inputPrice.value);
          inputPrice.value = formatMft1(state.propertyPrice);
          renderOneOffCosts();
          recalculate();
        });

        const btnTogglePropertyPriceLink = document.getElementById('btnTogglePropertyPriceLink');
        if (btnTogglePropertyPriceLink) {
          btnTogglePropertyPriceLink.addEventListener('click', () => {
            state.propertyPriceLinked = !state.propertyPriceLinked;
            if (state.propertyPriceLinked) {
              state.propertyPrice = getLinkedPropertyPriceFt();
              syncInputsFromState();
              recalculate();
            } else {
              updatePropertyPriceLinkUI();
              saveState();
              if (inputPrice) {
                inputPrice.focus();
                inputPrice.select();
              }
            }
          });
        }

        const inputEquity = document.getElementById('inputEquity');
        inputEquity.addEventListener('input', () => {
          if (state.equityLinked) return;
          state.equityAmount = parseMftToFt(inputEquity.value);
          recalculate();
        });
        inputEquity.addEventListener('change', () => {
          if (state.equityLinked) return;
          state.equityAmount = parseMftToFt(inputEquity.value);
          inputEquity.value = formatMft1(state.equityAmount);
          recalculate();
        });

        const btnToggleEquityLink = document.getElementById('btnToggleEquityLink');
        if (btnToggleEquityLink) {
          btnToggleEquityLink.addEventListener('click', () => {
            state.equityLinked = !state.equityLinked;
            if (state.equityLinked) {
              state.equityAmount = getLinkedSavingsEquityFt();
              syncInputsFromState();
              recalculate();
            } else {
              updateEquityLinkUI();
              saveState();
              if (inputEquity) {
                inputEquity.focus();
                inputEquity.select();
              }
            }
          });
        }

        document.querySelectorAll('input[name="equityMode"]').forEach(radio => {
          radio.addEventListener('change', () => {
            state.equityMode = radio.value;
            syncInputsFromState();
            recalculate();
          });
        });

        const inputRate = document.getElementById('inputRate');
        const sliderRate = document.getElementById('sliderRate');
        inputRate.addEventListener('input', () => {
          let val = parseFloat(inputRate.value);
          if (isNaN(val)) val = 0;
          val = Math.min(25, Math.max(0, val));
          state.interestRate = val;
          sliderRate.value = Math.min(15, val);
          recalculate();
        });
        sliderRate.addEventListener('input', () => {
          state.interestRate = Number(sliderRate.value);
          inputRate.value = state.interestRate;
          recalculate();
        });

        const inputTerm = document.getElementById('inputTerm');
        const sliderTerm = document.getElementById('sliderTerm');
        inputTerm.addEventListener('input', () => {
          let val = parseInt(inputTerm.value, 10);
          if (isNaN(val)) val = 0;
          val = Math.min(35, Math.max(0, val));
          state.termYears = val;
          sliderTerm.value = Math.min(30, Math.max(0, val));
          recalculate();
        });
        sliderTerm.addEventListener('input', () => {
          state.termYears = Number(sliderTerm.value);
          inputTerm.value = state.termYears;
          recalculate();
        });

        document.getElementById('selectRatePeriod').addEventListener('change', (e) => {
          state.ratePeriod = e.target.value;
          recalculate();
        });
        document.getElementById('selectMaxBankAge').addEventListener('change', (e) => {
          state.maxBankAge = Number(e.target.value);
          recalculate();
        });
        const inputAge = document.getElementById('inputAge');
        inputAge.addEventListener('input', (e) => {
          if (state.buyerAgeLinked) return;
          if (e.target.value === '') {
            state.buyerAge = '';
          } else {
            state.buyerAge = Math.min(85, Math.max(0, Number(e.target.value) || 0));
          }
          recalculate();
        });
        const btnToggleAgeLink = document.getElementById('btnToggleAgeLink');
        if (btnToggleAgeLink) {
          btnToggleAgeLink.addEventListener('click', () => {
            state.buyerAgeLinked = !state.buyerAgeLinked;
            if (state.buyerAgeLinked) {
              state.buyerAge = getLinkedClientAge();
              syncInputsFromState();
              recalculate();
            } else {
              updateAgeLinkUI();
              saveState();
              if (inputAge) {
                inputAge.focus();
                inputAge.select();
              }
            }
          });
        }
        document.getElementById('inputAppraisalDiscount').addEventListener('input', (e) => {
          state.appraisalDiscountPct = Math.min(50, Math.max(0, Number(e.target.value) || 0));
          recalculate();
        });

        CASHFLOW_LINK_FIELDS.forEach(cfg => {
          const el = document.getElementById(cfg.inputId);
          if (el) {
            el.addEventListener('input', () => {
              if (state[cfg.linkedKey]) return;
              const { digits, num } = parseEftInput(el.value, MAX_INCOME_EFT_DIGITS);
              if (el.value !== digits) el.value = digits;
              state[cfg.stateKey] = num * 1000;
              recalculate();
            });
            el.addEventListener('change', () => {
              if (state[cfg.linkedKey]) return;
              const { num } = parseEftInput(el.value, MAX_INCOME_EFT_DIGITS);
              state[cfg.stateKey] = num * 1000;
              el.value = String(num);
              recalculate();
            });
          }

          const btn = document.getElementById(cfg.btnId);
          if (btn) {
            btn.addEventListener('click', () => {
              state[cfg.linkedKey] = !state[cfg.linkedKey];
              if (state[cfg.linkedKey]) {
                const linkedVals = getLinkedCashflowValues();
                state[cfg.stateKey] = linkedVals[cfg.linkedValKey];
                syncInputsFromState();
                recalculate();
              } else {
                updateCashflowFieldLinkUI(cfg);
                saveState();
                if (el) {
                  el.focus();
                  el.select();
                }
              }
            });
          }
        });

        const inputMonthlyExtraEl = document.getElementById('inputMonthlyExtra');
        inputMonthlyExtraEl.addEventListener('input', () => {
          const { digits, num } = parseEftInput(inputMonthlyExtraEl.value);
          if (inputMonthlyExtraEl.value !== digits) inputMonthlyExtraEl.value = digits;
          state.monthlyExtraAmount = num * 1000;
          recalculate();
        });
        inputMonthlyExtraEl.addEventListener('change', () => {
          const { num } = parseEftInput(inputMonthlyExtraEl.value);
          state.monthlyExtraAmount = num * 1000;
          inputMonthlyExtraEl.value = String(num);
          recalculate();
        });

        const inputBankJtmBuffer = document.getElementById('inputBankJtmBuffer');
        inputBankJtmBuffer.addEventListener('input', () => {
          const digits = String(inputBankJtmBuffer.value || '').replace(/\D/g, '').slice(0, 2);
          const num = Math.min(70, Math.max(0, parseInt(digits, 10) || 0));
          const nextDisplay = digits === '' ? '' : String(num);
          if (inputBankJtmBuffer.value !== nextDisplay) inputBankJtmBuffer.value = nextDisplay;
          state.bankJtmBufferPct = num;
          recalculate();
        });
        inputBankJtmBuffer.addEventListener('change', () => {
          const digits = String(inputBankJtmBuffer.value || '').replace(/\D/g, '').slice(0, 2);
          const num = Math.min(70, Math.max(0, parseInt(digits, 10) || 0));
          state.bankJtmBufferPct = num;
          inputBankJtmBuffer.value = String(num);
          recalculate();
        });

        document.getElementById('toggleMonthlyExtra').addEventListener('click', () => {
          state.monthlyExtraActive = !state.monthlyExtraActive;
          syncInputsFromState();
          recalculate();
        });

        const costsContainer = document.getElementById('oneOffCostsContainer');
        costsContainer.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-action]');
          if (!btn) return;
          const idx = Number(btn.dataset.costIdx);
          const action = btn.dataset.action;
          const item = state.oneOffCosts[idx];
          if (!item) return;

          if (action === 'toggle-active') {
            item.active = !item.active;
            renderOneOffCosts();
            recalculate();
          } else if (action === 'toggle-mode') {
            if (item.mode === 'percent') {
              item._lastPercentValue = Number(item.value) || 0;
              const rawAmt = Math.round(state.propertyPrice * ((Number(item.value) || 0) / 100));
              const eftVal = ftToEftClamped(rawAmt);
              item.value = eftVal * 1000;
              item.mode = 'fixed';
            } else {
              if (state.propertyPrice > 0) {
                item.value = Number(((item.value / state.propertyPrice) * 100).toFixed(2));
              } else if (typeof item._lastPercentValue === 'number') {
                item.value = item._lastPercentValue;
              } else {
                item.value = 0;
              }
              item.mode = 'percent';
            }
            renderOneOffCosts();
            recalculate();
          } else if (action === 'delete') {
            if (isFactoryOneOff(item)) return;
            state.oneOffCosts.splice(idx, 1);
            renderOneOffCosts();
            recalculate();
          }
        });

        costsContainer.addEventListener('change', (e) => {
          const el = e.target.closest('[data-action="toggle-duty-installment"]');
          if (!el) return;
          const idx = Number(el.dataset.costIdx);
          if (state.oneOffCosts[idx]) {
            state.oneOffCosts[idx].payIn12Installments = el.checked;
            recalculate();
          }
        });

        costsContainer.addEventListener('input', (e) => {
          const el = e.target.closest('[data-action]');
          if (!el) return;
          const idx = Number(el.dataset.costIdx);
          const action = el.dataset.action;
          const item = state.oneOffCosts[idx];
          if (!item) return;

          if (action === 'edit-name') {
            if (isFactoryOneOff(item)) return;
            item.name = el.value;
            recalculate();
          } else if (action === 'edit-value') {
            if (item.mode === 'percent') {
              const raw = el.value.replace(',', '.').replace(/[^\d.]/g, '');
              item.value = parseFloat(raw) || 0;
            } else {
              const { digits, num } = parseEftInput(el.value);
              if (el.value !== digits) el.value = digits;
              item.value = num * 1000;
            }
            const card = el.closest('.p-2\\.5');
            if (card) {
              const ftSpan = card.querySelector('[data-cost-computed]');
              if (ftSpan) {
                const amt = getOneOffItemAmount(item, state.propertyPrice);
                const formatted = ftSpan.dataset.costComputed === 'inline'
                  ? formatOneOffInlineAmount(amt)
                  : formatEftVal(amt);
                ftSpan.textContent = formatted;
                if (ftSpan.dataset.costComputed === 'inline' && ftSpan.parentElement && ftSpan.parentElement.parentElement) {
                  ftSpan.parentElement.parentElement.title = `${item.name} (${formatted})`;
                }
              }
            }
            recalculate();
          }
        });

        document.getElementById('btnAddOneOffCost').addEventListener('click', () => {
          state.oneOffCosts.push({
            id: 'custom_' + Date.now(),
            name: 'Egyéb eseti költség',
            builtIn: false,
            active: true,
            mode: 'fixed',
            value: 100000,
            note: ''
          });
          renderOneOffCosts();
          recalculate();
          showToast('Új eseti költségtétel hozzáadva.');
        });
      }

    return {
      init: function() {
        try {
          populatePurchaseDateSelectors();
          bindEvents();
          if (state.purchaseDateLinked) {
            const linkedDate = getLinkedPurchaseYearMonth();
            state.purchaseYear = linkedDate.year;
            state.purchaseMonth = linkedDate.month;
          }
          if (state.propertyPriceLinked) {
            state.propertyPrice = getLinkedPropertyPriceFt();
          }
          if (state.equityLinked) {
            state.equityAmount = getLinkedSavingsEquityFt();
          }
          if (state.buyerAgeLinked) {
            state.buyerAge = getLinkedClientAge();
          }
          const linkedCashflow = getLinkedCashflowValues();
          CASHFLOW_LINK_FIELDS.forEach(cfg => {
            if (state[cfg.linkedKey]) {
              state[cfg.stateKey] = linkedCashflow[cfg.linkedValKey];
            }
          });
          syncInputsFromState();
          recalculate();
          isInitialized = true;
        } catch(e) {
          console.error("HitelModule init error:", e);
        }
      },
      syncAgeFromClient: function() {
        if (!isInitialized) return;
        const targetAge = getLinkedClientAge();
        let changed = false;
        if (state.buyerAgeLinked && Number(state.buyerAge || 0) !== targetAge) {
          state.buyerAge = targetAge;
          changed = true;
        }
        const ageInput = document.getElementById('inputAge');
        if (changed && ageInput) {
          ageInput.value = state.buyerAge !== '' && state.buyerAge !== null ? state.buyerAge : '';
        }
        updateAgeLinkUI();
        if (changed) {
          recalculate();
        }
      },
      syncFromSavings: function(payload, legacyEnd) {
        if (!isInitialized) return;
        const hasObj = payload && typeof payload === 'object';
        const overrideGoalFt = hasObj ? payload.realisticGoalFt : payload;
        const overrideSavingsFt = hasObj ? payload.expectedSavingsFt : undefined;
        const overrideEnd = hasObj ? payload : legacyEnd;
        const targetPriceFt = getLinkedPropertyPriceFt(overrideGoalFt);
        const targetEquityFt = getLinkedSavingsEquityFt(overrideSavingsFt);
        const targetPurchaseDate = getLinkedPurchaseYearMonth(overrideEnd);
        let priceChanged = false;
        let equityChanged = false;
        let dateChanged = false;
        let ageChanged = false;

        if (state.propertyPriceLinked && state.propertyPrice !== targetPriceFt) {
          state.propertyPrice = targetPriceFt;
          priceChanged = true;
        }
        if (state.equityLinked && state.equityAmount !== targetEquityFt) {
          state.equityAmount = targetEquityFt;
          equityChanged = true;
        }
        if (state.purchaseDateLinked && (Number(state.purchaseYear) !== targetPurchaseDate.year || Number(state.purchaseMonth) !== targetPurchaseDate.month)) {
          state.purchaseYear = targetPurchaseDate.year;
          state.purchaseMonth = targetPurchaseDate.month;
          dateChanged = true;
        }
        if (dateChanged && state.buyerAgeLinked) {
          const nextAge = getLinkedClientAge();
          if (Number(state.buyerAge || 0) !== nextAge) {
            state.buyerAge = nextAge;
            ageChanged = true;
          }
        }

        const inputPrice = document.getElementById('inputPrice');
        if (priceChanged && inputPrice) {
          inputPrice.value = formatMft1(state.propertyPrice);
        }
        const inputEquity = document.getElementById('inputEquity');
        if (equityChanged && inputEquity) {
          inputEquity.value = formatMft1(state.equityAmount);
        }
        if (dateChanged) {
          syncPurchaseDateSelectors();
        }
        const ageInput = document.getElementById('inputAge');
        if (ageChanged && ageInput) {
          ageInput.value = state.buyerAge !== '' && state.buyerAge !== null ? state.buyerAge : '';
        }

        updatePropertyPriceLinkUI();
        updateEquityLinkUI();
        updatePurchaseDateLinkUI();
        updateAgeLinkUI();

        if (priceChanged) {
          renderOneOffCosts();
        }
        if (priceChanged || equityChanged || dateChanged || ageChanged) {
          recalculate();
        }
      },
      syncFromCashflow: function(precomputedTotals) {
        if (!isInitialized) return;
        const linkedVals = getLinkedCashflowValues(precomputedTotals);
        let anyChanged = false;
        CASHFLOW_LINK_FIELDS.forEach(cfg => {
          const nextFt = linkedVals[cfg.linkedValKey];
          if (state[cfg.linkedKey] && state[cfg.stateKey] !== nextFt) {
            state[cfg.stateKey] = nextFt;
            const inputEl = document.getElementById(cfg.inputId);
            if (inputEl) {
              inputEl.value = String(ftToEftClamped(state[cfg.stateKey], MAX_INCOME_EFT));
            }
            anyChanged = true;
          }
          updateCashflowFieldLinkUI(cfg);
        });
        if (anyChanged) {
          recalculate();
        }
      },
      applyTransferFromSavings: function(payload) {
        if (!payload || typeof payload !== 'object') return;
        if (Number.isFinite(payload.propertyPrice)) {
          state.propertyPriceLinked = false;
          state.propertyPrice = Math.max(0, Math.round(payload.propertyPrice));
        }
        if (Number.isFinite(payload.equityAmount)) {
          state.equityLinked = false;
          state.equityAmount = Math.max(0, Math.round(payload.equityAmount));
        }
        if (payload.buyerAge !== undefined && payload.buyerAge !== null && Number.isFinite(Number(payload.buyerAge))) {
          state.buyerAgeLinked = false;
          state.buyerAge = Math.min(85, Math.max(0, Math.round(Number(payload.buyerAge))));
        }
        if (Number.isFinite(payload.livingExpenses)) {
          state.livingExpensesLinked = false;
          state.livingExpenses = Math.max(0, Math.round(payload.livingExpenses));
        }
        syncInputsFromState();
        renderOneOffCosts();
        recalculate();
      },
      getState: function() {
        return JSON.parse(JSON.stringify(state));
      },
      getReportData: function() {
        const P = Math.max(0, Number(state.propertyPrice) || 0);
        const E = Math.max(0, Number(state.equityAmount) || 0);
        const rate = Math.max(0, Number(state.interestRate) || 0);
        const term = Math.max(0, Number(state.termYears) || 0);
        const hasAge = state.buyerAge !== '' && state.buyerAge !== null && Number(state.buyerAge) > 0;
        const age = hasAge ? Number(state.buyerAge) : 0;
        const maxAge = Number(state.maxBankAge) || 70;
        const hbeDiscount = Math.min(40, Math.max(0, Number(state.appraisalDiscountPct) || 0));

        let totalOneOffAll = 0;
        let upfrontOneOffCashNeeded = 0;
        let dutyMonthly12 = 0;
        const oneOffComputed = state.oneOffCosts.map(item => {
          const computedFt = getOneOffItemAmount(item, P);
          totalOneOffAll += computedFt;
          if (item.id === 'duty' && item.active && item.payIn12Installments) {
            dutyMonthly12 = Math.round(computedFt / 12);
          } else {
            upfrontOneOffCashNeeded += computedFt;
          }
          return { ...item, computedFt };
        });

        let effectiveEquity = E;
        let loanAmount = 0;
        let totalInitialCash = 0;
        if (state.equityMode === 'pure') {
          effectiveEquity = Math.min(P, E);
          loanAmount = Math.max(0, P - effectiveEquity);
          totalInitialCash = E + upfrontOneOffCashNeeded;
        } else {
          effectiveEquity = Math.max(0, Math.min(P, E - upfrontOneOffCashNeeded));
          loanAmount = Math.max(0, P - effectiveEquity);
          totalInitialCash = E;
        }

        const monthlyInstallment = calcMonthlyInstallment(loanAmount, rate, term);
        const totalMonths = term * 12;
        const totalRepayment = monthlyInstallment * totalMonths;
        const totalInterest = Math.max(0, totalRepayment - loanAmount);

        const hbeAmount = Math.round(P * (1 - hbeDiscount / 100));
        const ltvPricePct = P > 0 ? (loanAmount / P) * 100 : 0;
        const ltvAppraisedPct = hbeAmount > 0 ? (loanAmount / hbeAmount) * 100 : (loanAmount > 0 ? 100 : 0);
        const maxLoanHfm = Math.round(hbeAmount * 0.80);
        const isHfmOk = loanAmount <= maxLoanHfm;

        const officialInc = Math.max(0, Number(state.officialIncome) || 0);
        const cashInc = Math.max(0, Number(state.cashIncome) || 0);
        const mnbJtmLimitPct = getMnbJtmLimitPct(officialInc, state.ratePeriod);
        const bankJtmLimitPct = Math.max(0, Math.min(70, Number(state.bankJtmBufferPct) || 0));
        const actualJtmPct = officialInc > 0 ? (monthlyInstallment / officialInc) * 100 : (monthlyInstallment > 0 ? 999 : 0);
        const maxLegalInstallment = officialInc * (mnbJtmLimitPct / 100);
        const maxLoanCurrentIncome = calcMaxLoanFromInstallment(maxLegalInstallment, rate, term);
        const maxLoanOverall = Math.min(maxLoanHfm, Math.round(maxLoanCurrentIncome));
        const missingFunds = Math.max(0, loanAmount - maxLoanOverall);
        const reqIncomeMnb = mnbJtmLimitPct > 0 ? monthlyInstallment / (mnbJtmLimitPct / 100) : 0;
        const reqIncomeBank = bankJtmLimitPct > 0 ? monthlyInstallment / (bankJtmLimitPct / 100) : 0;
        const isBankJtmOverMnb = bankJtmLimitPct > mnbJtmLimitPct;
        const isJtmMnbOk = actualJtmPct <= mnbJtmLimitPct;
        const isJtmBankOk = isJtmMnbOk && (isBankJtmOverMnb || actualJtmPct <= bankJtmLimitPct);

        const maturityAge = hasAge ? age + term : 0;
        const isAgeOk = !hasAge || maturityAge <= maxAge;
        const maxPossibleTermAtBank = hasAge ? Math.max(0, maxAge - age) : 30;
        const maxPossibleTermAt65 = hasAge ? Math.max(0, 65 - age) : 30;

        const totalRealIncome = officialInc + cashInc;
        const livingExp = Math.max(0, Number(state.livingExpenses) || 0);
        const monthlyExtra = state.monthlyExtraActive ? Math.max(0, Number(state.monthlyExtraAmount) || 0) : 0;
        const totalMonthlyOutflow = livingExp + monthlyInstallment + monthlyExtra + dutyMonthly12;
        const netRealCashflow = totalRealIncome - totalMonthlyOutflow;

        const hfmBadgeText = isHfmOk ? 'MEGFELEL' : 'TÚLLÉPÉS (>80%)';
        const hfmDescText = isHfmOk
          ? `Diszkontált HBÉ érték: ${formatEftVal(hbeAmount)}. A fedezeti arány a 80%-os MNB limit alatt van.`
          : `Diszkontált HBÉ érték: ${formatEftVal(hbeAmount)}. ${formatEftVal(loanAmount - maxLoanHfm)} többlet önerő vagy pótfedezet szükséges!`;
        const jtmBadgeText = isJtmBankOk ? 'MEGFELEL' : (isJtmMnbOk ? 'MNB OK / BANKI HATÁRES.' : 'NEM FELEL MEG');
        const jtmDescText = buildMnbJtmDesc(officialInc, state.ratePeriod, mnbJtmLimitPct, false);
        let ageBadgeText = 'MEGFELEL';
        let ageDescText = `A lejáratkori életkor (${maturityAge} év) minden hazai bank életkori feltételének megfelel.`;
        if (!hasAge) {
          ageBadgeText = 'NINCS MEGADVA';
          ageDescText = `Add meg a születési dátumot az Adatok fülön vagy az életkort vásárláskor (banki limit: ${maxAge} év).`;
        } else if (!isAgeOk) {
          ageBadgeText = `TÚLLÉPI (${maxAge} ÉV)`;
          ageDescText = `A ${maxAge} éves banki korhatár miatt jelenleg legfeljebb ${maxPossibleTermAtBank} év futamidő választható adóstárs nélkül.`;
        } else if (maturityAge > 65) {
          ageBadgeText = 'BANKVÁLASZTÁS FONTOS';
          ageDescText = `A 65 éves limitű bankoknál max. ${maxPossibleTermAt65} év érhető el, míg a ${maxAge} éves limitű bankoknál működik a ${term} év.`;
        }
        const overallStatusText = (isHfmOk && isJtmMnbOk && isAgeOk)
          ? (isJtmBankOk ? 'Hitelképes' : 'Határeset (MNB OK)')
          : 'Nem felel meg';

        return {
          state: JSON.parse(JSON.stringify(state)),
          oneOffComputed,
          metrics: {
            loanAmount, effectiveEquity, totalInitialCash, upfrontOneOffCashNeeded, totalOneOffAll, dutyMonthly12,
            monthlyInstallment, totalMonths, totalRepayment, totalInterest,
            hbeAmount, hbeDiscount, ltvPricePct, ltvAppraisedPct, maxLoanHfm, isHfmOk,
            officialInc, cashInc, livingExp, monthlyExtra, totalRealIncome, netRealCashflow,
            mnbJtmLimitPct, bankJtmLimitPct, isBankJtmOverMnb, actualJtmPct, maxLegalInstallment, maxLoanCurrentIncome, maxLoanOverall, missingFunds,
            reqIncomeMnb, reqIncomeBank, isJtmMnbOk, isJtmBankOk,
            hasAge, age, maxAge, maturityAge, isAgeOk,
            hfmBadgeText, hfmDescText, jtmBadgeText, jtmDescText, ageBadgeText, ageDescText, overallStatusText
          }
        };
      },
      loadState: function(saved) {
        if (!saved) return;
        const blank = createBlankState();
        Object.assign(state, blank, saved);

        const linkedDate = getLinkedPurchaseYearMonth();
        state.purchaseDateLinked = saved.purchaseDateLinked !== false;
        if (state.purchaseDateLinked) {
          state.purchaseYear = linkedDate.year;
          state.purchaseMonth = linkedDate.month;
        } else {
          state.purchaseYear = Number(saved.purchaseYear) || linkedDate.year;
          state.purchaseMonth = Math.min(12, Math.max(1, Number(saved.purchaseMonth) || linkedDate.month));
        }

        state.propertyPriceLinked = saved.propertyPriceLinked !== false;
        if (state.propertyPriceLinked) {
          state.propertyPrice = getLinkedPropertyPriceFt();
        }

        state.equityLinked = saved.equityLinked !== false;
        if (state.equityLinked) {
          state.equityAmount = getLinkedSavingsEquityFt();
        }

        state.buyerAgeLinked = saved.buyerAgeLinked !== false;
        if (state.buyerAgeLinked) {
          state.buyerAge = getLinkedClientAge();
        }

        state.oneOffCosts = normalizeOneOffCosts(state.oneOffCosts);
        state.officialIncome = ftToEftClamped(state.officialIncome, MAX_INCOME_EFT) * 1000;
        state.cashIncome = ftToEftClamped(state.cashIncome, MAX_INCOME_EFT) * 1000;
        state.livingExpenses = ftToEftClamped(state.livingExpenses, MAX_INCOME_EFT) * 1000;
        const linkedCashflow = getLinkedCashflowValues();
        CASHFLOW_LINK_FIELDS.forEach(cfg => {
          state[cfg.linkedKey] = saved[cfg.linkedKey] !== false;
          if (state[cfg.linkedKey]) {
            state[cfg.stateKey] = linkedCashflow[cfg.linkedValKey];
          }
        });
        state.monthlyExtraAmount = ftToEftClamped(state.monthlyExtraAmount) * 1000;
        state.bankJtmBufferPct = Math.min(70, Math.max(0, Math.round(Number(state.bankJtmBufferPct) || 0)));
        populatePurchaseDateSelectors();
        syncInputsFromState();
        renderOneOffCosts();
        recalculate(true);
      },
      resetState: function() {
        const blank = createBlankState();
        Object.assign(state, blank);
        if (state.purchaseDateLinked) {
          const linkedDate = getLinkedPurchaseYearMonth();
          state.purchaseYear = linkedDate.year;
          state.purchaseMonth = linkedDate.month;
        }
        if (state.propertyPriceLinked) {
          state.propertyPrice = getLinkedPropertyPriceFt();
        }
        if (state.equityLinked) {
          state.equityAmount = getLinkedSavingsEquityFt();
        }
        if (state.buyerAgeLinked) {
          state.buyerAge = getLinkedClientAge();
        }
        const linkedCashflow = getLinkedCashflowValues();
        CASHFLOW_LINK_FIELDS.forEach(cfg => {
          if (state[cfg.linkedKey]) {
            state[cfg.stateKey] = linkedCashflow[cfg.linkedValKey];
          }
        });
        populatePurchaseDateSelectors();
        syncInputsFromState();
        renderOneOffCosts();
        recalculate(true);
      }
    };
  })();


      // Globális elérés a fülváltáshoz és az exporthoz
      window.MegtakaritasModule = MegtakaritasModule;
      window.HitelModule = HitelModule;
