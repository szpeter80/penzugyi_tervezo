  // ═══════════════════════════════════════════════════════════════════════
  // MEGTAKARÍTÁS TERVEZŐ – SZÁMÍTÁSI ÉS SZIMULÁCIÓS MOTOR
  // ═══════════════════════════════════════════════════════════════════════
  const MegtakaritasEngine = (function () {
    const VALID_INTEREST_PERIODS = [1, 3, 6, 12];

    function createCleanSavingsState() {
      const now = new Date();
      const nowYear = Math.min(2050, Math.max(2025, now.getFullYear()));
      const nowMonth = now.getMonth() + 1;
      const nextEndYear = nowMonth === 12 ? nowYear + 1 : nowYear;
      const nextEndMonth = nowMonth === 12 ? 1 : nowMonth + 1;
      return {
        clientName: '',
        savingsGoalName: '',
        initialCapital: 0,
        monthlyDeposit: 0,
        monthlyDepositLinked: true,
        annualRate: 4,
        interestPeriodMonths: 12,
        startYear: nowYear,
        startMonth: nowMonth,
        endYear: nextEndYear,
        endMonth: nextEndMonth,
        firstCreditYear: Math.min(2051, nowYear + 1),
        firstCreditMonth: nowMonth,
        basePropertyPriceM: 0,
        inflationRates: { optimistic: 3, realistic: 5, pessimistic: 7 },
        minYear: 2025,
        maxYear: 2050
      };
    }

    function formatFt(val) {
      return formatFtAmount(val, ' Ft');
    }

    function formatSignedFt(val) {
      return formatSignedFtAmount(val, ' Ft', '−');
    }

    function formatShortEft(val) {
      const eft = Math.round((Number(val) || 0) / 1000);
      const absStr = formatGroupedInt(Math.abs(eft));
      return (eft >= 0 ? '+' : '−') + absStr + ' eFt';
    }

    function formatMillionFt(val) {
      const m = (Number(val) || 0) / 1000000;
      if (Math.abs(m) >= 10) {
        return m.toFixed(1).replace('.', ',') + ' M Ft';
      }
      return m.toFixed(2).replace('.', ',') + ' M Ft';
    }

    function formatSavingsIntWithSpaces(num) {
      return formatGroupedInt(Math.max(0, Math.round(Number(num) || 0)));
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

    function formatDurationText(totalMonths) {
      if (totalMonths === 0) return '0 hónap';
      const years = Math.floor(totalMonths / 12);
      const remMonths = totalMonths % 12;
      const parts = [];
      if (years > 0) parts.push(`${years} év`);
      if (remMonths > 0) parts.push(`${remMonths} hónap`);
      return `${parts.join(' ')} (${totalMonths} hó)`;
    }

    function runFinancialSimulation(state) {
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

    return {
      VALID_INTEREST_PERIODS,
      createCleanSavingsState,
      formatFt,
      formatSignedFt,
      formatShortEft,
      formatMillionFt,
      formatSavingsIntWithSpaces,
      toAbsoluteMonth,
      fromAbsoluteMonth,
      getValidInterestPeriod,
      getInterestPeriodLabels,
      formatDurationText,
      runFinancialSimulation
    };
  })();
  window.MegtakaritasEngine = MegtakaritasEngine;
