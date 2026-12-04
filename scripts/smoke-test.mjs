import assert from 'node:assert/strict';
import vm from 'node:vm';

/**
 * Lightweight browser DOM + Storage sandbox that executes the actual assembled
 * single-file HTML script and verifies runtime calculations & F5 persistence
 * across all 5 modules with zero external test dependencies.
 */
function createMockStorage(backingMap = new Map()) {
  return {
    get length() {
      return backingMap.size;
    },
    key(i) {
      return Array.from(backingMap.keys())[i] ?? null;
    },
    getItem(k) {
      return backingMap.has(String(k)) ? backingMap.get(String(k)) : null;
    },
    setItem(k, v) {
      backingMap.set(String(k), String(v));
    },
    removeItem(k) {
      backingMap.delete(String(k));
    },
    clear() {
      backingMap.clear();
    },
  };
}

function createClassList(initialClasses = '') {
  const set = new Set(String(initialClasses).split(/\s+/).filter(Boolean));
  return {
    add(...cls) { cls.forEach((c) => set.add(c)); },
    remove(...cls) { cls.forEach((c) => set.delete(c)); },
    contains(c) { return set.has(c); },
    toggle(c, force) {
      if (force === undefined) {
        if (set.has(c)) { set.delete(c); return false; }
        set.add(c); return true;
      }
      if (force) set.add(c); else set.delete(c);
      return Boolean(force);
    },
    toString() { return Array.from(set).join(' '); },
  };
}

function createMockElement(tagName = 'div', id = '', attrs = {}) {
  const listeners = new Map();
  const attributes = new Map(Object.entries(attrs));
  const dataset = {};
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('data-')) {
      const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      dataset[camel] = v;
    }
  }
  const children = [];
  const el = {
    tagName: tagName.toUpperCase(),
    id,
    type: attrs.type || '',
    name: attrs.name || '',
    value: attrs.value ?? '',
    checked: attrs.checked === '' || attrs.checked === 'checked' || attrs.checked === true,
    disabled: false,
    textContent: '',
    innerText: '',
    _innerHTML: '',
    get innerHTML() { return this._innerHTML; },
    set innerHTML(val) { this._innerHTML = String(val ?? ''); },
    title: '',
    style: {
      setProperty() {},
      removeProperty() {},
    },
    classList: createClassList(attrs.class || ''),
    get className() { return this.classList.toString(); },
    set className(val) { this.classList = createClassList(val); },
    dataset,
    children,
    options: [],
    selectedIndex: 0,
    scrollHeight: 40,
    scrollWidth: 300,
    clientWidth: 300,
    clientHeight: 40,
    offsetHeight: 40,
    offsetWidth: 300,
    scrollLeft: 0,
    selectionStart: 0,
    selectionEnd: 0,
    parentElement: null,
    parentNode: null,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      if (!listeners.has(type)) return;
      listeners.set(type, listeners.get(type).filter((f) => f !== fn));
    },
    dispatchEvent(evt) {
      const e = evt || { type: '' };
      if (!e.target) e.target = el;
      if (!e.currentTarget) e.currentTarget = el;
      if (typeof e.preventDefault !== 'function') e.preventDefault = () => {};
      if (typeof e.stopPropagation !== 'function') e.stopPropagation = () => {};
      const list = listeners.get(e.type) || [];
      for (const fn of list) fn.call(el, e);
      return true;
    },
    appendChild(child) {
      if (child) {
        child.parentElement = el;
        child.parentNode = el;
        children.push(child);
      }
      return child;
    },
    removeChild(child) {
      const idx = children.indexOf(child);
      if (idx >= 0) children.splice(idx, 1);
      return child;
    },
    setAttribute(k, v) {
      attributes.set(k, String(v));
      if (k.startsWith('data-')) {
        const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        dataset[camel] = String(v);
      }
    },
    getAttribute(k) { return attributes.has(k) ? attributes.get(k) : null; },
    removeAttribute(k) { attributes.delete(k); },
    hasAttribute(k) { return attributes.has(k); },
    getBoundingClientRect() {
      return { top: 0, left: 0, right: 300, bottom: 40, width: 300, height: 40 };
    },
    scrollIntoView() {},
    scrollTo() {},
    focus() {},
    blur() {},
    select() {},
    click() { el.dispatchEvent({ type: 'click', target: el }); },
    setSelectionRange(s, e) { el.selectionStart = s; el.selectionEnd = e; },
    closest() { return null; },
    _childCache: new Map(),
    querySelector(sel) {
      if (!sel) return null;
      if (this._childCache.has(sel)) return this._childCache.get(sel);
      if (/^[a-zA-Z][a-zA-Z0-9-]*$/.test(sel)) {
        const child = createMockElement(sel);
        this._childCache.set(sel, child);
        return child;
      }
      return null;
    },
    querySelectorAll() { return []; },
    getContext() {
      return {
        canvas: el,
        save() {}, restore() {}, clearRect() {}, fillRect() {}, strokeRect() {},
        beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {},
        arc() {}, closePath() {}, setLineDash() {}, fillText() {},
        measureText: (t) => ({ width: String(t || '').length * 7 }),
        createLinearGradient: () => ({ addColorStop() {} }),
      };
    },
  };
  return el;
}

function parseStaticElements(html) {
  const htmlNoScripts = html.replace(/<script[\s\S]*?<\/script>/gi, '');
  const elementsById = new Map();
  const byAttr = { roleTab: [], roleTabpanel: [], clientField: [] };

  const tagRe = /<([a-zA-Z0-9-]+)\b([^>]*?)>/g;
  let m;
  while ((m = tagRe.exec(htmlNoScripts)) !== null) {
    const tag = m[1].toLowerCase();
    const rawAttrs = m[2];
    const attrs = {};
    const attrRe = /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/g;
    let am;
    while ((am = attrRe.exec(rawAttrs)) !== null) {
      attrs[am[1]] = am[2] ?? am[3] ?? '';
    }
    if (!attrs.id && !attrs.role && !attrs['data-client-field']) continue;
    const el = createMockElement(tag, attrs.id || '', attrs);
    if (attrs.id) elementsById.set(attrs.id, el);
    if (attrs.role === 'tab') byAttr.roleTab.push(el);
    if (attrs.role === 'tabpanel') byAttr.roleTabpanel.push(el);
    if (attrs['data-client-field']) byAttr.clientField.push(el);
  }
  return { elementsById, byAttr };
}

function extractMainInlineScript(html) {
  const scriptRegex = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  const scripts = [];
  let match;
  while ((match = scriptRegex.exec(html)) !== null) {
    scripts.push(match[1]);
  }
  const mainScript = scripts.find((s) => s.includes('DATA_VERSION_NUM'));
  if (!mainScript) {
    throw new Error('Could not locate main application script in assembled HTML.');
  }
  return mainScript;
}

function bootAppInSandbox(html, storageMap) {
  const mainScript = extractMainInlineScript(html);
  const { elementsById, byAttr } = parseStaticElements(html);
  const localStorage = createMockStorage(storageMap);

  const windowListeners = new Map();
  const docListeners = new Map();
  let nextTimerId = 1;
  const pendingTimers = new Map();

  const documentMock = {
    title: '',
    visibilityState: 'visible',
    activeElement: null,
    documentElement: createMockElement('html'),
    body: createMockElement('body'),
    getElementById(id) {
      return elementsById.get(id) || null;
    },
    querySelector(sel) {
      if (sel.startsWith('#') && /^#[A-Za-z0-9_-]+$/.test(sel)) {
        return elementsById.get(sel.slice(1)) || null;
      }
      return null;
    },
    querySelectorAll(sel) {
      if (sel === '[role="tab"]') return byAttr.roleTab;
      if (sel === '[role="tabpanel"]') return byAttr.roleTabpanel;
      if (sel === '[data-client-field]') return byAttr.clientField;
      return [];
    },
    createElement(tag) {
      return createMockElement(tag);
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      if (!docListeners.has(type)) return;
      docListeners.set(type, docListeners.get(type).filter((f) => f !== fn));
    },
    dispatchEvent(evt) {
      const list = docListeners.get(evt.type) || [];
      for (const fn of list) fn(evt);
    },
  };

  class MockChart {
    constructor(ctx, config) {
      this.ctx = ctx;
      this.config = config;
      this.data = config?.data || { datasets: [] };
      this.options = config?.options || {};
      this.chartArea = { left: 40, right: 600, top: 20, bottom: 260 };
      this.scales = { x: { getValueForPixel: () => 0 }, y: {} };
    }
    update() {}
    resize() {}
    destroy() {}
    isDatasetVisible() { return true; }
    setDatasetVisibility() {}
    getDatasetMeta() { return { data: [] }; }
    getElementsAtEventForMode() { return []; }
  }

  class MockEvent {
    constructor(type, opts = {}) {
      this.type = type;
      this.bubbles = Boolean(opts.bubbles);
    }
    preventDefault() {}
    stopPropagation() {}
  }

  const sandbox = {
    console,
    Math,
    Date,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    RegExp,
    Error,
    Promise,
    Intl,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
    Event: MockEvent,
    CustomEvent: MockEvent,
    Chart: MockChart,
    document: documentMock,
    localStorage,
    navigator: { userAgent: 'node-smoke-test', clipboard: { writeText: async () => {} } },
    location: { href: 'http://localhost:3000/penzugyi_tervezo.html', origin: 'http://localhost:3000', reload() {} },
    performance: { now: () => Date.now() },
    innerWidth: 1280,
    innerHeight: 800,
    devicePixelRatio: 1,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    ResizeObserver: class { observe() {} disconnect() {} },
    fetch: async () => ({ ok: false, status: 404, json: async () => ({}) }),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    setTimeout(fn, ms) {
      const id = nextTimerId++;
      pendingTimers.set(id, { fn, ms });
      return id;
    },
    clearTimeout(id) {
      pendingTimers.delete(id);
    },
    setInterval() { return 1; },
    clearInterval() {},
    addEventListener(type, fn) {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      if (!windowListeners.has(type)) return;
      windowListeners.set(type, windowListeners.get(type).filter((f) => f !== fn));
    },
    dispatchWindowEvent(type) {
      const list = windowListeners.get(type) || [];
      for (const fn of list) fn({ type });
    },
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.top = sandbox;
  sandbox.globalThis = sandbox;

  const ctx = vm.createContext(sandbox);
  vm.runInContext(mainScript, ctx, { filename: 'penzugyi_tervezo_bundle.js' });

  // Fire DOMContentLoaded just like the browser
  sandbox.dispatchWindowEvent('DOMContentLoaded');

  return {
    window: sandbox,
    document: documentMock,
    localStorage,
    pendingTimers,
    dispatchWindowEvent: sandbox.dispatchWindowEvent,
  };
}

export function runSmokeTests(assembledHtml) {
  const results = [];

  // ── Test 1: Clean boot + module registration ────────────────────────────
  const storageMap = new Map();
  const s1 = bootAppInSandbox(assembledHtml, storageMap);
  assert.ok(s1.window.MegtakaritasEngine, 'MegtakaritasEngine should be exposed');
  assert.ok(s1.window.MegtakaritasModule, 'MegtakaritasModule should be exposed');
  assert.ok(s1.window.HitelModule, 'HitelModule should be exposed');
  assert.ok(s1.window.GepjarmuEngine, 'GepjarmuEngine should be exposed');
  assert.ok(s1.window.GepjarmuModule, 'GepjarmuModule should be exposed');
  const bootRaw = storageMap.get('penzugyi_tervezo_state_v11');
  assert.ok(bootRaw, 'Boot should persist initial state to penzugyi_tervezo_state_v11');
  const bootParsed = JSON.parse(bootRaw);
  assert.equal(bootParsed.dataVersion, 'v11');
  assert.deepEqual(
    { ...s1.window.MegtakaritasModule.getState().inflationRates },
    { optimistic: 3, realistic: 5, pessimistic: 7 },
    'Clean boot inflation rates must default to 3% / 5% / 7%'
  );
  assert.equal(s1.window.MegtakaritasModule.getState().annualRate, 4, 'Clean boot annual rate must default to 4%');
  s1.window.MegtakaritasModule.resetState();
  const resetSav = s1.window.MegtakaritasModule.getState();
  assert.deepEqual(
    { ...resetSav.inflationRates },
    { optimistic: 3, realistic: 5, pessimistic: 7 },
    'Reset inflation rates must default to 3% / 5% / 7%'
  );
  assert.equal(resetSav.annualRate, 4, 'Reset annual rate must default to 4%');
  assert.ok(
    (resetSav.endYear * 12 + resetSav.endMonth) > (resetSav.startYear * 12 + resetSav.startMonth),
    'Reset end date must be strictly after start date'
  );

  // Verify end date selectors omit start date and any earlier dates
  s1.window.MegtakaritasModule.loadState({
    startYear: 2028,
    startMonth: 6,
    endYear: 2028,
    endMonth: 6,
  });
  const afterSameMonth = s1.window.MegtakaritasModule.getState();
  assert.equal(afterSameMonth.endYear, 2028);
  assert.equal(afterSameMonth.endMonth, 7, 'End date equal to start must advance to start + 1 month');
  const endYearHtmlJune = s1.document.getElementById('selectEndYear').innerHTML;
  const endMonthHtmlJune = s1.document.getElementById('selectEndMonth').innerHTML;
  assert.ok(!endYearHtmlJune.includes('value="2027"'), 'End year selector must omit years earlier than start');
  assert.ok(endYearHtmlJune.includes('value="2028"'), 'End year selector must include start year when startMonth < 12');
  assert.ok(!endMonthHtmlJune.includes('value="6"'), 'End month selector must omit start month in start year');
  assert.ok(endMonthHtmlJune.includes('value="7"'), 'End month selector must start at startMonth + 1');

  s1.window.MegtakaritasModule.loadState({
    startYear: 2028,
    startMonth: 12,
    endYear: 2028,
    endMonth: 12,
  });
  const afterDec = s1.window.MegtakaritasModule.getState();
  assert.equal(afterDec.endYear, 2029, 'December start must advance end year to next year');
  assert.equal(afterDec.endMonth, 1, 'December start must advance end month to January');
  assert.ok(
    !s1.document.getElementById('selectEndYear').innerHTML.includes('value="2028"'),
    'December start must omit start year from end year selector'
  );
  results.push('boot');

  // ── Test 2: Megtakarítás simulation engine math ─────────────────────────
  const sim = s1.window.MegtakaritasEngine.runFinancialSimulation({
    initialCapital: 1_000_000,
    monthlyDeposit: 100_000,
    annualRate: 8,
    interestPeriodMonths: 12,
    startYear: 2026,
    startMonth: 1,
    endYear: 2031,
    endMonth: 1,
    firstCreditYear: 2027,
    firstCreditMonth: 1,
    basePropertyPriceM: 50,
    inflationRates: { optimistic: 3, realistic: 5, pessimistic: 8 },
    oneTimeItems: [
      { id: 1, year: 2027, month: 6, type: 'deposit', amountEft: 500, enabled: true },
    ],
  });
  assert.equal(sim.totalMonths, 60, '5-year simulation should span 60 months');
  assert.equal(sim.finalPrincipal, 7_500_000, 'Principal should equal 1M + 60*100k + 500k');
  assert.ok(sim.totalCreditedInterest > 1_500_000, 'Compound interest should exceed 1.5M Ft');
  assert.equal(sim.finalBalance, sim.finalPrincipal + sim.totalCreditedInterest);
  assert.ok(sim.realisticTargetSeries[60] > 60_000_000, '5% inflation over 5y should inflate 50M > 60M');

  // Verify chart readout "A cél megvalósulása" (Realista) & date display
  s1.window.MegtakaritasModule.loadState({
    initialCapital: 1_000_000,
    monthlyDeposit: 100_000,
    monthlyDepositLinked: false,
    annualRate: 4,
    interestPeriodMonths: 12,
    startYear: 2026,
    startMonth: 1,
    endYear: 2031,
    endMonth: 1,
    firstCreditYear: 2027,
    firstCreditMonth: 1,
    basePropertyPriceM: 20,
    inflationRates: { optimistic: 3, realistic: 5, pessimistic: 7 },
    oneTimeItems: [],
  });
  assert.equal(s1.document.getElementById('readoutDate').textContent, '2031.01', 'Readout date should display end month');
  assert.ok(
    s1.document.getElementById('readoutGoalStatus').textContent.includes('hiányzik'),
    'Shortfall against Realistic target should display hiányzik'
  );
  s1.window.MegtakaritasModule.loadState({
    initialCapital: 10_000_000,
    monthlyDeposit: 200_000,
    monthlyDepositLinked: false,
    annualRate: 4,
    interestPeriodMonths: 12,
    startYear: 2026,
    startMonth: 1,
    endYear: 2031,
    endMonth: 1,
    firstCreditYear: 2027,
    firstCreditMonth: 1,
    basePropertyPriceM: 10,
    inflationRates: { optimistic: 3, realistic: 5, pessimistic: 7 },
    oneTimeItems: [],
  });
  assert.ok(
    s1.document.getElementById('readoutGoalStatus').textContent.includes('többlet'),
    'Surplus against Realistic target should display többlet'
  );
  results.push('megtakaritas-sim');

  // ── Test 3: Hitel annuity / HFM / JTM math ──────────────────────────────
  assert.equal(s1.window.HitelModule.getState().termYears, 25, 'Default Hitel termYears should be 25');
  s1.window.HitelModule.resetState();
  assert.equal(s1.window.HitelModule.getState().termYears, 25, 'Reset Hitel termYears should be 25');

  // Banki belső JTM limit (45%) > MNB limit (35%, fixed_5 < 800k income): red editbox + strikethrough + MNB takes precedence
  s1.window.HitelModule.loadState({
    propertyPrice: 40_000_000,
    propertyPriceLinked: false,
    equityAmount: 10_000_000,
    equityLinked: false,
    interestRate: 6,
    termYears: 20,
    ratePeriod: 'fixed_5',
    purchaseYear: 2027,
    purchaseMonth: 6,
    purchaseDateLinked: false,
    buyerAge: 35,
    buyerAgeLinked: false,
    officialIncome: 550_000, // MNB limit 35% -> ~192.5k Ft/hó; installment ~215k (~39% JTM: >35% MNB, <45% Bank)
    officialIncomeLinked: false,
    cashIncome: 0,
    cashIncomeLinked: false,
    livingExpenses: 200_000,
    livingExpensesLinked: false,
    bankJtmBufferPct: 45,
  });
  const hitelOverMnb = s1.window.HitelModule.getReportData();
  assert.equal(hitelOverMnb.metrics.mnbJtmLimitPct, 35);
  assert.equal(hitelOverMnb.metrics.isBankJtmOverMnb, true);
  assert.equal(hitelOverMnb.metrics.isJtmMnbOk, false);
  assert.equal(hitelOverMnb.metrics.isJtmBankOk, false, 'MNB statutory limit must override higher bank limit');
  assert.equal(hitelOverMnb.metrics.jtmBadgeText, 'NEM FELEL MEG');
  assert.ok(s1.document.getElementById('inputBankJtmBufferWrap').className.includes('border-rose-500'));
  assert.ok(s1.document.getElementById('wrapBankJtmLimit').className.includes('line-through'));
  assert.ok(s1.document.getElementById('rowReqIncomeBank').className.includes('line-through'));
  assert.ok(s1.document.getElementById('descJtm').innerHTML.includes('5 évig fix'));

  // Negative monthly free cashflow while legally compliant: Cash-Flow card + header badge + all 4 KPIs turn red, statutory status stays Hitelképes
  s1.window.HitelModule.loadState({
    propertyPrice: 50_000_000,
    propertyPriceLinked: false,
    equityAmount: 15_000_000,
    equityLinked: false,
    interestRate: 6.5,
    termYears: 20,
    ratePeriod: 'fixed_10',
    purchaseYear: 2027,
    purchaseMonth: 6,
    purchaseDateLinked: false,
    buyerAge: 35,
    buyerAgeLinked: false,
    officialIncome: 800_000,
    officialIncomeLinked: false,
    cashIncome: 0,
    cashIncomeLinked: false,
    livingExpenses: 650_000, // 650k + ~261k installment > 800k income -> negative free cashflow
    livingExpensesLinked: false,
    bankJtmBufferPct: 45,
  });
  const hitelNegCf = s1.window.HitelModule.getReportData();
  assert.ok(hitelNegCf.metrics.netRealCashflow < 0);
  assert.equal(hitelNegCf.metrics.overallStatusText, 'Hitelképes', 'Statutory status must remain independent of negative household cashflow');
  assert.ok(s1.document.getElementById('cardCashflow').className.includes('border-rose-200'));
  assert.ok(s1.document.getElementById('badgeCashflow').className.includes('bg-rose-600'));
  for (const kpiId of ['kpiCardLoan', 'kpiCardMonthly', 'kpiCardInitialCash', 'kpiCardTotalRepayment']) {
    assert.ok(s1.document.getElementById(kpiId).className.includes('border-rose-500'), `${kpiId} should have red error style on negative cashflow`);
  }

  s1.window.HitelModule.loadState({
    propertyPrice: 50_000_000,
    propertyPriceLinked: false,
    equityAmount: 15_000_000,
    equityLinked: false,
    interestRate: 6.5,
    termYears: 20,
    ratePeriod: 'fixed_10',
    purchaseYear: 2027,
    purchaseMonth: 6,
    purchaseDateLinked: false,
    buyerAge: 35,
    buyerAgeLinked: false,
    officialIncome: 800_000,
    officialIncomeLinked: false,
    cashIncome: 0,
    cashIncomeLinked: false,
    livingExpenses: 250_000,
    livingExpensesLinked: false,
    bankJtmBufferPct: 45,
  });
  const hitelReport = s1.window.HitelModule.getReportData();
  assert.equal(hitelReport.metrics.loanAmount, 35_000_000);
  assert.equal(hitelReport.metrics.isHfmOk, true);
  assert.equal(hitelReport.metrics.isJtmMnbOk, true);
  assert.equal(hitelReport.metrics.isAgeOk, true);
  assert.ok(
    hitelReport.metrics.monthlyInstallment >= 258_000 && hitelReport.metrics.monthlyInstallment <= 264_000,
    `Expected ~261k annuity installment, got ${hitelReport.metrics.monthlyInstallment}`
  );
  assert.equal(hitelReport.metrics.overallStatusText, 'Hitelképes');
  assert.equal(hitelReport.metrics.isBankJtmOverMnb, false);
  assert.ok(!s1.document.getElementById('inputBankJtmBufferWrap').className.includes('border-rose-500'));
  assert.ok(!s1.document.getElementById('rowReqIncomeBank').className.includes('line-through'));
  assert.ok(!s1.document.getElementById('cardCashflow').className.includes('border-rose-200'));
  assert.ok(!s1.document.getElementById('kpiCardInitialCash').className.includes('border-rose-500'));
  assert.ok(!s1.document.getElementById('kpiCardTotalRepayment').className.includes('border-rose-500'));
  results.push('hitel-math');

  // ── Test 4: Gépjármű 2026 tax/duty/TCO + JSZP parser ────────────────────
  const { computeVehicleTax2026, computeTransferDuty2026, computeOriginCheckFee2026, computeMetrics, parseJszpLinesToVehicleData, INITIAL_STATE } = s1.window.GepjarmuEngine;
  const evState = { ...INITIAL_STATE, fuel: 'elektromos', envClass: '5E', powerKw: 150, year: 2023 };
  assert.equal(computeVehicleTax2026(evState).annualFt, 0, 'EV should be exempt from vehicle tax');
  assert.equal(computeTransferDuty2026(evState).amountFt, 0, 'EV should be exempt from transfer duty');

  const iceState = {
    ...INITIAL_STATE,
    mode: 'purchase',
    fuel: 'benzin',
    envClass: '15',
    year: 2020,
    powerKw: 110,
    displacementCc: 1998,
    purchasePriceEft: 6500,
    annualKm: 15000,
    consumption: 7.5,
    fuelPrice: 610,
    kgfbAnnualFt: 85000,
    serviceAnnualFt: 120000,
  };
  assert.ok(computeVehicleTax2026(iceState).annualFt > 0, 'ICE car should have positive 2026 vehicle tax');
  assert.ok(computeTransferDuty2026(iceState).amountFt > 0, 'ICE car should have positive transfer duty');
  assert.equal(computeOriginCheckFee2026(iceState).amountFt, 24975, '1401-2000 cm3 origin check fee should be 24 975 Ft');
  const carMetrics = computeMetrics(iceState);
  assert.ok(carMetrics.monthlyFuelFt > 50_000, '15k km @ 7.5L * 610 Ft should exceed 50k Ft/month');
  assert.ok(carMetrics.monthlyCashFt > carMetrics.monthlyFuelFt, 'Monthly cash cost should exceed fuel cost');
  assert.ok(carMetrics.monthlyTcoFt > carMetrics.monthlyCashFt, 'Total monthly TCO should exceed cash cost (includes depreciation)');

  const jszpParsed = parseJszpLinesToVehicleData([[
    { y: 100, text: 'Nyilvántartott rendszám ABC-123', left: 'Nyilvántartott rendszám', right: 'ABC-123' },
    { y: 90, text: 'Gyártmány TOYOTA', left: 'Gyártmány', right: 'TOYOTA' },
    { y: 80, text: 'Kereskedelmi leírás COROLLA', left: 'Kereskedelmi leírás', right: 'COROLLA' },
    { y: 70, text: 'Gyártás éve 2019', left: 'Gyártás éve', right: '2019' },
    { y: 60, text: 'Teljesítmény 90 kW', left: 'Teljesítmény', right: '90 kW' },
    { y: 50, text: 'Hengerűrtartalom 1798 cm3', left: 'Hengerűrtartalom', right: '1798 cm3' },
  ]]);
  assert.equal(jszpParsed.plate, 'ABC-123');
  assert.equal(jszpParsed.make, 'TOYOTA');
  assert.equal(jszpParsed.model, 'COROLLA');
  assert.equal(jszpParsed.year, 2019);
  assert.equal(jszpParsed.powerKw, 90);
  assert.equal(jszpParsed.displacementCc, 1798);
  results.push('gepjarmu-calc+jszp');

  // ── Test 5: Save -> Debounce Flush (pagehide) -> Full F5 Reload across ALL 5 modules ──
  const clientNameEl = s1.document.getElementById('dataFullName');
  clientNameEl.value = 'Teszt Elek';
  clientNameEl.dispatchEvent({ type: 'input', target: clientNameEl });

  const expenseListEl = s1.document.getElementById('expenseGroupsContainer');
  const mockSavingsRow = createMockElement('div');
  const mockSavingsInput = createMockElement('input', '', { 'data-field': 'periodAmount', 'data-savings-goal-plan': '1', value: '175' });
  mockSavingsInput.closest = (sel) => {
    if (sel === '[data-field]') return mockSavingsInput;
    if (sel === '[data-savings-goal-row="1"]') return mockSavingsRow;
    return null;
  };
  expenseListEl.dispatchEvent({ type: 'input', target: mockSavingsInput });

  s1.window.MegtakaritasModule.loadState({
    initialCapital: 2_500_000,
    monthlyDeposit: 175_000,
    monthlyDepositLinked: false,
    annualRate: 7.5,
    startYear: 2026,
    startMonth: 1,
    endYear: 2032,
    endMonth: 1,
    firstCreditYear: 2027,
    firstCreditMonth: 1,
    basePropertyPriceM: 60,
    inflationRates: { optimistic: 3, realistic: 5, pessimistic: 7 },
    oneTimeItems: [],
  });

  const carMakeEl = s1.document.getElementById('carMake');
  carMakeEl.value = 'Skoda';
  carMakeEl.dispatchEvent({ type: 'input', target: carMakeEl });

  const carModelEl = s1.document.getElementById('carModel');
  carModelEl.value = 'Octavia';
  carModelEl.dispatchEvent({ type: 'input', target: carModelEl });

  const carPlateEl = s1.document.getElementById('carPlate');
  carPlateEl.value = 'xyz-999';
  carPlateEl.dispatchEvent({ type: 'input', target: carPlateEl });

  const carKmEl = s1.document.getElementById('carAnnualKm');
  carKmEl.value = '18000';
  carKmEl.dispatchEvent({ type: 'input', target: carKmEl });

  const carMotEl = s1.document.getElementById('carMotValidUntil');
  carMotEl.value = '2028-06-15';
  carMotEl.dispatchEvent({ type: 'input', target: carMotEl });

  const carValEl = s1.document.getElementById('carCurrentValueEft');
  carValEl.value = '6500';
  carValEl.dispatchEvent({ type: 'input', target: carValEl });
  assert.equal(carValEl.value, '6 500', 'Gepjarmu monetary inputs should apply thousand grouping');

  const carKgfbEl = s1.document.getElementById('carCostKgfbAnnual');
  carKgfbEl.value = '125';
  carKgfbEl.dispatchEvent({ type: 'input', target: carKgfbEl });
  assert.equal(s1.window.GepjarmuModule.getState().kgfbAnnualFt, 125_000, 'Fixed cost input in eFt must store Ft * 1000');

  assert.equal(s1.window.GepjarmuModule.getState().batteryPeriodMode, 'years', 'Battery default period mode must be years');
  assert.equal(s1.window.GepjarmuModule.getState().batteryPeriodYears, 5, 'Battery default period must be 5 years');
  const carBatteryEl = s1.document.getElementById('carCostBatteryAnnual');
  carBatteryEl.value = '12345';
  carBatteryEl.dispatchEvent({ type: 'input', target: carBatteryEl });
  assert.equal(carBatteryEl.value, '1 234', 'Service cost eFt input must cap at 4 digits with thousand grouping');
  assert.equal(s1.window.GepjarmuModule.getState().batteryAnnualFt, 1_234_000, 'Battery eFt input must store capped Ft * 1000');

  // Verify debounce queued a timer, then flush immediately via pagehide (simulating tab refresh)
  assert.ok(s1.pendingTimers.size > 0, 'Typing should schedule a debounced save timer');
  s1.dispatchWindowEvent('pagehide');

  // Spin up brand-new sandbox #2 sharing ONLY storageMap (full F5 refresh!)
  const s2 = bootAppInSandbox(assembledHtml, storageMap);
  assert.equal(s2.document.getElementById('dataFullName').value, 'Teszt Elek', 'Client name must survive F5');
  assert.equal(s2.window.MegtakaritasModule.getState().initialCapital, 2_500_000, 'Megtakaritas must survive F5');
  assert.equal(s2.window.HitelModule.getState().propertyPrice, 50_000_000, 'Hitel must survive F5');
  const carAfterF5 = s2.window.GepjarmuModule.getState();
  assert.equal(carAfterF5.make, 'Skoda', 'Gepjarmu make must survive F5');
  assert.equal(carAfterF5.model, 'Octavia', 'Gepjarmu model must survive F5');
  assert.equal(carAfterF5.plate, 'XYZ-999', 'Gepjarmu plate must survive F5');
  assert.equal(carAfterF5.annualKm, 18000, 'Gepjarmu annualKm must survive F5');
  assert.equal(carAfterF5.motValidUntil, '2028-06-15', 'Gepjarmu motValidUntil must survive F5');
  assert.equal(carAfterF5.currentValueEft, 6500, 'Gepjarmu currentValueEft must survive F5');
  assert.equal(carAfterF5.kgfbAnnualFt, 125_000, 'Gepjarmu eFt fixed cost must survive F5');
  assert.equal(carAfterF5.batteryAnnualFt, 1_234_000, 'Gepjarmu battery cost must survive F5');
  assert.equal(carAfterF5.batteryPeriodYears, 5, 'Gepjarmu battery 5-year period must survive F5');
  assert.equal(s2.document.getElementById('carCurrentValueEft').value, '6 500', 'Gepjarmu monetary input must re-hydrate with thousand grouping');
  assert.equal(s2.document.getElementById('carCostKgfbAnnual').value, '125', 'Gepjarmu fixed cost must re-hydrate in eFt');
  assert.equal(s2.document.getElementById('carCostBatteryAnnual').value, '1 234', 'Gepjarmu battery cost must re-hydrate formatted');
  assert.ok(!/type="date"/i.test(assembledHtml), 'No native type="date" inputs should remain');
  const savedAfterF5 = JSON.parse(storageMap.get('penzugyi_tervezo_state_v11'));
  assert.equal(savedAfterF5.monthlySavingsGoalEft, 175, 'Cashflow savings goal must survive F5');
  results.push('f5-persistence-5mod');

  // ── Test 6: Clean-slate data version gate (v10 ignored cleanly) ─────────
  const legacyStorage = new Map();
  legacyStorage.set('penzugyi_tervezo_state_v11', JSON.stringify({
    dataVersion: 'v10',
    dataVersionNumber: 10,
    clientName: 'Régi Ügyfél',
    incomes: [],
    expenseGroups: [],
  }));
  const s3 = bootAppInSandbox(assembledHtml, legacyStorage);
  assert.equal(s3.document.getElementById('dataFullName').value, '', 'Legacy v10 state must not hydrate');
  results.push('v11-gate');

  // ── Test 7: Fixed Lakhatás/Közlekedés groups + 4 linked car items ───────
  const carLinkStorage = new Map();
  const s4 = bootAppInSandbox(assembledHtml, carLinkStorage);
  const s4BootState = JSON.parse(carLinkStorage.get('penzugyi_tervezo_state_v11'));
  assert.equal(s4BootState.expenseGroups[0].systemKey, 'housing', 'First group must be fixed housing');
  assert.equal(s4BootState.expenseGroups[1].systemKey, 'transport', 'Second group must be fixed transport');
  const transportItems = s4BootState.expenseGroups[1].items;
  assert.deepEqual(
    transportItems.slice(0, 4).map((it) => [it.carLinkKey, it.frequency, it.linked]),
    [
      ['fuel', 'monthly', true],
      ['fixed', 'annual', true],
      ['service', 'annual', true],
      ['loan', 'monthly', true],
    ],
    'Transport must lead with 4 linked vehicle items with canonical frequencies'
  );
  assert.ok(!transportItems.some((it) => it.name === 'Tankolás' || it.name === 'Autókozmetika'), 'Legacy Tankolás/Autókozmetika defaults should be removed');

  // Verify fixed group headers omit drag/toggle/delete while group 3+ keeps them
  const renderedGroupsHtml = s4.document.getElementById('expenseGroupsContainer').innerHTML;
  const housingBlock = renderedGroupsHtml.split('data-system-key="transport"')[0];
  assert.ok(!housingBlock.includes('data-action="toggle-group"'), 'Fixed housing header must not render toggle-group');
  assert.ok(!housingBlock.includes('data-action="delete-group"'), 'Fixed housing header must not render delete-group');
  assert.ok(!housingBlock.includes('data-drag-handle="group"'), 'Fixed housing header must not render group drag handle');
  const afterTransport = renderedGroupsHtml.split('data-system-key="transport"')[1] || '';
  const thirdGroupStart = afterTransport.indexOf('Családi kiadások');
  assert.ok(thirdGroupStart > 0, 'Third group should exist after transport');
  const transportOnlyHtml = afterTransport.slice(0, thirdGroupStart);
  assert.ok(!transportOnlyHtml.includes('data-action="toggle-group"'), 'Fixed transport header must not render toggle-group');
  assert.ok(!transportOnlyHtml.includes('data-action="delete-group"'), 'Fixed transport header must not render delete-group');
  assert.ok(afterTransport.slice(thirdGroupStart - 1200).includes('data-action="delete-group"'), 'Non-fixed group 3+ must keep delete-group');

  // Feed Gepjarmu values -> verify live sync into the 4 linked transport rows
  s4.window.GepjarmuModule.loadState({
    mode: 'purchase',
    financingType: 'loan',
    purchasePriceEft: 8000,
    downPaymentEft: 2000,
    loanRatePct: 8,
    loanTermMonths: 60,
    annualKm: 15000,
    consumption: 7.5,
    fuelPrice: 600,
    taxAuto: false,
    taxAnnualFt: 36000,
    kgfbAnnualFt: 120000,
    serviceAnnualFt: 150000,
    servicePeriodMode: 'years',
    servicePeriodYears: 1,
  });
  const carSum = s4.window.GepjarmuModule.getCashflowSummary();
  assert.ok(carSum.fuelMonthlyEft > 50, 'Fuel monthly eFt should be positive');
  assert.ok(carSum.fixedAnnualEft >= 156, 'Fixed annual eFt should reflect tax + kgfb');
  assert.ok(carSum.serviceAnnualEft >= 150, 'Service annual eFt should reflect service');
  assert.ok(carSum.loanMonthlyEft > 100, 'Loan monthly eFt should reflect monthly installment');

  s4.dispatchWindowEvent('pagehide');
  const s4SyncedState = JSON.parse(carLinkStorage.get('penzugyi_tervezo_state_v11'));
  const syncedTransport = s4SyncedState.expenseGroups[1].items;
  assert.equal(syncedTransport[0].periodAmount, carSum.fuelMonthlyEft, 'Fuel row must live-sync monthly eFt');
  assert.equal(syncedTransport[1].periodAmount, carSum.fixedAnnualEft, 'Fixed row must live-sync annual eFt');
  assert.equal(syncedTransport[2].periodAmount, carSum.serviceAnnualEft, 'Service row must live-sync annual eFt');
  assert.equal(syncedTransport[3].periodAmount, carSum.loanMonthlyEft, 'Loan row must live-sync monthly eFt');

  // Guard: attempting to delete fixed group or car-linked item must be ignored
  const groupsEl = s4.document.getElementById('expenseGroupsContainer');
  const transportGroupId = s4SyncedState.expenseGroups[1].id;
  const fuelItemId = syncedTransport[0].id;
  const mockGroupCard = createMockElement('div', '', { 'data-group-id': transportGroupId });
  const mockDelGroupBtn = createMockElement('button', '', { 'data-action': 'delete-group' });
  mockDelGroupBtn.closest = (sel) => (sel === '[data-action]' ? mockDelGroupBtn : sel === '[data-group-id]' ? mockGroupCard : null);
  groupsEl.dispatchEvent({ type: 'click', target: mockDelGroupBtn });

  const mockFuelRow = createMockElement('div', '', { 'data-expense-id': fuelItemId, 'data-group-id': transportGroupId });
  const mockDelFuelBtn = createMockElement('button', '', { 'data-action': 'delete-expense' });
  mockDelFuelBtn.closest = (sel) => (sel === '[data-action]' ? mockDelFuelBtn : sel === '[data-expense-id]' ? mockFuelRow : sel === '[data-group-id]' ? mockGroupCard : null);
  groupsEl.dispatchEvent({ type: 'click', target: mockDelFuelBtn });

  // Unlink fuel row -> edit manually -> change car fuel price -> verify manual value persists across F5
  const mockToggleLinkBtn = createMockElement('button', '', { 'data-action': 'toggle-car-link' });
  mockToggleLinkBtn.closest = (sel) => (sel === '[data-action]' ? mockToggleLinkBtn : sel === '[data-expense-id]' ? mockFuelRow : sel === '[data-group-id]' ? mockGroupCard : null);
  groupsEl.dispatchEvent({ type: 'click', target: mockToggleLinkBtn });

  const mockFuelPeriodInput = createMockElement('input', '', { 'data-field': 'periodAmount', value: '99' });
  mockFuelPeriodInput.closest = (sel) => (sel === '[data-field]' ? mockFuelPeriodInput : sel === '[data-expense-id]' ? mockFuelRow : sel === '[data-group-id]' ? mockGroupCard : null);
  groupsEl.dispatchEvent({ type: 'input', target: mockFuelPeriodInput });

  const fuelPriceEl = s4.document.getElementById('carFuelPrice');
  fuelPriceEl.value = '800';
  fuelPriceEl.dispatchEvent({ type: 'input', target: fuelPriceEl });
  s4.dispatchWindowEvent('pagehide');

  const s5 = bootAppInSandbox(assembledHtml, carLinkStorage);
  const s5State = JSON.parse(carLinkStorage.get('penzugyi_tervezo_state_v11'));
  assert.equal(s5State.expenseGroups[1].systemKey, 'transport', 'Fixed transport group must survive delete attempt');
  assert.equal(s5State.expenseGroups[1].items[0].carLinkKey, 'fuel', 'Linked fuel row must survive delete attempt');
  assert.equal(s5State.expenseGroups[1].items[0].linked, false, 'Unlinked state must survive F5');
  assert.equal(s5State.expenseGroups[1].items[0].periodAmount, 99, 'Manual unlinked value must not be overwritten by Gepjarmu changes and must survive F5');
  assert.equal(s5State.expenseGroups[1].items[1].linked, true, 'Other car rows remain linked');
  results.push('cashflow-fixed-and-car-link');

  return results;
}
