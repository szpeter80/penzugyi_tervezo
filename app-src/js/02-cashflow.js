      // Összesítések és KPI-k kiszámítása (kizárólag aktív tételekből, eFt-ban)
      function calculateTotals() {
        let totalIncome = 0;
        let bankAcceptedIncome = 0;
        let nonBankAcceptedIncome = 0;
        let activeIncomeCount = 0;
        const totalIncomeCount = appState.incomes.length;

        appState.incomes.forEach(item => {
          item.frequency = normalizeFrequency(item.frequency);
          if (typeof item.bankAccepted !== 'boolean') {
            item.bankAccepted = true;
          }
          const pAmt = item.periodAmount !== undefined ? item.periodAmount : item.amount;
          item.amount = computeMonthlyPlanEft(pAmt, item.frequency);
          if (item.enabled) {
            activeIncomeCount++;
            const monthlyVal = Math.max(0, Number(item.amount) || 0);
            totalIncome += monthlyVal;
            if (item.bankAccepted !== false) {
              bankAcceptedIncome += monthlyVal;
            } else {
              nonBankAcceptedIncome += monthlyVal;
            }
          }
        });

        let totalExpense = 0;
        let monthlyRegularExpense = 0;
        let sinkingFundExpense = 0;
        let activeExpenseCount = 0;
        let totalExpenseCount = 0;
        let activeGroupCount = 0;

        const groupSummaries = appState.expenseGroups.map((grp, idx) => {
          const palette = GROUP_PALETTE[idx % GROUP_PALETTE.length];
          let grpSum = 0;
          let grpActualSum = 0;
          let grpActualPlannedSum = 0;
          let grpActualFilledCount = 0;
          let grpActiveItems = 0;
          totalExpenseCount += grp.items.length;

          grp.items.forEach(item => {
            item.frequency = normalizeFrequency(item.frequency);
            const pAmt = item.periodAmount !== undefined ? item.periodAmount : item.amount;
            item.amount = computeMonthlyPlanEft(pAmt, item.frequency);
            if (grp.enabled && item.enabled) {
              grpActiveItems++;
              activeExpenseCount++;
              const monthlyVal = Math.max(0, Number(item.amount) || 0);
              grpSum += monthlyVal;
              if (item.frequency === 'monthly') {
                monthlyRegularExpense += monthlyVal;
              } else {
                sinkingFundExpense += monthlyVal;
              }
              if (item.actual !== null && item.actual !== undefined) {
                grpActualFilledCount++;
                grpActualSum += computeMonthlyPlanEft(item.actual, item.frequency);
                grpActualPlannedSum += monthlyVal;
              }
            }
          });

          if (grp.enabled) {
            activeGroupCount++;
          }
          totalExpense += grpSum;

          return {
            id: grp.id,
            name: grp.name || 'Névtelen csoport',
            enabled: grp.enabled,
            sum: grpSum,
            actualSum: grpActualSum,
            actualPlannedSum: grpActualPlannedSum,
            actualFilledCount: grpActualFilledCount,
            activeItems: grpActiveItems,
            totalItems: grp.items.length,
            palette
          };
        });

        const nonSavingsExpense = totalExpense;
        const monthlySavingsGoalEft = Math.max(0, Number(appState.monthlySavingsGoalEft) || 0);
        const totalExpenseWithSavings = nonSavingsExpense + monthlySavingsGoalEft;
        const freeBalance = totalIncome - nonSavingsExpense;
        const inactiveIncomeCount = totalIncomeCount - activeIncomeCount;
        const inactiveExpenseCount = totalExpenseCount - activeExpenseCount;
        const expenseShareOfIncome = totalIncome > 0 ? (totalExpenseWithSavings / totalIncome) * 100 : 0;
        const savingsRate = totalIncome > 0 ? (freeBalance / totalIncome) * 100 : 0;
        const freeAfterSavingsGoal = totalIncome - totalExpenseWithSavings;
        const targetDelta = freeAfterSavingsGoal;

        return {
          totalIncome,
          bankAcceptedIncome,
          nonBankAcceptedIncome,
          activeIncomeCount,
          totalIncomeCount,
          inactiveIncomeCount,
          totalExpense: totalExpenseWithSavings,
          nonSavingsExpense,
          monthlyRegularExpense,
          sinkingFundExpense,
          activeExpenseCount,
          totalExpenseCount,
          inactiveExpenseCount,
          activeGroupCount,
          totalGroupCount: appState.expenseGroups.length,
          groupSummaries,
          freeBalance,
          monthlySavingsGoalEft,
          freeAfterSavingsGoal,
          expenseShareOfIncome,
          savingsRate,
          targetDelta
        };
      }

      // KPI kártyák, részösszegek és vizuális sáv frissítése
      function updateSummaryUI() {
        const totals = calculateTotals();

        // 1. KPI: Aktív havi bevétel összesen
        document.getElementById('kpiIncomeValue').textContent = formatEft(totals.totalIncome);
        const incomeWarningEl = document.getElementById('kpiIncomeInactiveWarning');
        if (totals.inactiveIncomeCount > 0) {
          incomeWarningEl.textContent = `Figyelem: ${totals.inactiveIncomeCount} bevételi tétel kikapcsolva.`;
          incomeWarningEl.classList.remove('hidden');
        } else {
          incomeWarningEl.classList.add('hidden');
        }

        // 2. KPI: Aktív havi kiadás összesen (fix Megtakarítási cél + Hónapban elköltve + Perselybe tenni későbbre)
        document.getElementById('kpiExpenseValue').textContent = formatEft(totals.totalExpense);
        const expSavingsGoalEl = document.getElementById('kpiExpenseSavingsGoal');
        if (expSavingsGoalEl) expSavingsGoalEl.textContent = formatEft(totals.monthlySavingsGoalEft);
        const expMonthlyRegEl = document.getElementById('kpiExpenseMonthlyRegular');
        if (expMonthlyRegEl) expMonthlyRegEl.textContent = formatEft(totals.monthlyRegularExpense);
        const expSinkingEl = document.getElementById('kpiExpenseSinkingFund');
        if (expSinkingEl) expSinkingEl.textContent = formatEft(totals.sinkingFundExpense);

        // Fix Megtakarítási cél sor szinkronizálása (ha nem aktív beviteli mező)
        const fixedSavingsPlanInput = document.querySelector('input[data-savings-goal-plan="1"]');
        if (fixedSavingsPlanInput && document.activeElement !== fixedSavingsPlanInput) {
          fixedSavingsPlanInput.value = String(totals.monthlySavingsGoalEft);
        }

        // 3. KPI: Havi szabad egyenleg (+ kikapcsolt kiadási tétel jelzés legalul)
        const freeValEl = document.getElementById('kpiFreeValue');
        const freeAccentEl = document.getElementById('kpiFreeAccent');

        freeValEl.textContent = formatSignedEft(totals.freeAfterSavingsGoal);
        if (totals.freeAfterSavingsGoal >= 0) {
          freeValEl.className = 'text-lg sm:text-2xl xl:text-[28px] font-bold text-emerald-700 tracking-tight whitespace-nowrap';
          freeAccentEl.className = 'absolute top-0 left-0 w-1.5 h-full bg-emerald-500';
        } else {
          freeValEl.className = 'text-lg sm:text-2xl xl:text-[28px] font-bold text-rose-600 tracking-tight whitespace-nowrap';
          freeAccentEl.className = 'absolute top-0 left-0 w-1.5 h-full bg-rose-600';
        }

        const expenseWarningEl = document.getElementById('kpiExpenseInactiveWarning');
        if (expenseWarningEl) {
          const warningTextEl = expenseWarningEl.querySelector('[data-warning-text="1"]') || expenseWarningEl;
          if (totals.inactiveExpenseCount > 0) {
            warningTextEl.textContent = `Figyelem: ${totals.inactiveExpenseCount} kiadási tétel kikapcsolva.`;
            expenseWarningEl.classList.remove('hidden');
          } else {
            expenseWarningEl.classList.add('hidden');
          }
        }

        // Csoportfejlécek tervezett havi összegének és tény eltérésének frissítése
        totals.groupSummaries.forEach(gs => {
          const titleEl = document.querySelector(`[data-group-title="${gs.id}"]`);
          if (titleEl) titleEl.innerHTML = formatExpenseGroupHeaderHtml(gs);
        });

        // Kapcsolt havi megtakarítás és fedezeti státusz élő szinkronizálása
        if (window.MegtakaritasModule && typeof window.MegtakaritasModule.syncFromCashflow === 'function') {
          window.MegtakaritasModule.syncFromCashflow(totals);
        }

        // Lakáshitel kalkulátor kapcsolt jövedelem és megélhetési kiadás mezőinek élő szinkronizálása
        if (window.HitelModule && typeof window.HitelModule.syncFromCashflow === 'function') {
          window.HitelModule.syncFromCashflow(totals);
        }
      }

      // Toggle Switch HTML sablon
      function renderToggleSwitch(checked, dataAttr, ariaLabel) {
        return `
          <button type="button" role="switch" aria-checked="${checked ? 'true' : 'false'}" aria-label="${escapeHtml(ariaLabel)}"
            ${dataAttr}
            class="relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-sky-500 focus:ring-offset-1 ${
              checked ? 'bg-emerald-500' : 'bg-slate-300'
            }">
            <span class="pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out ${
              checked ? 'translate-x-4' : 'translate-x-0'
            }"></span>
          </button>
        `;
      }

      // Drag & Drop fogantyú HTML sablon (húzáshoz és billentyűzetes sorrendezéshez)
      function renderDragHandleHtml(kind, ariaLabel, titleText, extraClass = '') {
        return `
          <button type="button" data-drag-handle="${kind}"
            title="${escapeHtml(titleText)}" aria-label="${escapeHtml(ariaLabel)}"
            class="no-print cashflow-drag-handle w-5 h-7 flex items-center justify-center shrink-0 rounded-md text-slate-300 hover:text-slate-600 hover:bg-slate-200/75 focus:outline-none focus:ring-2 focus:ring-sky-500/40 transition ${extraClass}">
            <svg class="w-4 h-4 pointer-events-none" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <circle cx="5.5" cy="3.5" r="1.25" />
              <circle cx="10.5" cy="3.5" r="1.25" />
              <circle cx="5.5" cy="8" r="1.25" />
              <circle cx="10.5" cy="8" r="1.25" />
              <circle cx="5.5" cy="12.5" r="1.25" />
              <circle cx="10.5" cy="12.5" r="1.25" />
            </svg>
          </button>
        `;
      }

      // Új bevételi sor hozzáadása és fókuszálása
      function addNewIncomeItem() {
        const newId = generateId('inc');
        appState.incomes.push({
          id: newId,
          enabled: true,
          name: '',
          frequency: 'monthly',
          periodAmount: 0,
          amount: 0,
          actual: null,
          note: '',
          bankAccepted: true
        });
        saveState();
        renderAll();

        const row = document.querySelector(`[data-income-id="${newId}"]`);
        if (row) {
          const nameInput = row.querySelector('[data-field="name"]');
          if (nameInput) nameInput.focus();
        }
      }

      // 1. Blokk renderelése: Bevételek (eFt)
      function renderIncomes() {
        const container = document.getElementById('incomeListContainer');
        const tableHeader = document.getElementById('incomeTableHeader');

        if (appState.incomes.length === 0) {
          if (tableHeader) tableHeader.classList.add('lg:hidden');
          container.innerHTML = `
            <div class="p-8 text-center bg-slate-50/40 space-y-3">
              <div class="w-10 h-10 rounded-xl bg-sky-50 border border-sky-200/80 text-sky-600 flex items-center justify-center mx-auto">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                </svg>
              </div>
              <div class="space-y-1">
                <p class="text-sm font-bold text-slate-800">Nincs rögzített tétel</p>
                <p class="text-xs text-slate-500">Rögzítsd az ügyfél bevételi forrásait ezer forintban (eFt).</p>
              </div>
              <div>
                <button type="button" data-action="empty-add-income"
                  class="no-print inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 hover:text-slate-900 border border-slate-200 hover:border-slate-300 shadow-2xs transition cursor-pointer">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
                  </svg>
                  <span>Új bevételi tétel</span>
                </button>
              </div>
            </div>
          `;
          return;
        }

        if (tableHeader) tableHeader.classList.remove('lg:hidden');

        container.innerHTML = appState.incomes.map(item => {
          item.frequency = normalizeFrequency(item.frequency);
          const periodVal = item.periodAmount !== undefined ? item.periodAmount : item.amount;
          item.amount = computeMonthlyPlanEft(periodVal, item.frequency);
          const amountTextClass = item.enabled
            ? 'text-slate-900'
            : 'line-through text-slate-400';
          const isMonthlyFreq = item.frequency === 'monthly';
          const monthlyPlanClass = getMonthlyPlanDisplayClass(item.enabled, item.frequency);
          const actualVal = (item.actual !== null && item.actual !== undefined) ? item.actual : '';
          const variance = computeVarianceMeta(periodVal, item.actual, 'income', item.frequency);
          const rowClass = getCashflowRowClass(item.enabled, 'income');
          const actualInputClass = getActualInputClass(item.enabled, variance.tone);
          const isBankAccepted = item.bankAccepted !== false;
          const bankBtnLabel = isBankAccepted ? 'Banki elfogadott' : 'Bank nem fogadja el';
          const bankBtnTitle = isBankAccepted
            ? 'Banki elfogadott jövedelem — beleszámít a JTM-be (Jövedelemarányos Törlesztőrészlet Mutató): a bank az igazolt nettó jövedelmek alapján számolja a maximálisan vállalható havi törlesztőrészletet (jellemzően 50% / 60% limit). Kattints az átváltáshoz.'
            : 'Bank nem fogadja el — a JTM-be (Jövedelemarányos Törlesztőrészlet Mutató) 0 eFt-tal számít bele, így a hivatalos hitelbírálatnál nem növeli a felvehető hitelösszeget, de a valós háztartási cash-flow-ban teljes összeggel megjelenik. Kattints az átváltáshoz.';
          const bankBtnClass = !item.enabled
            ? 'w-full min-h-[34px] inline-flex items-center justify-center px-2 py-1 rounded-lg border text-xs font-semibold transition cursor-pointer whitespace-nowrap bg-slate-100 text-slate-400 border-slate-200 line-through'
            : (isBankAccepted
              ? 'w-full min-h-[34px] inline-flex items-center justify-center px-2 py-1 rounded-lg border text-xs font-semibold transition cursor-pointer whitespace-nowrap bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200/90'
              : 'w-full min-h-[34px] inline-flex items-center justify-center px-2 py-1 rounded-lg border text-xs font-semibold transition cursor-pointer whitespace-nowrap bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200/90');

          return `
            <div data-income-id="${item.id}"
              class="${rowClass}">
              
              <!-- Mobil/tablet 1. sor: Fogantyú + Kapcsoló + Megnevezés + Törlés (lg+ nézetben lg:contents) -->
              <div class="flex items-center gap-1.5 sm:gap-2 lg:contents">
                <!-- 0. Sorrendező fogantyú -->
                ${renderDragHandleHtml('income', `${item.name || 'Bevételi tétel'} sorrendjének átrendezése (húzással vagy fel/le nyíllal)`, 'Sorrend átrendezése húzással')}

                <!-- 1. Engedélyezés / tiltás kapcsoló -->
                <div class="w-9 lg:w-12 flex items-center justify-center shrink-0">
                  ${renderToggleSwitch(item.enabled, 'data-action="toggle-income"', `${item.name || 'Bevételi tétel'} engedélyezése`)}
                </div>

                <!-- 2. Név -->
                <div class="flex-1 min-w-0 xl:flex-none xl:w-[17%] shrink-0">
                  <input type="text" data-field="name" value="${escapeHtml(item.name)}"
                    placeholder="Bevétel megnevezése..."
                    class="w-full bg-transparent hover:bg-white/75 focus:bg-white text-sm sm:text-base font-semibold text-slate-900 px-1.5 sm:px-2 py-1.5 rounded-lg border border-transparent hover:border-slate-200 focus:border-sky-500 focus:outline-none transition" />
                </div>

                <!-- Mobil/tablet törlés gomb -->
                <div class="lg:hidden shrink-0 no-print">
                  <button type="button" data-action="delete-income" title="Tétel törlése" aria-label="Bevételi tétel törlése"
                    class="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </div>
              </div>

              <!-- Mobil/tablet 2. sor: Gyakoriság + Terv + Tény + Havi terv (álló mobilon 1 oszlopban egymás alatt, lg+ nézetben lg:contents) -->
              <div class="grid grid-cols-1 sm:grid-cols-4 landscape:grid-cols-4 gap-2 lg:contents">
                <!-- 3a. Gyakoriság -->
                <div class="lg:w-[106px] shrink-0">
                  <span class="lg:hidden block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">Gyakoriság</span>
                  <select data-field="frequency" aria-label="Bevétel gyakorisága"
                    class="w-full bg-white hover:bg-slate-50 focus:bg-white text-xs sm:text-[13px] font-semibold text-slate-700 px-2 py-1.5 min-h-[34px] rounded-lg border border-slate-200/90 focus:border-sky-500 focus:outline-none transition cursor-pointer">
                    ${renderFrequencyOptionsHtml(item.frequency)}
                  </select>
                </div>

                <!-- 3b. Terv (eFt, a választott gyakoriság tervezett összege) -->
                <div class="lg:w-[92px] shrink-0">
                  <span class="lg:hidden block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">Terv</span>
                  <div class="relative flex items-center">
                    <input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="${MAX_PERIOD_DIGITS}" autocomplete="off" data-field="periodAmount" value="${periodVal}"
                      aria-label="Bevétel tervezett összege a választott gyakoriságra ezer forintban"
                      class="w-full bg-slate-50/80 hover:bg-slate-100/80 focus:bg-white text-sm sm:text-[15px] font-bold text-right pl-1.5 pr-7 sm:pr-8 py-1.5 rounded-lg border border-slate-200/80 focus:border-sky-500 focus:outline-none transition tabular-nums ${amountTextClass}" />
                    <span class="absolute right-1.5 sm:right-2 text-[11px] font-semibold text-slate-400 pointer-events-none">eFt</span>
                  </div>
                </div>

                <!-- 3c. Tény (eFt, a Terv-vel azonos gyakoriságú valós mért adat, szín jelzi a jót/rosszat) -->
                <div class="lg:w-[92px] shrink-0">
                  <span class="lg:hidden block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">Tény</span>
                  <div class="relative flex items-center">
                    <input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="${MAX_ACTUAL_DIGITS}" autocomplete="off" data-field="actual" value="${actualVal}" placeholder="—"
                      title="${escapeHtml(variance.title)}"
                      aria-label="Bevétel tényleges összege a választott gyakoriságra ezer forintban"
                      class="${actualInputClass}" />
                    <span class="absolute right-1.5 sm:right-2 text-[11px] font-semibold text-slate-400 pointer-events-none">eFt</span>
                  </div>
                </div>

                <!-- 3d. Havi terv (csak nem havi gyakoriságnál jelenik meg) -->
                <div data-monthly-plan-wrap="1" class="${isMonthlyFreq ? 'hidden lg:block ' : ''}lg:w-[86px] shrink-0">
                  <span data-monthly-plan-label="1" class="lg:hidden block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5 ${isMonthlyFreq ? 'hidden' : ''}">Havi terv</span>
                  <div data-monthly-plan="1" title="${isMonthlyFreq ? '' : 'A gyakoriságból automatikusan havira számolt terv'}"
                    class="${monthlyPlanClass}">${isMonthlyFreq ? '' : formatEft(item.amount)}</div>
                </div>
              </div>

              <!-- 3e. Banki elfogadás (JTM) kattintható kijelző -->
              <div class="w-full lg:w-[148px] shrink-0">
                <span class="lg:hidden block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">Banki elfogadás (JTM)</span>
                <button type="button" data-action="toggle-income-bank" aria-pressed="${isBankAccepted ? 'true' : 'false'}"
                  title="${escapeHtml(bankBtnTitle)}"
                  aria-label="${escapeHtml(`${item.name || 'Bevételi tétel'}: ${bankBtnLabel} – kattints az átváltáshoz`)}"
                  class="${bankBtnClass}">
                  ${bankBtnLabel}
                </button>
              </div>

              <!-- 4. Hosszabb szöveges megjegyzés (tablet nézetben a vezérlők alatt külön sorban, xl+ asztali nézetben az oszlopok mellett) -->
              <div class="w-full lg:order-last lg:basis-full lg:pl-[5.25rem] lg:pr-12 xl:order-none xl:basis-auto xl:w-auto xl:pl-0 xl:pr-0 xl:flex-1 min-w-0">
                <textarea rows="1" data-field="note"
                  placeholder="Megjegyzés, számítási mód, stb"
                  class="note-field w-full bg-transparent hover:bg-white/75 focus:bg-white text-sm sm:text-[15px] text-slate-600 focus:text-slate-900 px-2 py-1.5 rounded-lg border border-transparent hover:border-slate-200 focus:border-sky-500 focus:outline-none transition">${escapeHtml(item.note)}</textarea>
              </div>

              <!-- 5. Desktop törlés gomb -->
              <div class="hidden lg:flex w-10 items-center justify-center shrink-0 no-print">
                <button type="button" data-action="delete-income" title="Tétel törlése" aria-label="Bevételi tétel törlése"
                  class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer">
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                </button>
              </div>
            </div>
          `;
        }).join('');
      }

      // Fix, nem törölhető és nem kikapcsolható első elem a Kiadások blokkon belül: Rendszeres befektetés
      function renderFixedSavingsGoalCardHtml() {
        const goalVal = Math.max(0, Number(appState.monthlySavingsGoalEft) || 0);
        const actualVal = (appState.monthlySavingsGoalActual !== null && appState.monthlySavingsGoalActual !== undefined)
          ? appState.monthlySavingsGoalActual
          : '';
        const noteVal = typeof appState.monthlySavingsGoalNote === 'string'
          ? appState.monthlySavingsGoalNote
          : DEFAULT_SAVINGS_GOAL_NOTE;
        const variance = computeVarianceMeta(goalVal, appState.monthlySavingsGoalActual, 'savings', 'monthly');
        const actualInputClass = getActualInputClass(true, variance.tone);

        return `
          <div data-savings-goal-card="1" class="rounded-2xl border border-slate-300 bg-slate-50/75 shadow-2xs overflow-hidden">
            <div class="hidden lg:flex items-center gap-2.5 px-4 sm:px-5 py-1.5 bg-slate-100/90 border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <div class="w-5 shrink-0 no-print" aria-hidden="true"></div>
              <div class="w-12 text-center shrink-0">Fix</div>
              <div class="flex-1 min-w-0 xl:flex-none xl:w-[19%] shrink-0 px-2">Megnevezés</div>
              <div class="w-[106px] shrink-0 px-1.5">Gyakoriság</div>
              <div class="w-[92px] shrink-0 text-right pr-2">Terv</div>
              <div class="w-[92px] shrink-0 text-right pr-2">Tény</div>
              <div class="w-[86px] shrink-0 text-right pr-2">Havi terv</div>
              <div class="hidden xl:block flex-1 min-w-0 px-2">Megjegyzés</div>
              <div class="w-10 text-center shrink-0 no-print"></div>
            </div>
            <div data-savings-goal-row="1" class="${CASHFLOW_ROW_BASE_CLASS} bg-white/85">
              <!-- Mobil/tablet 1. sor: Fix jelölés + Megnevezés (lg+ nézetben lg:contents) -->
              <div class="flex items-center gap-1.5 sm:gap-2 lg:contents">
                <div class="hidden lg:block w-5 shrink-0 no-print" aria-hidden="true"></div>
                <div class="w-9 lg:w-12 flex items-center justify-center shrink-0" title="Fix, nem kikapcsolható és nem törölhető tétel">
                  <svg class="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
                  </svg>
                </div>

                <div class="flex-1 min-w-0 xl:flex-none xl:w-[19%] shrink-0">
                  <div class="w-full text-sm sm:text-base font-bold text-slate-900 px-1.5 sm:px-2 py-1.5 select-none">
                    Rendszeres befektetés
                  </div>
                </div>
              </div>

              <!-- Mobil/tablet 2. sor: Gyakoriság + Terv + Tény + Havi terv (álló mobilon 1 oszlopban egymás alatt, lg+ nézetben lg:contents) -->
              <div class="grid grid-cols-1 sm:grid-cols-4 landscape:grid-cols-4 gap-2 lg:contents">
                <div class="lg:w-[106px] shrink-0">
                  <span class="lg:hidden block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">Gyakoriság</span>
                  <div class="w-full bg-slate-100/90 text-xs sm:text-[13px] font-semibold text-slate-600 px-2.5 py-1.5 min-h-[34px] rounded-lg border border-slate-200/80 flex items-center select-none">
                    Havi
                  </div>
                </div>

                <div class="lg:w-[92px] shrink-0">
                  <span class="lg:hidden block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">Terv</span>
                  <div class="relative flex items-center">
                    <input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="${MAX_PERIOD_DIGITS}" autocomplete="off" data-field="periodAmount" data-savings-goal-plan="1" value="${goalVal}"
                      aria-label="Rendszeres befektetés tervezett havi összege ezer forintban"
                      class="w-full bg-white hover:bg-slate-50 focus:bg-white text-sm sm:text-[15px] font-bold text-right text-slate-900 pl-1.5 pr-7 sm:pr-8 py-1.5 rounded-lg border border-slate-300 focus:border-slate-700 focus:outline-none transition tabular-nums" />
                    <span class="absolute right-1.5 sm:right-2 text-[11px] font-semibold text-slate-400 pointer-events-none">eFt</span>
                  </div>
                </div>

                <div class="lg:w-[92px] shrink-0">
                  <span class="lg:hidden block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">Tény</span>
                  <div class="relative flex items-center">
                    <input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="${MAX_ACTUAL_DIGITS}" autocomplete="off" data-field="actual" data-savings-goal-actual="1" value="${actualVal}" placeholder="—"
                      title="${escapeHtml(variance.title)}"
                      aria-label="Rendszeres befektetés tényleges havi összege ezer forintban"
                      class="${actualInputClass}" />
                    <span class="absolute right-1.5 sm:right-2 text-[11px] font-semibold text-slate-400 pointer-events-none">eFt</span>
                  </div>
                </div>

                <div class="hidden lg:block lg:w-[86px] shrink-0">
                  <div data-monthly-plan="1" class="${getMonthlyPlanDisplayClass(true, 'monthly')}"></div>
                </div>
              </div>

              <!-- 4. Megjegyzés (tablet nézetben a vezérlők alatt külön sorban, xl+ asztali nézetben az oszlopok mellett) -->
              <div class="w-full lg:order-last lg:basis-full lg:pl-[5.25rem] lg:pr-12 xl:order-none xl:basis-auto xl:w-auto xl:pl-0 xl:pr-0 xl:flex-1 min-w-0">
                <textarea rows="1" data-field="note" data-savings-goal-note="1"
                  placeholder="Megjegyzés, számítási mód, stb"
                  class="note-field w-full bg-transparent hover:bg-white/75 focus:bg-white text-sm sm:text-[15px] text-slate-600 focus:text-slate-900 px-2 py-1.5 rounded-lg border border-transparent hover:border-slate-200 focus:border-slate-700 focus:outline-none transition">${escapeHtml(noteVal)}</textarea>
              </div>

              <!-- 5. Üres művelet oszlop (nem törölhető) -->
              <div class="hidden lg:flex w-10 items-center justify-center shrink-0 no-print"></div>
            </div>
          </div>
        `;
      }

      function getFixedGroupCount() {
        let count = 0;
        for (let i = 0; i < appState.expenseGroups.length; i++) {
          if (isFixedExpenseGroup(appState.expenseGroups[i])) count++;
          else break;
        }
        return count;
      }

      function getLeadingCarLinkedCount(group) {
        if (!group || !Array.isArray(group.items)) return 0;
        let count = 0;
        for (let i = 0; i < group.items.length; i++) {
          if (isCarLinkedExpenseItem(group.items[i])) count++;
          else break;
        }
        return count;
      }

      function renderCarLinkButtonHtml(item, padClass = 'p-1.5') {
        const isLinked = item && item.linked !== false;
        const btnCls = isLinked
          ? `${padClass} inline-flex items-center justify-center rounded-lg text-slate-700 bg-slate-200/80 hover:bg-slate-200 border border-slate-300/90 transition cursor-pointer`
          : `${padClass} inline-flex items-center justify-center rounded-lg text-slate-400 bg-white hover:text-slate-700 hover:bg-slate-100 border border-slate-200 transition cursor-pointer`;
        const title = isLinked
          ? 'Összekapcsolva a Gépjármű költségtervezővel – kattints a leválasztáshoz (kézi szerkesztéshez)'
          : 'Kézi szerkesztés – kattints a Gépjármű költségtervezővel való visszakapcsoláshoz';
        const ariaLabel = `${item.name || 'Gépjármű tétel'} kapcsolatának váltása a Gépjármű költségtervezővel`;
        const svgPath = isLinked
          ? '<path stroke-linecap="round" stroke-linejoin="round" d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" />'
          : '<path stroke-linecap="round" stroke-linejoin="round" d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" /><path stroke-linecap="round" stroke-linejoin="round" d="M4 4l16 16" />';
        return `
          <button type="button" data-action="toggle-car-link" aria-pressed="${isLinked ? 'true' : 'false'}"
            title="${escapeHtml(title)}" aria-label="${escapeHtml(ariaLabel)}"
            class="${btnCls}">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.1" viewBox="0 0 24 24" aria-hidden="true">
              ${svgPath}
            </svg>
          </button>
        `;
      }

      // Élő szinkron: Gépjármű költségtervező sarokszámai -> Közlekedés 4 linkelt kiadási sora
      function syncCashflowFromGepjarmu(options = {}) {
        if (!window.GepjarmuModule || typeof window.GepjarmuModule.getCashflowSummary !== 'function') {
          return false;
        }
        const summary = window.GepjarmuModule.getCashflowSummary();
        if (!summary || !appState || !Array.isArray(appState.expenseGroups)) return false;

        const transportGroup = appState.expenseGroups.find(g => g && g.systemKey === 'transport');
        if (!transportGroup || !Array.isArray(transportGroup.items)) return false;

        let changed = false;
        transportGroup.items.forEach((item) => {
          if (!isCarLinkedExpenseItem(item) || item.linked === false) return;
          const spec = CAR_LINK_SPEC_MAP[item.carLinkKey];
          if (!spec) return;
          const nextPeriod = Math.min(MAX_PERIOD_AMOUNT, Math.max(0, Math.round(Number(summary[spec.summaryField]) || 0)));
          const nextFreq = spec.frequency;
          const nextAmount = computeMonthlyPlanEft(nextPeriod, nextFreq);
          if (item.periodAmount !== nextPeriod || item.frequency !== nextFreq || item.amount !== nextAmount) {
            item.periodAmount = nextPeriod;
            item.frequency = nextFreq;
            item.amount = nextAmount;
            changed = true;
          }

          if (!options.skipRender) {
            const rowEl = document.querySelector(`[data-expense-id="${item.id}"]`);
            if (rowEl) {
              const periodInput = rowEl.querySelector('input[data-field="periodAmount"]');
              if (periodInput && periodInput.value !== String(nextPeriod)) {
                periodInput.value = String(nextPeriod);
              }
              const freqSelect = rowEl.querySelector('select[data-field="frequency"]');
              if (freqSelect && freqSelect.value !== nextFreq) {
                freqSelect.value = nextFreq;
              }
              updateRowActualFeedback(rowEl, item.periodAmount, item.amount, item.actual, 'expense', true && item.enabled, item.frequency);
            }
          }
        });

        if (changed && !options.skipRender) {
          updateSummaryUI();
        }
        if (changed && !options.skipSave && !isHydratingState) {
          saveState();
        }
        return changed;
      }
      window.syncCashflowFromGepjarmu = syncCashflowFromGepjarmu;

      // 2. Blokk renderelése: Kiadások (eFt) csoportosítva
      function renderExpenseGroups() {
        const container = document.getElementById('expenseGroupsContainer');
        const fixedSavingsCardHtml = renderFixedSavingsGoalCardHtml();

        if (appState.expenseGroups.length === 0) {
          container.innerHTML = fixedSavingsCardHtml + `
            <div class="p-8 rounded-2xl border-2 border-dashed border-slate-200 bg-white text-center space-y-3">
              <div class="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center mx-auto">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                </svg>
              </div>
              <div class="space-y-1">
                <p class="text-sm font-bold text-slate-800">Nincs rögzített tétel</p>
                <p class="text-xs text-slate-500">Hozz létre kiadási csoportokat (pl. Lakhatás, Közlekedés, Megélhetés) és vegyél fel tételeket.</p>
              </div>
              <div>
                <button type="button" data-action="empty-add-group"
                  class="no-print inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 hover:text-slate-900 border border-slate-200 hover:border-slate-300 shadow-2xs transition cursor-pointer">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
                  </svg>
                  <span>Új kiadási csoport</span>
                </button>
              </div>
            </div>
          `;
          return;
        }

        container.innerHTML = fixedSavingsCardHtml + appState.expenseGroups.map((group) => {
          const isFixedGroup = isFixedExpenseGroup(group);
          const isGroupEnabled = isFixedGroup ? true : group.enabled;
          const isCollapsed = Boolean(group.collapsed);

          const groupCardClass = isGroupEnabled
            ? 'bg-white border-slate-200/95 shadow-2xs'
            : 'bg-slate-100/80 border-slate-200 opacity-65';

          const itemsHtml = group.items.length === 0
            ? `<div class="px-5 py-4 text-sm text-slate-400 italic">Ebben a csoportban még nincs tétel. Kattints a <strong class="text-slate-600">+ Új kiadási tétel</strong> gombra.</div>`
            : group.items.map(item => {
                const isCarRow = isCarLinkedExpenseItem(item);
                const isCarLinked = isCarRow && item.linked !== false;
                if (isCarLinked) {
                  item.frequency = CAR_LINK_SPEC_MAP[item.carLinkKey].frequency;
                } else {
                  item.frequency = normalizeFrequency(item.frequency);
                }
                const periodVal = item.periodAmount !== undefined ? item.periodAmount : item.amount;
                item.amount = computeMonthlyPlanEft(periodVal, item.frequency);
                const isItemEffectivelyActive = isGroupEnabled && item.enabled;
                const amtClass = isItemEffectivelyActive
                  ? 'text-slate-900'
                  : 'line-through text-slate-400';
                const isMonthlyFreq = item.frequency === 'monthly';
                const monthlyPlanClass = getMonthlyPlanDisplayClass(isItemEffectivelyActive, item.frequency);
                const actualVal = (item.actual !== null && item.actual !== undefined) ? item.actual : '';
                const variance = computeVarianceMeta(periodVal, item.actual, 'expense', item.frequency);
                const rowClass = getCashflowRowClass(isItemEffectivelyActive, 'expense');
                const actualInputClass = getActualInputClass(isItemEffectivelyActive, variance.tone);
                const freqClass = isCarLinked
                  ? 'w-full bg-slate-100/90 text-xs sm:text-[13px] font-semibold text-slate-500 px-2 py-1.5 min-h-[34px] rounded-lg border border-slate-200 cursor-not-allowed transition'
                  : 'w-full bg-white hover:bg-slate-50 focus:bg-white text-xs sm:text-[13px] font-semibold text-slate-700 px-2 py-1.5 min-h-[34px] rounded-lg border border-slate-200/90 focus:border-sky-500 focus:outline-none transition cursor-pointer';
                const periodInputClass = isCarLinked
                  ? `w-full bg-slate-100/90 text-sm sm:text-[15px] font-bold text-right pl-1.5 pr-7 sm:pr-8 py-1.5 rounded-lg border border-slate-200 focus:outline-none cursor-default transition tabular-nums ${amtClass}`
                  : `w-full bg-slate-50/80 hover:bg-slate-100/80 focus:bg-white text-sm sm:text-[15px] font-bold text-right pl-1.5 pr-7 sm:pr-8 py-1.5 rounded-lg border border-slate-200/80 focus:border-sky-500 focus:outline-none transition tabular-nums ${amtClass}`;

                return `
                  <div data-expense-id="${item.id}" data-group-id="${group.id}"${isCarRow ? ` data-car-link-key="${item.carLinkKey}" data-car-linked="${isCarLinked ? '1' : '0'}"` : ''}
                    class="${rowClass}">
                    
                    <!-- Mobil/tablet 1. sor: Fogantyú + Kapcsoló + Megnevezés + Művelet (lg+ nézetben lg:contents) -->
                    <div class="flex items-center gap-1.5 sm:gap-2 lg:contents">
                      <!-- 0. Sorrendező fogantyú (linkelt gépjármű soroknál rögzített pozíció) -->
                      ${isCarRow
                        ? '<div class="hidden lg:block w-5 shrink-0 no-print" aria-hidden="true"></div>'
                        : renderDragHandleHtml('expense', `${item.name || 'Kiadási tétel'} sorrendjének átrendezése (húzással vagy fel/le nyíllal)`, 'Sorrend átrendezése vagy áthelyezés másik csoportba húzással')}

                      <!-- 1. Engedélyezés / tiltás kapcsoló -->
                      <div class="w-9 lg:w-12 flex items-center justify-center shrink-0">
                        ${renderToggleSwitch(item.enabled, 'data-action="toggle-expense"', `${item.name || 'Kiadási tétel'} engedélyezése`)}
                      </div>

                      <!-- 2. Név -->
                      <div class="flex-1 min-w-0 xl:flex-none xl:w-[19%] shrink-0">
                        <input type="text" data-field="name" value="${escapeHtml(item.name)}"
                          placeholder="Kiadás megnevezése..."
                          class="w-full bg-transparent hover:bg-white/75 focus:bg-white text-sm sm:text-base font-semibold text-slate-900 px-1.5 sm:px-2 py-1.5 rounded-lg border border-transparent hover:border-slate-200 focus:border-sky-500 focus:outline-none transition" />
                      </div>

                      <!-- Mobil/tablet művelet gomb (törlés vagy link kapcsoló) -->
                      <div class="lg:hidden shrink-0 no-print">
                        ${isCarRow
                          ? renderCarLinkButtonHtml(item, 'p-1')
                          : `<button type="button" data-action="delete-expense" title="Tétel törlése" aria-label="Kiadási tétel törlése"
                              class="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer">
                              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                            </button>`}
                      </div>
                    </div>

                    <!-- Mobil/tablet 2. sor: Gyakoriság + Terv + Tény + Havi terv (álló mobilon 1 oszlopban egymás alatt, lg+ nézetben lg:contents) -->
                    <div class="grid grid-cols-1 sm:grid-cols-4 landscape:grid-cols-4 gap-2 lg:contents">
                      <!-- 3a. Gyakoriság -->
                      <div class="lg:w-[106px] shrink-0">
                        <span class="lg:hidden block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">Gyakoriság</span>
                        <select data-field="frequency" aria-label="Kiadás gyakorisága"${isCarLinked ? ' disabled title="A gyakoriság a Gépjármű költségtervezőhöz van kapcsolva"' : ''}
                          class="${freqClass}">
                          ${renderFrequencyOptionsHtml(item.frequency)}
                        </select>
                      </div>

                      <!-- 3b. Terv (eFt, a választott gyakoriság tervezett összege) -->
                      <div class="lg:w-[92px] shrink-0">
                        <span class="lg:hidden block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">Terv</span>
                        <div class="relative flex items-center">
                          <input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="${MAX_PERIOD_DIGITS}" autocomplete="off" data-field="periodAmount" value="${periodVal}"${isCarLinked ? ' readonly title="Automatikusan átvéve a Gépjármű költségtervezőből – a jobb oldali lánc ikonnal leválasztható"' : ''}
                            aria-label="Kiadás tervezett összege a választott gyakoriságra ezer forintban"
                            class="${periodInputClass}" />
                          <span class="absolute right-1.5 sm:right-2 text-[11px] font-semibold text-slate-400 pointer-events-none">eFt</span>
                        </div>
                      </div>

                      <!-- 3c. Tény (eFt, a Terv-vel azonos gyakoriságú valós mért adat, szín jelzi a jót/rosszat) -->
                      <div class="lg:w-[92px] shrink-0">
                        <span class="lg:hidden block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">Tény</span>
                        <div class="relative flex items-center">
                          <input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="${MAX_ACTUAL_DIGITS}" autocomplete="off" data-field="actual" value="${actualVal}" placeholder="—"
                            title="${escapeHtml(variance.title)}"
                            aria-label="Kiadás tényleges összege a választott gyakoriságra ezer forintban"
                            class="${actualInputClass}" />
                          <span class="absolute right-1.5 sm:right-2 text-[11px] font-semibold text-slate-400 pointer-events-none">eFt</span>
                        </div>
                      </div>

                      <!-- 3d. Havi terv (csak nem havi gyakoriságnál jelenik meg) -->
                      <div data-monthly-plan-wrap="1" class="${isMonthlyFreq ? 'hidden lg:block ' : ''}lg:w-[86px] shrink-0">
                        <span data-monthly-plan-label="1" class="lg:hidden block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5 ${isMonthlyFreq ? 'hidden' : ''}">Havi terv</span>
                        <div data-monthly-plan="1" title="${isMonthlyFreq ? '' : 'A gyakoriságból automatikusan havira számolt terv'}"
                          class="${monthlyPlanClass}">${isMonthlyFreq ? '' : formatEft(item.amount)}</div>
                      </div>
                    </div>

                    <!-- 4. Hosszabb szöveges megjegyzés / Számítás alapja (tablet nézetben a vezérlők alatt külön sorban, xl+ asztali nézetben az oszlopok mellett) -->
                    <div class="w-full lg:order-last lg:basis-full lg:pl-[5.25rem] lg:pr-12 xl:order-none xl:basis-auto xl:w-auto xl:pl-0 xl:pr-0 xl:flex-1 min-w-0">
                      <textarea rows="1" data-field="note"
                        placeholder="Megjegyzés, számítási mód, stb"
                        class="note-field w-full bg-transparent hover:bg-white/75 focus:bg-white text-sm sm:text-[15px] text-slate-600 focus:text-slate-900 px-2 py-1.5 rounded-lg border border-transparent hover:border-slate-200 focus:border-sky-500 focus:outline-none transition">${escapeHtml(item.note)}</textarea>
                    </div>

                    <!-- 5. Desktop művelet oszlop (törlés vagy Gépjármű link kapcsoló) -->
                    <div class="hidden lg:flex w-10 items-center justify-center shrink-0 no-print">
                      ${isCarRow
                        ? renderCarLinkButtonHtml(item, 'p-1.5')
                        : `<button type="button" data-action="delete-expense" title="Tétel törlése" aria-label="Kiadási tétel törlése"
                            class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer">
                            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                              <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>`}
                    </div>
                  </div>
                `;
              }).join('');

          return `
            <div data-group-card="${group.id}" data-group-id="${group.id}"${group.systemKey ? ` data-system-key="${group.systemKey}"` : ''} class="rounded-2xl border overflow-hidden transition ${groupCardClass}">
              <!-- Csoport fejléc -->
              <div data-group-header="${group.id}" class="px-3 sm:px-5 py-2.5 bg-slate-100/90 border-b border-slate-200/90 flex flex-wrap items-center justify-between gap-2 sm:gap-2.5">
                
                <!-- Bal oldal: (nem fix csoportnál fogantyú és kapcsoló), összecsukás/kinyitás, szerkeszthető csoportnév -->
                <div class="flex flex-wrap items-center gap-2 sm:gap-2.5 flex-1 min-w-0">
                  ${isFixedGroup ? '' : renderDragHandleHtml('group', `${group.name || 'Kiadási csoport'} sorrendjének átrendezése (húzással vagy fel/le nyíllal)`, 'Csoport sorrendjének átrendezése húzással', 'text-slate-400 hover:text-slate-700 -ml-1')}
                  ${isFixedGroup ? '' : renderToggleSwitch(isGroupEnabled, 'data-action="toggle-group"', `${group.name || 'Csoport'} összes tételének engedélyezése`)}

                  <button type="button" data-action="toggle-collapse" title="${isCollapsed ? 'Csoport kinyitása' : 'Csoport összecsukása'}"
                    aria-label="Csoport összecsukása vagy kinyitása"
                    class="no-print p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition cursor-pointer">
                    <svg class="w-4 h-4 transform transition-transform duration-200 ${isCollapsed ? '-rotate-90' : 'rotate-0'}"
                      fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>

                  <div class="flex items-center min-w-0 gap-1">
                    <span data-group-title="${group.id}" class="text-sm sm:text-base font-bold text-slate-900">${escapeHtml(group.name)} (tervezett havi 0 eFt)</span>
                    <button type="button" data-action="edit-group-name" title="Csoportnév szerkesztése" aria-label="Csoportnév szerkesztése"
                      class="no-print p-1 rounded-md text-slate-400 hover:text-sky-700 hover:bg-white/80 transition cursor-pointer shrink-0">
                      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true">
                        <path stroke-linecap="round" stroke-linejoin="round" d="m16.862 4.487 2.651 2.651M4 20l4.5-1 10.8-10.8a1.875 1.875 0 0 0-2.65-2.65L5.85 16.35 4 20Z" />
                      </svg>
                    </button>
                    <div data-group-name-editor="${group.id}" class="hidden">
                      <input type="text" data-field="group-name" value="${escapeHtml(group.name)}"
                        placeholder="Kiadási csoport neve..."
                        class="w-full sm:w-56 bg-white text-sm sm:text-base font-bold text-slate-900 px-2 py-1 rounded-lg border border-sky-300 focus:outline-none focus:ring-2 focus:ring-sky-500/20" />
                    </div>
                  </div>

                  <button type="button" data-action="add-expense-to-group"
                    class="no-print inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 hover:text-slate-900 border border-slate-200 hover:border-slate-300 shadow-2xs transition cursor-pointer">
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
                    </svg>
                    <span>Új kiadási tétel</span>
                  </button>
                </div>

                ${isFixedGroup ? '' : `
                <!-- Jobb oldal: Csoport törlése -->
                <div class="flex items-center gap-2.5 sm:gap-3 flex-wrap ml-auto">
                  <button type="button" data-action="delete-group" title="Csoport törlése" aria-label="Kiadási csoport törlése"
                    class="no-print p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition cursor-pointer">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </div>`}
              </div>

              <!-- Csoport tartalma (Oszlopfejlécek + Sorok) -->
              <div class="${isCollapsed ? 'hidden' : 'block'}">
                ${group.items.length > 0 ? `
                  <div class="hidden lg:flex items-center gap-2.5 px-4 sm:px-5 py-1.5 bg-slate-50/90 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <div class="w-5 shrink-0 no-print" aria-hidden="true"></div>
                    <div class="w-12 text-center shrink-0">Aktív</div>
                    <div class="flex-1 min-w-0 xl:flex-none xl:w-[19%] shrink-0 px-2">Kiadás megnevezése</div>
                    <div class="w-[106px] shrink-0 px-1.5">Gyakoriság</div>
                    <div class="w-[92px] shrink-0 text-right pr-2">Terv</div>
                    <div class="w-[92px] shrink-0 text-right pr-2">Tény</div>
                    <div class="w-[86px] shrink-0 text-right pr-2">Havi terv</div>
                    <div class="hidden xl:block flex-1 min-w-0 px-2">Megjegyzés</div>
                    <div class="w-10 text-center shrink-0 no-print">Művelet</div>
                  </div>
                ` : ''}
                <div data-group-items-list="${group.id}" class="divide-y divide-slate-100">
                  ${itemsHtml}
                </div>
              </div>
            </div>
          `;
        }).join('');
      }

      // Teljes felület újrarenderelése
      function renderAll() {
        syncClientNameUI();
        renderIncomes();
        renderExpenseGroups();
        updateSummaryUI();
        autoResizeAllTextareas();
      }

      // Új kiadási csoport létrehozása
      function createNewExpenseGroup() {
        const newGroupId = generateId('grp');
        const newItemId = generateId('exp');

        appState.expenseGroups.push({
          id: newGroupId,
          name: 'Új kiadási csoport',
          enabled: true,
          collapsed: false,
          items: [
            {
              id: newItemId,
              enabled: true,
              name: '',
              frequency: 'monthly',
              periodAmount: 0,
              amount: 0,
              actual: null,
              note: ''
            }
          ]
        });

        saveState();
        renderAll();

        const groupCard = document.querySelector(`[data-group-id="${newGroupId}"]`);
        if (groupCard) {
          groupCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
          const nameInput = groupCard.querySelector('[data-field="group-name"]');
          if (nameInput) {
            nameInput.focus();
            nameInput.select();
          }
        }
      }

      // --- ESEMÉNYKEZELŐK: 1. Bevételek ---
      document.getElementById('btnAddIncome').addEventListener('click', addNewIncomeItem);

      function resetIncomeActuals() {
        const hasAny = (appState.incomes || []).some(item => item.actual !== null && item.actual !== undefined);
        if (!hasAny) {
          showInfoToast('Nincs kitöltött tény adat a bevételeknél.');
          return;
        }
        const snapshot = cloneData(appState);
        appState.incomes.forEach(item => {
          item.actual = null;
        });
        saveState();
        renderAll();
        triggerUndoBanner(snapshot, 'Bevételek tény adatai nullázva.');
      }

      function resetExpenseActuals() {
        const hasSavingsActual = appState.monthlySavingsGoalActual !== null && appState.monthlySavingsGoalActual !== undefined;
        const hasAny = hasSavingsActual || (appState.expenseGroups || []).some(group =>
          (group.items || []).some(item => item.actual !== null && item.actual !== undefined)
        );
        if (!hasAny) {
          showInfoToast('Nincs kitöltött tény adat a kiadásoknál.');
          return;
        }
        const snapshot = cloneData(appState);
        appState.monthlySavingsGoalActual = null;
        appState.expenseGroups.forEach(group => {
          (group.items || []).forEach(item => {
            item.actual = null;
          });
        });
        saveState();
        renderAll();
        triggerUndoBanner(snapshot, 'Kiadások tény adatai nullázva.');
      }

      document.getElementById('btnResetIncomeActuals').addEventListener('click', resetIncomeActuals);
      document.getElementById('btnResetExpenseActuals').addEventListener('click', resetExpenseActuals);

      const incomeContainer = document.getElementById('incomeListContainer');

      incomeContainer.addEventListener('click', (e) => {
        const actionEl = e.target.closest('[data-action]');
        if (!actionEl) return;
        const action = actionEl.dataset.action;

        if (action === 'empty-add-income') {
          addNewIncomeItem();
          return;
        }

        const row = actionEl.closest('[data-income-id]');
        if (!row) return;
        const id = row.dataset.incomeId;
        const idx = appState.incomes.findIndex(x => x.id === id);
        if (idx === -1) return;

        if (action === 'toggle-income') {
          appState.incomes[idx].enabled = !appState.incomes[idx].enabled;
          saveState();
          renderAll();
        } else if (action === 'toggle-income-bank') {
          appState.incomes[idx].bankAccepted = (appState.incomes[idx].bankAccepted === false);
          saveState();
          renderAll();
        } else if (action === 'delete-income') {
          const snapshot = cloneData(appState);
          const deletedName = appState.incomes[idx].name || 'Bevételi tétel';
          appState.incomes.splice(idx, 1);
          saveState();
          renderAll();
          triggerUndoBanner(snapshot, `Törölve: „${deletedName}”`);
        }
      });

      incomeContainer.addEventListener('input', (e) => {
        const fieldEl = e.target.closest('[data-field]');
        if (!fieldEl) return;
        const row = fieldEl.closest('[data-income-id]');
        if (!row) return;
        const item = appState.incomes.find(x => x.id === row.dataset.incomeId);
        if (!item) return;

        const field = fieldEl.dataset.field;
        if (field === 'name') {
          item.name = fieldEl.value;
        } else if (field === 'periodAmount') {
          const sanitized = sanitizeCashflowAmount(fieldEl.value, MAX_PERIOD_DIGITS, MAX_PERIOD_AMOUNT);
          if (fieldEl.value !== sanitized.display) {
            fieldEl.value = sanitized.display;
          }
          item.periodAmount = sanitized.numeric;
          item.amount = computeMonthlyPlanEft(item.periodAmount, item.frequency);
          updateRowActualFeedback(row, item.periodAmount, item.amount, item.actual, 'income', item.enabled, item.frequency);
          updateSummaryUI();
        } else if (field === 'actual') {
          const sanitized = sanitizeOptionalCashflowAmount(fieldEl.value, MAX_ACTUAL_DIGITS, MAX_ACTUAL_AMOUNT);
          if (fieldEl.value !== sanitized.display) {
            fieldEl.value = sanitized.display;
          }
          item.actual = sanitized.numeric;
          updateRowActualFeedback(row, item.periodAmount, item.amount, item.actual, 'income', item.enabled, item.frequency);
        } else if (field === 'note') {
          item.note = fieldEl.value;
          autoResizeTextarea(fieldEl);
        }
        saveState();
      });

      incomeContainer.addEventListener('change', (e) => {
        const fieldEl = e.target.closest('select[data-field="frequency"]');
        if (!fieldEl) return;
        const row = fieldEl.closest('[data-income-id]');
        if (!row) return;
        const item = appState.incomes.find(x => x.id === row.dataset.incomeId);
        if (!item) return;
        item.frequency = normalizeFrequency(fieldEl.value);
        item.amount = computeMonthlyPlanEft(item.periodAmount, item.frequency);
        updateRowActualFeedback(row, item.periodAmount, item.amount, item.actual, 'income', item.enabled, item.frequency);
        updateSummaryUI();
        saveState();
      });

      incomeContainer.addEventListener('focusout', (e) => {
        if (e.target.matches('input[data-field="periodAmount"]') && e.target.value === '') {
          e.target.value = '0';
        }
      });

      incomeContainer.addEventListener('keydown', (e) => {
        if (e.target.matches('input[data-field="periodAmount"], input[data-field="actual"]')) {
          enforceDigitsOnlyKeydown(e);
          return;
        }
        if (e.target.matches('textarea.note-field') && e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          e.target.blur();
        }
      });

      incomeContainer.addEventListener('beforeinput', (e) => {
        if (e.target.matches('input[data-field="periodAmount"], input[data-field="actual"]')) {
          enforceDigitsOnlyBeforeInput(e);
        }
      });

      incomeContainer.addEventListener('paste', (e) => {
        if (e.target.matches('input[data-field="periodAmount"]')) {
          handleDigitsOnlyPaste(e, MAX_PERIOD_DIGITS);
        } else if (e.target.matches('input[data-field="actual"]')) {
          handleDigitsOnlyPaste(e, MAX_ACTUAL_DIGITS);
        }
      });

      // --- ESEMÉNYKEZELŐK: 2. Kiadások (Csoportok és tételek) ---
      document.getElementById('btnBlockAddGroup').addEventListener('click', createNewExpenseGroup);

      const groupsContainer = document.getElementById('expenseGroupsContainer');

      groupsContainer.addEventListener('click', (e) => {
        const actionEl = e.target.closest('[data-action]');
        if (!actionEl) return;
        const action = actionEl.dataset.action;

        if (action === 'empty-add-group') {
          createNewExpenseGroup();
          return;
        }

        const groupCard = actionEl.closest('[data-group-id]');
        if (!groupCard) return;
        const groupId = groupCard.dataset.groupId;
        const gIdx = appState.expenseGroups.findIndex(g => g.id === groupId);
        if (gIdx === -1) return;
        const group = appState.expenseGroups[gIdx];

        if (action === 'toggle-group') {
          if (isFixedExpenseGroup(group)) return;
          group.enabled = !group.enabled;
          saveState();
          renderAll();
        } else if (action === 'toggle-collapse') {
          group.collapsed = !group.collapsed;
          saveState();
          renderAll();
        } else if (action === 'edit-group-name') {
          const titleEl = groupCard.querySelector(`[data-group-title="${groupId}"]`);
          const editButton = groupCard.querySelector('[data-action="edit-group-name"]');
          const editor = groupCard.querySelector(`[data-group-name-editor="${groupId}"]`);
          const nameInput = editor && editor.querySelector('[data-field="group-name"]');
          if (!titleEl || !editButton || !editor || !nameInput) return;
          titleEl.classList.add('hidden');
          editButton.classList.add('hidden');
          editor.classList.remove('hidden');
          nameInput.focus();
          nameInput.select();
          nameInput.addEventListener('blur', () => {
            editor.classList.add('hidden');
            titleEl.classList.remove('hidden');
            editButton.classList.remove('hidden');
            updateSummaryUI();
          }, { once: true });
          nameInput.addEventListener('keydown', event => {
            if (event.key === 'Enter') {
              event.preventDefault();
              nameInput.blur();
            }
          }, { once: true });
        } else if (action === 'add-expense-to-group') {
          const newExpId = generateId('exp');
          group.collapsed = false;
          group.items.push({
            id: newExpId,
            enabled: true,
            name: '',
            frequency: 'monthly',
            periodAmount: 0,
            amount: 0,
            actual: null,
            note: ''
          });
          saveState();
          renderAll();

          const expRow = document.querySelector(`[data-expense-id="${newExpId}"]`);
          if (expRow) {
            const nameInput = expRow.querySelector('[data-field="name"]');
            if (nameInput) nameInput.focus();
          }
        } else if (action === 'delete-group') {
          if (isFixedExpenseGroup(group)) return;
          const snapshot = cloneData(appState);
          const grpName = group.name || 'Kiadási csoport';
          appState.expenseGroups.splice(gIdx, 1);
          saveState();
          renderAll();
          triggerUndoBanner(snapshot, `Csoport törölve: „${grpName}”`);
        } else if (action === 'toggle-expense') {
          const expRow = actionEl.closest('[data-expense-id]');
          if (!expRow) return;
          const item = group.items.find(i => i.id === expRow.dataset.expenseId);
          if (!item) return;
          item.enabled = !item.enabled;
          saveState();
          renderAll();
        } else if (action === 'toggle-car-link') {
          const expRow = actionEl.closest('[data-expense-id]');
          if (!expRow) return;
          const item = group.items.find(i => i.id === expRow.dataset.expenseId);
          if (!item || !isCarLinkedExpenseItem(item)) return;
          const nextLinked = item.linked === false;
          item.linked = nextLinked;
          if (nextLinked) {
            syncCashflowFromGepjarmu({ skipRender: true, skipSave: true });
          }
          saveState();
          renderAll();
        } else if (action === 'delete-expense') {
          const expRow = actionEl.closest('[data-expense-id]');
          if (!expRow) return;
          const iIdx = group.items.findIndex(i => i.id === expRow.dataset.expenseId);
          if (iIdx === -1) return;
          if (isCarLinkedExpenseItem(group.items[iIdx])) return;
          const snapshot = cloneData(appState);
          const itemName = group.items[iIdx].name || 'Kiadási tétel';
          group.items.splice(iIdx, 1);
          saveState();
          renderAll();
          triggerUndoBanner(snapshot, `Tétel törölve: „${itemName}”`);
        }
      });

      groupsContainer.addEventListener('input', (e) => {
        const fieldEl = e.target.closest('[data-field]');
        if (!fieldEl) return;
        const field = fieldEl.dataset.field;

        const savingsRow = fieldEl.closest('[data-savings-goal-row="1"]');
        if (savingsRow) {
          if (field === 'periodAmount') {
            const sanitized = sanitizeCashflowAmount(fieldEl.value, MAX_PERIOD_DIGITS, MAX_PERIOD_AMOUNT);
            if (fieldEl.value !== sanitized.display) {
              fieldEl.value = sanitized.display;
            }
            appState.monthlySavingsGoalEft = sanitized.numeric;
            updateRowActualFeedback(savingsRow, appState.monthlySavingsGoalEft, appState.monthlySavingsGoalEft, appState.monthlySavingsGoalActual, 'savings', true, 'monthly');
            updateSummaryUI();
          } else if (field === 'actual') {
            const sanitized = sanitizeOptionalCashflowAmount(fieldEl.value, MAX_ACTUAL_DIGITS, MAX_ACTUAL_AMOUNT);
            if (fieldEl.value !== sanitized.display) {
              fieldEl.value = sanitized.display;
            }
            appState.monthlySavingsGoalActual = sanitized.numeric;
            updateRowActualFeedback(savingsRow, appState.monthlySavingsGoalEft, appState.monthlySavingsGoalEft, appState.monthlySavingsGoalActual, 'savings', true, 'monthly');
            updateSummaryUI();
          } else if (field === 'note') {
            appState.monthlySavingsGoalNote = fieldEl.value;
            autoResizeTextarea(fieldEl);
          }
          saveState();
          return;
        }

        const groupCard = fieldEl.closest('[data-group-id]');
        if (!groupCard) return;
        const group = appState.expenseGroups.find(g => g.id === groupCard.dataset.groupId);
        if (!group) return;

        if (field === 'group-name') {
          group.name = fieldEl.value;
          updateSummaryUI();
          saveState();
          return;
        }

        const expRow = fieldEl.closest('[data-expense-id]');
        if (!expRow) return;
        const item = group.items.find(i => i.id === expRow.dataset.expenseId);
        if (!item) return;

        if (field === 'name') {
          item.name = fieldEl.value;
        } else if (field === 'periodAmount') {
          if (isCarLinkedExpenseItem(item) && item.linked !== false) return;
          const sanitized = sanitizeCashflowAmount(fieldEl.value, MAX_PERIOD_DIGITS, MAX_PERIOD_AMOUNT);
          if (fieldEl.value !== sanitized.display) {
            fieldEl.value = sanitized.display;
          }
          item.periodAmount = sanitized.numeric;
          item.amount = computeMonthlyPlanEft(item.periodAmount, item.frequency);
          updateRowActualFeedback(expRow, item.periodAmount, item.amount, item.actual, 'expense', group.enabled && item.enabled, item.frequency);
          updateSummaryUI();
        } else if (field === 'actual') {
          const sanitized = sanitizeOptionalCashflowAmount(fieldEl.value, MAX_ACTUAL_DIGITS, MAX_ACTUAL_AMOUNT);
          if (fieldEl.value !== sanitized.display) {
            fieldEl.value = sanitized.display;
          }
          item.actual = sanitized.numeric;
          updateRowActualFeedback(expRow, item.periodAmount, item.amount, item.actual, 'expense', group.enabled && item.enabled, item.frequency);
          updateSummaryUI();
        } else if (field === 'note') {
          item.note = fieldEl.value;
          autoResizeTextarea(fieldEl);
        }
        saveState();
      });

      groupsContainer.addEventListener('change', (e) => {
        const fieldEl = e.target.closest('select[data-field="frequency"]');
        if (!fieldEl) return;
        const groupCard = fieldEl.closest('[data-group-id]');
        if (!groupCard) return;
        const group = appState.expenseGroups.find(g => g.id === groupCard.dataset.groupId);
        if (!group) return;
        const expRow = fieldEl.closest('[data-expense-id]');
        if (!expRow) return;
        const item = group.items.find(i => i.id === expRow.dataset.expenseId);
        if (!item) return;
        if (isCarLinkedExpenseItem(item) && item.linked !== false) return;

        item.frequency = normalizeFrequency(fieldEl.value);
        item.amount = computeMonthlyPlanEft(item.periodAmount, item.frequency);
        updateRowActualFeedback(expRow, item.periodAmount, item.amount, item.actual, 'expense', group.enabled && item.enabled, item.frequency);
        updateSummaryUI();
        saveState();
      });

      groupsContainer.addEventListener('focusout', (e) => {
        if (e.target.matches('input[data-field="periodAmount"]') && !e.target.readOnly && e.target.value === '') {
          e.target.value = '0';
        }
      });

      groupsContainer.addEventListener('keydown', (e) => {
        if (e.target.matches('input[data-field="periodAmount"], input[data-field="actual"]')) {
          enforceDigitsOnlyKeydown(e);
          return;
        }
        if (e.target.matches('textarea.note-field') && e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          e.target.blur();
        }
      });

      groupsContainer.addEventListener('beforeinput', (e) => {
        if (e.target.matches('input[data-field="periodAmount"], input[data-field="actual"]')) {
          enforceDigitsOnlyBeforeInput(e);
        }
      });

      groupsContainer.addEventListener('paste', (e) => {
        if (e.target.matches('input[data-field="periodAmount"]')) {
          handleDigitsOnlyPaste(e, MAX_PERIOD_DIGITS);
        } else if (e.target.matches('input[data-field="actual"]')) {
          handleDigitsOnlyPaste(e, MAX_ACTUAL_DIGITS);
        }
      });

      // --- DRAG & DROP (ÉS BILLENTYŰZETES) SORRENDEZÉS: Bevételek, Kiadási csoportok és Kiadási tételek ---
      (function initCashflowDragAndDrop() {
        const DRAG_THRESHOLD_PX = 5;
        let dragState = null;

        function createGhostEl(label, metaText) {
          const ghost = document.createElement('div');
          ghost.className = 'cashflow-drag-ghost flex items-center gap-2.5 px-3 py-2 max-w-[min(420px,calc(100vw-24px))]';
          ghost.innerHTML = `
            <svg class="w-4 h-4 text-sky-600 shrink-0" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <circle cx="5.5" cy="3.5" r="1.25" />
              <circle cx="10.5" cy="3.5" r="1.25" />
              <circle cx="5.5" cy="8" r="1.25" />
              <circle cx="10.5" cy="8" r="1.25" />
              <circle cx="5.5" cy="12.5" r="1.25" />
              <circle cx="10.5" cy="12.5" r="1.25" />
            </svg>
            <span class="text-sm font-bold text-slate-900 truncate">${escapeHtml(label)}</span>
            ${metaText ? `<span class="ml-auto shrink-0 text-xs font-semibold text-slate-500 tabular-nums pl-2">${escapeHtml(metaText)}</span>` : ''}
          `;
          document.body.appendChild(ghost);
          return ghost;
        }

        function createIndicatorEl() {
          const el = document.createElement('div');
          el.className = 'cashflow-drop-indicator hidden';
          document.body.appendChild(el);
          return el;
        }

        function clearHighlightedGroup() {
          if (dragState && dragState.highlightedGroupEl) {
            dragState.highlightedGroupEl.classList.remove('cashflow-drop-group-highlight');
            dragState.highlightedGroupEl = null;
          }
        }

        function positionGhost(clientX, clientY) {
          if (!dragState || !dragState.ghostEl) return;
          const rect = dragState.ghostEl.getBoundingClientRect();
          const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
          const maxTop = Math.max(8, window.innerHeight - rect.height - 8);
          const x = Math.min(maxLeft, Math.max(8, clientX - 24));
          const y = Math.min(maxTop, Math.max(8, clientY - rect.height / 2));
          dragState.ghostEl.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
        }

        function showIndicatorLine(left, width, top) {
          if (!dragState || !dragState.indicatorEl) return;
          const clampedLeft = Math.max(6, left);
          const clampedWidth = Math.max(40, Math.min(width, window.innerWidth - clampedLeft - 6));
          const clampedTop = Math.max(6, Math.min(window.innerHeight - 6, top));
          dragState.indicatorEl.style.left = `${Math.round(clampedLeft)}px`;
          dragState.indicatorEl.style.width = `${Math.round(clampedWidth)}px`;
          dragState.indicatorEl.style.top = `${Math.round(clampedTop - 1.5)}px`;
          dragState.indicatorEl.classList.remove('hidden');
        }

        function hideIndicatorLine() {
          if (dragState && dragState.indicatorEl) {
            dragState.indicatorEl.classList.add('hidden');
          }
        }

        function updateDropTarget(clientY) {
          if (!dragState || !dragState.active) return;
          clearHighlightedGroup();

          if (dragState.kind === 'income') {
            const rows = Array.from(incomeContainer.querySelectorAll('[data-income-id]'));
            if (rows.length === 0) {
              hideIndicatorLine();
              dragState.targetIdx = null;
              return;
            }
            let targetIdx = rows.length;
            for (let i = 0; i < rows.length; i++) {
              const r = rows[i].getBoundingClientRect();
              if (clientY < r.top + r.height / 2) {
                targetIdx = i;
                break;
              }
            }
            dragState.targetIdx = targetIdx;
            const containerRect = incomeContainer.getBoundingClientRect();
            const lineY = targetIdx < rows.length
              ? rows[targetIdx].getBoundingClientRect().top
              : rows[rows.length - 1].getBoundingClientRect().bottom;
            showIndicatorLine(containerRect.left + 8, containerRect.width - 16, lineY);
            return;
          }

          if (dragState.kind === 'group') {
            const cards = Array.from(groupsContainer.querySelectorAll('[data-group-card]'));
            if (cards.length === 0) {
              hideIndicatorLine();
              dragState.targetIdx = null;
              return;
            }
            const minGroupIdx = Math.min(cards.length, getFixedGroupCount());
            let targetIdx = cards.length;
            for (let i = minGroupIdx; i < cards.length; i++) {
              const r = cards[i].getBoundingClientRect();
              if (clientY < r.top + r.height / 2) {
                targetIdx = i;
                break;
              }
            }
            if (targetIdx < minGroupIdx) targetIdx = minGroupIdx;
            dragState.targetIdx = targetIdx;
            const refRect = cards[Math.min(targetIdx, cards.length - 1)].getBoundingClientRect();
            let lineY;
            if (targetIdx === 0) {
              lineY = cards[0].getBoundingClientRect().top - 8;
            } else if (targetIdx === cards.length) {
              lineY = cards[cards.length - 1].getBoundingClientRect().bottom + 8;
            } else {
              const prevRect = cards[targetIdx - 1].getBoundingClientRect();
              const nextRect = cards[targetIdx].getBoundingClientRect();
              lineY = (prevRect.bottom + nextRect.top) / 2;
            }
            showIndicatorLine(refRect.left + 4, refRect.width - 8, lineY);
            return;
          }

          if (dragState.kind === 'expense') {
            const cards = Array.from(groupsContainer.querySelectorAll('[data-group-card]'));
            if (cards.length === 0) {
              hideIndicatorLine();
              dragState.targetGroupId = null;
              dragState.targetIdx = null;
              return;
            }

            let targetCard = null;
            let minDist = Infinity;
            for (const card of cards) {
              const r = card.getBoundingClientRect();
              if (clientY >= r.top && clientY <= r.bottom) {
                targetCard = card;
                break;
              }
              const dist = clientY < r.top ? (r.top - clientY) : (clientY - r.bottom);
              if (dist < minDist) {
                minDist = dist;
                targetCard = card;
              }
            }
            if (!targetCard) {
              hideIndicatorLine();
              return;
            }

            const targetGroupId = targetCard.dataset.groupCard;
            const targetGroup = appState.expenseGroups.find(g => g.id === targetGroupId);
            if (!targetGroup) return;

            dragState.targetGroupId = targetGroupId;
            const minExpenseIdx = getLeadingCarLinkedCount(targetGroup);

            if (targetGroup.collapsed || targetGroup.items.length === 0) {
              hideIndicatorLine();
              targetCard.classList.add('cashflow-drop-group-highlight');
              dragState.highlightedGroupEl = targetCard;
              dragState.targetIdx = Math.max(minExpenseIdx, targetGroup.items.length);
              return;
            }

            if (targetGroupId !== dragState.sourceGroupId) {
              targetCard.classList.add('cashflow-drop-group-highlight');
              dragState.highlightedGroupEl = targetCard;
            }

            const listEl = targetCard.querySelector('[data-group-items-list]');
            const rows = Array.from(targetCard.querySelectorAll('[data-expense-id]'));
            if (rows.length === 0) {
              hideIndicatorLine();
              dragState.targetIdx = minExpenseIdx;
              return;
            }

            let targetIdx = rows.length;
            for (let i = Math.min(minExpenseIdx, rows.length); i < rows.length; i++) {
              const r = rows[i].getBoundingClientRect();
              if (clientY < r.top + r.height / 2) {
                targetIdx = i;
                break;
              }
            }
            if (targetIdx < minExpenseIdx) targetIdx = Math.min(minExpenseIdx, rows.length);
            dragState.targetIdx = targetIdx;

            const listRect = (listEl || targetCard).getBoundingClientRect();
            const lineY = targetIdx < rows.length
              ? rows[targetIdx].getBoundingClientRect().top
              : rows[rows.length - 1].getBoundingClientRect().bottom;
            showIndicatorLine(listRect.left + 8, listRect.width - 16, lineY);
          }
        }

        function stopAutoScroll() {
          if (dragState && dragState.autoScrollRaf) {
            cancelAnimationFrame(dragState.autoScrollRaf);
            dragState.autoScrollRaf = null;
          }
        }

        function tickAutoScroll() {
          if (!dragState || !dragState.active) return;
          const topZone = 95;
          const bottomZone = 85;
          let deltaY = 0;
          if (dragState.lastClientY < topZone) {
            deltaY = -Math.ceil(((topZone - dragState.lastClientY) / topZone) * 14);
          } else if (dragState.lastClientY > window.innerHeight - bottomZone) {
            deltaY = Math.ceil(((dragState.lastClientY - (window.innerHeight - bottomZone)) / bottomZone) * 14);
          }
          if (deltaY !== 0) {
            window.scrollBy(0, deltaY);
            updateDropTarget(dragState.lastClientY);
          }
          dragState.autoScrollRaf = requestAnimationFrame(tickAutoScroll);
        }

        function activateDrag() {
          if (!dragState || dragState.active) return;
          dragState.active = true;
          if (document.activeElement && typeof document.activeElement.blur === 'function') {
            const tag = document.activeElement.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
              document.activeElement.blur();
            }
          }
          document.body.classList.add('cashflow-dragging');
          if (dragState.sourceEl) {
            dragState.sourceEl.classList.add('cashflow-drag-source');
          }
          dragState.ghostEl = createGhostEl(dragState.ghostLabel, dragState.ghostMeta);
          dragState.indicatorEl = createIndicatorEl();
          positionGhost(dragState.lastClientX, dragState.lastClientY);
          updateDropTarget(dragState.lastClientY);
          dragState.autoScrollRaf = requestAnimationFrame(tickAutoScroll);
        }

        function cleanupDrag() {
          if (!dragState) return;
          stopAutoScroll();
          clearHighlightedGroup();
          document.body.classList.remove('cashflow-dragging');
          if (dragState.sourceEl) {
            dragState.sourceEl.classList.remove('cashflow-drag-source');
          }
          if (dragState.ghostEl) dragState.ghostEl.remove();
          if (dragState.indicatorEl) dragState.indicatorEl.remove();
          window.removeEventListener('pointermove', onPointerMove);
          window.removeEventListener('pointerup', onPointerUp);
          window.removeEventListener('pointercancel', onPointerCancel);
          window.removeEventListener('keydown', onDragKeyDown);
          window.removeEventListener('blur', onPointerCancel);
          dragState = null;
        }

        function commitDrop() {
          if (!dragState || !dragState.active) return;
          let changed = false;

          if (dragState.kind === 'income' && dragState.targetIdx !== null) {
            const srcIdx = appState.incomes.findIndex(x => x.id === dragState.itemId);
            const tIdx = dragState.targetIdx;
            if (srcIdx !== -1 && tIdx !== srcIdx && tIdx !== srcIdx + 1) {
              const [moved] = appState.incomes.splice(srcIdx, 1);
              const insertIdx = srcIdx < tIdx ? tIdx - 1 : tIdx;
              appState.incomes.splice(insertIdx, 0, moved);
              changed = true;
            }
          } else if (dragState.kind === 'group' && dragState.targetIdx !== null) {
            const srcIdx = appState.expenseGroups.findIndex(g => g.id === dragState.groupId);
            const minGroupIdx = getFixedGroupCount();
            const tIdx = Math.max(minGroupIdx, dragState.targetIdx);
            if (srcIdx >= minGroupIdx && !isFixedExpenseGroup(appState.expenseGroups[srcIdx]) && tIdx !== srcIdx && tIdx !== srcIdx + 1) {
              const [moved] = appState.expenseGroups.splice(srcIdx, 1);
              const insertIdx = Math.max(minGroupIdx, srcIdx < tIdx ? tIdx - 1 : tIdx);
              appState.expenseGroups.splice(insertIdx, 0, moved);
              changed = true;
            }
          } else if (dragState.kind === 'expense' && dragState.targetGroupId && dragState.targetIdx !== null) {
            const srcGroup = appState.expenseGroups.find(g => g.id === dragState.sourceGroupId);
            const dstGroup = appState.expenseGroups.find(g => g.id === dragState.targetGroupId);
            if (srcGroup && dstGroup) {
              const srcIdx = srcGroup.items.findIndex(i => i.id === dragState.itemId);
              if (srcIdx !== -1 && !isCarLinkedExpenseItem(srcGroup.items[srcIdx])) {
                const minDstIdx = getLeadingCarLinkedCount(dstGroup);
                const tIdx = Math.max(minDstIdx, dragState.targetIdx);
                if (srcGroup.id === dstGroup.id) {
                  if (tIdx !== srcIdx && tIdx !== srcIdx + 1) {
                    const [moved] = srcGroup.items.splice(srcIdx, 1);
                    const insertIdx = Math.max(minDstIdx, srcIdx < tIdx ? tIdx - 1 : tIdx);
                    srcGroup.items.splice(insertIdx, 0, moved);
                    changed = true;
                  }
                } else {
                  const [moved] = srcGroup.items.splice(srcIdx, 1);
                  const insertIdx = Math.max(minDstIdx, Math.min(tIdx, dstGroup.items.length));
                  dstGroup.items.splice(insertIdx, 0, moved);
                  if (dstGroup.collapsed) dstGroup.collapsed = false;
                  changed = true;
                }
              }
            }
          }

          if (changed) {
            saveState();
            renderAll();
          }
        }

        function onPointerMove(e) {
          if (!dragState || e.pointerId !== dragState.pointerId) return;
          dragState.lastClientX = e.clientX;
          dragState.lastClientY = e.clientY;
          if (!dragState.active) {
            const dx = e.clientX - dragState.startX;
            const dy = e.clientY - dragState.startY;
            if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
            activateDrag();
          }
          if (e.cancelable) e.preventDefault();
          positionGhost(e.clientX, e.clientY);
          updateDropTarget(e.clientY);
        }

        function onPointerUp(e) {
          if (!dragState || e.pointerId !== dragState.pointerId) return;
          commitDrop();
          cleanupDrag();
        }

        function onPointerCancel() {
          cleanupDrag();
        }

        function onDragKeyDown(e) {
          if (e.key === 'Escape') {
            e.preventDefault();
            cleanupDrag();
          }
        }

        function beginPotentialDrag(e, descriptor) {
          if (dragState) cleanupDrag();
          dragState = {
            ...descriptor,
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            lastClientX: e.clientX,
            lastClientY: e.clientY,
            active: false,
            ghostEl: null,
            indicatorEl: null,
            highlightedGroupEl: null,
            targetIdx: null,
            targetGroupId: null,
            autoScrollRaf: null
          };
          window.addEventListener('pointermove', onPointerMove, { passive: false });
          window.addEventListener('pointerup', onPointerUp);
          window.addEventListener('pointercancel', onPointerCancel);
          window.addEventListener('keydown', onDragKeyDown);
          window.addEventListener('blur', onPointerCancel);
        }

        incomeContainer.addEventListener('pointerdown', (e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          const handle = e.target.closest('[data-drag-handle="income"]');
          if (!handle) return;
          const row = handle.closest('[data-income-id]');
          if (!row) return;
          const item = appState.incomes.find(x => x.id === row.dataset.incomeId);
          if (!item) return;
          if (e.pointerType === 'mouse') e.preventDefault();
          beginPotentialDrag(e, {
            kind: 'income',
            itemId: item.id,
            sourceEl: row,
            ghostLabel: (item.name || '').trim() || 'Névtelen bevétel',
            ghostMeta: formatEft(item.amount)
          });
        });

        groupsContainer.addEventListener('pointerdown', (e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;

          const expHandle = e.target.closest('[data-drag-handle="expense"]');
          if (expHandle) {
            const row = expHandle.closest('[data-expense-id]');
            const groupCard = expHandle.closest('[data-group-card]');
            if (!row || !groupCard) return;
            const group = appState.expenseGroups.find(g => g.id === groupCard.dataset.groupCard);
            const item = group && group.items.find(i => i.id === row.dataset.expenseId);
            if (!group || !item || isCarLinkedExpenseItem(item)) return;
            if (e.pointerType === 'mouse') e.preventDefault();
            beginPotentialDrag(e, {
              kind: 'expense',
              itemId: item.id,
              sourceGroupId: group.id,
              sourceEl: row,
              ghostLabel: (item.name || '').trim() || 'Névtelen kiadás',
              ghostMeta: formatEft(item.amount)
            });
            return;
          }

          const grpHandle = e.target.closest('[data-drag-handle="group"]');
          const grpHeader = !grpHandle && e.pointerType === 'mouse'
            ? e.target.closest('[data-group-header]')
            : null;
          if (grpHeader && e.target.closest('button, input, textarea, select, a, label, [role="switch"]')) {
            return;
          }
          const triggerEl = grpHandle || grpHeader;
          if (!triggerEl) return;

          const groupCard = triggerEl.closest('[data-group-card]');
          if (!groupCard) return;
          const group = appState.expenseGroups.find(g => g.id === groupCard.dataset.groupCard);
          if (!group || isFixedExpenseGroup(group)) return;
          if (e.pointerType === 'mouse' && grpHandle) e.preventDefault();
          beginPotentialDrag(e, {
            kind: 'group',
            groupId: group.id,
            sourceEl: groupCard,
            ghostLabel: (group.name || '').trim() || 'Névtelen csoport',
            ghostMeta: `${group.items.length} tétel`
          });
        });

        // Billentyűzetes sorrendezés (Fel / Le nyíl a fókuszált fogantyún)
        function handleHandleKeydown(e) {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
          const handle = e.target.closest('[data-drag-handle]');
          if (!handle) return;
          const dir = e.key === 'ArrowUp' ? -1 : 1;
          const kind = handle.dataset.dragHandle;

          if (kind === 'income') {
            const row = handle.closest('[data-income-id]');
            if (!row) return;
            const id = row.dataset.incomeId;
            const idx = appState.incomes.findIndex(x => x.id === id);
            const nextIdx = idx + dir;
            if (idx === -1 || nextIdx < 0 || nextIdx >= appState.incomes.length) return;
            e.preventDefault();
            const [moved] = appState.incomes.splice(idx, 1);
            appState.incomes.splice(nextIdx, 0, moved);
            saveState();
            renderAll();
            const newHandle = incomeContainer.querySelector(`[data-income-id="${id}"] [data-drag-handle="income"]`);
            if (newHandle) newHandle.focus();
          } else if (kind === 'group') {
            const card = handle.closest('[data-group-card]');
            if (!card) return;
            const id = card.dataset.groupCard;
            const minGroupIdx = getFixedGroupCount();
            const idx = appState.expenseGroups.findIndex(g => g.id === id);
            const nextIdx = idx + dir;
            if (idx < minGroupIdx || nextIdx < minGroupIdx || nextIdx >= appState.expenseGroups.length) return;
            e.preventDefault();
            const [moved] = appState.expenseGroups.splice(idx, 1);
            appState.expenseGroups.splice(nextIdx, 0, moved);
            saveState();
            renderAll();
            const newHandle = groupsContainer.querySelector(`[data-group-card="${id}"] [data-drag-handle="group"]`);
            if (newHandle) newHandle.focus();
          } else if (kind === 'expense') {
            const row = handle.closest('[data-expense-id]');
            const card = handle.closest('[data-group-card]');
            if (!row || !card) return;
            const groupId = card.dataset.groupCard;
            const itemId = row.dataset.expenseId;
            const group = appState.expenseGroups.find(g => g.id === groupId);
            if (!group) return;
            const minExpenseIdx = getLeadingCarLinkedCount(group);
            const idx = group.items.findIndex(i => i.id === itemId);
            const nextIdx = idx + dir;
            if (idx < minExpenseIdx || nextIdx < minExpenseIdx || nextIdx >= group.items.length) return;
            e.preventDefault();
            const [moved] = group.items.splice(idx, 1);
            group.items.splice(nextIdx, 0, moved);
            saveState();
            renderAll();
            const newHandle = groupsContainer.querySelector(`[data-expense-id="${itemId}"] [data-drag-handle="expense"]`);
            if (newHandle) newHandle.focus();
          }
        }

        incomeContainer.addEventListener('keydown', handleHandleKeydown);
        groupsContainer.addEventListener('keydown', handleHandleKeydown);
      })();

      // --- VISSZAVONÁS (UNDO) ÉS ADATOK TÖRLÉSE ---
      document.getElementById('btnUndoAction').addEventListener('click', () => {
        if (!undoSnapshot) return;
        if (undoSnapshot.appState) {
          appState = cloneData(undoSnapshot.appState);
          appState.expenseGroups = ensureFixedExpenseStructure(appState.expenseGroups);
          clientData = { ...getDefaultClientData(), ...cloneData(undoSnapshot.clientData || {}) };
          saveClientData();
          if (window.MegtakaritasModule) {
            if (undoSnapshot.megtakaritasData) {
              window.MegtakaritasModule.loadState(undoSnapshot.megtakaritasData);
            } else if (typeof window.MegtakaritasModule.syncPeriodBoundsFromClient === 'function') {
              window.MegtakaritasModule.syncPeriodBoundsFromClient();
            }
          }
          if (window.HitelModule) {
            if (undoSnapshot.hitelData) {
              window.HitelModule.loadState(undoSnapshot.hitelData);
            } else {
              window.HitelModule.resetState();
            }
          }
          if (window.GepjarmuModule && undoSnapshot.gepjarmuData) {
            window.GepjarmuModule.loadState(undoSnapshot.gepjarmuData);
          }
          activeTabId = VALID_TAB_IDS.has(appState.activeTabId) ? appState.activeTabId : activeTabId;
          renderClientDataForm();
          switchTab(activeTabId);
        } else {
          appState = cloneData(undoSnapshot);
          appState.expenseGroups = ensureFixedExpenseStructure(appState.expenseGroups);
        }
        syncCashflowFromGepjarmu({ skipRender: true, skipSave: true });
        saveStateNow();
        renderAll();
        hideUndoBanner();
        showInfoToast('A korábbi adatok sikeresen visszaállítva.');
      });

      document.getElementById('btnDismissUndo').addEventListener('click', hideUndoBanner);

      const confirmClearAllModal = document.getElementById('confirmClearAllModal');
      const confirmClearClientLine = document.getElementById('confirmClearClientLine');
      const btnCancelClearAllData = document.getElementById('btnCancelClearAllData');
      const btnConfirmClearAllData = document.getElementById('btnConfirmClearAllData');

      function openConfirmClearAllModal() {
        const serviceModalEl = document.getElementById('featureFlagsModal');
        if (serviceModalEl) serviceModalEl.classList.add('hidden');
        const mainMenuDropdownEl = document.getElementById('mainMenuDropdown');
        const btnMainMenuEl = document.getElementById('btnMainMenu');
        if (mainMenuDropdownEl) mainMenuDropdownEl.classList.add('hidden');
        if (btnMainMenuEl) {
          btnMainMenuEl.setAttribute('aria-expanded', 'false');
          btnMainMenuEl.classList.remove('bg-slate-700', 'text-white');
        }
        const currentClientName = getEffectiveClientName();
        if (currentClientName) {
          confirmClearClientLine.textContent = `Ügyfél: ${currentClientName}`;
          confirmClearClientLine.classList.remove('hidden');
        } else {
          confirmClearClientLine.textContent = '';
          confirmClearClientLine.classList.add('hidden');
        }
        confirmClearAllModal.classList.remove('hidden');
        btnCancelClearAllData.focus();
      }

      function closeConfirmClearAllModal() {
        confirmClearAllModal.classList.add('hidden');
      }

      function executeClearAllData() {
        const snapshot = {
          appState: cloneData(appState),
          clientData: cloneData(clientData),
          megtakaritasData: window.MegtakaritasModule ? cloneData(window.MegtakaritasModule.getState()) : null,
          hitelData: window.HitelModule ? cloneData(window.HitelModule.getState()) : null,
          gepjarmuData: window.GepjarmuModule ? cloneData(window.GepjarmuModule.getState()) : null
        };

        appState = {
          ...getDefaultData(),
          activeTabId
        };
        clientData = getDefaultClientData();
        saveClientData();

        if (window.MegtakaritasModule) window.MegtakaritasModule.resetState();
        if (window.HitelModule) window.HitelModule.resetState();
        if (window.GepjarmuModule) window.GepjarmuModule.resetState();
        syncCashflowFromGepjarmu({ skipRender: true, skipSave: true });
        saveStateNow();

        renderAll();
        renderClientDataForm();
        syncClientNameUI();
        triggerUndoBanner(snapshot, 'Minden adat törölve.');
      }

      document.getElementById('btnClearAllData').addEventListener('click', openConfirmClearAllModal);

      btnCancelClearAllData.addEventListener('click', closeConfirmClearAllModal);

      btnConfirmClearAllData.addEventListener('click', () => {
        closeConfirmClearAllModal();
        executeClearAllData();
      });

      confirmClearAllModal.addEventListener('click', (e) => {
        if (e.target === confirmClearAllModal) {
          closeConfirmClearAllModal();
        }
      });

      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !confirmClearAllModal.classList.contains('hidden')) {
          closeConfirmClearAllModal();
        }
      });

      