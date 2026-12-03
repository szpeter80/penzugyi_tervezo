      // ═══════════════════════════════════════════════════════════════════════
      // GÉPJÁRMŰ KÖLTSÉGTERVEZŐ – FELÜLET ÉS ESEMÉNYKEZELŐK
      // ═══════════════════════════════════════════════════════════════════════
      const GepjarmuModule = (function () {
        const {
          FUEL_LABELS,
          INITIAL_STATE,
          MAX_SERVICE_EFT_DIGITS,
          MAX_SERVICE_EFT,
          MAX_FIXED_EFT_DIGITS,
          MAX_FIXED_EFT,
          ftToServiceEft,
          ftToFixedEft,
          computeOdometerStats,
          computeMetrics,
          parseJszpLinesToVehicleData,
          extractJszpFromPdfFile
        } = GepjarmuEngine;

        let state = JSON.parse(JSON.stringify(INITIAL_STATE));
        let initialized = false;
        let pendingJszpParsed = null;

        const fmtFt = formatFtAmount;
        const fmtNum = formatGroupedInt;

        // --- ELLENŐRZŐ ELŐNÉZETI MODÁL (JSZP IMPORT) ---
        const JSZP_PREVIEW_FIELDS = [
          { key: 'plate', label: 'Rendszám (A)', fmt: v => String(v) },
          { key: 'make', label: 'Gyártmány (D.1)', fmt: v => String(v) },
          { key: 'model', label: 'Típus / modell (D.3)', fmt: v => String(v) },
          { key: 'year', label: 'Gyártási év (B)', fmt: v => String(v) },
          { key: 'powerKw', label: 'Teljesítmény (P.2)', fmt: v => `${v} kW (${Math.round(v * 1.3596)} LE)` },
          { key: 'displacementCc', label: 'Hengerűrtartalom (P.1)', fmt: v => `${fmtNum(v)} cm³` },
          { key: 'fuel', label: 'Üzemanyag (P.3)', fmt: v => FUEL_LABELS[v] || String(v) },
          { key: 'envClass', label: 'Körny. osztály (V.9)', fmt: v => String(v) },
          { key: 'category', label: 'Jármű kategória (J)', fmt: v => String(v) },
          { key: 'seats', label: 'Ülések száma (S.1)', fmt: v => `${v} fő` },
          { key: 'grossWeightKg', label: 'Együttes tömeg (F.1)', fmt: v => `${fmtNum(v)} kg` },
          { key: 'curbWeightKg', label: 'Saját tömeg (G)', fmt: v => `${fmtNum(v)} kg` },
          { key: 'transmission', label: 'Sebességváltó', fmt: v => v === 'automatic' ? 'Automata' : 'Mechanikus' },
          { key: 'awd', label: 'Összkerékhajtás', fmt: v => v ? 'Igen (4×4)' : 'Nem (2WD)' },
          { key: 'motValidUntil', label: 'Műszaki érvényesség', fmt: v => String(v).replace(/-/g, '.') },
          { key: 'odometerDate', label: 'Km. óra leolvasva', fmt: v => String(v).replace(/-/g, '.') },
          { key: 'odometerKm', label: 'Km. óra állása', fmt: v => `${fmtNum(v)} km` }
        ];

        function openJszpPreviewModal(parsed) {
          pendingJszpParsed = parsed;
          const modal = document.getElementById('jszpImportModal');
          const listEl = document.getElementById('jszpImportFieldsList');
          const sumEl = document.getElementById('jszpImportSummary');
          const odoSec = document.getElementById('jszpImportOdometerSection');
          const odoInfo = document.getElementById('jszpImportOdometerInfo');
          const lblAll = document.getElementById('jszpAnnualKmAllLabel');
          const lblRec = document.getElementById('jszpAnnualKmRecentLabel');
          if (!modal || !listEl) return;

          let foundCount = 0;
          listEl.innerHTML = JSZP_PREVIEW_FIELDS.map(f => {
            const val = parsed[f.key];
            const hasVal = val !== undefined && val !== null && val !== '';
            if (hasVal) foundCount++;
            return `
              <label class="flex items-start gap-2 p-2 rounded-xl border ${hasVal ? 'border-emerald-200 bg-emerald-50/40 cursor-pointer' : 'border-slate-200 bg-slate-50/70 opacity-75'}">
                <input type="checkbox" data-jszp-field="${f.key}" ${hasVal ? 'checked' : 'disabled'} class="mt-0.5 accent-sky-600 shrink-0 ${hasVal ? 'cursor-pointer' : ''}" />
                <div class="min-w-0 flex-1">
                  <div class="text-[11px] font-semibold text-slate-600">${f.label}</div>
                  <div class="text-xs font-bold ${hasVal ? 'text-slate-900' : 'text-slate-400 font-medium'} truncate">
                    ${hasVal ? escapeHtml(f.fmt(val)) : 'Nem található (kézzel megadható)'}
                  </div>
                </div>
              </label>
            `;
          }).join('');

          if (sumEl) {
            sumEl.textContent = `${foundCount} / ${JSZP_PREVIEW_FIELDS.length} mező sikeresen felismerve a JSZP adatlapból. Pipáld ki, melyeket vegye át a tervező.`;
          }

          const odoStats = computeOdometerStats(parsed.odometerHistory || []);
          if (odoSec && odoStats.count >= 2 && (odoStats.avgAll || odoStats.avgRecent)) {
            odoSec.classList.remove('hidden');
            if (odoInfo) {
              odoInfo.textContent = `${odoStats.count} rögzített óraállás (${odoStats.first.date.replace(/-/g, '.')} – ${odoStats.last.date.replace(/-/g, '.')}: ${fmtNum(odoStats.first.km)} → ${fmtNum(odoStats.last.km)} km).`;
            }
            if (lblAll) lblAll.textContent = odoStats.avgAll ? `Teljes átlag (${fmtNum(odoStats.avgAll)} km/év)` : 'Teljes átlag (—)';
            if (lblRec) lblRec.textContent = odoStats.avgRecent ? `Friss trend (${fmtNum(odoStats.avgRecent)} km/év)` : 'Friss trend (—)';
            const allRadio = modal.querySelector('input[name="jszpAnnualKmChoice"][value="all"]');
            const recRadio = modal.querySelector('input[name="jszpAnnualKmChoice"][value="recent"]');
            if (allRadio) {
              allRadio.disabled = !odoStats.avgAll;
              allRadio.checked = Boolean(odoStats.avgAll);
            }
            if (recRadio) {
              recRadio.disabled = !odoStats.avgRecent;
              if (!odoStats.avgAll && odoStats.avgRecent) recRadio.checked = true;
            }
          } else if (odoSec) {
            odoSec.classList.add('hidden');
          }

          modal.classList.remove('hidden');
        }

        function closeJszpPreviewModal() {
          const modal = document.getElementById('jszpImportModal');
          if (modal) modal.classList.add('hidden');
          pendingJszpParsed = null;
        }

        function applyJszpPreviewSelection() {
          if (!pendingJszpParsed) return;
          const modal = document.getElementById('jszpImportModal');
          let applied = 0;
          if (modal) {
            modal.querySelectorAll('input[data-jszp-field]:checked').forEach(chk => {
              const k = chk.dataset.jszpField;
              if (k && pendingJszpParsed[k] !== undefined) {
                state[k] = pendingJszpParsed[k];
                applied++;
              }
            });
            if (Array.isArray(pendingJszpParsed.odometerHistory) && pendingJszpParsed.odometerHistory.length > 0) {
              state.odometerHistory = pendingJszpParsed.odometerHistory;
              const stats = computeOdometerStats(state.odometerHistory);
              const choice = modal.querySelector('input[name="jszpAnnualKmChoice"]:checked')?.value;
              if (choice === 'all' && stats.avgAll) state.annualKm = stats.avgAll;
              else if (choice === 'recent' && stats.avgRecent) state.annualKm = stats.avgRecent;
            }
          }

          // Hatósági értékek automatikus frissítése az új műszaki adatokból
          state.taxAuto = true;
          state.transferDutyAuto = true;
          state.originAuto = true;
          state.userTouched = true;
          syncFuelUnitDefaultsIfNeeded();

          closeJszpPreviewModal();
          syncInputsFromState();
          recalculateAndRender();
          saveState();
          showInfoToast(`JSZP adatok sikeresen alkalmazva (${applied} mező).`, 'top-center');
        }

        function syncFuelUnitDefaultsIfNeeded() {
          if (state.fuel === 'elektromos') {
            if (state.consumption > 0 && state.consumption < 12) state.consumption = 17.0;
            if (state.fuelPrice > 250) state.fuelPrice = 70;
          } else {
            if (state.fuelPrice < 200) state.fuelPrice = state.fuel === 'lpg' ? 340 : 610;
            if (state.consumption > 14) state.consumption = state.fuel === 'dizel' ? 5.8 : (state.fuel === 'hibrid' ? 5.2 : 7.0);
          }
        }

        // --- UI SZINKRONIZÁLÁS ÉS MEGJELENÍTÉS ---
        function setVal(id, val) {
          const el = document.getElementById(id);
          if (!el) return;
          if (document.activeElement === el) return;
          el.value = (val === null || val === undefined) ? '' : String(val);
        }

        function setChecked(id, checked) {
          const el = document.getElementById(id);
          if (el) el.checked = Boolean(checked);
        }

        function syncMasterDataCollapseUI() {
          const isCollapsed = Boolean(state.masterDataCollapsed);
          const bodyEl = document.getElementById('carMasterDataBody');
          const headerEl = document.getElementById('carMasterDataHeader');
          const btnEl = document.getElementById('btnToggleCarMasterData');
          const iconEl = document.getElementById('iconToggleCarMasterData');
          const summaryEl = document.getElementById('carMasterCollapsedSummary');
          if (bodyEl) bodyEl.classList.toggle('hidden', isCollapsed);
          if (headerEl) {
            headerEl.classList.toggle('border-b', !isCollapsed);
            headerEl.classList.toggle('border-slate-200', !isCollapsed);
          }
          if (btnEl) {
            btnEl.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
            btnEl.title = isCollapsed ? 'Jármű törzsadatai kinyitása' : 'Jármű törzsadatai összecsukása';
          }
          if (iconEl) {
            iconEl.classList.toggle('-rotate-90', isCollapsed);
            iconEl.classList.toggle('rotate-0', !isCollapsed);
          }
          if (summaryEl) {
            const titleParts = [state.make, state.model].map(v => String(v || '').trim()).filter(Boolean);
            const yr = parseInt(state.year, 10) || 0;
            const summaryText = titleParts.length > 0
              ? (yr > 0 ? `${titleParts.join(' ')} (${yr})` : titleParts.join(' '))
              : (yr > 0 ? `${yr}` : '');
            summaryEl.textContent = summaryText;
            summaryEl.classList.toggle('hidden', !isCollapsed || !summaryText);
          }
        }

        function syncPurchaseDataCollapseUI() {
          const isCollapsed = Boolean(state.purchaseDataCollapsed);
          const bodyEl = document.getElementById('carPurchaseDataBody');
          const headerEl = document.getElementById('carPurchaseHeader');
          const btnEl = document.getElementById('btnToggleCarPurchaseData');
          const iconEl = document.getElementById('iconToggleCarPurchaseData');
          const summaryEl = document.getElementById('carPurchaseCollapsedSummary');
          const resetBtn = document.getElementById('btnCarResetTransferAuto');
          if (bodyEl) bodyEl.classList.toggle('hidden', isCollapsed);
          if (headerEl) {
            headerEl.classList.toggle('border-b', !isCollapsed);
            headerEl.classList.toggle('border-slate-200', !isCollapsed);
          }
          if (btnEl) {
            btnEl.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
            btnEl.title = isCollapsed ? 'Autóvásárlás adatai kinyitása' : 'Autóvásárlás adatai összecsukása';
          }
          if (iconEl) {
            iconEl.classList.toggle('-rotate-90', isCollapsed);
            iconEl.classList.toggle('rotate-0', !isCollapsed);
          }
          if (resetBtn) {
            resetBtn.classList.toggle('hidden', isCollapsed);
          }
          if (summaryEl) {
            const priceEft = Math.max(0, Number(state.purchasePriceEft) || 0);
            const parts = [];
            if (priceEft > 0) parts.push(`Vételár: ${fmtNum(priceEft)} eFt`);
            if (state.financingType === 'loan') parts.push('Autóhitel');
            const summaryText = parts.join(', ');
            summaryEl.textContent = summaryText;
            summaryEl.classList.toggle('hidden', !isCollapsed || !summaryText);
          }
        }

        function syncStatusDataCollapseUI() {
          const isCollapsed = Boolean(state.statusDataCollapsed);
          const bodyEl = document.getElementById('carStatusDataBody');
          const headerEl = document.getElementById('carStatusHeader');
          const btnEl = document.getElementById('btnToggleCarStatusData');
          const iconEl = document.getElementById('iconToggleCarStatusData');
          const summaryEl = document.getElementById('carStatusCollapsedSummary');
          if (bodyEl) bodyEl.classList.toggle('hidden', isCollapsed);
          if (headerEl) {
            headerEl.classList.toggle('border-b', !isCollapsed);
            headerEl.classList.toggle('border-slate-200', !isCollapsed);
            headerEl.classList.toggle('rounded-b-2xl', isCollapsed);
          }
          if (btnEl) {
            btnEl.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
            btnEl.title = isCollapsed ? 'Jármű állapota kinyitása' : 'Jármű állapota összecsukása';
          }
          if (iconEl) {
            iconEl.classList.toggle('-rotate-90', isCollapsed);
            iconEl.classList.toggle('rotate-0', !isCollapsed);
          }
          if (summaryEl) {
            const parts = [];
            const odoKm = Math.max(0, Number(state.odometerKm) || 0);
            const odoDateStr = state.odometerDate ? String(state.odometerDate).replace(/-/g, '.') : '';
            if (odoDateStr && odoKm > 0) parts.push(`${odoDateStr}: ${fmtNum(odoKm)} km`);
            else if (odoKm > 0) parts.push(`${fmtNum(odoKm)} km`);
            else if (odoDateStr) parts.push(odoDateStr);
            if (state.motValidUntil) {
              parts.push(`Műszaki: ${String(state.motValidUntil).replace(/-/g, '.')}`);
            }
            const summaryText = parts.join(', ');
            summaryEl.textContent = summaryText;
            summaryEl.classList.toggle('hidden', !isCollapsed || !summaryText);
          }
        }

        function syncFixedDataCollapseUI() {
          const isCollapsed = Boolean(state.fixedDataCollapsed);
          const bodyEl = document.getElementById('carFixedDataBody');
          const headerEl = document.getElementById('carFixedHeader');
          const btnEl = document.getElementById('btnToggleCarFixedData');
          const iconEl = document.getElementById('iconToggleCarFixedData');
          if (bodyEl) bodyEl.classList.toggle('hidden', isCollapsed);
          if (headerEl) {
            headerEl.classList.toggle('border-b', !isCollapsed);
            headerEl.classList.toggle('border-slate-200', !isCollapsed);
          }
          if (btnEl) {
            btnEl.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
            btnEl.title = isCollapsed ? 'Fix fenntartási költségek kinyitása' : 'Fix fenntartási költségek összecsukása';
          }
          if (iconEl) {
            iconEl.classList.toggle('-rotate-90', isCollapsed);
            iconEl.classList.toggle('rotate-0', !isCollapsed);
          }
        }

        function syncUsageDataCollapseUI() {
          const isCollapsed = Boolean(state.usageDataCollapsed);
          const bodyEl = document.getElementById('carUsageDataBody');
          const headerEl = document.getElementById('carUsageHeader');
          const btnEl = document.getElementById('btnToggleCarUsageData');
          const iconEl = document.getElementById('iconToggleCarUsageData');
          if (bodyEl) bodyEl.classList.toggle('hidden', isCollapsed);
          if (headerEl) {
            headerEl.classList.toggle('border-b', !isCollapsed);
            headerEl.classList.toggle('border-slate-200', !isCollapsed);
          }
          if (btnEl) {
            btnEl.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
            btnEl.title = isCollapsed ? 'Futásteljesítménnyel arányos költségek kinyitása' : 'Futásteljesítménnyel arányos költségek összecsukása';
          }
          if (iconEl) {
            iconEl.classList.toggle('-rotate-90', isCollapsed);
            iconEl.classList.toggle('rotate-0', !isCollapsed);
          }
        }

        function syncServiceDataCollapseUI() {
          const isCollapsed = Boolean(state.serviceDataCollapsed);
          const bodyEl = document.getElementById('carServiceDataBody');
          const headerEl = document.getElementById('carServiceHeader');
          const btnEl = document.getElementById('btnToggleCarServiceData');
          const iconEl = document.getElementById('iconToggleCarServiceData');
          if (bodyEl) bodyEl.classList.toggle('hidden', isCollapsed);
          if (headerEl) {
            headerEl.classList.toggle('border-b', !isCollapsed);
            headerEl.classList.toggle('border-slate-200', !isCollapsed);
          }
          if (btnEl) {
            btnEl.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
            btnEl.title = isCollapsed ? 'Szerviz költségek kinyitása' : 'Szerviz költségek összecsukása';
          }
          if (iconEl) {
            iconEl.classList.toggle('-rotate-90', isCollapsed);
            iconEl.classList.toggle('rotate-0', !isCollapsed);
          }
        }

        function syncInputsFromState() {
          syncPurchaseDataCollapseUI();
          syncMasterDataCollapseUI();
          syncStatusDataCollapseUI();
          syncFixedDataCollapseUI();
          syncUsageDataCollapseUI();
          syncServiceDataCollapseUI();
          // Üzemmód választó (dropdown)
          const isPurch = state.mode === 'purchase';
          const modeSelectEl = document.getElementById('carModeSelect');
          if (modeSelectEl) {
            modeSelectEl.value = isPurch ? 'purchase' : 'owned';
          }
          const ownedBlock = document.getElementById('carOwnedValueBlock');
          const purchaseBlock = document.getElementById('carPurchaseBlock');
          if (ownedBlock) ownedBlock.classList.toggle('hidden', isPurch);
          if (purchaseBlock) purchaseBlock.classList.toggle('hidden', !isPurch);

          // 1. blokk
          setVal('carMake', state.make);
          setVal('carModel', state.model);
          setVal('carPlate', state.plate);
          const yearNum = Math.min(9999, Math.max(0, parseInt(state.year, 10) || 0));
          setVal('carYear', yearNum > 0 ? String(yearNum) : '');
          setVal('carPowerKw', state.powerKw);
          setVal('carDisplacementCc', state.displacementCc);
          setVal('carFuel', state.fuel);
          setVal('carEnvClass', state.envClass);
          setVal('carCategory', state.category);
          setVal('carSeats', state.seats);
          setVal('carGrossWeight', state.grossWeightKg);
          setVal('carCurbWeight', state.curbWeightKg);
          setVal('carTransmission', state.transmission);
          setVal('carAwd', state.awd ? 'yes' : 'no');
          setVal('carMotValidUntil', state.motValidUntil);
          setVal('carOdometerDate', state.odometerDate);
          if (typeof syncAllHuDatePickers === 'function') syncAllHuDatePickers();
          setVal('carOdometerKm', Math.min(9999999, Math.max(0, parseInt(state.odometerKm, 10) || 0)));

          // 2. blokk
          setVal('carCurrentValueEft', fmtNum(Math.max(0, Math.round(Number(state.currentValueEft) || 0))));
          ['carDepreciationPctOwned', 'carDepreciationPctPurchase'].forEach((id) => {
            const el = document.getElementById(id);
            if (el && el.type !== 'number') el.type = 'number';
          });
          setVal('carDepreciationPctOwned', state.depreciationPctOwned);
          setVal('carPurchasePriceEft', fmtNum(Math.max(0, Math.round(Number(state.purchasePriceEft) || 0))));
          setVal('carDepreciationPctPurchase', state.depreciationPctPurchase);
          setChecked('carFinTypeCash', state.financingType !== 'loan');
          setChecked('carFinTypeLoan', state.financingType === 'loan');
          const loanWrap = document.getElementById('carLoanFieldsWrap');
          if (loanWrap) loanWrap.classList.toggle('hidden', state.financingType !== 'loan');
          setVal('carDownPaymentEft', fmtNum(Math.max(0, Math.round(Number(state.downPaymentEft) || 0))));
          setVal('carLoanRatePct', state.loanRatePct);
          setVal('carLoanTermMonths', state.loanTermMonths);

          setChecked('carOneOffTransferDutyActive', state.transferDutyActive);
          setVal('carOneOffTransferDutyFt', fmtNum(Math.max(0, Math.round(Number(state.transferDutyFt) || 0))));
          setChecked('carOneOffOriginActive', state.originActive);
          setVal('carOneOffOriginFt', fmtNum(Math.max(0, Math.round(Number(state.originFt) || 0))));
          setChecked('carOneOffDocsActive', state.docsActive);
          setVal('carOneOffDocsFt', fmtNum(Math.max(0, Math.round(Number(state.docsFt) || 0))));
          setChecked('carOneOffInitialServiceActive', state.initialServiceActive);
          setVal('carOneOffInitialServiceFt', fmtNum(Math.max(0, Math.round(Number(state.initialServiceFt) || 0))));

          setVal('carAnnualKm', state.annualKm);
          setVal('carConsumption', state.consumption);
          setVal('carFuelPrice', fmtNum(Math.max(0, Math.round(Number(state.fuelPrice) || 0))));

          // 3. blokk
          setChecked('carCostTaxActive', state.taxActive);
          setVal('carCostTaxAnnual', fmtNum(ftToFixedEft(state.taxAnnualFt)));
          setChecked('carCostKgfbActive', state.kgfbActive);
          setVal('carCostKgfbAnnual', fmtNum(ftToFixedEft(state.kgfbAnnualFt)));
          setChecked('carCostCascoActive', state.cascoActive);
          setVal('carCostCascoAnnual', fmtNum(ftToFixedEft(state.cascoAnnualFt)));
          setChecked('carCostMotActive', state.motActive);
          setVal('carCostMotPer2Years', fmtNum(ftToFixedEft(state.motPer2YearsFt)));
          setChecked('carCostVignetteActive', state.vignetteActive);
          setVal('carCostVignetteAnnual', fmtNum(ftToFixedEft(state.vignetteAnnualFt)));
          setChecked('carCostServiceActive', state.serviceActive);
          setVal('carCostServiceAnnual', fmtNum(ftToServiceEft(state.serviceAnnualFt)));
          setChecked('carCostTiresActive', state.tiresActive);
          setVal('carCostTiresAnnual', fmtNum(ftToServiceEft(state.tiresAnnualFt)));
          setChecked('carCostWinterTiresActive', state.winterTiresActive);
          setVal('carCostWinterTiresAnnual', fmtNum(ftToServiceEft(state.winterTiresAnnualFt)));
          setChecked('carCostBatteryActive', state.batteryActive);
          setVal('carCostBatteryAnnual', fmtNum(ftToServiceEft(state.batteryAnnualFt)));
          setChecked('carCostRepairActive', state.repairActive);
          setVal('carCostRepairAnnual', fmtNum(ftToServiceEft(state.repairAnnualFt)));
          syncAllServicePeriodControls();
          setChecked('carCostParkingActive', state.parkingActive);
          setVal('carCostParkingMonthly', fmtNum(ftToFixedEft(state.parkingMonthlyFt)));
          setChecked('carCostWashActive', state.washActive);
          setVal('carCostWashMonthly', fmtNum(ftToFixedEft(state.washMonthlyFt)));
          renderAllCustomLists();
        }

        const genCarCustomId = (prefix) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

        const renderCarDeleteBtnHtml = (ariaLabel) => `
          <button type="button" data-car-action="delete" title="Tétel törlése" aria-label="${escapeHtml(ariaLabel)}"
            class="no-print p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        `;

        function getCustomRowClass(active) {
          return active
            ? 'hover:bg-slate-50/70 transition'
            : 'bg-slate-50/60 opacity-65 transition';
        }

        function renderCustomPurchaseItems() {
          const wrap = document.getElementById('carCustomPurchaseItems');
          if (!wrap) return;
          const items = Array.isArray(state.customPurchaseItems) ? state.customPurchaseItems : [];
          wrap.innerHTML = items.map((it) => {
            const active = Boolean(it.active);
            const amtClass = active ? 'text-slate-900' : 'line-through text-slate-400';
            return `
              <div data-car-custom-id="${escapeHtml(it.id)}" class="flex flex-wrap md:flex-nowrap items-center gap-2.5 md:gap-3 px-4 sm:px-5 py-2.5 ${getCustomRowClass(active)}">
                <div class="w-12 flex justify-center shrink-0">
                  <input type="checkbox" data-car-field="active" class="h-4 w-4 accent-sky-600 cursor-pointer" ${active ? 'checked' : ''} aria-label="Egyedi beszerzési tétel engedélyezése" />
                </div>
                <div class="flex-1 md:flex-none md:w-[34%] min-w-0 shrink-0">
                  <input type="text" data-car-field="name" value="${escapeHtml(it.name || '')}" placeholder="Költség megnevezése..."
                    class="w-full bg-transparent hover:bg-white/75 focus:bg-white text-xs sm:text-sm font-semibold text-slate-900 px-1.5 sm:px-2 py-1.5 rounded-lg border border-transparent hover:border-slate-200 focus:border-sky-500 focus:outline-none transition" />
                </div>
                <div class="w-full md:w-auto md:flex-1 min-w-0 pl-14 md:pl-0">
                  <input type="text" data-car-field="note" value="${escapeHtml(it.note || '')}" placeholder="Megjegyzés, számítási alap..."
                    class="w-full bg-transparent hover:bg-white/75 focus:bg-white text-xs text-slate-600 focus:text-slate-900 px-1.5 sm:px-2 py-1.5 rounded-lg border border-transparent hover:border-slate-200 focus:border-sky-500 focus:outline-none transition" />
                </div>
                <div class="ml-auto md:ml-0 w-40 flex items-center justify-end gap-1.5 shrink-0">
                  <input type="text" inputmode="numeric" pattern="[0-9 ]*" maxlength="10" autocomplete="off" data-car-field="amountFt" value="${fmtNum(Math.max(0, Math.round(Number(it.amountFt) || 0)))}"
                    aria-label="Egyedi beszerzési költség összege (Ft)"
                    class="w-28 text-right px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-semibold tabular-nums focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 ${amtClass}" />
                  <span class="text-xs font-semibold text-slate-400 w-7">Ft</span>
                </div>
                <div class="w-8 flex items-center justify-end shrink-0 no-print">
                  ${renderCarDeleteBtnHtml('Egyedi beszerzési tétel törlése')}
                </div>
              </div>
            `;
          }).join('');
        }

        function renderCustomServiceItems() {
          const wrap = document.getElementById('carCustomServiceItems');
          if (!wrap) return;
          const items = Array.isArray(state.customServiceItems) ? state.customServiceItems : [];
          wrap.innerHTML = items.map((it) => {
            const active = Boolean(it.active);
            const mode = (it.periodMode === 'km' || it.periodMode === 'years') ? it.periodMode : 'months';
            const pMin = mode === 'km' ? 100 : 1;
            const pMax = mode === 'km' ? 999999 : (mode === 'years' ? 30 : 240);
            const pStep = mode === 'km' ? 1000 : 1;
            const pVal = mode === 'km' ? (it.periodKm ?? 15000) : (mode === 'years' ? (it.periodYears ?? 1) : (it.periodMonths ?? 12));
            const amtEftStr = fmtNum(ftToServiceEft(it.amountFt));
            const amtClass = active ? 'text-slate-900' : 'line-through text-slate-400';
            return `
              <div data-car-custom-id="${escapeHtml(it.id)}" class="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 sm:px-5 py-2.5 ${getCustomRowClass(active)}">
                <input type="checkbox" data-car-field="active" class="h-4 w-4 accent-sky-600 cursor-pointer shrink-0" ${active ? 'checked' : ''} aria-label="Egyedi szerviz tétel engedélyezése" />
                <div class="flex-1 min-w-[165px] sm:flex-none sm:w-52 shrink-0">
                  <input type="text" data-car-field="name" value="${escapeHtml(it.name || '')}" placeholder="Költség megnevezése..."
                    class="w-full bg-transparent hover:bg-white/75 focus:bg-white text-xs sm:text-sm font-semibold text-slate-900 px-1.5 sm:px-2 py-1.5 rounded-lg border border-transparent hover:border-slate-200 focus:border-sky-500 focus:outline-none transition" />
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <input type="number" data-car-field="periodVal" min="${pMin}" max="${pMax}" step="${pStep}" value="${pVal}" aria-label="Egyedi szerviz tétel periódus értéke"
                    class="w-20 text-right px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-900 tabular-nums focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20" />
                  <select data-car-field="periodMode" aria-label="Egyedi szerviz tétel periódus mértékegység"
                    class="w-[68px] px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 cursor-pointer shrink-0">
                    <option value="months" ${mode === 'months' ? 'selected' : ''}>hó</option>
                    <option value="years" ${mode === 'years' ? 'selected' : ''}>év</option>
                    <option value="km" ${mode === 'km' ? 'selected' : ''}>km</option>
                  </select>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <input type="text" inputmode="numeric" pattern="[0-9 ]*" maxlength="5" autocomplete="off" data-car-field="amountEft" value="${amtEftStr}" aria-label="Egyedi szerviz tétel összege (eFt)"
                    class="w-24 sm:w-28 text-right px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-semibold tabular-nums focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 ${amtClass}" />
                  <span class="text-xs font-semibold text-slate-400 w-7">eFt</span>
                </div>
                <div data-car-sub="1" class="text-xs text-slate-500 tabular-nums md:ml-auto">
                  0 eFt/hó
                </div>
                <div class="ml-auto md:ml-0 w-8 flex items-center justify-end shrink-0 no-print">
                  ${renderCarDeleteBtnHtml('Egyedi szerviz tétel törlése')}
                </div>
              </div>
            `;
          }).join('');
        }

        function renderCustomFixedItems() {
          const wrap = document.getElementById('carCustomFixedItems');
          if (!wrap) return;
          const items = Array.isArray(state.customFixedItems) ? state.customFixedItems : [];
          wrap.innerHTML = items.map((it) => {
            const active = Boolean(it.active);
            const period = (it.period === 'monthly' || it.period === '2years') ? it.period : 'yearly';
            const amtEftStr = fmtNum(ftToFixedEft(it.amountFt));
            const amtClass = active ? 'text-slate-900' : 'line-through text-slate-400';
            return `
              <div data-car-custom-id="${escapeHtml(it.id)}" class="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 sm:px-5 py-2.5 ${getCustomRowClass(active)}">
                <input type="checkbox" data-car-field="active" class="h-4 w-4 accent-sky-600 cursor-pointer shrink-0" ${active ? 'checked' : ''} aria-label="Egyedi fix fenntartási tétel engedélyezése" />
                <div class="w-[165px] sm:w-52 shrink-0">
                  <input type="text" data-car-field="name" value="${escapeHtml(it.name || '')}" placeholder="Költség megnevezése..."
                    class="w-full bg-transparent hover:bg-white/75 focus:bg-white text-xs sm:text-sm font-semibold text-slate-900 px-1.5 sm:px-2 py-1.5 rounded-lg border border-transparent hover:border-slate-200 focus:border-sky-500 focus:outline-none transition" />
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <input type="text" inputmode="numeric" pattern="[0-9 ]*" maxlength="7" autocomplete="off" data-car-field="amountEft" value="${amtEftStr}"
                    aria-label="Egyedi fix költség összege (eFt)"
                    class="w-28 text-right px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-semibold tabular-nums focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 ${amtClass}" />
                  <select data-car-field="period" aria-label="Egyedi fix költség gyakorisága"
                    class="px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 cursor-pointer shrink-0">
                    <option value="yearly" ${period === 'yearly' ? 'selected' : ''}>eFt/év</option>
                    <option value="monthly" ${period === 'monthly' ? 'selected' : ''}>eFt/hó</option>
                    <option value="2years" ${period === '2years' ? 'selected' : ''}>eFt/2év</option>
                  </select>
                </div>
                <div data-car-sub="1" class="text-xs text-slate-500 tabular-nums sm:ml-auto">
                  Éves díj • 0 eFt/hó
                </div>
                <div class="ml-auto sm:ml-0 w-8 flex items-center justify-end shrink-0 no-print">
                  ${renderCarDeleteBtnHtml('Egyedi fix fenntartási tétel törlése')}
                </div>
              </div>
            `;
          }).join('');
        }

        function renderCustomUsageItems() {
          const wrap = document.getElementById('carCustomUsageItems');
          if (!wrap) return;
          const items = Array.isArray(state.customUsageItems) ? state.customUsageItems : [];
          wrap.innerHTML = items.map((it) => {
            const active = Boolean(it.active);
            const unit = ['per1km', 'per100km', 'per1000km', 'per10000km'].includes(it.unit) ? it.unit : 'per100km';
            const amtClass = active ? 'text-slate-900' : 'line-through text-slate-400';
            return `
              <div data-car-custom-id="${escapeHtml(it.id)}" class="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 sm:px-5 py-2.5 ${getCustomRowClass(active)}">
                <input type="checkbox" data-car-field="active" class="h-4 w-4 accent-sky-600 cursor-pointer shrink-0" ${active ? 'checked' : ''} aria-label="Egyedi futásarányos tétel engedélyezése" />
                <div class="w-[165px] sm:w-[216px] shrink-0">
                  <input type="text" data-car-field="name" value="${escapeHtml(it.name || '')}" placeholder="Költség megnevezése..."
                    class="w-full bg-transparent hover:bg-white/75 focus:bg-white text-xs sm:text-sm font-semibold text-slate-900 px-1.5 sm:px-2 py-1.5 rounded-lg border border-transparent hover:border-slate-200 focus:border-sky-500 focus:outline-none transition" />
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <input type="text" inputmode="numeric" pattern="[0-9 ]*" maxlength="9" autocomplete="off" data-car-field="amountFt" value="${fmtNum(Math.max(0, Math.round(Number(it.amountFt) || 0)))}"
                    aria-label="Egyedi futásarányos költség összege (Ft)"
                    class="w-28 text-right px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-semibold tabular-nums focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 ${amtClass}" />
                  <select data-car-field="unit" aria-label="Egyedi futásarányos költség egysége"
                    class="px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 cursor-pointer shrink-0">
                    <option value="per1km" ${unit === 'per1km' ? 'selected' : ''}>Ft/km</option>
                    <option value="per100km" ${unit === 'per100km' ? 'selected' : ''}>Ft/100 km</option>
                    <option value="per1000km" ${unit === 'per1000km' ? 'selected' : ''}>Ft/1 000 km</option>
                    <option value="per10000km" ${unit === 'per10000km' ? 'selected' : ''}>Ft/10 000 km</option>
                  </select>
                </div>
                <div data-car-sub="1" class="text-xs text-slate-500 tabular-nums sm:ml-auto">
                  Havi átlag: 0 Ft/hó • Éves: 0 Ft/év
                </div>
                <div class="ml-auto sm:ml-0 w-8 flex items-center justify-end shrink-0 no-print">
                  ${renderCarDeleteBtnHtml('Egyedi futásarányos tétel törlése')}
                </div>
              </div>
            `;
          }).join('');
        }

        function renderAllCustomLists() {
          renderCustomPurchaseItems();
          renderCustomServiceItems();
          renderCustomFixedItems();
          renderCustomUsageItems();
        }

        const SERVICE_PERIOD_ITEMS = [
          {
            key: 'service',
            inputId: 'carCostServicePeriodVal',
            selectId: 'carCostServicePeriodMode',
            modeKey: 'servicePeriodMode',
            monthsKey: 'servicePeriodMonths',
            yearsKey: 'servicePeriodYears',
            kmKey: 'servicePeriodKm'
          },
          {
            key: 'tires',
            inputId: 'carCostTiresPeriodVal',
            selectId: 'carCostTiresPeriodMode',
            modeKey: 'tiresPeriodMode',
            monthsKey: 'tiresPeriodMonths',
            yearsKey: 'tiresPeriodYears',
            kmKey: 'tiresPeriodKm'
          },
          {
            key: 'winterTires',
            inputId: 'carCostWinterTiresPeriodVal',
            selectId: 'carCostWinterTiresPeriodMode',
            modeKey: 'winterTiresPeriodMode',
            monthsKey: 'winterTiresPeriodMonths',
            yearsKey: 'winterTiresPeriodYears',
            kmKey: 'winterTiresPeriodKm'
          },
          {
            key: 'battery',
            inputId: 'carCostBatteryPeriodVal',
            selectId: 'carCostBatteryPeriodMode',
            modeKey: 'batteryPeriodMode',
            monthsKey: 'batteryPeriodMonths',
            yearsKey: 'batteryPeriodYears',
            kmKey: 'batteryPeriodKm'
          },
          {
            key: 'repair',
            inputId: 'carCostRepairPeriodVal',
            selectId: 'carCostRepairPeriodMode',
            modeKey: 'repairPeriodMode',
            monthsKey: 'repairPeriodMonths',
            yearsKey: 'repairPeriodYears',
            kmKey: 'repairPeriodKm'
          }
        ];

        function syncServicePeriodControl(cfg) {
          const mode = (state[cfg.modeKey] === 'km' || state[cfg.modeKey] === 'years') ? state[cfg.modeKey] : 'months';
          const inputEl = document.getElementById(cfg.inputId);
          if (inputEl) {
            if (mode === 'km') {
              inputEl.min = '100';
              inputEl.max = '999999';
              inputEl.step = '1000';
              inputEl.placeholder = '15000';
              const val = state[cfg.kmKey];
              inputEl.value = (val !== undefined && val !== null) ? String(val) : '';
            } else if (mode === 'years') {
              inputEl.min = '1';
              inputEl.max = '30';
              inputEl.step = '1';
              inputEl.placeholder = '1';
              const val = state[cfg.yearsKey];
              inputEl.value = (val !== undefined && val !== null) ? String(val) : '';
            } else {
              inputEl.min = '1';
              inputEl.max = '240';
              inputEl.step = '1';
              inputEl.placeholder = '12';
              const val = state[cfg.monthsKey];
              inputEl.value = (val !== undefined && val !== null) ? String(val) : '';
            }
          }
          const selectEl = document.getElementById(cfg.selectId);
          if (selectEl) {
            selectEl.value = mode;
          }
        }

        function syncAllServicePeriodControls() {
          SERVICE_PERIOD_ITEMS.forEach(syncServicePeriodControl);
        }

        function recalculateAndRender() {
          const m = computeMetrics(state);
          const isPurch = state.mode === 'purchase';

          // Auto mezők frissítése
          if (state.taxAuto) {
            state.taxAnnualFt = m.taxAnnualUsedFt;
            setVal('carCostTaxAnnual', fmtNum(ftToFixedEft(m.taxAnnualUsedFt)));
          }
          if (state.transferDutyAuto) {
            state.transferDutyFt = m.transferDutyUsedFt;
            setVal('carOneOffTransferDutyFt', fmtNum(Math.round(m.transferDutyUsedFt)));
          }
          if (state.originAuto) {
            state.originFt = m.originUsedFt;
            setVal('carOneOffOriginFt', fmtNum(Math.round(m.originUsedFt)));
          }

          // KPI 1
          const setText = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
          setText('carKpiMonthlyCash', fmtFt(m.monthlyCashFt, ' Ft/hó'));
          setText('carKpiAnnualCost', fmtFt(Math.round(m.annualCashFt / 1000), ' eFt'));

          // Blokk 1 kijelzők
          const plateBadge = document.getElementById('carBadgePlate');
          if (plateBadge) {
            const p = String(state.plate || '').trim().toUpperCase();
            plateBadge.textContent = p;
            plateBadge.classList.toggle('hidden', !p);
          }
          syncPurchaseDataCollapseUI();
          syncMasterDataCollapseUI();
          syncStatusDataCollapseUI();
          const kw = Math.max(0, parseInt(state.powerKw, 10) || 0);
          setText('carPowerHpHint', kw > 0 ? `≈ ${Math.round(kw * 1.3596)} LE` : '— LE');
          setText('carDerivedVignetteCat', m.vignetteCategory);
          setText('carDerivedTaxRuleBand', m.taxInfo.ruleText);
          setText('carDerivedTaxRuleAmount', fmtFt(m.taxInfo.annualFt, ' Ft/év'));
          setText('carDerivedTransferRule', `${fmtFt(m.transferInfo.amountFt)} / ${fmtFt(m.originInfo.amountFt)}`);

          // JSZP óraállás-történet kártya
          const histBox = document.getElementById('carJszpHistoryBox');
          const odoStats = computeOdometerStats(state.odometerHistory);
          if (histBox) {
            if (odoStats.count >= 2) {
              histBox.classList.remove('hidden');
              setText('carJszpHistoryCount', `${odoStats.count} rögzítés`);
              const parts = [`${odoStats.first.date.replace(/-/g, '.')}: ${fmtNum(odoStats.first.km)} km → ${odoStats.last.date.replace(/-/g, '.')}: ${fmtNum(odoStats.last.km)} km`];
              if (odoStats.avgAll) parts.push(`Teljes átlag: ${fmtNum(odoStats.avgAll)} km/év`);
              if (odoStats.avgRecent) parts.push(`Utolsó ciklus: ${fmtNum(odoStats.avgRecent)} km/év`);
              setText('carJszpHistorySummary', parts.join(' • '));
              const btnAll = document.getElementById('btnApplyJszpAvgAll');
              const btnRec = document.getElementById('btnApplyJszpAvgRecent');
              if (btnAll) {
                btnAll.classList.toggle('hidden', !odoStats.avgAll);
                if (odoStats.avgAll) btnAll.textContent = `Teljes átlag (${fmtNum(odoStats.avgAll)} km/év)`;
              }
              if (btnRec) {
                btnRec.classList.toggle('hidden', !odoStats.avgRecent);
                if (odoStats.avgRecent) btnRec.textContent = `Friss trend (${fmtNum(odoStats.avgRecent)} km/év)`;
              }
            } else {
              histBox.classList.add('hidden');
            }
          }

          // Blokk 2 kijelzők
          [
            { id: 'carDepreciationPctOwned', stateKey: 'depreciationPctOwned', normalBg: 'bg-slate-50/70' },
            { id: 'carDepreciationPctPurchase', stateKey: 'depreciationPctPurchase', normalBg: 'bg-white' }
          ].forEach(({ id, stateKey, normalBg }) => {
            const depEl = document.getElementById(id);
            if (!depEl) return;
            depEl.disabled = m.depreciationExemptByAge;
            depEl.classList.toggle('opacity-50', m.depreciationExemptByAge);
            depEl.classList.toggle('cursor-not-allowed', m.depreciationExemptByAge);
            depEl.classList.toggle('bg-slate-100', m.depreciationExemptByAge);
            depEl.classList.toggle(normalBg, !m.depreciationExemptByAge);
            depEl.title = m.depreciationExemptByAge
              ? '15 évnél idősebb járműnél az éves értékvesztést nem számoljuk'
              : '';
            if (m.depreciationExemptByAge) {
              if (depEl.type !== 'text') depEl.type = 'text';
              if (depEl.value !== '--') depEl.value = '--';
            } else if (depEl.type !== 'number') {
              depEl.type = 'number';
              depEl.value = String(state[stateKey]);
            }
          });
          const depPurchaseHint = document.getElementById('carDepPurchaseExemptHint');
          if (depPurchaseHint) depPurchaseHint.classList.toggle('hidden', !m.depreciationExemptByAge);
          setText(
            'carDepOwnedDisplay',
            m.depreciationExemptByAge
              ? 'Nem számolt (15 év felett)'
              : `${fmtFt(m.monthlyDepreciationFt, ' Ft/hó')} (${fmtFt(m.annualDepreciationFt, ' Ft/év')})`
          );
          setText('carLoanPrincipalDisplay', fmtFt(m.loanPrincipalFt));
          setText('carLoanMonthlyDisplay', fmtFt(m.monthlyLoanFt, ' Ft/hó'));
          setText('carOneOffTransferDutyNote', `${m.transferInfo.ruleText}${state.transferDutyAuto ? ' (Auto)' : ' (Egyedi)'}`);
          setText('carOneOffOriginNote', `${m.originInfo.ruleText}${state.originAuto ? ' (Auto)' : ' (Egyedi)'}`);
          setText('carOneOffTotalDisplay', fmtFt(m.oneOffTotalFt));
          setText('carConsumptionUnit', m.isEv ? 'kWh/100' : 'l/100');
          setText('carFuelPriceUnit', m.isEv ? 'Ft/kWh' : 'Ft/l');
          setText('carFuelMonthlyDisplay', fmtFt(m.monthlyFuelFt, ' Ft/hó'));
          setText('carFuelAnnualDisplay', fmtFt(m.annualFuelFt, ' Ft/év'));

          // Blokk 3 alcímek (eFt-ra kerekítve)
          setText('carCostTaxSub', `${m.taxInfo.ruleText}${state.taxAuto ? ' (Auto)' : ''} • ${fmtFt(Math.round(m.taxAnnualUsedFt / 12000), ' eFt/hó')}`);
          setText('carCostKgfbSub', `Éves díj • ${fmtFt(Math.round((Number(state.kgfbAnnualFt) || 0) / 12000), ' eFt/hó')}`);
          setText('carCostCascoSub', `Éves díj • ${fmtFt(Math.round((Number(state.cascoAnnualFt) || 0) / 12000), ' eFt/hó')}`);
          setText('carCostMotSub', `${state.awd ? '4×4 felárral • ' : '2 éves ciklus • '}${fmtFt(Math.round((Number(state.motPer2YearsFt) || 0) / 24000), ' eFt/hó')}`);
          setText('carCostVignetteSub', `${m.vignetteCategory} kategória • ${fmtFt(Math.round(m.vignetteAnnualUsedFt / 12000), ' eFt/hó')}`);
          const updateServiceSub = (elId, detail) => {
            const el = document.getElementById(elId);
            if (!el) return;
            const monthlyEft = Math.round((Number(detail.monthlyFt) || 0) / 1000);
            el.textContent = fmtFt(monthlyEft, ' eFt/hó');
            el.title = detail.missingAnnualKm ? 'Add meg az éves futásteljesítményt a km-alapú számításhoz' : '';
          };
          updateServiceSub('carCostServiceSub', m.serviceDetails.service);
          updateServiceSub('carCostTiresSub', m.serviceDetails.tires);
          updateServiceSub('carCostWinterTiresSub', m.serviceDetails.winterTires);
          updateServiceSub('carCostBatterySub', m.serviceDetails.battery);
          updateServiceSub('carCostRepairSub', m.serviceDetails.repair);
          setText('carCostParkingSub', `Havi díj • ${fmtFt(Math.round(((Number(state.parkingMonthlyFt) || 0) * 12) / 1000), ' eFt/év')}`);
          setText('carCostWashSub', `Havi díj • ${fmtFt(Math.round(((Number(state.washMonthlyFt) || 0) * 12) / 1000), ' eFt/év')}`);

          // Egyedi tételek havi/éves bontásának frissítése helyben (fókuszvesztés nélkül)
          document.querySelectorAll('#carCustomServiceItems [data-car-custom-id]').forEach((row) => {
            const detail = m.customServiceDetails[row.dataset.carCustomId];
            const subEl = row.querySelector('[data-car-sub="1"]');
            if (subEl && detail) {
              subEl.textContent = fmtFt(Math.round((Number(detail.monthlyFt) || 0) / 1000), ' eFt/hó');
              subEl.title = detail.missingAnnualKm ? 'Add meg az éves futásteljesítményt a km-alapú számításhoz' : '';
            }
          });
          document.querySelectorAll('#carCustomFixedItems [data-car-custom-id]').forEach((row) => {
            const detail = m.customFixedDetails[row.dataset.carCustomId];
            const subEl = row.querySelector('[data-car-sub="1"]');
            if (subEl && detail) {
              subEl.textContent = detail.subText;
            }
          });
          document.querySelectorAll('#carCustomUsageItems [data-car-custom-id]').forEach((row) => {
            const detail = m.customUsageDetails[row.dataset.carCustomId];
            const subEl = row.querySelector('[data-car-sub="1"]');
            if (subEl && detail) {
              subEl.textContent = detail.subText;
              subEl.title = detail.missingAnnualKm ? 'Add meg az éves futásteljesítményt a számításhoz' : '';
            }
          });

          // Blokk összesítők (eFt/hó)
          setText('carFixedTotalMonthly', fmtFt(Math.round(m.monthlyFixedFt / 1000), ' eFt/hó'));
          setText('carUsageTotalMonthly', fmtFt(Math.round(m.monthlyUsageFt / 1000), ' eFt/hó'));
          setText('carServiceTotalMonthly', fmtFt(Math.round(m.monthlyServiceFt / 1000), ' eFt/hó'));

          // Élő szinkron a Bevétel és kiadás tervező linkelt közlekedési soraihoz
          if (typeof window.syncCashflowFromGepjarmu === 'function') {
            window.syncCashflowFromGepjarmu({ fromGepjarmu: true });
          }
        }

        function bindNumeric(id, stateKey, onChangeExtra) {
          const el = document.getElementById(id);
          if (!el) return;
          el.addEventListener('input', () => {
            const raw = el.value.trim();
            state[stateKey] = raw === '' ? 0 : (parseFloat(raw) || 0);
            state.userTouched = true;
            if (onChangeExtra) onChangeExtra(state[stateKey]);
            recalculateAndRender();
            saveState();
          });
        }

        function bindGroupedIntInput(id, stateKey, options) {
          const inputEl = document.getElementById(id);
          if (!inputEl) return;
          const opts = options || {};
          const maxDigits = opts.maxDigits || MAX_SERVICE_EFT_DIGITS;
          const maxValue = opts.maxValue || (Math.pow(10, maxDigits) - 1);
          const multiplier = opts.multiplier || 1;
          const onChangeExtra = opts.onChangeExtra;

          const applyValue = (rawValue, digitsBefore) => {
            const sanitized = sanitizeGroupedIntInput(rawValue, maxDigits, maxValue);
            if (inputEl.value !== sanitized.display) {
              inputEl.value = sanitized.display;
            }
            if (typeof digitsBefore === 'number') {
              const clamped = Math.min(digitsBefore, sanitized.display.replace(/\D/g, '').length);
              setCaretByDigitOffset(inputEl, clamped);
            }
            const nextVal = sanitized.numeric * multiplier;
            state[stateKey] = nextVal;
            state.userTouched = true;
            if (onChangeExtra) onChangeExtra(nextVal);
            recalculateAndRender();
            saveState();
          };

          inputEl.addEventListener('keydown', (e) => {
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            const start = inputEl.selectionStart ?? inputEl.value.length;
            const end = inputEl.selectionEnd ?? inputEl.value.length;
            if (e.key === 'Backspace' && start === end && start > 0 && inputEl.value[start - 1] === ' ') {
              e.preventDefault();
              const nextRaw = inputEl.value.slice(0, Math.max(0, start - 2)) + inputEl.value.slice(start);
              applyValue(nextRaw, countDigitsBefore(inputEl.value, Math.max(0, start - 2)));
              return;
            }
            if (e.key === 'Delete' && start === end && start < inputEl.value.length && inputEl.value[start] === ' ') {
              e.preventDefault();
              const nextRaw = inputEl.value.slice(0, start) + inputEl.value.slice(start + 2);
              applyValue(nextRaw, countDigitsBefore(inputEl.value, start));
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
            if (totalDigits - selectedDigits >= maxDigits) {
              e.preventDefault();
            }
          });

          inputEl.addEventListener('beforeinput', (e) => {
            if (e.inputType && e.inputType.startsWith('insert') && typeof e.data === 'string' && !/^\d+$/.test(e.data)) {
              e.preventDefault();
            }
          });

          inputEl.addEventListener('paste', (e) => {
            e.preventDefault();
            const text = (e.clipboardData || window.clipboardData)?.getData('text') || '';
            const digits = text.replace(/\D/g, '');
            const start = inputEl.selectionStart ?? inputEl.value.length;
            const end = inputEl.selectionEnd ?? inputEl.value.length;
            const digitsBefore = countDigitsBefore(inputEl.value, start) + digits.length;
            const nextRaw = inputEl.value.slice(0, start) + digits + inputEl.value.slice(end);
            applyValue(nextRaw, digitsBefore);
          });

          inputEl.addEventListener('focus', () => {
            inputEl.select();
          });

          inputEl.addEventListener('input', () => {
            const start = inputEl.selectionStart ?? inputEl.value.length;
            applyValue(inputEl.value, countDigitsBefore(inputEl.value, start));
          });

          const finalize = () => {
            const sanitized = sanitizeGroupedIntInput(inputEl.value, maxDigits, maxValue);
            inputEl.value = fmtNum(sanitized.numeric);
            state[stateKey] = sanitized.numeric * multiplier;
            recalculateAndRender();
            saveState();
          };
          inputEl.addEventListener('blur', finalize);
          inputEl.addEventListener('change', finalize);
        }

        function bindServiceEftInput(id, stateKey, onChangeExtra) {
          bindGroupedIntInput(id, stateKey, {
            maxDigits: MAX_SERVICE_EFT_DIGITS,
            maxValue: MAX_SERVICE_EFT,
            multiplier: 1000,
            onChangeExtra
          });
        }

        function bindFixedEftInput(id, stateKey, onChangeExtra) {
          bindGroupedIntInput(id, stateKey, {
            maxDigits: MAX_FIXED_EFT_DIGITS,
            maxValue: MAX_FIXED_EFT,
            multiplier: 1000,
            onChangeExtra
          });
        }

        function attachDelegatedGroupedInt(containerEl, opts) {
          if (!containerEl) return;
          const { fieldName, getItemByRow, maxDigits, maxValue, multiplier } = opts;

          const applyAmount = (inputEl, rawValue, digitsBefore) => {
            const row = inputEl.closest('[data-car-custom-id]');
            if (!row) return;
            const item = getItemByRow(row);
            if (!item) return;
            const sanitized = sanitizeGroupedIntInput(rawValue, maxDigits, maxValue);
            if (inputEl.value !== sanitized.display) {
              inputEl.value = sanitized.display;
            }
            if (typeof digitsBefore === 'number') {
              const clamped = Math.min(digitsBefore, sanitized.display.replace(/\D/g, '').length);
              setCaretByDigitOffset(inputEl, clamped);
            }
            item.amountFt = sanitized.numeric * multiplier;
            state.userTouched = true;
            recalculateAndRender();
            saveState();
          };

          containerEl.addEventListener('keydown', (e) => {
            if (e.target.dataset.carField !== fieldName) return;
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            const inputEl = e.target;
            const start = inputEl.selectionStart ?? inputEl.value.length;
            const end = inputEl.selectionEnd ?? inputEl.value.length;
            if (e.key === 'Backspace' && start === end && start > 0 && inputEl.value[start - 1] === ' ') {
              e.preventDefault();
              const nextRaw = inputEl.value.slice(0, Math.max(0, start - 2)) + inputEl.value.slice(start);
              applyAmount(inputEl, nextRaw, countDigitsBefore(inputEl.value, Math.max(0, start - 2)));
              return;
            }
            if (e.key === 'Delete' && start === end && start < inputEl.value.length && inputEl.value[start] === ' ') {
              e.preventDefault();
              const nextRaw = inputEl.value.slice(0, start) + inputEl.value.slice(start + 2);
              applyAmount(inputEl, nextRaw, countDigitsBefore(inputEl.value, start));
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
            if (totalDigits - selectedDigits >= maxDigits) {
              e.preventDefault();
            }
          });

          containerEl.addEventListener('beforeinput', (e) => {
            if (e.target.dataset.carField !== fieldName) return;
            if (e.inputType && e.inputType.startsWith('insert') && typeof e.data === 'string' && !/^\d+$/.test(e.data)) {
              e.preventDefault();
            }
          });

          containerEl.addEventListener('paste', (e) => {
            if (e.target.dataset.carField !== fieldName) return;
            e.preventDefault();
            const inputEl = e.target;
            const text = (e.clipboardData || window.clipboardData)?.getData('text') || '';
            const digits = text.replace(/\D/g, '');
            const start = inputEl.selectionStart ?? inputEl.value.length;
            const end = inputEl.selectionEnd ?? inputEl.value.length;
            const digitsBefore = countDigitsBefore(inputEl.value, start) + digits.length;
            const nextRaw = inputEl.value.slice(0, start) + digits + inputEl.value.slice(end);
            applyAmount(inputEl, nextRaw, digitsBefore);
          });

          containerEl.addEventListener('focusin', (e) => {
            if (e.target.dataset.carField === fieldName) e.target.select();
          });

          containerEl.addEventListener('focusout', (e) => {
            if (e.target.dataset.carField !== fieldName) return;
            const inputEl = e.target;
            const sanitized = sanitizeGroupedIntInput(inputEl.value, maxDigits, maxValue);
            inputEl.value = fmtNum(sanitized.numeric);
            const row = inputEl.closest('[data-car-custom-id]');
            const item = row && getItemByRow(row);
            if (item) {
              item.amountFt = sanitized.numeric * multiplier;
              recalculateAndRender();
              saveState();
            }
          });

          containerEl.addEventListener('input', (e) => {
            if (e.target.dataset.carField !== fieldName) return;
            const start = e.target.selectionStart ?? e.target.value.length;
            applyAmount(e.target, e.target.value, countDigitsBefore(e.target.value, start));
          });
        }

        function bindText(id, stateKey, transform) {
          const el = document.getElementById(id);
          if (!el) return;
          el.addEventListener('input', () => {
            state[stateKey] = transform ? transform(el.value) : el.value;
            state.userTouched = true;
            recalculateAndRender();
            saveState();
          });
        }

        function bindCheckbox(id, stateKey) {
          const el = document.getElementById(id);
          if (!el) return;
          el.addEventListener('change', () => {
            state[stateKey] = el.checked;
            state.userTouched = true;
            recalculateAndRender();
            saveState();
          });
        }

        return {
          init: function () {
            if (initialized) return;
            initialized = true;

            // Autóvásárlás adatai blokk összecsukása / kinyitása
            const btnTogglePurchase = document.getElementById('btnToggleCarPurchaseData');
            if (btnTogglePurchase) {
              btnTogglePurchase.addEventListener('click', () => {
                state.purchaseDataCollapsed = !state.purchaseDataCollapsed;
                syncPurchaseDataCollapseUI();
                saveState();
              });
            }

            // Jármű törzsadatai blokk összecsukása / kinyitása
            const btnToggleMaster = document.getElementById('btnToggleCarMasterData');
            if (btnToggleMaster) {
              btnToggleMaster.addEventListener('click', () => {
                state.masterDataCollapsed = !state.masterDataCollapsed;
                syncMasterDataCollapseUI();
                saveState();
              });
            }

            // Jármű állapota blokk összecsukása / kinyitása
            const btnToggleStatus = document.getElementById('btnToggleCarStatusData');
            if (btnToggleStatus) {
              btnToggleStatus.addEventListener('click', () => {
                state.statusDataCollapsed = !state.statusDataCollapsed;
                syncStatusDataCollapseUI();
                saveState();
              });
            }

            // Fix fenntartási költségek blokk összecsukása / kinyitása
            const btnToggleFixed = document.getElementById('btnToggleCarFixedData');
            if (btnToggleFixed) {
              btnToggleFixed.addEventListener('click', () => {
                state.fixedDataCollapsed = !state.fixedDataCollapsed;
                syncFixedDataCollapseUI();
                saveState();
              });
            }

            // Futásteljesítménnyel arányos költségek blokk összecsukása / kinyitása
            const btnToggleUsage = document.getElementById('btnToggleCarUsageData');
            if (btnToggleUsage) {
              btnToggleUsage.addEventListener('click', () => {
                state.usageDataCollapsed = !state.usageDataCollapsed;
                syncUsageDataCollapseUI();
                saveState();
              });
            }

            // Szerviz költségek blokk összecsukása / kinyitása
            const btnToggleService = document.getElementById('btnToggleCarServiceData');
            if (btnToggleService) {
              btnToggleService.addEventListener('click', () => {
                state.serviceDataCollapsed = !state.serviceDataCollapsed;
                syncServiceDataCollapseUI();
                saveState();
              });
            }

            // Üzemmód váltó (dropdown)
            const modeSelectEl = document.getElementById('carModeSelect');
            if (modeSelectEl) {
              modeSelectEl.addEventListener('change', (e) => {
                const mode = e.target.value;
                if (mode !== 'owned' && mode !== 'purchase') return;
                state.mode = mode;
                state.userTouched = true;
                syncInputsFromState();
                recalculateAndRender();
                saveState();
              });
            }

            // JSZP PDF feltöltés
            const btnJszp = document.getElementById('btnImportJszpPdf');
            const inputJszp = document.getElementById('jszpPdfFileInput');
            if (btnJszp && inputJszp) {
              btnJszp.addEventListener('click', () => {
                inputJszp.value = '';
                inputJszp.click();
              });
              inputJszp.addEventListener('change', async (e) => {
                const file = e.target.files && e.target.files[0];
                if (!file) return;
                try {
                  showInfoToast('JSZP adatlap feldolgozása...', 'top-center');
                  const parsed = await extractJszpFromPdfFile(file);
                  const detectedKeys = JSZP_PREVIEW_FIELDS.filter(f => parsed[f.key] !== undefined && parsed[f.key] !== null && parsed[f.key] !== '');
                  if (detectedKeys.length === 0) {
                    showImportErrorModal(
                      'JSZP PDF beolvasási hiba',
                      'Nem sikerült járműadatokat kiolvasni a PDF-ből. Ellenőrizd, hogy a hivatalos JSZP szöveges PDF adatlapját választottad-e ki (nem szkennelt fotót).',
                      file.name
                    );
                    return;
                  }
                  openJszpPreviewModal(parsed);
                } catch (err) {
                  showImportErrorModal(
                    'JSZP PDF beolvasási hiba',
                    `Hiba történt a JSZP PDF olvasása közben: ${err && err.message ? err.message : 'ismeretlen hiba'}`,
                    file.name
                  );
                }
              });
            }

            // JSZP előnézeti modál gombok
            document.getElementById('btnCloseJszpModal')?.addEventListener('click', closeJszpPreviewModal);
            document.getElementById('btnCancelJszpImport')?.addEventListener('click', closeJszpPreviewModal);
            document.getElementById('btnConfirmJszpImport')?.addEventListener('click', applyJszpPreviewSelection);
            document.getElementById('jszpImportModal')?.addEventListener('click', (e) => {
              if (e.target && e.target.id === 'jszpImportModal') closeJszpPreviewModal();
            });

            // JSZP óraállás gyorsgombok
            document.getElementById('btnApplyJszpAvgAll')?.addEventListener('click', () => {
              const s = computeOdometerStats(state.odometerHistory);
              if (s.avgAll) {
                state.annualKm = s.avgAll;
                state.userTouched = true;
                syncInputsFromState();
                recalculateAndRender();
                saveState();
                showInfoToast(`Éves futás beállítva: ${fmtNum(s.avgAll)} km/év`, 'top-center');
              }
            });
            document.getElementById('btnApplyJszpAvgRecent')?.addEventListener('click', () => {
              const s = computeOdometerStats(state.odometerHistory);
              if (s.avgRecent) {
                state.annualKm = s.avgRecent;
                state.userTouched = true;
                syncInputsFromState();
                recalculateAndRender();
                saveState();
                showInfoToast(`Éves futás beállítva: ${fmtNum(s.avgRecent)} km/év`, 'top-center');
              }
            });

            // 1. blokk mezők
            bindText('carMake', 'make');
            bindText('carModel', 'model');
            bindText('carPlate', 'plate', v => String(v || '').toUpperCase());
            const yearEl = document.getElementById('carYear');
            if (yearEl) {
              const MAX_YEAR_DIGITS = 4;
              yearEl.addEventListener('keydown', (e) => {
                if (e.ctrlKey || e.metaKey || e.altKey) return;
                const allowed = ['Backspace', 'Delete', 'Tab', 'Enter', 'Escape', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
                if (allowed.includes(e.key)) return;
                if (!/^\d$/.test(e.key)) {
                  e.preventDefault();
                  return;
                }
                const selLen = Math.abs((yearEl.selectionEnd || 0) - (yearEl.selectionStart || 0));
                const curDigits = String(yearEl.value || '').replace(/\D/g, '').length;
                if (selLen === 0 && curDigits >= MAX_YEAR_DIGITS) {
                  e.preventDefault();
                }
              });
              yearEl.addEventListener('beforeinput', (e) => {
                if (e.data === null || e.data === undefined) return;
                if (/\D/.test(e.data)) {
                  e.preventDefault();
                  return;
                }
                const selLen = Math.abs((yearEl.selectionEnd || 0) - (yearEl.selectionStart || 0));
                const curDigits = String(yearEl.value || '').replace(/\D/g, '').length;
                if (curDigits - selLen + e.data.length > MAX_YEAR_DIGITS) {
                  e.preventDefault();
                }
              });
              yearEl.addEventListener('paste', (e) => {
                e.preventDefault();
                const pasted = (e.clipboardData || window.clipboardData).getData('text') || '';
                const digitsOnly = pasted.replace(/\D/g, '');
                const start = yearEl.selectionStart ?? yearEl.value.length;
                const end = yearEl.selectionEnd ?? yearEl.value.length;
                const merged = (yearEl.value.slice(0, start) + digitsOnly + yearEl.value.slice(end))
                  .replace(/\D/g, '')
                  .slice(0, MAX_YEAR_DIGITS);
                yearEl.value = merged;
                state.year = merged === '' ? 0 : Math.min(9999, parseInt(merged, 10) || 0);
                state.userTouched = true;
                recalculateAndRender();
                saveState();
              });
              yearEl.addEventListener('input', () => {
                const cleaned = String(yearEl.value || '').replace(/\D/g, '').slice(0, MAX_YEAR_DIGITS);
                if (yearEl.value !== cleaned) yearEl.value = cleaned;
                state.year = cleaned === '' ? 0 : Math.min(9999, parseInt(cleaned, 10) || 0);
                state.userTouched = true;
                recalculateAndRender();
                saveState();
              });
            }
            bindNumeric('carPowerKw', 'powerKw');
            bindNumeric('carDisplacementCc', 'displacementCc');
            bindNumeric('carSeats', 'seats');
            bindNumeric('carGrossWeight', 'grossWeightKg');
            bindNumeric('carCurbWeight', 'curbWeightKg');
            bindText('carMotValidUntil', 'motValidUntil');
            bindText('carOdometerDate', 'odometerDate');
            const odoEl = document.getElementById('carOdometerKm');
            if (odoEl) {
              const MAX_ODO_DIGITS = 7;
              odoEl.addEventListener('keydown', (e) => {
                if (e.ctrlKey || e.metaKey || e.altKey) return;
                const allowed = ['Backspace', 'Delete', 'Tab', 'Enter', 'Escape', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
                if (allowed.includes(e.key)) return;
                if (!/^\d$/.test(e.key)) {
                  e.preventDefault();
                  return;
                }
                const selLen = Math.abs((odoEl.selectionEnd || 0) - (odoEl.selectionStart || 0));
                const curDigits = String(odoEl.value || '').replace(/\D/g, '').length;
                if (selLen === 0 && curDigits >= MAX_ODO_DIGITS) {
                  e.preventDefault();
                }
              });
              odoEl.addEventListener('beforeinput', (e) => {
                if (e.data === null || e.data === undefined) return;
                if (/\D/.test(e.data)) {
                  e.preventDefault();
                  return;
                }
                const selLen = Math.abs((odoEl.selectionEnd || 0) - (odoEl.selectionStart || 0));
                const curDigits = String(odoEl.value || '').replace(/\D/g, '').length;
                if (curDigits - selLen + e.data.length > MAX_ODO_DIGITS) {
                  e.preventDefault();
                }
              });
              odoEl.addEventListener('paste', (e) => {
                e.preventDefault();
                const pasted = (e.clipboardData || window.clipboardData).getData('text') || '';
                const digitsOnly = pasted.replace(/\D/g, '');
                const start = odoEl.selectionStart ?? odoEl.value.length;
                const end = odoEl.selectionEnd ?? odoEl.value.length;
                const merged = (odoEl.value.slice(0, start) + digitsOnly + odoEl.value.slice(end))
                  .replace(/\D/g, '')
                  .slice(0, MAX_ODO_DIGITS);
                odoEl.value = merged;
                state.odometerKm = merged === '' ? 0 : Math.min(9999999, parseInt(merged, 10) || 0);
                state.userTouched = true;
                recalculateAndRender();
                saveState();
              });
              odoEl.addEventListener('input', () => {
                const cleaned = String(odoEl.value || '').replace(/\D/g, '').slice(0, MAX_ODO_DIGITS);
                if (odoEl.value !== cleaned) odoEl.value = cleaned;
                state.odometerKm = cleaned === '' ? 0 : Math.min(9999999, parseInt(cleaned, 10) || 0);
                state.userTouched = true;
                recalculateAndRender();
                saveState();
              });
            }

            document.getElementById('carFuel')?.addEventListener('change', (e) => {
              state.fuel = e.target.value;
              if (state.fuel === 'elektromos' && ['09', '14', '15', '06', 'other'].includes(state.envClass)) {
                state.envClass = '5E';
              }
              syncFuelUnitDefaultsIfNeeded();
              state.userTouched = true;
              syncInputsFromState();
              recalculateAndRender();
              saveState();
            });
            document.getElementById('carEnvClass')?.addEventListener('change', (e) => {
              state.envClass = e.target.value;
              state.userTouched = true;
              recalculateAndRender();
              saveState();
            });
            document.getElementById('carCategory')?.addEventListener('change', (e) => {
              state.category = e.target.value;
              state.userTouched = true;
              recalculateAndRender();
              saveState();
            });
            document.getElementById('carTransmission')?.addEventListener('change', (e) => {
              state.transmission = e.target.value;
              state.userTouched = true;
              recalculateAndRender();
              saveState();
            });
            document.getElementById('carAwd')?.addEventListener('change', (e) => {
              state.awd = e.target.value === 'yes';
              state.userTouched = true;
              recalculateAndRender();
              saveState();
            });

            // 2. blokk mezők
            bindGroupedIntInput('carCurrentValueEft', 'currentValueEft', { maxDigits: 6, maxValue: 999999, multiplier: 1 });
            bindNumeric('carDepreciationPctOwned', 'depreciationPctOwned');
            bindGroupedIntInput('carPurchasePriceEft', 'purchasePriceEft', { maxDigits: 6, maxValue: 999999, multiplier: 1 });
            bindNumeric('carDepreciationPctPurchase', 'depreciationPctPurchase');
            document.querySelectorAll('input[name="carFinancingType"]').forEach(r => {
              r.addEventListener('change', () => {
                state.financingType = r.value === 'loan' ? 'loan' : 'cash';
                state.userTouched = true;
                syncInputsFromState();
                recalculateAndRender();
                saveState();
              });
            });
            bindGroupedIntInput('carDownPaymentEft', 'downPaymentEft', { maxDigits: 6, maxValue: 999999, multiplier: 1 });
            bindNumeric('carLoanRatePct', 'loanRatePct');
            bindNumeric('carLoanTermMonths', 'loanTermMonths');

            bindCheckbox('carOneOffTransferDutyActive', 'transferDutyActive');
            bindGroupedIntInput('carOneOffTransferDutyFt', 'transferDutyFt', { maxDigits: 7, maxValue: 5000000, multiplier: 1, onChangeExtra: () => { state.transferDutyAuto = false; } });
            bindCheckbox('carOneOffOriginActive', 'originActive');
            bindGroupedIntInput('carOneOffOriginFt', 'originFt', { maxDigits: 6, maxValue: 500000, multiplier: 1, onChangeExtra: () => { state.originAuto = false; } });
            bindCheckbox('carOneOffDocsActive', 'docsActive');
            bindGroupedIntInput('carOneOffDocsFt', 'docsFt', { maxDigits: 6, maxValue: 200000, multiplier: 1 });
            bindCheckbox('carOneOffInitialServiceActive', 'initialServiceActive');
            bindGroupedIntInput('carOneOffInitialServiceFt', 'initialServiceFt', { maxDigits: 7, maxValue: 5000000, multiplier: 1 });

            document.getElementById('btnCarResetTransferAuto')?.addEventListener('click', () => {
              state.transferDutyAuto = true;
              state.originAuto = true;
              state.docsFt = 12000;
              state.userTouched = true;
              syncInputsFromState();
              recalculateAndRender();
              saveState();
              showInfoToast('Átírási díjak újraszámolva a jármű adatai alapján.', 'top-center');
            });

            bindNumeric('carAnnualKm', 'annualKm');
            bindNumeric('carConsumption', 'consumption');
            bindGroupedIntInput('carFuelPrice', 'fuelPrice', { maxDigits: 5, maxValue: 50000, multiplier: 1 });

            // 3. blokk mezők (Fix fenntartás: 6 jegyű eFt; Szerviz: max. 4 jegyű eFt)
            bindCheckbox('carCostTaxActive', 'taxActive');
            bindFixedEftInput('carCostTaxAnnual', 'taxAnnualFt', () => { state.taxAuto = false; });
            document.getElementById('btnCarTaxAuto')?.addEventListener('click', () => {
              state.taxAuto = true;
              state.userTouched = true;
              recalculateAndRender();
              saveState();
            });
            bindCheckbox('carCostKgfbActive', 'kgfbActive');
            bindFixedEftInput('carCostKgfbAnnual', 'kgfbAnnualFt');
            bindCheckbox('carCostCascoActive', 'cascoActive');
            bindFixedEftInput('carCostCascoAnnual', 'cascoAnnualFt');
            bindCheckbox('carCostMotActive', 'motActive');
            bindFixedEftInput('carCostMotPer2Years', 'motPer2YearsFt');
            bindCheckbox('carCostVignetteActive', 'vignetteActive');
            bindFixedEftInput('carCostVignetteAnnual', 'vignetteAnnualFt');
            bindCheckbox('carCostServiceActive', 'serviceActive');
            bindServiceEftInput('carCostServiceAnnual', 'serviceAnnualFt');
            bindCheckbox('carCostTiresActive', 'tiresActive');
            bindServiceEftInput('carCostTiresAnnual', 'tiresAnnualFt');
            bindCheckbox('carCostWinterTiresActive', 'winterTiresActive');
            bindServiceEftInput('carCostWinterTiresAnnual', 'winterTiresAnnualFt');
            bindCheckbox('carCostBatteryActive', 'batteryActive');
            bindServiceEftInput('carCostBatteryAnnual', 'batteryAnnualFt');
            bindCheckbox('carCostRepairActive', 'repairActive');
            bindServiceEftInput('carCostRepairAnnual', 'repairAnnualFt');

            SERVICE_PERIOD_ITEMS.forEach((cfg) => {
              const inputEl = document.getElementById(cfg.inputId);
              if (inputEl) {
                inputEl.addEventListener('input', () => {
                  const mode = state[cfg.modeKey];
                  const maxVal = mode === 'km' ? 999999 : (mode === 'years' ? 30 : 240);
                  const parsed = Math.min(maxVal, Math.max(0, parseInt(inputEl.value, 10) || 0));
                  const targetKey = mode === 'km' ? cfg.kmKey : (mode === 'years' ? cfg.yearsKey : cfg.monthsKey);
                  state[targetKey] = parsed;
                  state.userTouched = true;
                  recalculateAndRender();
                  saveState();
                });
              }
              const selectEl = document.getElementById(cfg.selectId);
              if (selectEl) {
                selectEl.addEventListener('change', (e) => {
                  const nextMode = (e.target.value === 'km' || e.target.value === 'years') ? e.target.value : 'months';
                  if (state[cfg.modeKey] === nextMode) return;
                  state[cfg.modeKey] = nextMode;
                  state.userTouched = true;
                  syncServicePeriodControl(cfg);
                  recalculateAndRender();
                  saveState();
                });
              }
            });

            bindCheckbox('carCostParkingActive', 'parkingActive');
            bindFixedEftInput('carCostParkingMonthly', 'parkingMonthlyFt');
            bindCheckbox('carCostWashActive', 'washActive');
            bindFixedEftInput('carCostWashMonthly', 'washMonthlyFt');

            // Egyedi tételek felvétele minden gépjármű költségblokkba
            const focusNewCustomItem = (containerId, newId) => {
              const input = document.querySelector(`#${containerId} [data-car-custom-id="${newId}"] input[data-car-field="name"]`);
              if (input) input.focus();
            };

            const applyRowActiveVisual = (row, active) => {
              if (!row) return;
              row.classList.toggle('bg-slate-50/60', !active);
              row.classList.toggle('opacity-65', !active);
              row.classList.toggle('hover:bg-slate-50/70', active);
              const amtInput = row.querySelector('input[data-car-field="amountFt"], input[data-car-field="amountEft"]');
              if (amtInput) {
                amtInput.classList.toggle('line-through', !active);
                amtInput.classList.toggle('text-slate-400', !active);
                amtInput.classList.toggle('text-slate-900', active);
              }
            };

            document.getElementById('btnAddCarPurchaseItem')?.addEventListener('click', () => {
              if (!Array.isArray(state.customPurchaseItems)) state.customPurchaseItems = [];
              const id = genCarCustomId('car_purch');
              state.customPurchaseItems.push({ id, active: true, name: '', note: '', amountFt: 0 });
              state.purchaseDataCollapsed = false;
              state.userTouched = true;
              syncPurchaseDataCollapseUI();
              renderCustomPurchaseItems();
              recalculateAndRender();
              saveState();
              focusNewCustomItem('carCustomPurchaseItems', id);
            });

            document.getElementById('btnAddCarServiceItem')?.addEventListener('click', () => {
              if (!Array.isArray(state.customServiceItems)) state.customServiceItems = [];
              const id = genCarCustomId('car_serv');
              state.customServiceItems.push({
                id,
                active: true,
                name: '',
                periodMode: 'years',
                periodMonths: 12,
                periodYears: 1,
                periodKm: 15000,
                amountFt: 0
              });
              state.serviceDataCollapsed = false;
              state.userTouched = true;
              syncServiceDataCollapseUI();
              renderCustomServiceItems();
              recalculateAndRender();
              saveState();
              focusNewCustomItem('carCustomServiceItems', id);
            });

            document.getElementById('btnAddCarFixedItem')?.addEventListener('click', () => {
              if (!Array.isArray(state.customFixedItems)) state.customFixedItems = [];
              const id = genCarCustomId('car_fix');
              state.customFixedItems.push({ id, active: true, name: '', period: 'yearly', amountFt: 0 });
              state.fixedDataCollapsed = false;
              state.userTouched = true;
              syncFixedDataCollapseUI();
              renderCustomFixedItems();
              recalculateAndRender();
              saveState();
              focusNewCustomItem('carCustomFixedItems', id);
            });

            document.getElementById('btnAddCarUsageItem')?.addEventListener('click', () => {
              if (!Array.isArray(state.customUsageItems)) state.customUsageItems = [];
              const id = genCarCustomId('car_use');
              state.customUsageItems.push({ id, active: true, name: '', unit: 'per100km', amountFt: 0 });
              state.usageDataCollapsed = false;
              state.userTouched = true;
              syncUsageDataCollapseUI();
              renderCustomUsageItems();
              recalculateAndRender();
              saveState();
              focusNewCustomItem('carCustomUsageItems', id);
            });

            // Delegált eseménykezelés: Autóvásárlás egyedi tételek (pénzügyi tagolt Ft)
            const purchListEl = document.getElementById('carCustomPurchaseItems');
            if (purchListEl) {
              attachDelegatedGroupedInt(purchListEl, {
                fieldName: 'amountFt',
                getItemByRow: (row) => (state.customPurchaseItems || []).find(it => it.id === row.dataset.carCustomId),
                maxDigits: 8,
                maxValue: 50000000,
                multiplier: 1
              });
              purchListEl.addEventListener('click', (e) => {
                const delBtn = e.target.closest('[data-car-action="delete"]');
                if (!delBtn) return;
                const row = delBtn.closest('[data-car-custom-id]');
                if (!row) return;
                const id = row.dataset.carCustomId;
                state.customPurchaseItems = (state.customPurchaseItems || []).filter(it => it.id !== id);
                state.userTouched = true;
                renderCustomPurchaseItems();
                recalculateAndRender();
                saveState();
              });
              purchListEl.addEventListener('input', (e) => {
                const row = e.target.closest('[data-car-custom-id]');
                if (!row) return;
                const item = (state.customPurchaseItems || []).find(it => it.id === row.dataset.carCustomId);
                if (!item) return;
                const field = e.target.dataset.carField;
                if (field === 'name') item.name = e.target.value;
                else if (field === 'note') item.note = e.target.value;
                else return;
                state.userTouched = true;
                recalculateAndRender();
                saveState();
              });
              purchListEl.addEventListener('change', (e) => {
                const row = e.target.closest('[data-car-custom-id]');
                if (!row) return;
                const item = (state.customPurchaseItems || []).find(it => it.id === row.dataset.carCustomId);
                if (!item || e.target.dataset.carField !== 'active') return;
                item.active = e.target.checked;
                applyRowActiveVisual(row, item.active);
                state.userTouched = true;
                recalculateAndRender();
                saveState();
              });
            }

            // Delegált eseménykezelés: Szerviz egyedi tételek (max. 4 jegyű pénzügyi tagolt eFt összeggel)
            const servListEl = document.getElementById('carCustomServiceItems');
            if (servListEl) {
              attachDelegatedGroupedInt(servListEl, {
                fieldName: 'amountEft',
                getItemByRow: (row) => (state.customServiceItems || []).find(it => it.id === row.dataset.carCustomId),
                maxDigits: MAX_SERVICE_EFT_DIGITS,
                maxValue: MAX_SERVICE_EFT,
                multiplier: 1000
              });
              servListEl.addEventListener('click', (e) => {
                const delBtn = e.target.closest('[data-car-action="delete"]');
                if (!delBtn) return;
                const row = delBtn.closest('[data-car-custom-id]');
                if (!row) return;
                const id = row.dataset.carCustomId;
                state.customServiceItems = (state.customServiceItems || []).filter(it => it.id !== id);
                state.userTouched = true;
                renderCustomServiceItems();
                recalculateAndRender();
                saveState();
              });
              servListEl.addEventListener('input', (e) => {
                const row = e.target.closest('[data-car-custom-id]');
                if (!row) return;
                const item = (state.customServiceItems || []).find(it => it.id === row.dataset.carCustomId);
                if (!item) return;
                const field = e.target.dataset.carField;
                if (field === 'name') {
                  item.name = e.target.value;
                } else if (field === 'periodVal') {
                  const mode = (item.periodMode === 'km' || item.periodMode === 'years') ? item.periodMode : 'months';
                  const maxVal = mode === 'km' ? 999999 : (mode === 'years' ? 30 : 240);
                  const parsed = Math.min(maxVal, Math.max(0, parseInt(e.target.value, 10) || 0));
                  if (mode === 'km') item.periodKm = parsed;
                  else if (mode === 'years') item.periodYears = parsed;
                  else item.periodMonths = parsed;
                } else {
                  return;
                }
                state.userTouched = true;
                recalculateAndRender();
                saveState();
              });
              servListEl.addEventListener('change', (e) => {
                const row = e.target.closest('[data-car-custom-id]');
                if (!row) return;
                const item = (state.customServiceItems || []).find(it => it.id === row.dataset.carCustomId);
                if (!item) return;
                const field = e.target.dataset.carField;
                if (field === 'active') {
                  item.active = e.target.checked;
                  applyRowActiveVisual(row, item.active);
                } else if (field === 'periodMode') {
                  const nextMode = (e.target.value === 'km' || e.target.value === 'years') ? e.target.value : 'months';
                  item.periodMode = nextMode;
                  const pInput = row.querySelector('input[data-car-field="periodVal"]');
                  if (pInput) {
                    if (nextMode === 'km') {
                      pInput.min = '100'; pInput.max = '999999'; pInput.step = '1000';
                      pInput.value = String(item.periodKm ?? 15000);
                    } else if (nextMode === 'years') {
                      pInput.min = '1'; pInput.max = '30'; pInput.step = '1';
                      pInput.value = String(item.periodYears ?? 1);
                    } else {
                      pInput.min = '1'; pInput.max = '240'; pInput.step = '1';
                      pInput.value = String(item.periodMonths ?? 12);
                    }
                  }
                } else {
                  return;
                }
                state.userTouched = true;
                recalculateAndRender();
                saveState();
              });
            }

            // Delegált eseménykezelés: Fix fenntartási egyedi tételek (6 jegyű pénzügyi tagolt eFt összeggel)
            const fixedListEl = document.getElementById('carCustomFixedItems');
            if (fixedListEl) {
              attachDelegatedGroupedInt(fixedListEl, {
                fieldName: 'amountEft',
                getItemByRow: (row) => (state.customFixedItems || []).find(it => it.id === row.dataset.carCustomId),
                maxDigits: MAX_FIXED_EFT_DIGITS,
                maxValue: MAX_FIXED_EFT,
                multiplier: 1000
              });
              fixedListEl.addEventListener('click', (e) => {
                const delBtn = e.target.closest('[data-car-action="delete"]');
                if (!delBtn) return;
                const row = delBtn.closest('[data-car-custom-id]');
                if (!row) return;
                const id = row.dataset.carCustomId;
                state.customFixedItems = (state.customFixedItems || []).filter(it => it.id !== id);
                state.userTouched = true;
                renderCustomFixedItems();
                recalculateAndRender();
                saveState();
              });
              fixedListEl.addEventListener('input', (e) => {
                const row = e.target.closest('[data-car-custom-id]');
                if (!row) return;
                const item = (state.customFixedItems || []).find(it => it.id === row.dataset.carCustomId);
                if (!item) return;
                if (e.target.dataset.carField === 'name') item.name = e.target.value;
                else return;
                state.userTouched = true;
                recalculateAndRender();
                saveState();
              });
              fixedListEl.addEventListener('change', (e) => {
                const row = e.target.closest('[data-car-custom-id]');
                if (!row) return;
                const item = (state.customFixedItems || []).find(it => it.id === row.dataset.carCustomId);
                if (!item) return;
                const field = e.target.dataset.carField;
                if (field === 'active') {
                  item.active = e.target.checked;
                  applyRowActiveVisual(row, item.active);
                } else if (field === 'period') {
                  item.period = (e.target.value === 'monthly' || e.target.value === '2years') ? e.target.value : 'yearly';
                } else {
                  return;
                }
                state.userTouched = true;
                recalculateAndRender();
                saveState();
              });
            }

            // Delegált eseménykezelés: Futásarányos egyedi tételek (pénzügyi tagolt Ft)
            const usageListEl = document.getElementById('carCustomUsageItems');
            if (usageListEl) {
              attachDelegatedGroupedInt(usageListEl, {
                fieldName: 'amountFt',
                getItemByRow: (row) => (state.customUsageItems || []).find(it => it.id === row.dataset.carCustomId),
                maxDigits: 7,
                maxValue: 5000000,
                multiplier: 1
              });
              usageListEl.addEventListener('click', (e) => {
                const delBtn = e.target.closest('[data-car-action="delete"]');
                if (!delBtn) return;
                const row = delBtn.closest('[data-car-custom-id]');
                if (!row) return;
                const id = row.dataset.carCustomId;
                state.customUsageItems = (state.customUsageItems || []).filter(it => it.id !== id);
                state.userTouched = true;
                renderCustomUsageItems();
                recalculateAndRender();
                saveState();
              });
              usageListEl.addEventListener('input', (e) => {
                const row = e.target.closest('[data-car-custom-id]');
                if (!row) return;
                const item = (state.customUsageItems || []).find(it => it.id === row.dataset.carCustomId);
                if (!item) return;
                if (e.target.dataset.carField === 'name') item.name = e.target.value;
                else return;
                state.userTouched = true;
                recalculateAndRender();
                saveState();
              });
              usageListEl.addEventListener('change', (e) => {
                const row = e.target.closest('[data-car-custom-id]');
                if (!row) return;
                const item = (state.customUsageItems || []).find(it => it.id === row.dataset.carCustomId);
                if (!item) return;
                const field = e.target.dataset.carField;
                if (field === 'active') {
                  item.active = e.target.checked;
                  applyRowActiveVisual(row, item.active);
                } else if (field === 'unit') {
                  item.unit = ['per1km', 'per100km', 'per1000km', 'per10000km'].includes(e.target.value) ? e.target.value : 'per100km';
                } else {
                  return;
                }
                state.userTouched = true;
                recalculateAndRender();
                saveState();
              });
            }

            syncInputsFromState();
            recalculateAndRender();
          },
          getState: function () {
            return JSON.parse(JSON.stringify(state));
          },
          loadState: function (saved) {
            if (!saved || typeof saved !== 'object') return;
            state = {
              ...JSON.parse(JSON.stringify(INITIAL_STATE)),
              ...JSON.parse(JSON.stringify(saved))
            };
            if (!Array.isArray(state.odometerHistory)) state.odometerHistory = [];
            state.year = Math.min(9999, Math.max(0, parseInt(state.year, 10) || 0));
            state.odometerKm = Math.min(9999999, Math.max(0, parseInt(state.odometerKm, 10) || 0));
            if (typeof state.odometerDate !== 'string') state.odometerDate = '';

            state.taxAnnualFt = ftToFixedEft(state.taxAnnualFt) * 1000;
            state.kgfbAnnualFt = ftToFixedEft(state.kgfbAnnualFt) * 1000;
            state.cascoAnnualFt = ftToFixedEft(state.cascoAnnualFt) * 1000;
            state.motPer2YearsFt = ftToFixedEft(state.motPer2YearsFt) * 1000;
            state.vignetteAnnualFt = ftToFixedEft(state.vignetteAnnualFt) * 1000;
            state.parkingMonthlyFt = ftToFixedEft(state.parkingMonthlyFt) * 1000;
            state.serviceAnnualFt = ftToServiceEft(state.serviceAnnualFt) * 1000;
            state.tiresAnnualFt = ftToServiceEft(state.tiresAnnualFt) * 1000;
            state.winterTiresAnnualFt = ftToServiceEft(state.winterTiresAnnualFt) * 1000;
            state.batteryAnnualFt = ftToServiceEft(state.batteryAnnualFt) * 1000;
            state.repairAnnualFt = ftToServiceEft(state.repairAnnualFt) * 1000;
            state.washActive = saved.washActive !== undefined ? Boolean(saved.washActive) : true;
            state.washMonthlyFt = ftToFixedEft(state.washMonthlyFt) * 1000;
            SERVICE_PERIOD_ITEMS.forEach((cfg) => {
              state[cfg.modeKey] = (state[cfg.modeKey] === 'km' || state[cfg.modeKey] === 'years') ? state[cfg.modeKey] : 'months';
              state[cfg.monthsKey] = Math.min(240, Math.max(0, parseInt(state[cfg.monthsKey], 10) || 0));
              state[cfg.yearsKey] = Math.min(30, Math.max(0, parseInt(state[cfg.yearsKey], 10) || 0));
              state[cfg.kmKey] = Math.min(999999, Math.max(0, parseInt(state[cfg.kmKey], 10) || 0));
            });

            // Egyedi költségtételek normalizálása (v9)
            state.customPurchaseItems = Array.isArray(saved.customPurchaseItems)
              ? saved.customPurchaseItems.filter(it => it && typeof it === 'object').map((it) => ({
                  id: String(it.id || genCarCustomId('car_purch')),
                  active: it.active !== undefined ? Boolean(it.active) : true,
                  name: String(it.name || ''),
                  note: String(it.note || ''),
                  amountFt: Math.max(0, Number(it.amountFt) || 0)
                }))
              : [];
            state.customServiceItems = Array.isArray(saved.customServiceItems)
              ? saved.customServiceItems.filter(it => it && typeof it === 'object').map((it) => ({
                  id: String(it.id || genCarCustomId('car_serv')),
                  active: it.active !== undefined ? Boolean(it.active) : true,
                  name: String(it.name || ''),
                  periodMode: (it.periodMode === 'km' || it.periodMode === 'years') ? it.periodMode : 'months',
                  periodMonths: Math.min(240, Math.max(0, parseInt(it.periodMonths, 10) || 12)),
                  periodYears: Math.min(30, Math.max(0, parseInt(it.periodYears, 10) || 1)),
                  periodKm: Math.min(999999, Math.max(0, parseInt(it.periodKm, 10) || 15000)),
                  amountFt: ftToServiceEft(it.amountFt) * 1000
                }))
              : [];
            state.customFixedItems = Array.isArray(saved.customFixedItems)
              ? saved.customFixedItems.filter(it => it && typeof it === 'object').map((it) => ({
                  id: String(it.id || genCarCustomId('car_fix')),
                  active: it.active !== undefined ? Boolean(it.active) : true,
                  name: String(it.name || ''),
                  period: (it.period === 'monthly' || it.period === '2years') ? it.period : 'yearly',
                  amountFt: ftToFixedEft(it.amountFt) * 1000
                }))
              : [];
            state.customUsageItems = Array.isArray(saved.customUsageItems)
              ? saved.customUsageItems.filter(it => it && typeof it === 'object').map((it) => ({
                  id: String(it.id || genCarCustomId('car_use')),
                  active: it.active !== undefined ? Boolean(it.active) : true,
                  name: String(it.name || ''),
                  unit: ['per1km', 'per100km', 'per1000km', 'per10000km'].includes(it.unit) ? it.unit : 'per100km',
                  amountFt: Math.max(0, Number(it.amountFt) || 0)
                }))
              : [];

            syncInputsFromState();
            recalculateAndRender();
          },
          resetState: function () {
            state = JSON.parse(JSON.stringify(INITIAL_STATE));
            syncInputsFromState();
            recalculateAndRender();
          },
          getCashflowSummary: function () {
            const m = computeMetrics(state);
            const cap = typeof MAX_PERIOD_AMOUNT === 'number' ? MAX_PERIOD_AMOUNT : 99999;
            return {
              fuelMonthlyEft: Math.min(cap, Math.max(0, Math.round((Number(m.monthlyUsageFt) || 0) / 1000))),
              fixedAnnualEft: Math.min(cap, Math.max(0, Math.round((Number(m.annualFixedFt) || 0) / 1000))),
              serviceAnnualEft: Math.min(cap, Math.max(0, Math.round((Number(m.annualServiceFt) || 0) / 1000))),
              loanMonthlyEft: Math.min(cap, Math.max(0, Math.round((Number(m.monthlyLoanFt) || 0) / 1000)))
            };
          },
          getReportData: function () {
            const st = JSON.parse(JSON.stringify(state));
            const metrics = computeMetrics(st);
            const hasCustomItems = (
              (Array.isArray(st.customPurchaseItems) && st.customPurchaseItems.length > 0) ||
              (Array.isArray(st.customServiceItems) && st.customServiceItems.length > 0) ||
              (Array.isArray(st.customFixedItems) && st.customFixedItems.length > 0) ||
              (Array.isArray(st.customUsageItems) && st.customUsageItems.length > 0)
            );
            const shouldIncludeInReport = Boolean(
              st.userTouched ||
              hasCustomItems ||
              String(st.make || '').trim() ||
              String(st.model || '').trim() ||
              String(st.plate || '').trim()
            );
            return { state: st, metrics, shouldIncludeInReport };
          },
          parseJszpLinesToVehicleData: parseJszpLinesToVehicleData
        };
      })();
      window.GepjarmuModule = GepjarmuModule;

