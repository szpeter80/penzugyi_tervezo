      // ═══════════════════════════════════════════════════════════════
      // FEATURE FLAGS – FEJLÉC VERZIÓSZÁMRÓL NYITHATÓ
      // ═══════════════════════════════════════════════════════════════
      const FEATURE_FLAGS_STORAGE_KEY = 'penzugyi_tervezo_feature_flags_v1';
      const FEATURE_FLAG_DEFINITIONS = [
        {
          key: 'gepjarmuPlanner',
          label: 'Gépjármű költségtervező',
          defaultValue: false
        },
        {
          key: 'fastUpdateCheck',
          label: 'Frissítés figyelése (1 mp)',
          defaultValue: false
        }
      ];

      function loadFeatureFlags() {
        const result = {};
        FEATURE_FLAG_DEFINITIONS.forEach(def => { result[def.key] = Boolean(def.defaultValue); });
        try {
          const raw = localStorage.getItem(FEATURE_FLAGS_STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
              FEATURE_FLAG_DEFINITIONS.forEach(def => {
                if (typeof parsed[def.key] === 'boolean') {
                  result[def.key] = parsed[def.key];
                }
              });
            }
          }
        } catch (_) {}
        return result;
      }

      const featureFlagsState = loadFeatureFlags();

      function saveFeatureFlags() {
        try {
          localStorage.setItem(FEATURE_FLAGS_STORAGE_KEY, JSON.stringify(featureFlagsState));
        } catch (_) {}
      }

      function isFeatureEnabled(key) {
        return Boolean(featureFlagsState[key]);
      }

      function updateAppFooterVisibility() {
        const footerEl = document.getElementById('appFooter');
        if (!footerEl) return;
        const carEnabled = window.FeatureFlags
          ? window.FeatureFlags.isEnabled('gepjarmuPlanner')
          : isFeatureEnabled('gepjarmuPlanner');
        const hideFooter = activeTabId === 'tab-gepjarmu' && !carEnabled;
        footerEl.classList.toggle('hidden', hideFooter);
      }

      // ═══════════════════════════════════════════════════════════════
      // AUTOMATIKUS FRISSÍTÉSFIGYELÉS (version.json, 60 mp / flaggel 1 mp)
      // ═══════════════════════════════════════════════════════════════
      const UPDATE_POLL_NORMAL_MS = 60000;
      const UPDATE_POLL_FAST_MS = 1000;
      let updatePollTimer = null;
      let currentUpdatePollMs = null;
      let isCheckingForUpdate = false;
      let detectedRemoteVersion = null;
      let dismissedRemoteVersion = null;

      function showUpdateAvailableBanner(remoteVersion, remoteLabel) {
        const banner = document.getElementById('updateAvailableBanner');
        const msgEl = document.getElementById('updateAvailableMessage');
        if (!banner) return;
        const verLabel = (typeof remoteLabel === 'string' && remoteLabel.trim())
          ? remoteLabel.trim()
          : `v${remoteVersion}`;
        if (msgEl) {
          msgEl.textContent = `Újabb verzió érhető el (${verLabel}). Az adataid megmaradnak a frissítés után.`;
        }
        banner.classList.remove('hidden');
        updateStickyOffsets();
      }

      function hideUpdateAvailableBanner() {
        const banner = document.getElementById('updateAvailableBanner');
        if (!banner) return;
        banner.classList.add('hidden');
        updateStickyOffsets();
      }

      const EMBEDDED_CHANGELOG = /* @build:EMBEDDED_CHANGELOG */ [];
      let cachedChangelogItems = EMBEDDED_CHANGELOG.slice();

      function formatChangelogTimestamp(releasedAt, timezone) {
        if (!releasedAt) return '';
        const tz = (typeof timezone === 'string' && timezone.trim()) ? timezone.trim() : 'Europe/Budapest';
        const d = new Date(releasedAt);
        if (Number.isNaN(d.getTime())) {
          return `${String(releasedAt)} (${tz})`;
        }
        try {
          const parts = new Intl.DateTimeFormat('hu-HU', {
            timeZone: tz,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
            timeZoneName: 'shortOffset'
          }).formatToParts(d);
          const getPart = (type) => (parts.find(p => p.type === type) || {}).value || '';
          const y = getPart('year');
          const mo = getPart('month');
          const da = getPart('day');
          const h = getPart('hour');
          const mi = getPart('minute');
          const s = getPart('second');
          const tzName = getPart('timeZoneName').replace('GMT', 'UTC');
          const offsetLabel = tzName ? `${tzName} · ${tz}` : tz;
          return `${y}.${mo}.${da}. ${h}:${mi}:${s} (${offsetLabel})`;
        } catch (_) {
          return `${String(releasedAt)} (${tz})`;
        }
      }

      function renderChangelogModalList(items) {
        const listEl = document.getElementById('changelogList');
        if (!listEl) return;
        const rows = Array.isArray(items) && items.length > 0 ? items : EMBEDDED_CHANGELOG;
        listEl.innerHTML = rows.map(item => {
          const ver = String(item && item.version || '').trim();
          const summary = String(item && item.summary || '').trim();
          const tsFormatted = formatChangelogTimestamp(item && item.releasedAt, item && item.timezone);
          const isCurrent = ver === APP_VERSION;
          return `
            <div class="py-3 first:pt-0 last:pb-0 space-y-1">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <span class="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold tabular-nums ${isCurrent ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-800'}">
                    ${escapeHtml(ver)}
                  </span>
                  ${isCurrent ? '<span class="text-[11px] font-semibold text-sky-700">Aktuális</span>' : ''}
                </div>
                ${tsFormatted ? `<span class="text-[11px] font-medium text-slate-500 tabular-nums">${escapeHtml(tsFormatted)}</span>` : ''}
              </div>
              <p class="text-xs sm:text-sm text-slate-700 leading-relaxed">${escapeHtml(summary)}</p>
            </div>
          `;
        }).join('');
      }

      async function openChangelogModal() {
        renderChangelogModalList(cachedChangelogItems);
        const changelogModalEl = document.getElementById('changelogModal');
        if (changelogModalEl) changelogModalEl.classList.remove('hidden');
        if (window.location.protocol !== 'file:') {
          try {
            const response = await fetch(`./version.json?_t=${Date.now()}`, { cache: 'no-store' });
            if (response.ok) {
              const payload = await response.json();
              if (payload && Array.isArray(payload.changelog) && payload.changelog.length > 0) {
                cachedChangelogItems = payload.changelog;
                renderChangelogModalList(cachedChangelogItems);
              }
            }
          } catch (_) {}
        }
      }

      function closeChangelogModal() {
        const changelogModalEl = document.getElementById('changelogModal');
        if (changelogModalEl) changelogModalEl.classList.add('hidden');
      }

      async function checkForAppUpdate() {
        if (window.location.protocol === 'file:' || isCheckingForUpdate) return;
        isCheckingForUpdate = true;
        try {
          const response = await fetch(`./version.json?_t=${Date.now()}`, { cache: 'no-store' });
          if (!response.ok) return;
          const payload = await response.json();
          if (payload && Array.isArray(payload.changelog) && payload.changelog.length > 0) {
            cachedChangelogItems = payload.changelog;
          }
          const remoteVersion = Number(payload && payload.version);
          if (Number.isFinite(remoteVersion) && remoteVersion > APP_VERSION_NUM) {
            detectedRemoteVersion = remoteVersion;
            if (dismissedRemoteVersion !== remoteVersion) {
              showUpdateAvailableBanner(remoteVersion, payload.label);
            }
          }
        } catch (_) {
          // Offline vagy hálózati hiba esetén csendben újrapróbálja a következő ciklusban
        } finally {
          isCheckingForUpdate = false;
        }
      }

      function syncUpdatePollingSchedule(runImmediateOnChange = false) {
        if (window.location.protocol === 'file:') return;
        const desiredMs = isFeatureEnabled('fastUpdateCheck') ? UPDATE_POLL_FAST_MS : UPDATE_POLL_NORMAL_MS;
        const intervalChanged = currentUpdatePollMs !== desiredMs;
        if (intervalChanged || !updatePollTimer) {
          if (updatePollTimer) clearInterval(updatePollTimer);
          currentUpdatePollMs = desiredMs;
          updatePollTimer = setInterval(checkForAppUpdate, desiredMs);
          if (runImmediateOnChange) {
            checkForAppUpdate();
          }
        }
      }

      async function applyPendingAppUpdate() {
        const btn = document.getElementById('btnApplyAppUpdate');
        if (btn) {
          btn.disabled = true;
          btn.textContent = 'Frissítés...';
        }
        try {
          saveClientData();
          saveState();
        } catch (_) {}
        try {
          await fetch(window.location.href, { cache: 'reload' });
        } catch (_) {}
        try {
          if (window.top && window.top !== window.self) {
            window.top.location.reload();
            return;
          }
        } catch (_) {}
        window.location.reload();
      }

      function applyFeatureFlags() {
        const carEnabled = isFeatureEnabled('gepjarmuPlanner');
        const placeholderEl = document.getElementById('gepjarmuPlaceholderWrap');
        const activeEl = document.getElementById('gepjarmuActiveWrap');
        if (placeholderEl) placeholderEl.classList.toggle('hidden', carEnabled);
        if (activeEl) activeEl.classList.toggle('hidden', !carEnabled);
        updateAppFooterVisibility();
        syncUpdatePollingSchedule(true);
      }

      function renderFeatureFlagsModalList() {
        const listEl = document.getElementById('featureFlagsList');
        if (!listEl) return;
        const changelogRowHtml = `
          <div class="pb-3">
            <button id="btnOpenChangelog" type="button" data-open-changelog="1"
              class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 hover:bg-sky-50 text-sm font-bold text-slate-900 hover:text-sky-900 border border-slate-200 hover:border-sky-300 transition cursor-pointer text-left">
              Változásjegyzék megtekintése
            </button>
          </div>
        `;
        const flagsHtml = FEATURE_FLAG_DEFINITIONS.map(def => {
          const checked = isFeatureEnabled(def.key);
          const descHtml = def.description
            ? `<p class="mt-0.5 text-xs text-slate-500 leading-relaxed">${escapeHtml(def.description)}</p>`
            : '';
          return `
            <div class="py-3 last:pb-0 flex ${def.description ? 'items-start' : 'items-center'} justify-between gap-4">
              <div class="min-w-0">
                <div class="text-sm font-bold text-slate-900">${escapeHtml(def.label)}</div>
                ${descHtml}
              </div>
              <button type="button" role="switch" aria-checked="${checked ? 'true' : 'false'}"
                data-feature-flag-toggle="${escapeHtml(def.key)}"
                aria-label="${escapeHtml(def.label)} kapcsolása"
                class="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-transparent transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-sky-500 focus:ring-offset-2 ${checked ? 'bg-sky-600' : 'bg-slate-300'}">
                <span class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition ${checked ? 'translate-x-5' : 'translate-x-0'}"></span>
              </button>
            </div>
          `;
        }).join('');
        listEl.innerHTML = changelogRowHtml + flagsHtml;
      }

      function openFeatureFlagsModal() {
        renderFeatureFlagsModalList();
        const modal = document.getElementById('featureFlagsModal');
        if (modal) modal.classList.remove('hidden');
      }

      function closeFeatureFlagsModal() {
        const modal = document.getElementById('featureFlagsModal');
        if (modal) modal.classList.add('hidden');
      }

      window.FeatureFlags = {
        isEnabled: isFeatureEnabled,
        setFlag: function (key, val) {
          if (Object.prototype.hasOwnProperty.call(featureFlagsState, key)) {
            featureFlagsState[key] = Boolean(val);
            saveFeatureFlags();
            applyFeatureFlags();
            renderFeatureFlagsModalList();
          }
        },
        getDefinitions: () => FEATURE_FLAG_DEFINITIONS.slice(),
        getAll: () => ({ ...featureFlagsState })
      };

      (function initFeatureFlagsUI() {
        const APP_PUBLIC_URL = 'https://szpeter80.github.io/penzugyi_tervezo/';
        const modal = document.getElementById('featureFlagsModal');
        const btnClose = document.getElementById('btnCloseFeatureFlagsModal');
        const listEl = document.getElementById('featureFlagsList');
        const btnApplyUpdate = document.getElementById('btnApplyAppUpdate');
        const btnDismissUpdate = document.getElementById('btnDismissAppUpdate');
        const btnShowAppQr = document.getElementById('btnShowServiceAppQr');
        const qrModal = document.getElementById('serviceAppQrModal');
        const btnCloseQrModal = document.getElementById('btnCloseServiceAppQrModal');
        const btnDoneQrModal = document.getElementById('btnDoneServiceAppQrModal');
        const qrContainer = document.getElementById('serviceAppQrContainer');
        const qrUrlTextEl = document.getElementById('serviceAppQrUrlText');

        // Offline ISO/IEC 18004 (Version 4-M, 33×33) vektoros QR-kód SVG generátor
        function buildQrSvgMarkup(text) {
          const GF_EXP = new Uint8Array(512);
          const GF_LOG = new Uint8Array(256);
          let gx = 1;
          for (let i = 0; i < 255; i++) {
            GF_EXP[i] = gx;
            GF_LOG[gx] = i;
            gx <<= 1;
            if (gx & 0x100) gx ^= 0x11d;
          }
          for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
          const gfMul = (a, b) => (a === 0 || b === 0) ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
          const rsRemainder = (data, ecCount) => {
            let gen = [1];
            for (let i = 0; i < ecCount; i++) {
              const next = new Array(gen.length + 1).fill(0);
              const f = GF_EXP[i];
              for (let j = 0; j < gen.length; j++) {
                next[j] ^= gen[j];
                next[j + 1] ^= gfMul(gen[j], f);
              }
              gen = next;
            }
            const rem = new Uint8Array(ecCount);
            for (let i = 0; i < data.length; i++) {
              const factor = data[i] ^ rem[0];
              for (let j = 0; j < ecCount - 1; j++) rem[j] = rem[j + 1] ^ gfMul(gen[j + 1], factor);
              rem[ecCount - 1] = gfMul(gen[ecCount], factor);
            }
            return rem;
          };
          const formatBitsM = (maskId) => {
            const data = maskId & 7;
            let rem = data << 10;
            for (let i = 14; i >= 10; i--) {
              if (rem & (1 << i)) rem ^= 0x537 << (i - 10);
            }
            return ((data << 10) | rem) ^ 0x5412;
          };

          const bytes = Array.from(new TextEncoder().encode(String(text || '')));
          const size = 33;
          const bits = [];
          const pushBits = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
          pushBits(0b0100, 4);
          pushBits(bytes.length, 8);
          for (const b of bytes) pushBits(b, 8);
          for (let i = 0; i < 4 && bits.length < 512; i++) bits.push(0);
          while (bits.length % 8 !== 0) bits.push(0);
          const dataBytes = [];
          for (let i = 0; i < bits.length; i += 8) {
            let v = 0;
            for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
            dataBytes.push(v);
          }
          let padToggle = 0;
          while (dataBytes.length < 64) dataBytes.push(padToggle++ % 2 === 0 ? 0xEC : 0x11);
          const b0 = dataBytes.slice(0, 32);
          const b1 = dataBytes.slice(32, 64);
          const ec0 = rsRemainder(b0, 18);
          const ec1 = rsRemainder(b1, 18);
          const codewords = [];
          for (let i = 0; i < 32; i++) codewords.push(b0[i], b1[i]);
          for (let i = 0; i < 18; i++) codewords.push(ec0[i], ec1[i]);

          const isFunc = Array.from({ length: size }, () => new Uint8Array(size));
          const base = Array.from({ length: size }, () => new Uint8Array(size));
          const setFunc = (r, c, v) => {
            if (r >= 0 && r < size && c >= 0 && c < size) {
              isFunc[r][c] = 1;
              base[r][c] = v ? 1 : 0;
            }
          };
          const drawFinder = (cr, cc) => {
            for (let dr = -4; dr <= 4; dr++) {
              for (let dc = -4; dc <= 4; dc++) {
                const d = Math.max(Math.abs(dr), Math.abs(dc));
                setFunc(cr + dr, cc + dc, d !== 2 && d !== 4);
              }
            }
          };
          drawFinder(3, 3);
          drawFinder(3, size - 4);
          drawFinder(size - 4, 3);
          for (let dr = -2; dr <= 2; dr++) {
            for (let dc = -2; dc <= 2; dc++) {
              const d = Math.max(Math.abs(dr), Math.abs(dc));
              setFunc(26 + dr, 26 + dc, d !== 1);
            }
          }
          for (let i = 8; i < size - 8; i++) {
            setFunc(6, i, i % 2 === 0);
            setFunc(i, 6, i % 2 === 0);
          }
          setFunc(size - 8, 8, 1);
          for (let i = 0; i <= 8; i++) {
            if (i !== 6) { setFunc(8, i, 0); setFunc(i, 8, 0); }
          }
          for (let i = 0; i < 8; i++) setFunc(8, size - 1 - i, 0);
          for (let i = 0; i < 7; i++) setFunc(size - 1 - i, 8, 0);

          const allBits = [];
          for (const cw of codewords) for (let i = 7; i >= 0; i--) allBits.push((cw >> i) & 1);
          while (allBits.length < 807) allBits.push(0);

          let bitIdx = 0;
          let upward = true;
          for (let col = size - 1; col >= 1; col -= 2) {
            if (col === 6) col--;
            for (let i = 0; i < size; i++) {
              const r = upward ? (size - 1 - i) : i;
              for (let dc = 0; dc < 2; dc++) {
                const c = col - dc;
                if (!isFunc[r][c]) base[r][c] = allBits[bitIdx++];
              }
            }
            upward = !upward;
          }

          const maskFns = [
            (r, c) => (r + c) % 2 === 0,
            (r, c) => r % 2 === 0,
            (r, c) => c % 3 === 0,
            (r, c) => (r + c) % 3 === 0,
            (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
            (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
            (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
            (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
          ];
          const tlCoords = [
            [8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],
            [7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]
          ];
          const applyMask = (maskId) => {
            const m = base.map(row => Uint8Array.from(row));
            const fn = maskFns[maskId];
            for (let r = 0; r < size; r++) {
              for (let c = 0; c < size; c++) {
                if (!isFunc[r][c] && fn(r, c)) m[r][c] ^= 1;
              }
            }
            const fmt = formatBitsM(maskId);
            const bit = (i) => (fmt >> i) & 1;
            for (let k = 0; k < 15; k++) m[tlCoords[k][0]][tlCoords[k][1]] = bit(14 - k);
            for (let k = 0; k < 7; k++) m[size - 1 - k][8] = bit(14 - k);
            for (let k = 0; k < 8; k++) m[8][size - 8 + k] = bit(7 - k);
            return m;
          };
          const scoreMatrix = (m) => {
            let sc = 0;
            for (let r = 0; r < size; r++) {
              let run = 1;
              for (let c = 1; c < size; c++) {
                if (m[r][c] === m[r][c - 1]) { run++; if (run === 5) sc += 3; else if (run > 5) sc += 1; }
                else run = 1;
              }
            }
            for (let c = 0; c < size; c++) {
              let run = 1;
              for (let r = 1; r < size; r++) {
                if (m[r][c] === m[r - 1][c]) { run++; if (run === 5) sc += 3; else if (run > 5) sc += 1; }
                else run = 1;
              }
            }
            for (let r = 0; r < size - 1; r++) {
              for (let c = 0; c < size - 1; c++) {
                const v = m[r][c];
                if (v === m[r][c + 1] && v === m[r + 1][c] && v === m[r + 1][c + 1]) sc += 3;
              }
            }
            const p1 = '10111010000', p2 = '00001011101';
            for (let r = 0; r < size; r++) {
              const s = Array.from(m[r]).join('');
              for (let i = 0; i <= size - 11; i++) {
                const sub = s.slice(i, i + 11);
                if (sub === p1 || sub === p2) sc += 40;
              }
            }
            for (let c = 0; c < size; c++) {
              let s = '';
              for (let r = 0; r < size; r++) s += m[r][c];
              for (let i = 0; i <= size - 11; i++) {
                const sub = s.slice(i, i + 11);
                if (sub === p1 || sub === p2) sc += 40;
              }
            }
            let dark = 0;
            for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) dark += m[r][c];
            sc += Math.floor(Math.abs(((dark * 100) / (size * size)) - 50) / 5) * 10;
            return sc;
          };

          let bestMat = null, bestSc = Infinity;
          for (let mask = 0; mask < 8; mask++) {
            const mat = applyMask(mask);
            const sc = scoreMatrix(mat);
            if (sc < bestSc) { bestSc = sc; bestMat = mat; }
          }

          const quiet = 4;
          const total = size + quiet * 2;
          const pathParts = [];
          for (let r = 0; r < size; r++) {
            for (let c = 0; c < size; c++) {
              if (bestMat[r][c]) {
                pathParts.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
              }
            }
          }
          return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" class="w-full h-full block" role="img" aria-label="QR-kód az alkalmazás webcíméhez" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${pathParts.join('')}" fill="#000000"/></svg>`;
        }

        function openServiceAppQrModal() {
          const url = APP_PUBLIC_URL;
          if (qrContainer) qrContainer.innerHTML = buildQrSvgMarkup(url);
          if (qrUrlTextEl) {
            qrUrlTextEl.href = url;
            qrUrlTextEl.textContent = url;
          }
          if (qrModal) qrModal.classList.remove('hidden');
        }

        function closeServiceAppQrModal() {
          if (qrModal) qrModal.classList.add('hidden');
        }

        const mainMenuWrap = document.getElementById('mainMenuWrap');
        const btnMainMenu = document.getElementById('btnMainMenu');
        const mainMenuDropdown = document.getElementById('mainMenuDropdown');
        const menuActionPrintPdf = document.getElementById('menuActionPrintPdf');
        const menuActionImportJson = document.getElementById('menuActionImportJson');
        const menuActionService = document.getElementById('menuActionService');

        function setMainMenuOpen(open) {
          if (!mainMenuDropdown || !btnMainMenu) return;
          mainMenuDropdown.classList.toggle('hidden', !open);
          btnMainMenu.setAttribute('aria-expanded', open ? 'true' : 'false');
          btnMainMenu.classList.toggle('bg-slate-700', open);
          btnMainMenu.classList.toggle('text-white', open);
        }

        function closeMainMenu() {
          setMainMenuOpen(false);
        }

        if (btnMainMenu && mainMenuDropdown) {
          btnMainMenu.addEventListener('click', (e) => {
            e.stopPropagation();
            const isCurrentlyOpen = !mainMenuDropdown.classList.contains('hidden');
            setMainMenuOpen(!isCurrentlyOpen);
          });
          document.addEventListener('click', (e) => {
            if (mainMenuWrap && !mainMenuWrap.contains(e.target)) {
              closeMainMenu();
            }
          });
        }
        if (menuActionPrintPdf) {
          menuActionPrintPdf.addEventListener('click', () => {
            closeMainMenu();
            exportToPdf();
          });
        }
        if (menuActionImportJson) {
          menuActionImportJson.addEventListener('click', () => {
            closeMainMenu();
            triggerImportJsonFilePicker();
          });
        }
        if (menuActionService) {
          menuActionService.addEventListener('click', () => {
            closeMainMenu();
            openFeatureFlagsModal();
          });
        }
        if (btnClose) btnClose.addEventListener('click', closeFeatureFlagsModal);
        if (modal) {
          modal.addEventListener('click', (e) => {
            if (e.target === modal) closeFeatureFlagsModal();
          });
        }
        if (btnShowAppQr) {
          btnShowAppQr.addEventListener('click', () => {
            closeMainMenu();
            openServiceAppQrModal();
          });
        }
        if (btnCloseQrModal) btnCloseQrModal.addEventListener('click', closeServiceAppQrModal);
        if (btnDoneQrModal) btnDoneQrModal.addEventListener('click', closeServiceAppQrModal);
        if (qrModal) {
          qrModal.addEventListener('click', (e) => {
            if (e.target === qrModal) closeServiceAppQrModal();
          });
        }
        const changelogModal = document.getElementById('changelogModal');
        const btnCloseChangelogModal = document.getElementById('btnCloseChangelogModal');
        if (btnCloseChangelogModal) btnCloseChangelogModal.addEventListener('click', closeChangelogModal);
        if (changelogModal) {
          changelogModal.addEventListener('click', (e) => {
            if (e.target === changelogModal) closeChangelogModal();
          });
        }
        document.addEventListener('keydown', (e) => {
          if (e.key === 'Escape') {
            if (mainMenuDropdown && !mainMenuDropdown.classList.contains('hidden')) {
              closeMainMenu();
              return;
            }
            if (changelogModal && !changelogModal.classList.contains('hidden')) {
              closeChangelogModal();
              return;
            }
            if (qrModal && !qrModal.classList.contains('hidden')) {
              closeServiceAppQrModal();
              return;
            }
            if (modal && !modal.classList.contains('hidden')) {
              closeFeatureFlagsModal();
            }
          }
        });
        if (listEl) {
          listEl.addEventListener('click', (e) => {
            const changelogBtn = e.target.closest('[data-open-changelog]');
            if (changelogBtn) {
              openChangelogModal();
              return;
            }
            const btn = e.target.closest('[data-feature-flag-toggle]');
            if (!btn) return;
            const key = btn.dataset.featureFlagToggle;
            if (!key) return;
            window.FeatureFlags.setFlag(key, !isFeatureEnabled(key));
          });
        }
        if (btnApplyUpdate) {
          btnApplyUpdate.addEventListener('click', applyPendingAppUpdate);
        }
        if (btnDismissUpdate) {
          btnDismissUpdate.addEventListener('click', () => {
            dismissedRemoteVersion = detectedRemoteVersion;
            hideUpdateAvailableBanner();
          });
        }
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            checkForAppUpdate();
          }
        });
      })();

      // Alkalmazás indítása
      window.addEventListener('DOMContentLoaded', () => {
        updateStickyOffsets();
        applyFeatureFlags();
        renderAll();
        renderClientDataForm();
        syncClientNameUI();
        if (window.MegtakaritasModule) {
          window.MegtakaritasModule.init();
          if (appState.megtakaritasData) window.MegtakaritasModule.loadState(appState.megtakaritasData);
        }
        if (window.HitelModule) {
          window.HitelModule.init();
          if (appState.hitelData) window.HitelModule.loadState(appState.hitelData);
        }
        if (window.GepjarmuModule) {
          window.GepjarmuModule.init();
          if (appState.gepjarmuData) window.GepjarmuModule.loadState(appState.gepjarmuData);
        }
        switchTab(activeTabId);
      });