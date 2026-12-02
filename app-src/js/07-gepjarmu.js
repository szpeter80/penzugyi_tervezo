      // ═══════════════════════════════════════════════════════════════════════
      // GÉPJÁRMŰ KÖLTSÉGTERVEZŐ MODUL (MEGLÉVŐ AUTÓ & VÁSÁRLÁS + JSZP PARSER)
      // ═══════════════════════════════════════════════════════════════════════
      const GepjarmuModule = (function () {
        const FUEL_LABELS = {
          benzin: 'Benzin',
          dizel: 'Gázolaj (Dízel)',
          hibrid: 'Hibrid (HEV)',
          phev: 'Plug-in hibrid (PHEV)',
          elektromos: 'Tisztán elektromos (EV)',
          lpg: 'LPG / Autógáz'
        };

        const VIGNETTE_2026 = {
          D1:  { county1: 7190,  county2: 14380, national: 61760, none: 0 },
          D1M: { county1: 7190,  county2: 14380, national: 61760, none: 0 },
          D2:  { county1: 14370, county2: 28740, national: 87650, none: 0 }
        };

        const INITIAL_STATE = {
          userTouched: false,
          purchaseDataCollapsed: false,
          masterDataCollapsed: false,
          statusDataCollapsed: false,
          fixedDataCollapsed: false,
          usageDataCollapsed: false,
          serviceDataCollapsed: false,
          mode: 'owned', // 'owned' | 'purchase'
          make: '',
          model: '',
          plate: '',
          year: 0,
          powerKw: 0,
          displacementCc: 0,
          fuel: 'benzin',
          envClass: '15',
          category: 'M1',
          seats: 0,
          grossWeightKg: 0,
          curbWeightKg: 0,
          transmission: 'manual',
          awd: false,
          motValidUntil: '',
          odometerDate: '',
          odometerKm: 0,
          odometerHistory: [],
          // Meglévő autó érték
          currentValueEft: 0,
          depreciationPctOwned: 10,
          // Vásárlás adatok
          purchasePriceEft: 0,
          depreciationPctPurchase: 10,
          financingType: 'cash', // 'cash' | 'loan'
          downPaymentEft: 0,
          loanRatePct: 0,
          loanTermMonths: 0,
          // Induló egyszeri beszerzési költségek (vásárlásnál)
          transferDutyActive: true,
          transferDutyAuto: true,
          transferDutyFt: 0,
          originActive: true,
          originAuto: true,
          originFt: 0,
          docsActive: true,
          docsFt: 0,
          initialServiceActive: true,
          initialServiceFt: 0,
          // Használat & üzemanyag
          annualKm: 0,
          consumption: 0,
          fuelPrice: 0,
          // Rendszeres fenntartás
          taxActive: true,
          taxAuto: true,
          taxAnnualFt: 0,
          kgfbActive: true,
          kgfbAnnualFt: 0,
          cascoActive: false,
          cascoAnnualFt: 0,
          motActive: true,
          motPer2YearsFt: 0,
          vignetteActive: true,
          vignetteAnnualFt: 0,
          serviceActive: true,
          serviceAnnualFt: 0,
          servicePeriodMode: 'years', // 'months' | 'years' | 'km'
          servicePeriodMonths: 12,
          servicePeriodYears: 1,
          servicePeriodKm: 15000,
          tiresActive: true,
          tiresAnnualFt: 0,
          tiresPeriodMode: 'years', // 'months' | 'years' | 'km'
          tiresPeriodMonths: 48,
          tiresPeriodYears: 4,
          tiresPeriodKm: 50000,
          winterTiresActive: true,
          winterTiresAnnualFt: 0,
          winterTiresPeriodMode: 'years', // 'months' | 'years' | 'km'
          winterTiresPeriodMonths: 48,
          winterTiresPeriodYears: 4,
          winterTiresPeriodKm: 50000,
          repairActive: true,
          repairAnnualFt: 0,
          repairPeriodMode: 'years', // 'months' | 'years' | 'km'
          repairPeriodMonths: 12,
          repairPeriodYears: 1,
          repairPeriodKm: 20000,
          parkingActive: true,
          parkingMonthlyFt: 0,
          washActive: true,
          washMonthlyFt: 0,
          // Kézzel felvett egyedi költségtételek blokkonként
          customPurchaseItems: [],
          customServiceItems: [],
          customFixedItems: [],
          customUsageItems: []
        };

        let state = JSON.parse(JSON.stringify(INITIAL_STATE));
        let initialized = false;
        let pendingJszpParsed = null;

        const fmtFt = (val, suffix = ' Ft') => {
          const r = Math.round(Number(val) || 0);
          return `${r.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${suffix}`;
        };
        const fmtNum = (val) => Math.round(Number(val) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

        const MAX_SERVICE_EFT_DIGITS = 6;
        const MAX_SERVICE_EFT = 999999;

        const ftToServiceEft = (ft) => {
          const numeric = Math.round((Number(ft) || 0) / 1000);
          return Math.min(MAX_SERVICE_EFT, Math.max(0, numeric));
        };

        const sanitizeServiceEftInput = (rawValue) => {
          const digitsOnly = String(rawValue ?? '').replace(/\D/g, '').slice(0, MAX_SERVICE_EFT_DIGITS);
          if (!digitsOnly) return { display: '', numeric: 0 };
          const numeric = Math.min(MAX_SERVICE_EFT, parseInt(digitsOnly, 10) || 0);
          return { display: fmtNum(numeric), numeric };
        };

        const countDigitsBefore = (str, index) => {
          let count = 0;
          const limit = Math.min(index, str.length);
          for (let i = 0; i < limit; i++) {
            if (str[i] >= '0' && str[i] <= '9') count++;
          }
          return count;
        };

        const setCaretByDigitOffset = (inputEl, digitsTarget) => {
          if (document.activeElement !== inputEl) return;
          const val = inputEl.value;
          if (digitsTarget <= 0) {
            inputEl.setSelectionRange(0, 0);
            return;
          }
          let seen = 0;
          for (let i = 0; i < val.length; i++) {
            if (val[i] >= '0' && val[i] <= '9') {
              seen++;
              if (seen === digitsTarget) {
                inputEl.setSelectionRange(i + 1, i + 1);
                return;
              }
            }
          }
          inputEl.setSelectionRange(val.length, val.length);
        };

        function isZeroEmission(st) {
          const env = String(st.envClass || '').toUpperCase();
          return st.fuel === 'elektromos' || env === '5E' || env === '5Z';
        }

        function deriveVignetteCategory(st) {
          if (st.category === 'L') return 'D1M';
          const seats = Math.max(1, parseInt(st.seats, 10) || 5);
          const gross = Math.max(0, parseInt(st.grossWeightKg, 10) || 0);
          if (st.category === 'M1' && seats <= 7 && (gross === 0 || gross <= 3500)) {
            return 'D1';
          }
          return 'D2';
        }

        function computeVehicleTax2026(st) {
          if (isZeroEmission(st)) {
            return { annualFt: 0, ruleText: 'Adómentes (5E / 5Z)' };
          }
          const currentYear = new Date().getFullYear();
          const year = parseInt(st.year, 10) || currentYear;
          const age = Math.max(0, currentYear - year);
          if (st.category === 'N1') {
            const curb = Math.max(0, parseInt(st.curbWeightKg, 10) || 0);
            const gross = Math.max(curb, parseInt(st.grossWeightKg, 10) || curb);
            const taxBaseKg = curb + (gross - curb) * 0.5;
            const units = Math.ceil(taxBaseKg / 100);
            const annualFt = units * 1380;
            return { annualFt, ruleText: `N1 tömegalap (${units}×1 380 Ft)` };
          }
          const kw = Math.max(0, parseInt(st.powerKw, 10) || 0);
          let rate = 150;
          let band = '16 évtől';
          if (age <= 3) { rate = 375; band = '0–3 év'; }
          else if (age <= 7) { rate = 325; band = '4–7 év'; }
          else if (age <= 11) { rate = 250; band = '8–11 év'; }
          else if (age <= 15) { rate = 205; band = '12–15 év'; }
          return {
            annualFt: kw * rate,
            ruleText: `${rate} Ft/kW (${band})`
          };
        }

        function computeTransferDuty2026(st) {
          if (isZeroEmission(st)) {
            return { amountFt: 0, ruleText: 'Illetékmentes (5E / 5Z)' };
          }
          const currentYear = new Date().getFullYear();
          const year = parseInt(st.year, 10) || currentYear;
          const age = Math.max(0, currentYear - year);
          const kw = Math.max(0, parseInt(st.powerKw, 10) || 0);
          let col = 2; // 8 év felett
          let band = '8 év felett';
          if (age <= 3) { col = 0; band = '0–3 év'; }
          else if (age <= 8) { col = 1; band = '4–8 év'; }

          let rates = [550, 450, 300];
          if (kw > 120) rates = [950, 850, 750];
          else if (kw > 80) rates = [850, 750, 550];
          else if (kw > 40) rates = [750, 550, 450];
          const rate = rates[col];
          return {
            amountFt: kw * rate,
            ruleText: `${rate} Ft/kW (${band})`
          };
        }

        function computeOriginCheckFee2026(st) {
          const cc = Math.max(0, parseInt(st.displacementCc, 10) || 0);
          if (!isZeroEmission(st) && cc <= 0) {
            return { amountFt: 0, ruleText: 'Nincs megadva' };
          }
          if (isZeroEmission(st) || cc <= 1400) {
            return { amountFt: 22950, ruleText: isZeroEmission(st) ? 'EV / 1400 cm³-ig' : '1400 cm³-ig' };
          }
          if (cc <= 2000) {
            return { amountFt: 24975, ruleText: '1401–2000 cm³' };
          }
          return { amountFt: 29700, ruleText: '2001 cm³ felett' };
        }

        function computeOdometerStats(history) {
          if (!Array.isArray(history) || history.length < 2) {
            return { count: Array.isArray(history) ? history.length : 0, avgAll: null, avgRecent: null, first: history?.[0] || null, last: history?.[history.length - 1] || null };
          }
          const sorted = [...history]
            .filter(r => r && r.date && Number.isFinite(Number(r.km)))
            .sort((a, b) => String(a.date).localeCompare(String(b.date)));
          if (sorted.length < 2) {
            return { count: sorted.length, avgAll: null, avgRecent: null, first: sorted[0] || null, last: sorted[sorted.length - 1] || null };
          }
          const dayDiff = (d1, d2) => (new Date(d2).getTime() - new Date(d1).getTime()) / 86400000;
          const first = sorted[0];
          const prev = sorted[sorted.length - 2];
          const last = sorted[sorted.length - 1];

          let avgAll = null;
          const daysAll = dayDiff(first.date, last.date);
          if (daysAll >= 90 && last.km >= first.km) {
            avgAll = Math.round(((last.km - first.km) / daysAll) * 365.25);
          }

          let avgRecent = null;
          const daysRecent = dayDiff(prev.date, last.date);
          if (daysRecent >= 90 && last.km >= prev.km) {
            avgRecent = Math.round(((last.km - prev.km) / daysRecent) * 365.25);
          }
          return { count: sorted.length, avgAll, avgRecent, first, last };
        }

        function computeMetrics(st) {
          const isEv = st.fuel === 'elektromos';
          const vignetteCategory = deriveVignetteCategory(st);
          const taxInfo = computeVehicleTax2026(st);
          const transferInfo = computeTransferDuty2026(st);
          const originInfo = computeOriginCheckFee2026(st);

          const taxAnnualUsedFt = st.taxAuto ? taxInfo.annualFt : Math.max(0, Number(st.taxAnnualFt) || 0);
          const transferDutyUsedFt = st.transferDutyAuto ? transferInfo.amountFt : Math.max(0, Number(st.transferDutyFt) || 0);
          const originUsedFt = st.originAuto ? originInfo.amountFt : Math.max(0, Number(st.originFt) || 0);
          const docsUsedFt = Math.max(0, Number(st.docsFt) || 0);
          const initialServiceUsedFt = Math.max(0, Number(st.initialServiceFt) || 0);

          const vignetteAnnualUsedFt = Math.max(0, Number(st.vignetteAnnualFt) || 0);

          // Üzemanyag
          const annualKm = Math.max(0, Number(st.annualKm) || 0);
          const consumption = Math.max(0, Number(st.consumption) || 0);
          const fuelPrice = Math.max(0, Number(st.fuelPrice) || 0);
          const annualFuelFt = Math.round((annualKm / 100) * consumption * fuelPrice);
          const monthlyFuelFt = Math.round(annualFuelFt / 12);

          // Beszerzés & finanszírozás
          const isPurchase = st.mode === 'purchase';
          const currentYear = new Date().getFullYear();
          const parsedYear = parseInt(st.year, 10) || 0;
          const vehicleAgeYears = parsedYear >= 1900 ? Math.max(0, currentYear - parsedYear) : null;
          const depreciationExemptByAge = vehicleAgeYears !== null && vehicleAgeYears > 15;
          const purchasePriceFt = Math.max(0, Number(st.purchasePriceEft) || 0) * 1000;
          const currentValueFt = Math.max(0, Number(st.currentValueEft) || 0) * 1000;
          const vehicleBaseValueFt = isPurchase ? purchasePriceFt : currentValueFt;
          const rawDepreciationPct = isPurchase
            ? Math.max(0, Number(st.depreciationPctPurchase) || 0)
            : Math.max(0, Number(st.depreciationPctOwned) || 0);
          const depreciationPctUsed = depreciationExemptByAge ? 0 : rawDepreciationPct;
          const annualDepreciationFt = depreciationExemptByAge ? 0 : Math.round(vehicleBaseValueFt * (depreciationPctUsed / 100));
          const monthlyDepreciationFt = depreciationExemptByAge ? 0 : Math.round(annualDepreciationFt / 12);

          const customPurchaseList = Array.isArray(st.customPurchaseItems) ? st.customPurchaseItems : [];
          const oneOffItems = [
            { id: 'duty', label: `Vagyonszerzési illeték (${transferInfo.ruleText})`, active: Boolean(st.transferDutyActive), amountFt: transferDutyUsedFt },
            { id: 'origin', label: `Eredetiségvizsgálat (${originInfo.ruleText})`, active: Boolean(st.originActive), amountFt: originUsedFt },
            { id: 'docs', label: 'Új forgalmi engedély, törzskönyv', active: Boolean(st.docsActive), amountFt: docsUsedFt },
            { id: 'initService', label: 'Átvizsgálás, kezdő szerviz', active: Boolean(st.initialServiceActive), amountFt: initialServiceUsedFt },
            ...customPurchaseList.map((it) => {
              const nameStr = String(it.name || '').trim() || 'Egyedi beszerzési költség';
              const noteStr = String(it.note || '').trim();
              return {
                id: String(it.id || ''),
                label: noteStr ? `${nameStr} (${noteStr})` : nameStr,
                active: Boolean(it.active),
                amountFt: Math.max(0, Number(it.amountFt) || 0)
              };
            })
          ];
          const oneOffTotalFt = isPurchase
            ? oneOffItems.reduce((sum, it) => sum + (it.active ? it.amountFt : 0), 0)
            : 0;

          let loanPrincipalFt = 0;
          let monthlyLoanFt = 0;
          let downPaymentFt = purchasePriceFt;
          if (isPurchase && st.financingType === 'loan') {
            downPaymentFt = Math.min(purchasePriceFt, Math.max(0, Number(st.downPaymentEft) || 0) * 1000);
            loanPrincipalFt = Math.max(0, purchasePriceFt - downPaymentFt);
            const termM = Math.max(1, parseInt(st.loanTermMonths, 10) || 60);
            const rMonthly = (Math.max(0, Number(st.loanRatePct) || 0) / 100) / 12;
            if (loanPrincipalFt > 0) {
              if (rMonthly === 0) {
                monthlyLoanFt = Math.round(loanPrincipalFt / termM);
              } else {
                const factor = Math.pow(1 + rMonthly, termM);
                monthlyLoanFt = Math.round(loanPrincipalFt * (rMonthly * factor) / (factor - 1));
              }
            }
          }
          const initialCashRequiredFt = isPurchase ? (downPaymentFt + oneOffTotalFt) : 0;
          const totalPurchaseCostFt = isPurchase ? (purchasePriceFt + oneOffTotalFt) : 0;

          // Rendszeres fenntartási tételek
          const kgfbAnnualFt = Math.max(0, Number(st.kgfbAnnualFt) || 0);
          const cascoAnnualFt = Math.max(0, Number(st.cascoAnnualFt) || 0);
          const motAnnualFt = Math.round(Math.max(0, Number(st.motPer2YearsFt) || 0) / 2);

          const computeServiceItemCost = (amountRaw, modeRaw, monthsRaw, yearsRaw, kmRaw) => {
            const amountFt = Math.max(0, Number(amountRaw) || 0);
            const mode = (modeRaw === 'km' || modeRaw === 'years') ? modeRaw : 'months';
            if (mode === 'km') {
              const kmInterval = Math.max(0, parseInt(kmRaw, 10) || 0);
              const annualFt = (kmInterval > 0 && annualKm > 0) ? Math.round(amountFt * (annualKm / kmInterval)) : 0;
              const monthlyFt = Math.round(annualFt / 12);
              const freqLabel = kmInterval > 0 ? `${fmtNum(kmInterval)} km-enként` : 'Nincs km megadva';
              const missingAnnualKm = kmInterval > 0 && annualKm <= 0;
              return { mode, interval: kmInterval, annualFt, monthlyFt, freqLabel, missingAnnualKm };
            }
            if (mode === 'years') {
              const yearsInterval = Math.max(0, parseInt(yearsRaw, 10) || 0);
              const annualFt = yearsInterval > 0 ? Math.round(amountFt / yearsInterval) : 0;
              const monthlyFt = yearsInterval > 0 ? Math.round(amountFt / (yearsInterval * 12)) : 0;
              const freqLabel = yearsInterval > 0 ? (yearsInterval === 1 ? 'Évente' : `${yearsInterval} évente`) : 'Nincs periódus';
              return { mode, interval: yearsInterval, annualFt, monthlyFt, freqLabel, missingAnnualKm: false };
            }
            const monthsInterval = Math.max(0, parseInt(monthsRaw, 10) || 0);
            const annualFt = monthsInterval > 0 ? Math.round(amountFt * (12 / monthsInterval)) : 0;
            const monthlyFt = monthsInterval > 0 ? Math.round(amountFt / monthsInterval) : 0;
            let freqLabel = 'Nincs periódus';
            if (monthsInterval > 0) {
              if (monthsInterval >= 12 && monthsInterval % 12 === 0) {
                freqLabel = `${monthsInterval} hó (${monthsInterval / 12} év)`;
              } else {
                freqLabel = `${monthsInterval} hó`;
              }
            }
            return { mode, interval: monthsInterval, annualFt, monthlyFt, freqLabel, missingAnnualKm: false };
          };

          const serviceCalc = computeServiceItemCost(st.serviceAnnualFt, st.servicePeriodMode, st.servicePeriodMonths, st.servicePeriodYears, st.servicePeriodKm);
          const tiresCalc = computeServiceItemCost(st.tiresAnnualFt, st.tiresPeriodMode, st.tiresPeriodMonths, st.tiresPeriodYears, st.tiresPeriodKm);
          const winterTiresCalc = computeServiceItemCost(st.winterTiresAnnualFt, st.winterTiresPeriodMode, st.winterTiresPeriodMonths, st.winterTiresPeriodYears, st.winterTiresPeriodKm);
          const repairCalc = computeServiceItemCost(st.repairAnnualFt, st.repairPeriodMode, st.repairPeriodMonths, st.repairPeriodYears, st.repairPeriodKm);
          const parkingMonthlyFt = Math.max(0, Number(st.parkingMonthlyFt) || 0);
          const parkingAnnualFt = parkingMonthlyFt * 12;
          const washMonthlyFt = Math.max(0, Number(st.washMonthlyFt) || 0);
          const washAnnualFt = washMonthlyFt * 12;

          const recurringItems = [
            { key: 'tax', group: 'tax', label: 'Gépjárműadó (NAV)', freqLabel: taxInfo.ruleText, active: Boolean(st.taxActive), annualFt: taxAnnualUsedFt, monthlyFt: Math.round(taxAnnualUsedFt / 12) },
            { key: 'kgfb', group: 'ins', label: 'Kötelező biztosítás (KGFB)', freqLabel: 'Éves díj', active: Boolean(st.kgfbActive), annualFt: kgfbAnnualFt, monthlyFt: Math.round(kgfbAnnualFt / 12) },
            { key: 'casco', group: 'ins', label: 'CASCO biztosítás', freqLabel: 'Éves díj', active: Boolean(st.cascoActive), annualFt: cascoAnnualFt, monthlyFt: Math.round(cascoAnnualFt / 12) },
            { key: 'mot', group: 'tax', label: 'Műszaki vizsga', freqLabel: '2 évente', active: Boolean(st.motActive), annualFt: motAnnualFt, monthlyFt: Math.round(motAnnualFt / 12) },
            { key: 'vignette', group: 'tax', label: `Autópálya e-matrica (${vignetteCategory})`, freqLabel: 'Éves díj', active: Boolean(st.vignetteActive), annualFt: vignetteAnnualUsedFt, monthlyFt: Math.round(vignetteAnnualUsedFt / 12) },
            { key: 'service', group: 'maint', label: 'Időszakos szerviz, olajcsere', freqLabel: serviceCalc.freqLabel, active: Boolean(st.serviceActive), annualFt: serviceCalc.annualFt, monthlyFt: serviceCalc.monthlyFt },
            { key: 'tires', group: 'maint', label: 'Gumiabroncs, nyári / 4 évszakos', freqLabel: tiresCalc.freqLabel, active: Boolean(st.tiresActive), annualFt: tiresCalc.annualFt, monthlyFt: tiresCalc.monthlyFt },
            { key: 'winterTires', group: 'maint', label: 'Gumiabroncs, téli', freqLabel: winterTiresCalc.freqLabel, active: Boolean(st.winterTiresActive), annualFt: winterTiresCalc.annualFt, monthlyFt: winterTiresCalc.monthlyFt },
            { key: 'repair', group: 'maint', label: 'Váratlan javítási tartalék', freqLabel: repairCalc.freqLabel, active: Boolean(st.repairActive), annualFt: repairCalc.annualFt, monthlyFt: repairCalc.monthlyFt },
            { key: 'parking', group: 'other', label: 'Parkolás, garázs', freqLabel: 'Havi díj', active: Boolean(st.parkingActive), annualFt: parkingAnnualFt, monthlyFt: parkingMonthlyFt },
            { key: 'wash', group: 'other', label: 'Mosás, autókozmetika', freqLabel: 'Havi díj', active: Boolean(st.washActive), annualFt: washAnnualFt, monthlyFt: washMonthlyFt }
          ];

          // Egyedi szerviz költségek
          const customServiceDetails = {};
          (Array.isArray(st.customServiceItems) ? st.customServiceItems : []).forEach((it) => {
            const calc = computeServiceItemCost(it.amountFt, it.periodMode, it.periodMonths, it.periodYears, it.periodKm);
            customServiceDetails[it.id] = calc;
            recurringItems.push({
              key: `custom_service_${it.id}`,
              group: 'maint',
              label: String(it.name || '').trim() || 'Egyedi szerviz tétel',
              freqLabel: calc.freqLabel,
              active: Boolean(it.active),
              annualFt: calc.annualFt,
              monthlyFt: calc.monthlyFt
            });
          });

          // Egyedi fix fenntartási költségek
          const customFixedDetails = {};
          (Array.isArray(st.customFixedItems) ? st.customFixedItems : []).forEach((it) => {
            const amt = Math.max(0, Number(it.amountFt) || 0);
            const period = (it.period === 'monthly' || it.period === '2years') ? it.period : 'yearly';
            let annualFt = amt;
            let monthlyFt = Math.round(amt / 12);
            let freqLabel = 'Éves díj';
            let subText = `Éves díj • ${fmtFt(monthlyFt, ' Ft/hó')}`;
            if (period === 'monthly') {
              monthlyFt = amt;
              annualFt = amt * 12;
              freqLabel = 'Havi díj';
              subText = `Havi díj • ${fmtFt(annualFt, ' Ft/év')}`;
            } else if (period === '2years') {
              annualFt = Math.round(amt / 2);
              monthlyFt = Math.round(amt / 24);
              freqLabel = '2 évente';
              subText = `2 éves ciklus • ${fmtFt(monthlyFt, ' Ft/hó')}`;
            }
            customFixedDetails[it.id] = { annualFt, monthlyFt, freqLabel, subText };
            recurringItems.push({
              key: `custom_fixed_${it.id}`,
              group: 'other',
              label: String(it.name || '').trim() || 'Egyedi fix költség',
              freqLabel,
              active: Boolean(it.active),
              annualFt,
              monthlyFt
            });
          });

          // Egyedi futásteljesítménnyel arányos költségek
          const customUsageDetails = {};
          (Array.isArray(st.customUsageItems) ? st.customUsageItems : []).forEach((it) => {
            const amt = Math.max(0, Number(it.amountFt) || 0);
            const unit = ['per1km', 'per100km', 'per1000km', 'per10000km'].includes(it.unit) ? it.unit : 'per100km';
            const divisor = unit === 'per1km' ? 1 : (unit === 'per100km' ? 100 : (unit === 'per1000km' ? 1000 : 10000));
            const unitLabel = unit === 'per1km' ? 'Ft/km' : (unit === 'per100km' ? 'Ft/100 km' : (unit === 'per1000km' ? 'Ft/1 000 km' : 'Ft/10 000 km'));
            const annualFt = annualKm > 0 ? Math.round((annualKm / divisor) * amt) : 0;
            const monthlyFt = Math.round(annualFt / 12);
            const missingAnnualKm = amt > 0 && annualKm <= 0;
            const freqLabel = `${fmtNum(amt)} ${unitLabel} (${fmtNum(annualKm)} km/év)`;
            const subText = annualKm > 0
              ? `Havi átlag: ${fmtFt(monthlyFt, ' Ft/hó')} • Éves: ${fmtFt(annualFt, ' Ft/év')}`
              : 'Add meg az éves futást • 0 Ft/hó';
            customUsageDetails[it.id] = { annualFt, monthlyFt, freqLabel, subText, missingAnnualKm };
            recurringItems.push({
              key: `custom_usage_${it.id}`,
              group: 'usage',
              label: String(it.name || '').trim() || 'Egyedi futásarányos költség',
              freqLabel,
              active: Boolean(it.active),
              annualFt,
              monthlyFt
            });
          });

          const annualRecurringFt = recurringItems.reduce((sum, it) => sum + (it.active ? it.annualFt : 0), 0);
          const annualCashFt = annualFuelFt + annualRecurringFt + (monthlyLoanFt * 12);
          const monthlyCashFt = Math.round(annualCashFt / 12);
          const monthlyNonFuelCashFt = Math.max(0, monthlyCashFt - monthlyFuelFt);

          const annualTcoFt = annualCashFt + annualDepreciationFt;
          const monthlyTcoFt = Math.round(annualTcoFt / 12);

          const perKmCashFt = annualKm > 0 ? Math.round(annualCashFt / annualKm) : null;
          const perKmTcoFt = annualKm > 0 ? Math.round(annualTcoFt / annualKm) : null;
          const perKmFuelFt = annualKm > 0 ? Math.round(annualFuelFt / annualKm) : null;

          // Kategória-megoszlás (havi)
          const sumGroupMonthly = (g) => recurringItems.reduce((s, it) => s + (it.active && it.group === g ? it.monthlyFt : 0), 0);
          const monthlyFixedFt = sumGroupMonthly('tax') + sumGroupMonthly('ins') + sumGroupMonthly('other');
          const monthlyUsageFt = monthlyFuelFt + sumGroupMonthly('usage');
          const monthlyServiceFt = sumGroupMonthly('maint');
          const breakdown = [
            { label: isEv ? 'Töltés / áram' : 'Üzemanyag', monthlyFt: monthlyUsageFt, color: 'bg-sky-500' },
            { label: 'Biztosítások (KGFB, CASCO)', monthlyFt: sumGroupMonthly('ins'), color: 'bg-emerald-500' },
            { label: 'Szerviz, gumi, tartalék', monthlyFt: monthlyServiceFt, color: 'bg-amber-500' },
            { label: 'Adó, műszaki, matrica', monthlyFt: sumGroupMonthly('tax'), color: 'bg-indigo-500' },
            { label: 'Parkolás, garázs, mosás, egyéb', monthlyFt: sumGroupMonthly('other'), color: 'bg-slate-500' }
          ];
          if (monthlyLoanFt > 0) {
            breakdown.unshift({ label: 'Autóhitel / lízing törlesztő', monthlyFt: monthlyLoanFt, color: 'bg-rose-500' });
          }

          return {
            isEv,
            fuelLabel: FUEL_LABELS[st.fuel] || st.fuel || '—',
            vignetteCategory,
            taxInfo,
            transferInfo,
            originInfo,
            taxAnnualUsedFt,
            transferDutyUsedFt,
            originUsedFt,
            vignetteAnnualUsedFt,
            annualFuelFt,
            monthlyFuelFt,
            monthlyFixedFt,
            monthlyUsageFt,
            monthlyServiceFt,
            serviceDetails: { service: serviceCalc, tires: tiresCalc, winterTires: winterTiresCalc, repair: repairCalc },
            customServiceDetails,
            customFixedDetails,
            customUsageDetails,
            vehicleBaseValueFt,
            vehicleAgeYears,
            depreciationExemptByAge,
            depreciationPctUsed,
            annualDepreciationFt,
            monthlyDepreciationFt,
            oneOffItems,
            oneOffTotalFt,
            loanPrincipalFt,
            monthlyLoanFt,
            downPaymentFt,
            initialCashRequiredFt,
            totalPurchaseCostFt,
            recurringItems,
            annualRecurringFt,
            annualCashFt,
            monthlyCashFt,
            monthlyNonFuelCashFt,
            annualTcoFt,
            monthlyTcoFt,
            perKmCashFt,
            perKmTcoFt,
            perKmFuelFt,
            breakdown
          };
        }

        // --- JSZP PDF KOORDINÁTA-ALAPÚ FELDOLGOZÁS ---
        function parseHuDateToIso(str) {
          if (!str) return '';
          const m = String(str).match(/(\d{4})[.\-\/](\d{1,2})[.\-\/](\d{1,2})/);
          if (!m) return '';
          return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
        }

        function parseIntFromText(str) {
          if (!str) return null;
          const cleaned = String(str).replace(/[\u00a0\s]/g, '');
          const m = cleaned.match(/(\d+)/);
          return m ? parseInt(m[1], 10) : null;
        }

        function mapJszpFuel(raw) {
          const s = String(raw || '').toLowerCase();
          if (!s) return null;
          if (s.includes('elektromos') && !s.includes('benzin') && !s.includes('dízel') && !s.includes('gázolaj') && !s.includes('hibrid')) return 'elektromos';
          if (s.includes('plug') || s.includes('külső') || s.includes('tölthető')) return 'phev';
          if (s.includes('hibrid') || (s.includes('benzin') && s.includes('elektrom'))) return 'hibrid';
          if (s.includes('gázolaj') || s.includes('dízel') || s.includes('diesel')) return 'dizel';
          if (s.includes('lpg') || s.includes('cng') || s.includes('gáz')) return 'lpg';
          if (s.includes('benzin') || s.includes('otto')) return 'benzin';
          return null;
        }

        function mapJszpEnvClass(raw) {
          const s = String(raw || '').trim().toUpperCase();
          if (!s) return null;
          const m = s.match(/^(5E|5Z|5P|5N|15|14|09|06|04|02|00)\b/);
          if (m) {
            const code = m[1];
            if (['5E', '5Z', '5P', '5N', '15', '14', '09'].includes(code)) return code;
            if (code === '06' || code === '04') return '06';
            return 'other';
          }
          if (s.includes('EURO VI') || s.includes('EURO 6')) return '15';
          if (s.includes('EURO V') || s.includes('EURO 5')) return '14';
          if (s.includes('EURO IV') || s.includes('EURO 4')) return '09';
          return null;
        }

        function mapJszpCategory(raw) {
          const s = String(raw || '').trim().toUpperCase();
          if (s.startsWith('M1') || s.includes('SZEMÉLYGÉPKOCSI')) return 'M1';
          if (s.startsWith('N1') || s.includes('TEHERGÉPKOCSI')) return 'N1';
          if (s.startsWith('L') || s.includes('MOTORKERÉKPÁR')) return 'L';
          return null;
        }

        function mapJszpTransmission(raw) {
          const s = String(raw || '').toLowerCase();
          if (!s) return null;
          if (s.includes('automata') || s.includes('fokozatmentes') || s.includes('cvt') || s.includes('dsg') || s.includes('tiptronic') || s.includes('robot')) return 'automatic';
          if (s.includes('mechanikus') || s.includes('kézi') || s.includes('fokozatváltó') || s.startsWith('0 -')) return 'manual';
          return null;
        }

        function parseJszpLinesToVehicleData(pageRowsList) {
          const found = {};
          const setIfMissing = (key, val) => {
            if (val !== null && val !== undefined && val !== '' && (found[key] === undefined || found[key] === null || found[key] === '')) {
              found[key] = val;
            }
          };

          const odometerMap = new Map();
          let inOdometerTable = false;

          pageRowsList.forEach((rows, pageIdx) => {
            rows.forEach(row => {
              const full = String(row.text || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
              if (!full) return;

              // Cím rendszám fallback (pl. "AAA000 FORGALMI RENDSZÁMÚ JÁRMŰ ADATAI")
              if (pageIdx === 0) {
                const titlePlate = full.match(/^([A-Z0-9-]{4,10})\s+FORGALMI\s+RENDSZÁMÚ/i);
                if (titlePlate) setIfMissing('plate', titlePlate[1].toUpperCase());
              }

              // Óraállás szekció felismerés
              if (/RÖGZÍTETT\s+ÓRAÁLLÁSOK/i.test(full)) {
                inOdometerTable = true;
                return;
              }
              if (/BIZTOSÍTÁS\s+ÉS\s+KÁRTÖRTÉNET|KÁRESEMÉNYEK|VIZSGÁLAT\s+SORÁN/i.test(full)) {
                inOdometerTable = false;
              }

              if (inOdometerTable) {
                const odoRow = full.match(/^(\d{4}\.\d{2}\.\d{2}\.?)\s+([\d\s]{2,12})$/);
                if (odoRow) {
                  const iso = parseHuDateToIso(odoRow[1]);
                  const km = parseIntFromText(odoRow[2]);
                  if (iso && km !== null && km >= 0 && km < 3000000) {
                    odometerMap.set(iso, km);
                  }
                }
              }

              // Fallback óraállás vizsgálati feljegyzésből ("Km számláló állása: 123456 (ÉÉÉÉ.HH.NN. ÓÓ:PP)")
              const noteOdo = full.match(/km\s+számláló\s+(?:állása|értéke)\s*:\s*([\d\s]+)\s*\((\d{4}\.\d{2}\.\d{2}\.?)/i);
              if (noteOdo) {
                const km = parseIntFromText(noteOdo[1]);
                const iso = parseHuDateToIso(noteOdo[2]);
                if (iso && km !== null && !odometerMap.has(iso)) {
                  odometerMap.set(iso, km);
                }
              }

              // Kulcs-érték párok (először 2 oszlopos koordináta-bontás, majd egysoros minta)
              const label = row.left ? row.left.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim() : '';
              const value = row.right ? row.right.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim() : '';

              const matchPair = (re) => {
                if (label && value && re.test(label)) return value;
                const m = full.match(new RegExp(`^${re.source}\\s+(.+)$`, 'i'));
                return m ? m[1].trim() : null;
              };

              let v;
              if ((v = matchPair(/Nyilvántartott\s+rendszám/i))) setIfMissing('plate', v.toUpperCase());
              if ((v = matchPair(/Gyártmány/i))) setIfMissing('make', v);
              if ((v = matchPair(/Kereskedelmi\s+leírás/i))) setIfMissing('model', v);
              if ((v = matchPair(/Típusjel/i))) setIfMissing('modelFallback', v);
              if ((v = matchPair(/Gyártás\s+éve/i))) {
                const yr = parseIntFromText(v);
                if (yr && yr >= 1950 && yr <= 2035) setIfMissing('year', yr);
              }
              if ((v = matchPair(/Első\s+nyilvántartásba\s+vétel/i))) {
                const iso = parseHuDateToIso(v);
                if (iso) setIfMissing('firstRegDate', iso);
              }
              if ((v = matchPair(/Műszaki\s+érvényesség\s+vége/i))) {
                const iso = parseHuDateToIso(v);
                if (iso) setIfMissing('motValidUntil', iso);
              }
              if ((v = matchPair(/Jármű\s+kategória/i))) {
                const cat = mapJszpCategory(v);
                if (cat) setIfMissing('category', cat);
              }
              if ((v = matchPair(/Hengerűrtartalom/i))) {
                const cc = parseIntFromText(v);
                if (cc !== null && cc <= 15000) setIfMissing('displacementCc', cc);
              }
              if ((v = matchPair(/Teljesítmény/i))) {
                const kw = parseIntFromText(v);
                if (kw !== null && kw <= 2000) setIfMissing('powerKw', kw);
              }
              if ((v = matchPair(/(?:Üzemanyag|Hajtóanyag)/i))) {
                const fuel = mapJszpFuel(v);
                if (fuel) setIfMissing('fuel', fuel);
              }
              if ((v = matchPair(/Környezetvédelmi\s+osztály/i))) {
                const env = mapJszpEnvClass(v);
                if (env) setIfMissing('envClass', env);
              }
              if ((v = matchPair(/Sebességváltó/i))) {
                const tr = mapJszpTransmission(v);
                if (tr) setIfMissing('transmission', tr);
              }
              if ((v = matchPair(/Összkerékhajtás/i))) {
                if (/^igen$/i.test(v)) setIfMissing('awd', true);
                else if (/^nem$/i.test(v)) setIfMissing('awd', false);
              }
              if ((v = matchPair(/Ülések\s+száma(?:\s+vezetővel)?/i)) || (v = matchPair(/Szállítható\s+személyek\s+száma/i))) {
                const seats = parseIntFromText(v);
                if (seats && seats >= 1 && seats <= 20) setIfMissing('seats', seats);
              }
              if ((v = matchPair(/Együttes\s+tömeg/i))) {
                const kg = parseIntFromText(v);
                if (kg && kg >= 100 && kg <= 20000) setIfMissing('grossWeightKg', kg);
              }
              if ((v = matchPair(/Saját\s+tömeg/i))) {
                const kg = parseIntFromText(v);
                if (kg && kg >= 50 && kg <= 20000) setIfMissing('curbWeightKg', kg);
              }
            });
          });

          if (!found.model && found.modelFallback) {
            found.model = found.modelFallback;
          }
          delete found.modelFallback;

          if (!found.year && found.firstRegDate) {
            const yr = parseInt(found.firstRegDate.slice(0, 4), 10);
            if (yr >= 1950 && yr <= 2035) found.year = yr;
          }

          const history = Array.from(odometerMap.entries())
            .map(([date, km]) => ({ date, km }))
            .sort((a, b) => a.date.localeCompare(b.date));
          if (history.length > 0) {
            found.odometerHistory = history;
            found.odometerDate = history[history.length - 1].date || '';
            found.odometerKm = Math.min(9999999, Math.max(0, parseInt(history[history.length - 1].km, 10) || 0));
          }

          return found;
        }

        async function extractJszpFromPdfFile(file) {
          if (!window.pdfjsLib) {
            throw new Error('A PDF feldolgozó könyvtár (pdf.js) nem érhető el. Ellenőrizd az internetkapcsolatot.');
          }
          const arrayBuffer = await file.arrayBuffer();
          const dataBytes = new Uint8Array(arrayBuffer);

          let pdfDoc;
          try {
            window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
            pdfDoc = await window.pdfjsLib.getDocument({ data: dataBytes }).promise;
          } catch (workerErr) {
            pdfDoc = await window.pdfjsLib.getDocument({ data: dataBytes, disableWorker: true }).promise;
          }

          const pageRowsList = [];
          for (let p = 1; p <= pdfDoc.numPages; p++) {
            const page = await pdfDoc.getPage(p);
            const textContent = await page.getTextContent();
            const items = (textContent.items || [])
              .filter(it => it && typeof it.str === 'string' && it.str.trim() !== '')
              .map(it => ({
                str: it.str,
                x: it.transform ? it.transform[4] : 0,
                y: it.transform ? it.transform[5] : 0,
                w: it.width || 0
              }));

            // Y-koordináta szerinti vizuális sorba rendezés (3.5pt toleranciával)
            const rowBuckets = [];
            items.forEach(item => {
              let bucket = rowBuckets.find(b => Math.abs(b.y - item.y) <= 3.5);
              if (!bucket) {
                bucket = { y: item.y, items: [] };
                rowBuckets.push(bucket);
              }
              bucket.items.push(item);
            });

            rowBuckets.sort((a, b) => b.y - a.y);
            const rows = rowBuckets.map(b => {
              b.items.sort((a, c) => a.x - c.x);
              let text = '';
              let splitIdx = -1;
              let maxGap = 0;
              for (let i = 0; i < b.items.length; i++) {
                const cur = b.items[i];
                if (i > 0) {
                  const prev = b.items[i - 1];
                  const gap = cur.x - (prev.x + prev.w);
                  if (gap > maxGap) {
                    maxGap = gap;
                    if (gap > 18) splitIdx = i;
                  }
                  text += gap > 1.5 ? ' ' : '';
                }
                text += cur.str;
              }
              let left = '';
              let right = '';
              if (splitIdx > 0) {
                left = b.items.slice(0, splitIdx).map(x => x.str).join(' ').replace(/\s+/g, ' ').trim();
                right = b.items.slice(splitIdx).map(x => x.str).join(' ').replace(/\s+/g, ' ').trim();
              }
              return { y: b.y, text: text.trim(), left, right };
            });

            pageRowsList.push(rows);
          }

          return parseJszpLinesToVehicleData(pageRowsList);
        }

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
          setVal('carOdometerKm', Math.min(9999999, Math.max(0, parseInt(state.odometerKm, 10) || 0)));

          // 2. blokk
          setVal('carCurrentValueEft', state.currentValueEft);
          ['carDepreciationPctOwned', 'carDepreciationPctPurchase'].forEach((id) => {
            const el = document.getElementById(id);
            if (el && el.type !== 'number') el.type = 'number';
          });
          setVal('carDepreciationPctOwned', state.depreciationPctOwned);
          setVal('carPurchasePriceEft', state.purchasePriceEft);
          setVal('carDepreciationPctPurchase', state.depreciationPctPurchase);
          setChecked('carFinTypeCash', state.financingType !== 'loan');
          setChecked('carFinTypeLoan', state.financingType === 'loan');
          const loanWrap = document.getElementById('carLoanFieldsWrap');
          if (loanWrap) loanWrap.classList.toggle('hidden', state.financingType !== 'loan');
          setVal('carDownPaymentEft', state.downPaymentEft);
          setVal('carLoanRatePct', state.loanRatePct);
          setVal('carLoanTermMonths', state.loanTermMonths);

          setChecked('carOneOffTransferDutyActive', state.transferDutyActive);
          setChecked('carOneOffOriginActive', state.originActive);
          setChecked('carOneOffDocsActive', state.docsActive);
          setVal('carOneOffDocsFt', state.docsFt);
          setChecked('carOneOffInitialServiceActive', state.initialServiceActive);
          setVal('carOneOffInitialServiceFt', state.initialServiceFt);

          setVal('carAnnualKm', state.annualKm);
          setVal('carConsumption', state.consumption);
          setVal('carFuelPrice', state.fuelPrice);

          // 3. blokk
          setChecked('carCostTaxActive', state.taxActive);
          setChecked('carCostKgfbActive', state.kgfbActive);
          setVal('carCostKgfbAnnual', state.kgfbAnnualFt);
          setChecked('carCostCascoActive', state.cascoActive);
          setVal('carCostCascoAnnual', state.cascoAnnualFt);
          setChecked('carCostMotActive', state.motActive);
          setVal('carCostMotPer2Years', state.motPer2YearsFt);
          setChecked('carCostVignetteActive', state.vignetteActive);
          setVal('carCostVignetteAnnual', state.vignetteAnnualFt);
          setChecked('carCostServiceActive', state.serviceActive);
          setVal('carCostServiceAnnual', fmtNum(ftToServiceEft(state.serviceAnnualFt)));
          setChecked('carCostTiresActive', state.tiresActive);
          setVal('carCostTiresAnnual', fmtNum(ftToServiceEft(state.tiresAnnualFt)));
          setChecked('carCostWinterTiresActive', state.winterTiresActive);
          setVal('carCostWinterTiresAnnual', fmtNum(ftToServiceEft(state.winterTiresAnnualFt)));
          setChecked('carCostRepairActive', state.repairActive);
          setVal('carCostRepairAnnual', fmtNum(ftToServiceEft(state.repairAnnualFt)));
          syncAllServicePeriodControls();
          setChecked('carCostParkingActive', state.parkingActive);
          setVal('carCostParkingMonthly', state.parkingMonthlyFt);
          setChecked('carCostWashActive', state.washActive);
          setVal('carCostWashMonthly', state.washMonthlyFt);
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
                  <input type="number" min="0" max="50000000" step="1000" data-car-field="amountFt" value="${Math.max(0, Number(it.amountFt) || 0)}"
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
                  <input type="text" inputmode="numeric" pattern="[0-9 ]*" maxlength="7" autocomplete="off" data-car-field="amountEft" value="${amtEftStr}" aria-label="Egyedi szerviz tétel összege (eFt)"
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
            const amtClass = active ? 'text-slate-900' : 'line-through text-slate-400';
            return `
              <div data-car-custom-id="${escapeHtml(it.id)}" class="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 sm:px-5 py-2.5 ${getCustomRowClass(active)}">
                <input type="checkbox" data-car-field="active" class="h-4 w-4 accent-sky-600 cursor-pointer shrink-0" ${active ? 'checked' : ''} aria-label="Egyedi fix fenntartási tétel engedélyezése" />
                <div class="w-[165px] sm:w-52 shrink-0">
                  <input type="text" data-car-field="name" value="${escapeHtml(it.name || '')}" placeholder="Költség megnevezése..."
                    class="w-full bg-transparent hover:bg-white/75 focus:bg-white text-xs sm:text-sm font-semibold text-slate-900 px-1.5 sm:px-2 py-1.5 rounded-lg border border-transparent hover:border-slate-200 focus:border-sky-500 focus:outline-none transition" />
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <input type="number" min="0" max="5000000" step="1000" data-car-field="amountFt" value="${Math.max(0, Number(it.amountFt) || 0)}"
                    aria-label="Egyedi fix költség összege (Ft)"
                    class="w-28 text-right px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-semibold tabular-nums focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 ${amtClass}" />
                  <select data-car-field="period" aria-label="Egyedi fix költség gyakorisága"
                    class="px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 cursor-pointer shrink-0">
                    <option value="yearly" ${period === 'yearly' ? 'selected' : ''}>Ft/év</option>
                    <option value="monthly" ${period === 'monthly' ? 'selected' : ''}>Ft/hó</option>
                    <option value="2years" ${period === '2years' ? 'selected' : ''}>Ft/2év</option>
                  </select>
                </div>
                <div data-car-sub="1" class="text-xs text-slate-500 tabular-nums sm:ml-auto">
                  Éves díj • 0 Ft/hó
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
                  <input type="number" min="0" max="5000000" step="100" data-car-field="amountFt" value="${Math.max(0, Number(it.amountFt) || 0)}"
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
            setVal('carCostTaxAnnual', m.taxAnnualUsedFt);
          }
          if (state.transferDutyAuto) {
            state.transferDutyFt = m.transferDutyUsedFt;
            setVal('carOneOffTransferDutyFt', m.transferDutyUsedFt);
          }
          if (state.originAuto) {
            state.originFt = m.originUsedFt;
            setVal('carOneOffOriginFt', m.originUsedFt);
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

          // Blokk 3 alcímek
          setText('carCostTaxSub', `${m.taxInfo.ruleText}${state.taxAuto ? ' (Auto)' : ''} • ${fmtFt(Math.round(m.taxAnnualUsedFt / 12), ' Ft/hó')}`);
          setText('carCostKgfbSub', `Éves díj • ${fmtFt(Math.round((Number(state.kgfbAnnualFt) || 0) / 12), ' Ft/hó')}`);
          setText('carCostCascoSub', `Éves díj • ${fmtFt(Math.round((Number(state.cascoAnnualFt) || 0) / 12), ' Ft/hó')}`);
          setText('carCostMotSub', `${state.awd ? '4×4 felárral • ' : '2 éves ciklus • '}${fmtFt(Math.round((Number(state.motPer2YearsFt) || 0) / 24), ' Ft/hó')}`);
          setText('carCostVignetteSub', `${m.vignetteCategory} kategória • ${fmtFt(Math.round(m.vignetteAnnualUsedFt / 12), ' Ft/hó')}`);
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
          updateServiceSub('carCostRepairSub', m.serviceDetails.repair);
          setText('carCostParkingSub', `Havi díj • ${fmtFt((Number(state.parkingMonthlyFt) || 0) * 12, ' Ft/év')}`);
          setText('carCostWashSub', `Havi díj • ${fmtFt((Number(state.washMonthlyFt) || 0) * 12, ' Ft/év')}`);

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

        function bindServiceEftInput(id, stateKey) {
          const inputEl = document.getElementById(id);
          if (!inputEl) return;

          const applyValue = (rawValue, digitsBefore) => {
            const sanitized = sanitizeServiceEftInput(rawValue);
            if (inputEl.value !== sanitized.display) {
              inputEl.value = sanitized.display;
            }
            if (typeof digitsBefore === 'number') {
              const clamped = Math.min(digitsBefore, sanitized.display.replace(/\D/g, '').length);
              setCaretByDigitOffset(inputEl, clamped);
            }
            state[stateKey] = sanitized.numeric * 1000;
            state.userTouched = true;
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
            if (totalDigits - selectedDigits >= MAX_SERVICE_EFT_DIGITS) {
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
            const sanitized = sanitizeServiceEftInput(inputEl.value);
            inputEl.value = fmtNum(sanitized.numeric);
            state[stateKey] = sanitized.numeric * 1000;
            recalculateAndRender();
            saveState();
          };
          inputEl.addEventListener('blur', finalize);
          inputEl.addEventListener('change', finalize);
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
            bindNumeric('carCurrentValueEft', 'currentValueEft');
            bindNumeric('carDepreciationPctOwned', 'depreciationPctOwned');
            bindNumeric('carPurchasePriceEft', 'purchasePriceEft');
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
            bindNumeric('carDownPaymentEft', 'downPaymentEft');
            bindNumeric('carLoanRatePct', 'loanRatePct');
            bindNumeric('carLoanTermMonths', 'loanTermMonths');

            bindCheckbox('carOneOffTransferDutyActive', 'transferDutyActive');
            bindNumeric('carOneOffTransferDutyFt', 'transferDutyFt', () => { state.transferDutyAuto = false; });
            bindCheckbox('carOneOffOriginActive', 'originActive');
            bindNumeric('carOneOffOriginFt', 'originFt', () => { state.originAuto = false; });
            bindCheckbox('carOneOffDocsActive', 'docsActive');
            bindNumeric('carOneOffDocsFt', 'docsFt');
            bindCheckbox('carOneOffInitialServiceActive', 'initialServiceActive');
            bindNumeric('carOneOffInitialServiceFt', 'initialServiceFt');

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
            bindNumeric('carFuelPrice', 'fuelPrice');

            // 3. blokk mezők
            bindCheckbox('carCostTaxActive', 'taxActive');
            bindNumeric('carCostTaxAnnual', 'taxAnnualFt', () => { state.taxAuto = false; });
            document.getElementById('btnCarTaxAuto')?.addEventListener('click', () => {
              state.taxAuto = true;
              state.userTouched = true;
              recalculateAndRender();
              saveState();
            });
            bindCheckbox('carCostKgfbActive', 'kgfbActive');
            bindNumeric('carCostKgfbAnnual', 'kgfbAnnualFt');
            bindCheckbox('carCostCascoActive', 'cascoActive');
            bindNumeric('carCostCascoAnnual', 'cascoAnnualFt');
            bindCheckbox('carCostMotActive', 'motActive');
            bindNumeric('carCostMotPer2Years', 'motPer2YearsFt');
            bindCheckbox('carCostVignetteActive', 'vignetteActive');
            bindNumeric('carCostVignetteAnnual', 'vignetteAnnualFt');
            bindCheckbox('carCostServiceActive', 'serviceActive');
            bindServiceEftInput('carCostServiceAnnual', 'serviceAnnualFt');
            bindCheckbox('carCostTiresActive', 'tiresActive');
            bindServiceEftInput('carCostTiresAnnual', 'tiresAnnualFt');
            bindCheckbox('carCostWinterTiresActive', 'winterTiresActive');
            bindServiceEftInput('carCostWinterTiresAnnual', 'winterTiresAnnualFt');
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
            bindNumeric('carCostParkingMonthly', 'parkingMonthlyFt');
            bindCheckbox('carCostWashActive', 'washActive');
            bindNumeric('carCostWashMonthly', 'washMonthlyFt');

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

            // Delegált eseménykezelés: Autóvásárlás egyedi tételek
            const purchListEl = document.getElementById('carCustomPurchaseItems');
            if (purchListEl) {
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
                else if (field === 'amountFt') item.amountFt = Math.max(0, parseFloat(e.target.value) || 0);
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

            // Delegált eseménykezelés: Szerviz egyedi tételek (6 jegyű pénzügyi tagolt eFt összeggel)
            const servListEl = document.getElementById('carCustomServiceItems');
            if (servListEl) {
              const applyCustomServiceEft = (inputEl, rawValue, digitsBefore) => {
                const row = inputEl.closest('[data-car-custom-id]');
                if (!row) return;
                const item = (state.customServiceItems || []).find(it => it.id === row.dataset.carCustomId);
                if (!item) return;
                const sanitized = sanitizeServiceEftInput(rawValue);
                if (inputEl.value !== sanitized.display) {
                  inputEl.value = sanitized.display;
                }
                if (typeof digitsBefore === 'number') {
                  const clamped = Math.min(digitsBefore, sanitized.display.replace(/\D/g, '').length);
                  setCaretByDigitOffset(inputEl, clamped);
                }
                item.amountFt = sanitized.numeric * 1000;
                state.userTouched = true;
                recalculateAndRender();
                saveState();
              };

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

              servListEl.addEventListener('keydown', (e) => {
                if (e.target.dataset.carField !== 'amountEft') return;
                if (e.ctrlKey || e.metaKey || e.altKey) return;
                const inputEl = e.target;
                const start = inputEl.selectionStart ?? inputEl.value.length;
                const end = inputEl.selectionEnd ?? inputEl.value.length;
                if (e.key === 'Backspace' && start === end && start > 0 && inputEl.value[start - 1] === ' ') {
                  e.preventDefault();
                  const nextRaw = inputEl.value.slice(0, Math.max(0, start - 2)) + inputEl.value.slice(start);
                  applyCustomServiceEft(inputEl, nextRaw, countDigitsBefore(inputEl.value, Math.max(0, start - 2)));
                  return;
                }
                if (e.key === 'Delete' && start === end && start < inputEl.value.length && inputEl.value[start] === ' ') {
                  e.preventDefault();
                  const nextRaw = inputEl.value.slice(0, start) + inputEl.value.slice(start + 2);
                  applyCustomServiceEft(inputEl, nextRaw, countDigitsBefore(inputEl.value, start));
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
                if (totalDigits - selectedDigits >= MAX_SERVICE_EFT_DIGITS) {
                  e.preventDefault();
                }
              });

              servListEl.addEventListener('beforeinput', (e) => {
                if (e.target.dataset.carField !== 'amountEft') return;
                if (e.inputType && e.inputType.startsWith('insert') && typeof e.data === 'string' && !/^\d+$/.test(e.data)) {
                  e.preventDefault();
                }
              });

              servListEl.addEventListener('paste', (e) => {
                if (e.target.dataset.carField !== 'amountEft') return;
                e.preventDefault();
                const inputEl = e.target;
                const text = (e.clipboardData || window.clipboardData)?.getData('text') || '';
                const digits = text.replace(/\D/g, '');
                const start = inputEl.selectionStart ?? inputEl.value.length;
                const end = inputEl.selectionEnd ?? inputEl.value.length;
                const digitsBefore = countDigitsBefore(inputEl.value, start) + digits.length;
                const nextRaw = inputEl.value.slice(0, start) + digits + inputEl.value.slice(end);
                applyCustomServiceEft(inputEl, nextRaw, digitsBefore);
              });

              servListEl.addEventListener('focusin', (e) => {
                if (e.target.dataset.carField === 'amountEft') e.target.select();
              });

              servListEl.addEventListener('focusout', (e) => {
                if (e.target.dataset.carField !== 'amountEft') return;
                const inputEl = e.target;
                const sanitized = sanitizeServiceEftInput(inputEl.value);
                inputEl.value = fmtNum(sanitized.numeric);
                const row = inputEl.closest('[data-car-custom-id]');
                const item = row && (state.customServiceItems || []).find(it => it.id === row.dataset.carCustomId);
                if (item) {
                  item.amountFt = sanitized.numeric * 1000;
                  recalculateAndRender();
                  saveState();
                }
              });

              servListEl.addEventListener('input', (e) => {
                const row = e.target.closest('[data-car-custom-id]');
                if (!row) return;
                const item = (state.customServiceItems || []).find(it => it.id === row.dataset.carCustomId);
                if (!item) return;
                const field = e.target.dataset.carField;
                if (field === 'amountEft') {
                  const start = e.target.selectionStart ?? e.target.value.length;
                  applyCustomServiceEft(e.target, e.target.value, countDigitsBefore(e.target.value, start));
                  return;
                }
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

            // Delegált eseménykezelés: Fix fenntartási egyedi tételek
            const fixedListEl = document.getElementById('carCustomFixedItems');
            if (fixedListEl) {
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
                const field = e.target.dataset.carField;
                if (field === 'name') item.name = e.target.value;
                else if (field === 'amountFt') item.amountFt = Math.max(0, parseFloat(e.target.value) || 0);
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

            // Delegált eseménykezelés: Futásarányos egyedi tételek
            const usageListEl = document.getElementById('carCustomUsageItems');
            if (usageListEl) {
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
                const field = e.target.dataset.carField;
                if (field === 'name') item.name = e.target.value;
                else if (field === 'amountFt') item.amountFt = Math.max(0, parseFloat(e.target.value) || 0);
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
            // Régi (v1–v7) matrica előválasztó migrációja kézi éves összegre
            if (saved.vignettePreset && saved.vignettePreset !== 'custom' && saved.vignettePreset !== 'none' && !(Number(saved.vignetteAnnualFt) > 0)) {
              const legacyCat = deriveVignetteCategory(state);
              const legacyTbl = VIGNETTE_2026[legacyCat] || VIGNETTE_2026.D1;
              if (legacyTbl[saved.vignettePreset] !== undefined) {
                state.vignetteAnnualFt = legacyTbl[saved.vignettePreset];
              }
            }
            delete state.vignettePreset;
            // Régi (v1–v6) mentések visszafelé kompatibilis migrációja: éves gumiabroncs összeg megtartása 1 éves periódussal
            if (saved.tiresPeriodMode === undefined && saved.tiresPeriodMonths === undefined && saved.tiresPeriodYears === undefined && Number(saved.tiresAnnualFt) > 0) {
              state.tiresPeriodMode = 'years';
              state.tiresPeriodYears = 1;
              state.tiresPeriodMonths = 12;
            }
            state.serviceAnnualFt = ftToServiceEft(state.serviceAnnualFt) * 1000;
            state.tiresAnnualFt = ftToServiceEft(state.tiresAnnualFt) * 1000;
            state.winterTiresAnnualFt = ftToServiceEft(state.winterTiresAnnualFt) * 1000;
            state.repairAnnualFt = ftToServiceEft(state.repairAnnualFt) * 1000;
            state.washActive = saved.washActive !== undefined ? Boolean(saved.washActive) : true;
            state.washMonthlyFt = Math.max(0, Number(state.washMonthlyFt) || 0);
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
                  amountFt: Math.max(0, Number(it.amountFt) || 0)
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
          getReportData: function () {
            const st = JSON.parse(JSON.stringify(state));
            const metrics = computeMetrics(st);
            const featureEnabled = !(window.FeatureFlags && typeof window.FeatureFlags.isEnabled === 'function')
              ? true
              : window.FeatureFlags.isEnabled('gepjarmuPlanner');
            const hasCustomItems = (
              (Array.isArray(st.customPurchaseItems) && st.customPurchaseItems.length > 0) ||
              (Array.isArray(st.customServiceItems) && st.customServiceItems.length > 0) ||
              (Array.isArray(st.customFixedItems) && st.customFixedItems.length > 0) ||
              (Array.isArray(st.customUsageItems) && st.customUsageItems.length > 0)
            );
            const shouldIncludeInReport = Boolean(
              featureEnabled && (
                st.userTouched ||
                hasCustomItems ||
                String(st.make || '').trim() ||
                String(st.model || '').trim() ||
                String(st.plate || '').trim()
              )
            );
            return { state: st, metrics, shouldIncludeInReport };
          },
          parseJszpLinesToVehicleData: parseJszpLinesToVehicleData
        };
      })();
      window.GepjarmuModule = GepjarmuModule;
