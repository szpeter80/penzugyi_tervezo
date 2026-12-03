      // ═══════════════════════════════════════════════════════════════════════
      // GÉPJÁRMŰ KÖLTSÉGTERVEZŐ – SZÁMÍTÁSI MOTOR ÉS JSZP PARSER
      // ═══════════════════════════════════════════════════════════════════════
      const GepjarmuEngine = (function () {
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
          batteryActive: true,
          batteryAnnualFt: 0,
          batteryPeriodMode: 'years', // 'months' | 'years' | 'km'
          batteryPeriodMonths: 60,
          batteryPeriodYears: 5,
          batteryPeriodKm: 80000,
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


        const fmtFt = formatFtAmount;
        const fmtNum = formatGroupedInt;
        const MAX_SERVICE_EFT_DIGITS = 4;
        const MAX_SERVICE_EFT = 9999;
        const MAX_FIXED_EFT_DIGITS = 6;
        const MAX_FIXED_EFT = 999999;

        const ftToServiceEft = (ft) => {
          const numeric = Math.round((Number(ft) || 0) / 1000);
          return Math.min(MAX_SERVICE_EFT, Math.max(0, numeric));
        };

        const ftToFixedEft = (ft) => {
          const numeric = Math.round((Number(ft) || 0) / 1000);
          return Math.min(MAX_FIXED_EFT, Math.max(0, numeric));
        };

        const sanitizeServiceEftInput = (rawValue) => sanitizeGroupedIntInput(rawValue, MAX_SERVICE_EFT_DIGITS, MAX_SERVICE_EFT);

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

          const taxAnnualUsedFt = st.taxAuto
            ? ftToFixedEft(taxInfo.annualFt) * 1000
            : ftToFixedEft(st.taxAnnualFt) * 1000;
          const transferDutyUsedFt = st.transferDutyAuto ? transferInfo.amountFt : Math.max(0, Number(st.transferDutyFt) || 0);
          const originUsedFt = st.originAuto ? originInfo.amountFt : Math.max(0, Number(st.originFt) || 0);
          const docsUsedFt = Math.max(0, Number(st.docsFt) || 0);
          const initialServiceUsedFt = Math.max(0, Number(st.initialServiceFt) || 0);

          const vignetteAnnualUsedFt = ftToFixedEft(st.vignetteAnnualFt) * 1000;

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
          const kgfbAnnualFt = ftToFixedEft(st.kgfbAnnualFt) * 1000;
          const cascoAnnualFt = ftToFixedEft(st.cascoAnnualFt) * 1000;
          const motAnnualFt = Math.round((ftToFixedEft(st.motPer2YearsFt) * 1000) / 2);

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
          const batteryCalc = computeServiceItemCost(st.batteryAnnualFt, st.batteryPeriodMode, st.batteryPeriodMonths, st.batteryPeriodYears, st.batteryPeriodKm);
          const repairCalc = computeServiceItemCost(st.repairAnnualFt, st.repairPeriodMode, st.repairPeriodMonths, st.repairPeriodYears, st.repairPeriodKm);
          const parkingMonthlyFt = ftToFixedEft(st.parkingMonthlyFt) * 1000;
          const parkingAnnualFt = parkingMonthlyFt * 12;
          const washMonthlyFt = ftToFixedEft(st.washMonthlyFt) * 1000;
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
            { key: 'battery', group: 'maint', label: 'Akkumulátor', freqLabel: batteryCalc.freqLabel, active: Boolean(st.batteryActive), annualFt: batteryCalc.annualFt, monthlyFt: batteryCalc.monthlyFt },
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

          // Egyedi fix fenntartási költségek (eFt-ra kerekítve)
          const customFixedDetails = {};
          (Array.isArray(st.customFixedItems) ? st.customFixedItems : []).forEach((it) => {
            const amt = ftToFixedEft(it.amountFt) * 1000;
            const period = (it.period === 'monthly' || it.period === '2years') ? it.period : 'yearly';
            let annualFt = amt;
            let monthlyFt = Math.round(amt / 12);
            let freqLabel = 'Éves díj';
            let subText = `Éves díj • ${fmtFt(Math.round(monthlyFt / 1000), ' eFt/hó')}`;
            if (period === 'monthly') {
              monthlyFt = amt;
              annualFt = amt * 12;
              freqLabel = 'Havi díj';
              subText = `Havi díj • ${fmtFt(Math.round(annualFt / 1000), ' eFt/év')}`;
            } else if (period === '2years') {
              annualFt = Math.round(amt / 2);
              monthlyFt = Math.round(amt / 24);
              freqLabel = '2 évente';
              subText = `2 éves ciklus • ${fmtFt(Math.round(monthlyFt / 1000), ' eFt/hó')}`;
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

          // Kategória-megoszlás (havi és pontos éves)
          const sumGroupMonthly = (g) => recurringItems.reduce((s, it) => s + (it.active && it.group === g ? it.monthlyFt : 0), 0);
          const sumGroupAnnual = (g) => recurringItems.reduce((s, it) => s + (it.active && it.group === g ? it.annualFt : 0), 0);
          const monthlyFixedFt = sumGroupMonthly('tax') + sumGroupMonthly('ins') + sumGroupMonthly('other');
          const annualFixedFt = sumGroupAnnual('tax') + sumGroupAnnual('ins') + sumGroupAnnual('other');
          const monthlyUsageFt = monthlyFuelFt + sumGroupMonthly('usage');
          const annualUsageFt = annualFuelFt + sumGroupAnnual('usage');
          const monthlyServiceFt = sumGroupMonthly('maint');
          const annualServiceFt = sumGroupAnnual('maint');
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
            annualFixedFt,
            monthlyUsageFt,
            annualUsageFt,
            monthlyServiceFt,
            annualServiceFt,
            serviceDetails: { service: serviceCalc, tires: tiresCalc, winterTires: winterTiresCalc, battery: batteryCalc, repair: repairCalc },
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

        return {
          FUEL_LABELS,
          VIGNETTE_2026,
          INITIAL_STATE,
          MAX_SERVICE_EFT_DIGITS,
          MAX_SERVICE_EFT,
          MAX_FIXED_EFT_DIGITS,
          MAX_FIXED_EFT,
          ftToServiceEft,
          ftToFixedEft,
          sanitizeServiceEftInput,
          isZeroEmission,
          deriveVignetteCategory,
          computeVehicleTax2026,
          computeTransferDuty2026,
          computeOriginCheckFee2026,
          computeOdometerStats,
          computeMetrics,
          parseJszpLinesToVehicleData,
          extractJszpFromPdfFile
        };
      })();
      window.GepjarmuEngine = GepjarmuEngine;
