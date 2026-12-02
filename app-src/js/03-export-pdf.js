      // --- JSON ÉS PDF EXPORT / IMPORT ---
      const EMBEDDED_JSON_FILENAME = 'penzugyi_terv_adat.json';

      function triggerFileDownload(content, filename, mimeType) {
        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }

      function buildFullExportPayload() {
        const trimmedName = getEffectiveClientName();
        return {
          appVersion: APP_VERSION,
          appVersionNumber: APP_VERSION_NUM,
          dataVersion: DATA_VERSION,
          dataVersionNumber: DATA_VERSION_NUM,
          exportedAt: new Date().toISOString(),
          activeTabId,
          data: {
            ...cloneData(appState),
            appVersion: APP_VERSION,
            appVersionNumber: APP_VERSION_NUM,
            dataVersion: DATA_VERSION,
            dataVersionNumber: DATA_VERSION_NUM,
            clientName: trimmedName,
            clientDetails: cloneData(clientData)
          },
          clientDetails: cloneData(clientData),
          megtakaritasData: window.MegtakaritasModule ? window.MegtakaritasModule.getState() : null,
          hitelData: window.HitelModule ? window.HitelModule.getState() : null,
          gepjarmuData: window.GepjarmuModule ? window.GepjarmuModule.getState() : null
        };
      }

      const importErrorModal = document.getElementById('importErrorModal');
      const importErrorTitleEl = document.getElementById('importErrorTitle');
      const importErrorFileLineEl = document.getElementById('importErrorFileLine');
      const importErrorDescEl = document.getElementById('importErrorDesc');
      const btnCloseImportErrorModal = document.getElementById('btnCloseImportErrorModal');

      function showImportErrorModal(title, message, fileName = '') {
        if (!importErrorModal) {
          showInfoToast(message, 'top-center');
          return;
        }
        if (importErrorTitleEl) importErrorTitleEl.textContent = title || 'A fájl nem tölthető be';
        if (importErrorDescEl) importErrorDescEl.textContent = message || '';
        if (importErrorFileLineEl) {
          const cleanName = String(fileName || '').trim();
          if (cleanName) {
            importErrorFileLineEl.textContent = cleanName;
            importErrorFileLineEl.classList.remove('hidden');
          } else {
            importErrorFileLineEl.textContent = '';
            importErrorFileLineEl.classList.add('hidden');
          }
        }
        importErrorModal.classList.remove('hidden');
        if (document.activeElement && typeof document.activeElement.blur === 'function') {
          document.activeElement.blur();
        }
      }

      function closeImportErrorModal() {
        if (importErrorModal) importErrorModal.classList.add('hidden');
      }

      // Kizárólag a „Rendben” gombra kattintva zárható be (sem háttérkattintás, sem Esc nem zárja)
      if (btnCloseImportErrorModal) {
        btnCloseImportErrorModal.addEventListener('click', closeImportErrorModal);
      }

      function applyImportedPayload(parsed, sourceLabel = 'JSON', fileName = '') {
        const candidate = (parsed && parsed.data && Array.isArray(parsed.data.incomes))
          ? parsed.data
          : parsed;

        if (!candidate || !Array.isArray(candidate.incomes) || !Array.isArray(candidate.expenseGroups)) {
          showImportErrorModal(
            `Érvénytelen ${sourceLabel} adatstruktúra`,
            `A kiválasztott ${sourceLabel} fájl nem tartalmaz érvényes Pénzügyi Tervező adatokat.`,
            fileName
          );
          return false;
        }

        const importedDataVersionNum = Math.max(
          extractDataVersionNum(parsed),
          extractDataVersionNum(candidate)
        );
        const importedAppVersionRaw = candidate.appVersionNumber || (parsed && parsed.appVersionNumber)
          || candidate.appVersion || (parsed && parsed.appVersion) || '';
        const importedAppVersionMatch = String(importedAppVersionRaw).match(/(\d+)/);
        const importedAppVersionNum = importedAppVersionMatch ? parseInt(importedAppVersionMatch[1], 10) : 0;
        appState = {
          appVersion: APP_VERSION,
          dataVersion: DATA_VERSION,
          clientName: typeof candidate.clientName === 'string' ? candidate.clientName : '',
          monthlySavingsGoalEft: Number.isFinite(Number(candidate.monthlySavingsGoalEft))
            ? Math.max(0, Number(candidate.monthlySavingsGoalEft))
            : TARGET_SAVINGS_EFT,
          monthlySavingsGoalActual: (candidate.monthlySavingsGoalActual !== null && candidate.monthlySavingsGoalActual !== undefined && String(candidate.monthlySavingsGoalActual).trim() !== '')
            ? sanitizeOptionalCashflowAmount(candidate.monthlySavingsGoalActual, MAX_ACTUAL_DIGITS, MAX_ACTUAL_AMOUNT).numeric
            : null,
          monthlySavingsGoalNote: typeof candidate.monthlySavingsGoalNote === 'string'
            ? (candidate.monthlySavingsGoalNote === '' && importedAppVersionNum > 0 && importedAppVersionNum < 103
                ? DEFAULT_SAVINGS_GOAL_NOTE
                : candidate.monthlySavingsGoalNote)
            : DEFAULT_SAVINGS_GOAL_NOTE,
          activeTabId: VALID_TAB_IDS.has(parsed.activeTabId) ? parsed.activeTabId : activeTabId,
          incomes: candidate.incomes.map(inc => normalizeCashflowItem(inc, 'inc', importedDataVersionNum)),
          expenseGroups: candidate.expenseGroups.map(grp => ({
            id: grp.id || generateId('grp'),
            name: String(grp.name || 'Kiadási csoport'),
            enabled: grp.enabled !== false,
            collapsed: Boolean(grp.collapsed),
            items: Array.isArray(grp.items) ? grp.items.map(item => normalizeCashflowItem(item, 'exp', importedDataVersionNum)) : []
          }))
        };
        activeTabId = appState.activeTabId;

        const savedClientDetails = {
          ...(candidate.clientDetails || {}),
          ...((parsed && parsed.clientDetails) || {})
        };
        const importedFullName = String(savedClientDetails.fullName || '').trim()
          || String(candidate.clientName || (parsed && parsed.clientName) || '').trim();
        clientData = {
          ...getDefaultClientData(),
          ...savedClientDetails,
          fullName: importedFullName
        };
        saveClientData();
        renderClientDataForm();

        if (window.MegtakaritasModule) {
          if (parsed && parsed.megtakaritasData) {
            window.MegtakaritasModule.loadState(parsed.megtakaritasData);
          } else if (typeof window.MegtakaritasModule.syncPeriodBoundsFromClient === 'function') {
            window.MegtakaritasModule.syncPeriodBoundsFromClient();
          }
        }

        if (window.HitelModule) {
          if (parsed && parsed.hitelData) {
            window.HitelModule.loadState(parsed.hitelData);
          } else {
            window.HitelModule.resetState();
          }
        }
        if (window.GepjarmuModule) {
          if (parsed && parsed.gepjarmuData) {
            window.GepjarmuModule.loadState(parsed.gepjarmuData);
          } else {
            window.GepjarmuModule.resetState();
          }
        }

        saveState();
        renderAll();
        switchTab(activeTabId);
        const savedClientName = String(
          (parsed.clientDetails && parsed.clientDetails.fullName) ||
          candidate.clientName ||
          parsed.clientName ||
          ''
        ).trim() || 'Ismeretlen ügyfél';
        const importedAppVer = parsed.appVersion || candidate.appVersion || '';
        const importedDataVer = parsed.dataVersion || candidate.dataVersion || (parsed.version ? `v${parsed.version}` : '');
        const verParts = [];
        if (importedAppVer) verParts.push(`Program: ${importedAppVer}`);
        if (importedDataVer) verParts.push(`Adat: ${importedDataVer}`);
        const verTag = verParts.length > 0 ? `, ${verParts.join(', ')}` : '';
        const savedAtDate = parsed.exportedAt ? new Date(parsed.exportedAt) : null;
        const savedAtText = savedAtDate && !Number.isNaN(savedAtDate.getTime())
          ? `${savedAtDate.getFullYear()}-${String(savedAtDate.getMonth() + 1).padStart(2, '0')}-${String(savedAtDate.getDate()).padStart(2, '0')} ${String(savedAtDate.getHours()).padStart(2, '0')}:${String(savedAtDate.getMinutes()).padStart(2, '0')}:${String(savedAtDate.getSeconds()).padStart(2, '0')}`
          : 'mentési időpont nem szerepel a fájlban';
        const sourcePrefix = sourceLabel === 'PDF' ? 'PDF mellékletből ' : '';
        showInfoToast(`Adatok sikeresen betöltve ${sourcePrefix}(${savedClientName}${verTag}, ${savedAtText})`, 'top-center');
        return true;
      }

      async function extractEmbeddedJsonFromPdfBuffer(arrayBuffer) {
        if (!window.PDFLib || !window.PDFLib.PDFDocument) {
          throw new Error('A PDF-olvasó könyvtár (pdf-lib) nem érhető el.');
        }
        const {
          PDFDocument,
          PDFName,
          PDFDict,
          PDFArray,
          PDFRawStream,
          PDFString,
          PDFHexString,
          decodePDFRawStream
        } = window.PDFLib;

        const pdfDoc = await PDFDocument.load(arrayBuffer, { ignoreEncryption: true });
        const namesDict = pdfDoc.catalog.lookupMaybe(PDFName.of('Names'), PDFDict);
        const efTree = namesDict && namesDict.lookupMaybe(PDFName.of('EmbeddedFiles'), PDFDict);
        if (!efTree) return null;

        const entries = [];
        function collectNameEntries(node) {
          if (!node) return;
          const namesArr = node.lookupMaybe(PDFName.of('Names'), PDFArray);
          if (namesArr) {
            for (let i = 0; i < namesArr.size(); i += 2) {
              const keyObj = namesArr.lookup(i);
              const valObj = namesArr.lookup(i + 1);
              let keyName = '';
              if (keyObj instanceof PDFString || keyObj instanceof PDFHexString) {
                keyName = keyObj.decodeText();
              } else if (keyObj && typeof keyObj.asString === 'function') {
                keyName = keyObj.asString();
              }
              entries.push({ keyName, valObj });
            }
          }
          const kidsArr = node.lookupMaybe(PDFName.of('Kids'), PDFArray);
          if (kidsArr) {
            for (let i = 0; i < kidsArr.size(); i++) {
              collectNameEntries(kidsArr.lookupMaybe(i, PDFDict));
            }
          }
        }
        collectNameEntries(efTree);

        // Előnyben részesítjük a saját csatolmányt, majd bármely .json mellékletet
        const ordered = [
          ...entries.filter(e => e.keyName === EMBEDDED_JSON_FILENAME),
          ...entries.filter(e => e.keyName !== EMBEDDED_JSON_FILENAME && e.keyName.toLowerCase().endsWith('.json')),
          ...entries.filter(e => e.keyName !== EMBEDDED_JSON_FILENAME && !e.keyName.toLowerCase().endsWith('.json'))
        ];

        for (const { valObj } of ordered) {
          if (!(valObj instanceof PDFDict)) continue;
          const efDict = valObj.lookupMaybe(PDFName.of('EF'), PDFDict);
          if (!efDict) continue;
          const stream = efDict.lookup(PDFName.of('UF')) || efDict.lookup(PDFName.of('F'));
          if (!stream) continue;

          let bytes = null;
          if (stream instanceof PDFRawStream) {
            bytes = decodePDFRawStream(stream).decode();
          } else if (typeof stream.getContents === 'function') {
            bytes = stream.getContents();
          }
          if (!bytes) continue;

          try {
            const text = new TextDecoder('utf-8').decode(bytes);
            const parsed = JSON.parse(text);
            if (parsed && typeof parsed === 'object') {
              return parsed;
            }
          } catch (_) {
            // Nem érvényes JSON melléklet, tovább próbáljuk a következő csatolmányt
          }
        }
        return null;
      }

      // Beágyazott adatot tartalmazó PDF (vagy korábbi JSON) betöltése
      const inputImportJson = document.getElementById('inputImportJson');
      function triggerImportJsonFilePicker() {
        if (!inputImportJson) return;
        inputImportJson.value = '';
        inputImportJson.click();
      }

      inputImportJson.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;

        const isPdf = file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
        if (isPdf) {
          try {
            const buffer = await file.arrayBuffer();
            const parsed = await extractEmbeddedJsonFromPdfBuffer(buffer);
            if (!parsed) {
              showImportErrorModal(
                'A PDF nem tartalmaz adatmentést',
                'Ez a PDF fájl nem tartalmaz beágyazott Pénzügyi Tervező adatmentést. Csak az alkalmazásból a „PDF mentés” gombbal letöltött (v47+ verziójú) PDF tölthető vissza.',
                file.name
              );
              return;
            }
            applyImportedPayload(parsed, 'PDF', file.name);
          } catch (err) {
            showImportErrorModal(
              'Hiba a PDF beolvasásakor',
              'Nem sikerült kiolvasni a PDF fájlból a beágyazott adatmentést. Ellenőrizd, hogy sérülésmentes, innen mentett PDF fájlt választottál-e.',
              file.name
            );
          }
          return;
        }

        const reader = new FileReader();
        reader.onload = (evt) => {
          try {
            const parsed = JSON.parse(String(evt.target.result || ''));
            applyImportedPayload(parsed, 'JSON', file.name);
          } catch (err) {
            showImportErrorModal(
              'Hiba a JSON fájl beolvasásakor',
              'A kiválasztott fájl nem érvényes JSON formátumú, ezért nem tölthető be.',
              file.name
            );
          }
        };
        reader.readAsText(file, 'utf-8');
      });

      // Segédfüggvény: 5-tel osztható kerek születésnapok (pl. 20, 25, 30 éves) a megtakarítási időszakon belül
      function getSavingsAgeMilestones(sim, birthDateStr) {
        if (!sim || !Array.isArray(sim.metaPoints) || sim.metaPoints.length === 0) return [];
        if (!birthDateStr || typeof birthDateStr !== 'string') return [];
        const parts = birthDateStr.trim().split('-');
        if (parts.length < 2) return [];
        const birthYear = parseInt(parts[0], 10);
        const birthMonth = parseInt(parts[1], 10);
        if (!Number.isFinite(birthYear) || !Number.isFinite(birthMonth) || birthMonth < 1 || birthMonth > 12) {
          return [];
        }
        const milestones = [];
        sim.metaPoints.forEach((pt, index) => {
          if (!pt || pt.month !== birthMonth) return;
          const age = pt.year - birthYear;
          if (age > 0 && age % 5 === 0) {
            milestones.push({
              index,
              age,
              year: pt.year,
              month: pt.month,
              label: `${age} éves`
            });
          }
        });
        return milestones;
      }

      // --- VALÓDI KLIENSOLDALI A4 VEKTOROS PDF GENERÁLÁS (pdfmake + SVG + pdf-lib JSON csatolmány) ---
      function buildSavingsChartSvgForPdf(sim, fontFamily = 'IBM Plex Sans, sans-serif', birthDateStr = '') {
        if (!sim || !Array.isArray(sim.labels) || sim.labels.length === 0) return '';
        const milestones = getSavingsAgeMilestones(sim, birthDateStr);
        const hasMilestones = milestones.length > 0;
        const W = 776;
        const H = hasMilestones ? 215 : 205;
        const padL = 56;
        const padR = 14;
        const padT = hasMilestones ? 24 : 14;
        const padB = 28;
        const plotW = W - padL - padR;
        const plotH = H - padT - padB;
        const count = sim.labels.length;

        const allVals = [
          ...(sim.balanceSeries || []),
          ...(sim.principalSeries || []),
          ...(sim.optimisticTargetSeries || []),
          ...(sim.realisticTargetSeries || []),
          ...(sim.pessimisticTargetSeries || [])
        ].filter(v => Number.isFinite(v));
        const rawMax = Math.max(1000000, ...allVals);
        const stepCandidates = [1000000, 2000000, 5000000, 10000000, 15000000, 20000000, 25000000, 50000000];
        let yStep = stepCandidates.find(s => Math.ceil(rawMax / s) <= 5) || Math.ceil(rawMax / 5 / 1000000) * 1000000;
        const yMax = Math.ceil(rawMax / yStep) * yStep;
        const tickCount = Math.max(1, Math.round(yMax / yStep));

        const xOf = (i) => count <= 1 ? padL : padL + (i / (count - 1)) * plotW;
        const yOf = (v) => padT + plotH - (Math.max(0, Number(v) || 0) / yMax) * plotH;

        const toPoints = (arr) => arr.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');

        let gridSvg = '';
        for (let t = 0; t <= tickCount; t++) {
          const val = t * yStep;
          const y = yOf(val);
          const mft = (val / 1000000).toLocaleString('hu-HU', { maximumFractionDigits: 1 });
          gridSvg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="${t === 0 ? '#111111' : '#d4d4d4'}" stroke-width="${t === 0 ? '1.1' : '0.8'}" />`;
          gridSvg += `<text x="${padL - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-family="${fontFamily}" font-size="9.5" fill="#333333">${mft} MFt</text>`;
        }

        let milestoneLinesSvg = '';
        let milestoneBadgesSvg = '';
        if (hasMilestones) {
          let lastBadgeRight = -Infinity;
          milestones.forEach(ms => {
            const x = xOf(ms.index);
            milestoneLinesSvg += `<line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${padT + plotH}" stroke="#666666" stroke-width="0.95" stroke-dasharray="3 3" />`;
            const boxW = Math.max(38, ms.label.length * 5.2 + 10);
            const boxH = 14;
            const boxY = 4;
            const clampedX = Math.max(padL, Math.min(W - padR - boxW, x - boxW / 2));
            if (clampedX >= lastBadgeRight + 3) {
              lastBadgeRight = clampedX + boxW;
              if (x >= clampedX + 3 && x <= clampedX + boxW - 3) {
                milestoneBadgesSvg += `<line x1="${x.toFixed(1)}" y1="${boxY + boxH}" x2="${x.toFixed(1)}" y2="${padT}" stroke="#555555" stroke-width="0.8" />`;
              }
              milestoneBadgesSvg += `<rect x="${clampedX.toFixed(1)}" y="${boxY}" width="${boxW.toFixed(1)}" height="${boxH}" rx="3" fill="#f3f4f6" stroke="#555555" stroke-width="0.8" />`;
              milestoneBadgesSvg += `<text x="${(clampedX + boxW / 2).toFixed(1)}" y="${(boxY + 10.2).toFixed(1)}" text-anchor="middle" font-family="${fontFamily}" font-size="8.2" font-weight="700" fill="#111111">${escapeHtml(ms.label)}</text>`;
            }
          });
        }

        const maxXLabels = Math.min(count, 8);
        const xIndices = new Set([0, count - 1]);
        if (maxXLabels > 2) {
          for (let k = 1; k < maxXLabels - 1; k++) {
            xIndices.add(Math.round((k * (count - 1)) / (maxXLabels - 1)));
          }
        }
        let xAxisSvg = '';
        Array.from(xIndices).sort((a, b) => a - b).forEach(i => {
          const x = xOf(i);
          xAxisSvg += `<line x1="${x.toFixed(1)}" y1="${padT + plotH}" x2="${x.toFixed(1)}" y2="${padT + plotH + 4}" stroke="#333333" stroke-width="0.9" />`;
          const anchor = i === 0 ? 'start' : (i === count - 1 ? 'end' : 'middle');
          xAxisSvg += `<text x="${x.toFixed(1)}" y="${H - 7}" text-anchor="${anchor}" font-family="${fontFamily}" font-size="9.5" fill="#222222">${escapeHtml(sim.labels[i])}</text>`;
        });

        // Különböző vonalminták f/f lézernyomtatóhoz
        const seriesSvg = `
          <polyline fill="none" stroke="#444444" stroke-width="1.35" stroke-dasharray="2 3" points="${toPoints(sim.optimisticTargetSeries || [])}" />
          <polyline fill="none" stroke="#222222" stroke-width="1.45" stroke-dasharray="8 3 2 3" points="${toPoints(sim.realisticTargetSeries || [])}" />
          <polyline fill="none" stroke="#000000" stroke-width="1.65" stroke-dasharray="10 4" points="${toPoints(sim.pessimisticTargetSeries || [])}" />
          <polyline fill="none" stroke="#4b5563" stroke-width="1.75" stroke-dasharray="5 3" points="${toPoints(sim.principalSeries || [])}" />
          <polyline fill="none" stroke="#000000" stroke-width="2.4" points="${toPoints(sim.balanceSeries || [])}" />
        `;

        let markersSvg = '';
        (sim.metaPoints || []).forEach((pt, i) => {
          if (!pt || !pt.oneTimeCount) return;
          const cx = xOf(i);
          const cy = yOf(sim.balanceSeries[i]);
          const r = 4.2;
          const pts = `${cx.toFixed(1)},${(cy - r).toFixed(1)} ${(cx + r).toFixed(1)},${cy.toFixed(1)} ${cx.toFixed(1)},${(cy + r).toFixed(1)} ${(cx - r).toFixed(1)},${cy.toFixed(1)}`;
          const isDeposit = pt.oneTimeNetFt >= 0;
          markersSvg += `<polygon points="${pts}" fill="${isDeposit ? '#000000' : '#ffffff'}" stroke="#000000" stroke-width="1.4" />`;
        });

        return `
          <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="display:block;width:100%;height:auto;background:#ffffff;">
            <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff" />
            ${gridSvg}
            ${milestoneLinesSvg}
            <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#111111" stroke-width="1" />
            ${seriesSvg}
            ${markersSvg}
            ${milestoneBadgesSvg}
            ${xAxisSvg}
          </svg>
        `;
      }

      function buildCoverPageWatermarkSvg() {
        return `
          <svg xmlns="http://www.w3.org/2000/svg" width="550" height="430" viewBox="0 0 550 430" style="display:block;width:100%;height:auto;">
            <!-- Halvány vízszintes segédvonalak -->
            <line x1="20" y1="125" x2="530" y2="125" stroke="#f2f4f7" stroke-width="0.7" stroke-dasharray="3 6" />
            <line x1="20" y1="190" x2="530" y2="190" stroke="#f0f2f5" stroke-width="0.7" stroke-dasharray="3 6" />
            <line x1="20" y1="255" x2="530" y2="255" stroke="#eef0f4" stroke-width="0.7" stroke-dasharray="3 6" />
            <line x1="20" y1="320" x2="530" y2="320" stroke="#eceff3" stroke-width="0.7" stroke-dasharray="3 6" />

            <!-- Koncentrikus horizont-ívek (hosszú távú tervezési távlat) -->
            <path d="M 130 385 A 335 335 0 0 1 511.6 53.2" fill="none" stroke="#eff1f4" stroke-width="0.85" />
            <path d="M 215 385 A 250 250 0 0 1 533.9 144.7" fill="none" stroke="#e9ecf0" stroke-width="0.85" stroke-dasharray="4 6" />
            <path d="M 295 385 A 170 170 0 0 1 536.8 230.9" fill="none" stroke="#e5e9ee" stroke-width="0.85" />
            <path d="M 370 385 A 95 95 0 0 1 536 322" fill="none" stroke="#e8ecf1" stroke-width="0.8" stroke-dasharray="3 5" />

            <!-- Minimalista lépcsőzetes egyensúlyi oszlopok -->
            <rect x="58" y="343" width="24" height="42" fill="#f7f8fa" stroke="#ebedf1" stroke-width="0.75" />
            <rect x="122" y="325" width="24" height="60" fill="#f7f8fa" stroke="#ebedf1" stroke-width="0.75" />
            <rect x="186" y="303" width="24" height="82" fill="#f7f8fa" stroke="#e9ecef" stroke-width="0.75" />
            <rect x="250" y="273" width="24" height="112" fill="#f6f7f9" stroke="#e8ebef" stroke-width="0.75" />
            <rect x="314" y="237" width="24" height="148" fill="#f6f7f9" stroke="#e6eaee" stroke-width="0.75" />
            <rect x="378" y="193" width="24" height="192" fill="#f5f6f8" stroke="#e5e8ed" stroke-width="0.75" />
            <rect x="442" y="141" width="24" height="244" fill="#f5f6f8" stroke="#e4e8ed" stroke-width="0.75" />

            <!-- Finom függőleges mérföldkő segédvonalak -->
            <line x1="134" y1="341" x2="134" y2="385" stroke="#e6eaee" stroke-width="0.7" stroke-dasharray="2 4" />
            <line x1="262" y1="282" x2="262" y2="385" stroke="#e3e7ec" stroke-width="0.7" stroke-dasharray="2 4" />
            <line x1="390" y1="180" x2="390" y2="385" stroke="#e0e4ea" stroke-width="0.7" stroke-dasharray="2 4" />
            <line x1="498" y1="102" x2="498" y2="385" stroke="#dde2e8" stroke-width="0.75" stroke-dasharray="2 4" />

            <!-- Növekedési és távlati görbék -->
            <path d="M 28 370 C 155 362, 268 318, 372 248 C 430 208, 478 176, 524 152" fill="none" stroke="#e2e6ec" stroke-width="1" stroke-dasharray="4 5" />
            <path d="M 28 358 C 145 348, 255 292, 355 210 C 415 160, 468 118, 524 88" fill="none" stroke="#d5dae2" stroke-width="1.35" />

            <!-- Halvány iránytű / fókusz jelzés a felső csomópontnál -->
            <line x1="482" y1="102" x2="514" y2="102" stroke="#dfe4ea" stroke-width="0.75" />
            <line x1="498" y1="86" x2="498" y2="118" stroke="#dfe4ea" stroke-width="0.75" />
            <circle cx="498" cy="102" r="11" fill="none" stroke="#e6eaef" stroke-width="0.75" />
            <circle cx="390" cy="180" r="7" fill="none" stroke="#e8ecf1" stroke-width="0.75" />

            <!-- Mérföldkő pontok a görbén -->
            <circle cx="134" cy="341" r="2.8" fill="#ffffff" stroke="#d3d8e0" stroke-width="1.1" />
            <circle cx="262" cy="282" r="2.8" fill="#ffffff" stroke="#cfd5de" stroke-width="1.1" />
            <circle cx="390" cy="180" r="3.1" fill="#ffffff" stroke="#cbd2dc" stroke-width="1.15" />
            <circle cx="498" cy="102" r="3.5" fill="#ffffff" stroke="#c6cdd8" stroke-width="1.25" />

            <!-- Alapvonal és apró osztásjelek -->
            <line x1="16" y1="385" x2="534" y2="385" stroke="#e3e7ec" stroke-width="0.9" />
            <line x1="70" y1="385" x2="70" y2="391" stroke="#e3e7ec" stroke-width="0.8" />
            <line x1="134" y1="385" x2="134" y2="391" stroke="#e3e7ec" stroke-width="0.8" />
            <line x1="198" y1="385" x2="198" y2="391" stroke="#e3e7ec" stroke-width="0.8" />
            <line x1="262" y1="385" x2="262" y2="391" stroke="#e3e7ec" stroke-width="0.8" />
            <line x1="326" y1="385" x2="326" y2="391" stroke="#e3e7ec" stroke-width="0.8" />
            <line x1="390" y1="385" x2="390" y2="391" stroke="#e3e7ec" stroke-width="0.8" />
            <line x1="454" y1="385" x2="454" y2="391" stroke="#e3e7ec" stroke-width="0.8" />
            <line x1="498" y1="385" x2="498" y2="392" stroke="#dce1e8" stroke-width="0.9" />
          </svg>
        `;
      }

      function buildPrintFooterBarHtml(clientDisplay, rightMetaHtml) {
        return `
          <div style="width:100%;box-sizing:border-box;border-top:1px solid #888888;padding-top:5px;display:flex;justify-content:space-between;align-items:center;font-family:'IBM Plex Sans',sans-serif;font-size:9px;color:#444444;line-height:1.3;">
            <span>Pénzügyi terv – <strong style="color:#000000;">${escapeHtml(clientDisplay)}</strong> részére</span>
            <span style="white-space:nowrap;">${rightMetaHtml}</span>
          </div>
        `;
      }

      function buildPrintableReportHtml() {
        const totals = calculateTotals();
        const clientDisplay = getDisplayClientName();
        const nowDate = new Date();
        const todayDatePart = nowDate.toLocaleDateString('hu-HU', {
          year: 'numeric',
          month: 'long',
          day: 'numeric'
        });
        const todayTimePart = nowDate.toLocaleTimeString('hu-HU', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false
        });
        const todayStr = `${todayDatePart} ${todayTimePart}`;

        const fmtNumSp = (n) => Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
        const fmtFt = (n, suffix = ' Ft') => {
          const r = Math.round(Number(n) || 0);
          const absStr = Math.abs(r).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
          return `${r < 0 ? '−' : ''}${absStr}${suffix}`;
        };
        const fmtSignedFt = (n, suffix = ' Ft') => {
          const r = Math.round(Number(n) || 0);
          const absStr = Math.abs(r).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
          const sign = r > 0 ? '+' : r < 0 ? '−' : '';
          return `${sign}${absStr}${suffix}`;
        };
        const fmtPct1 = (n) => `${(Number(n) || 0).toFixed(1).replace('.', ',')}%`;
        const fmtIsoDate = (iso) => iso ? String(iso).replace(/-/g, '.') : '—';

        const MARITAL_LABELS = {
          egyedulallo: 'Egyedülálló',
          parkapcsolat: 'Párkapcsolatban él',
          hazas: 'Házas',
          elvalt: 'Elvált',
          ozvegy: 'Özvegy'
        };
        const OCCUPATION_LABELS = {
          alkalmazott: 'Alkalmazott',
          egyeni_vallalkozo: 'Egyéni vállalkozó',
          tarsas_vallalkozo: 'Társas vállalkozás tulajdonosa / vezetője',
          nyugdijas: 'Nyugdíjas',
          ostermelo: 'Őstermelő',
          megbizasi: 'Megbízási jogviszony / szabadúszó',
          ellatas: 'Ellátásban részesülő (pl. GYES/GYED)',
          egyeb: 'Egyéb'
        };
        const EMPLOYMENT_TYPE_LABELS = {
          hatarozatlan: 'Határozatlan idejű',
          hatarozott: 'Határozott idejű',
          kozoszolgalati: 'Közszolgálati jogviszony',
          megbizasi: 'Megbízási jogviszony',
          egyeb: 'Egyéb'
        };
        const NOTICE_LABELS = { igen: 'Igen', nem: 'Nem' };
        const EDUCATION_LABELS = {
          altalanos: 'Általános iskola',
          szakmunkas: 'Szakmunkásképző / Szakiskola',
          erettsegi: 'Gimnázium / Szakközépiskola (Érettségi)',
          felso_szakkepzes: 'Felsőfokú szakképzés',
          foiskola_bsc: 'Főiskola / Alapképzés (BSc/BA)',
          egyetem_msc: 'Egyetem / Mesterképzés (MSc/MA)',
          doktori: 'Doktori fokozat (PhD/DLA)'
        };
        const RATE_PERIOD_LABELS = {
          fixed_all: 'Végig fix',
          fixed_10: '10 évig fix',
          fixed_5: '5 évig fix'
        };

        // Fekete-fehér lézernyomtató-barát stíluskonstansok
        const sectionHeadingHtml = (num, title, rightMeta = '') => `
          <table style="width:100%;border-collapse:collapse;border-bottom:2px solid #000000;margin-bottom:8px;">
            <tr>
              <td style="padding:0 0 4px 0;font-size:13px;font-weight:700;color:#000000;text-align:left;vertical-align:bottom;letter-spacing:-0.01em;">
                ${escapeHtml(num)}. ${escapeHtml(title)}
              </td>
              ${rightMeta ? `<td style="padding:0 0 4px 0;font-size:10.5px;font-weight:600;color:#333333;text-align:right;vertical-align:bottom;white-space:nowrap;">${rightMeta}</td>` : ''}
            </tr>
          </table>
        `;

        // ════════════════════════════════════════════════════════════════
        // 1. SZEKCIÓ: ADATOK (Ügyfél személyes adatai)
        // ════════════════════════════════════════════════════════════════
        const plannedCount = Math.max(0, parseInt(clientData.plannedChildrenCount, 10) || 0);
        const plannedList = Array.isArray(clientData.plannedChildren) ? clientData.plannedChildren.slice(0, plannedCount) : [];
        const plannedParts = plannedList
          .map((ch) => (ch && ch.plannedYear ? String(ch.plannedYear) : ''))
          .filter(Boolean);
        const plannedSummary = plannedCount === 0
          ? '0'
          : (plannedParts.length > 0 ? `${plannedCount} (${plannedParts.join(', ')})` : `${plannedCount}`);

        const existingCount = Math.max(0, parseInt(clientData.childrenCount, 10) || 0);
        const existingList = Array.isArray(clientData.children) ? clientData.children.slice(0, existingCount) : [];
        const existingParts = existingList
          .map((ch) => {
            if (!ch) return '';
            const yr = ch.birthYear ? String(ch.birthYear) : '';
            const nm = (ch.name || '').trim();
            return [yr, nm].filter(Boolean).join(' ');
          })
          .filter(Boolean);
        const existingSummary = existingCount === 0
          ? '0'
          : (existingParts.length > 0 ? `${existingCount} (${existingParts.join(', ')})` : `${existingCount}`);

        const notesTrimmed = (clientData.notes || '').trim();

        const adatokSectionHtml = `
          <div data-pdf-block="1" class="pdf-keep-together" style="margin-bottom:13px;break-inside:avoid;page-break-inside:avoid;">
            ${sectionHeadingHtml('1', 'Adatok – Ügyfél személyes adatai')}
            <table style="width:100%;border-collapse:collapse;font-size:10.5px;border:1px solid #999999;">
              <tr>
                <td style="width:32%;padding:5px 8px;background:#f3f4f6;border:1px solid #cccccc;color:#333333;font-weight:600;">Teljes név</td>
                <td style="width:68%;padding:5px 8px;background:#ffffff;border:1px solid #cccccc;color:#000000;font-weight:700;">${escapeHtml((clientData.fullName || '').trim() || '—')}</td>
              </tr>
              <tr>
                <td style="padding:5px 8px;background:#f3f4f6;border:1px solid #cccccc;color:#333333;font-weight:600;">Születési dátum</td>
                <td style="padding:5px 8px;background:#ffffff;border:1px solid #cccccc;color:#000000;font-weight:600;">${escapeHtml(fmtIsoDate(clientData.birthDate))}</td>
              </tr>
              <tr>
                <td style="padding:5px 8px;background:#f3f4f6;border:1px solid #cccccc;color:#333333;font-weight:600;">Családi állapot</td>
                <td style="padding:5px 8px;background:#ffffff;border:1px solid #cccccc;color:#000000;">${escapeHtml(MARITAL_LABELS[clientData.maritalStatus] || '—')}</td>
              </tr>
              <tr>
                <td style="padding:5px 8px;background:#f3f4f6;border:1px solid #cccccc;color:#333333;font-weight:600;">Foglalkozás</td>
                <td style="padding:5px 8px;background:#ffffff;border:1px solid #cccccc;color:#000000;">${escapeHtml(OCCUPATION_LABELS[clientData.occupation] || '—')}</td>
              </tr>
              <tr>
                <td style="padding:5px 8px;background:#f3f4f6;border:1px solid #cccccc;color:#333333;font-weight:600;">Munkaviszony kezdete</td>
                <td style="padding:5px 8px;background:#ffffff;border:1px solid #cccccc;color:#000000;">${escapeHtml(fmtIsoDate(clientData.employmentStartDate))}</td>
              </tr>
              <tr>
                <td style="padding:5px 8px;background:#f3f4f6;border:1px solid #cccccc;color:#333333;font-weight:600;">Munkaviszony típusa</td>
                <td style="padding:5px 8px;background:#ffffff;border:1px solid #cccccc;color:#000000;">${escapeHtml(EMPLOYMENT_TYPE_LABELS[clientData.employmentType] || '—')}</td>
              </tr>
              <tr>
                <td style="padding:5px 8px;background:#f3f4f6;border:1px solid #cccccc;color:#333333;font-weight:600;">Felmondás alatt áll?</td>
                <td style="padding:5px 8px;background:#ffffff;border:1px solid #cccccc;color:#000000;">${escapeHtml(NOTICE_LABELS[clientData.noticePeriod] || '—')}</td>
              </tr>
              <tr>
                <td style="padding:5px 8px;background:#f3f4f6;border:1px solid #cccccc;color:#333333;font-weight:600;">Iskolai végzettség</td>
                <td style="padding:5px 8px;background:#ffffff;border:1px solid #cccccc;color:#000000;">${escapeHtml(EDUCATION_LABELS[clientData.education] || '—')}</td>
              </tr>
              <tr>
                <td style="padding:5px 8px;background:#f3f4f6;border:1px solid #cccccc;color:#333333;font-weight:600;">Meglévő gyermekek</td>
                <td style="padding:5px 8px;background:#ffffff;border:1px solid #cccccc;color:#000000;">${escapeHtml(existingSummary)}</td>
              </tr>
              <tr>
                <td style="padding:5px 8px;background:#f3f4f6;border:1px solid #cccccc;color:#333333;font-weight:600;">Tervezett gyermekek</td>
                <td style="padding:5px 8px;background:#ffffff;border:1px solid #cccccc;color:#000000;">${escapeHtml(plannedSummary)}</td>
              </tr>
              ${notesTrimmed ? `
                <tr>
                  <td style="padding:5px 8px;background:#f3f4f6;border:1px solid #cccccc;color:#333333;font-weight:600;vertical-align:top;">Megjegyzések</td>
                  <td style="padding:5px 8px;background:#ffffff;border:1px solid #cccccc;color:#111111;white-space:pre-wrap;line-height:1.4;">${escapeHtml(notesTrimmed)}</td>
                </tr>
              ` : ''}
            </table>
          </div>
          <div data-pdf-block="1" style="margin:14px auto 4px auto;max-width:480px;text-align:center;">
            ${buildCoverPageWatermarkSvg()}
          </div>
        `;

        // ════════════════════════════════════════════════════════════════
        // 2. SZEKCIÓ: BEVÉTEL ÉS KIADÁS TERVEZŐ (eFt) – pontos felületi egyezés
        // ════════════════════════════════════════════════════════════════
        const incomeRowsHtml = appState.incomes.length === 0
          ? `<tr style="break-inside:avoid;page-break-inside:avoid;"><td colspan="7" style="padding:9px;text-align:center;color:#555555;font-style:italic;font-size:10.5px;">Nincs rögzített bevételi tétel.</td></tr>`
          : appState.incomes.map(inc => {
              const isAct = Boolean(inc.enabled);
              const textColor = isAct ? '#000000' : '#888888';
              const strikeCss = !isAct ? 'text-decoration:line-through;' : '';
              const periodAmt = inc.periodAmount !== undefined ? inc.periodAmount : inc.amount;
              const freqLabel = getFrequencyLabel(inc.frequency);
              const actualStr = (inc.actual !== null && inc.actual !== undefined) ? formatEft(inc.actual) : '—';
              const incVar = computeVarianceMeta(periodAmt, inc.actual, 'income', inc.frequency);
              const actualStyle = !isAct
                ? 'font-weight:400;color:#888888;text-decoration:line-through;'
                : (incVar.tone === 'empty' ? 'font-weight:400;color:#666666;' : 'font-weight:700;color:#000000;');
              const monthlyPlanStr = normalizeFrequency(inc.frequency) === 'monthly' ? '' : formatEft(inc.amount);
              const isBankAccepted = inc.bankAccepted !== false;
              const bankStatusText = isBankAccepted ? 'Banki elfogadott' : 'Bank nem fogadja el';
              return `
                <tr data-pdf-row="1" style="background:#ffffff;border-bottom:1px solid #d4d4d4;color:${textColor};${strikeCss}break-inside:avoid;page-break-inside:avoid;">
                  <td style="padding:5.5px 7px;vertical-align:top;font-weight:600;width:150px;line-height:1.35;${strikeCss}">${escapeHtml(inc.name || 'Névtelen bevétel')}</td>
                  <td style="padding:5.5px 6px;vertical-align:top;white-space:nowrap;width:66px;line-height:1.35;color:${isAct ? '#333333' : '#888888'};${strikeCss}">${escapeHtml(freqLabel)}</td>
                  <td style="padding:5.5px 6px;vertical-align:top;text-align:right;font-weight:600;white-space:nowrap;width:60px;line-height:1.35;${strikeCss}">${formatEft(periodAmt)}</td>
                  <td style="padding:5.5px 6px;vertical-align:top;text-align:right;white-space:nowrap;width:60px;line-height:1.35;${actualStyle}">${actualStr}</td>
                  <td style="padding:5.5px 6px;vertical-align:top;text-align:right;font-weight:700;white-space:nowrap;width:60px;line-height:1.35;${strikeCss}">${monthlyPlanStr}</td>
                  <td style="padding:5.5px 6px;vertical-align:top;white-space:nowrap;width:96px;font-size:9.5px;font-weight:${isBankAccepted ? '600' : '700'};line-height:1.35;color:${isAct ? '#111111' : '#888888'};${strikeCss}">${bankStatusText}</td>
                  <td style="padding:5.5px 7px;vertical-align:top;font-size:10px;line-height:1.4;color:${isAct ? '#333333' : '#888888'};${strikeCss}">${escapeHtml(inc.note || '—')}</td>
                </tr>
              `;
            }).join('');

        const expenseGroupsHtml = appState.expenseGroups.length === 0
          ? `<div data-pdf-block="1" style="padding:10px;border:1px solid #999999;border-radius:6px;text-align:center;color:#555555;font-size:10.5px;break-inside:avoid;page-break-inside:avoid;">Nincs rögzített kiadási csoport.</div>`
          : appState.expenseGroups.map((grp, idx) => {
              const gs = totals.groupSummaries[idx];
              const isGrpAct = Boolean(grp.enabled);
              const grpHeaderText = formatExpenseGroupHeaderText(gs || { name: grp.name || 'Névtelen csoport', sum: 0, actualSum: 0, actualFilledCount: 0 });

              const grpItemsHtml = grp.items.length === 0
                ? `<tr style="break-inside:avoid;page-break-inside:avoid;"><td colspan="6" style="padding:8px;text-align:center;color:#666666;font-style:italic;font-size:10px;">Nincs tétel ebben a csoportban.</td></tr>`
                : grp.items.map(exp => {
                    const effAct = isGrpAct && Boolean(exp.enabled);
                    const tCol = effAct ? '#000000' : '#888888';
                    const strikeCss = !effAct ? 'text-decoration:line-through;' : '';
                    const periodAmt = exp.periodAmount !== undefined ? exp.periodAmount : exp.amount;
                    const freqLabel = getFrequencyLabel(exp.frequency);
                    const actualStr = (exp.actual !== null && exp.actual !== undefined) ? formatEft(exp.actual) : '—';
                    const expVar = computeVarianceMeta(periodAmt, exp.actual, 'expense', exp.frequency);
                    const actualStyle = !effAct
                      ? 'font-weight:400;color:#888888;text-decoration:line-through;'
                      : (expVar.tone === 'empty' ? 'font-weight:400;color:#666666;' : 'font-weight:700;color:#000000;');
                    const monthlyPlanStr = normalizeFrequency(exp.frequency) === 'monthly' ? '' : formatEft(exp.amount);
                    return `
                      <tr data-pdf-row="1" style="background:#ffffff;border-bottom:1px solid #d4d4d4;color:${tCol};${strikeCss}break-inside:avoid;page-break-inside:avoid;">
                        <td style="padding:5.5px 7px;vertical-align:top;font-weight:600;width:165px;line-height:1.35;${strikeCss}">${escapeHtml(exp.name || 'Névtelen kiadás')}</td>
                        <td style="padding:5.5px 6px;vertical-align:top;white-space:nowrap;width:72px;line-height:1.35;color:${effAct ? '#333333' : '#888888'};${strikeCss}">${escapeHtml(freqLabel)}</td>
                        <td style="padding:5.5px 6px;vertical-align:top;text-align:right;font-weight:600;white-space:nowrap;width:66px;line-height:1.35;${strikeCss}">${formatEft(periodAmt)}</td>
                        <td style="padding:5.5px 6px;vertical-align:top;text-align:right;white-space:nowrap;width:66px;line-height:1.35;${actualStyle}">${actualStr}</td>
                        <td style="padding:5.5px 6px;vertical-align:top;text-align:right;font-weight:700;white-space:nowrap;width:66px;line-height:1.35;${strikeCss}">${monthlyPlanStr}</td>
                        <td style="padding:5.5px 7px;vertical-align:top;font-size:10px;line-height:1.4;color:${effAct ? '#333333' : '#888888'};${strikeCss}">${escapeHtml(exp.note || '—')}</td>
                      </tr>
                    `;
                  }).join('');

              return `
                <div data-pdf-block="1" data-pdf-splittable-table="1" class="pdf-keep-together" style="margin-bottom:9px;border:1px solid #999999;border-radius:6px;overflow:hidden;background:#ffffff;break-inside:avoid;page-break-inside:avoid;">
                  <table data-pdf-thead-block="1" style="width:100%;border-collapse:collapse;background:#f3f4f6;border-bottom:1px solid #999999;">
                    <tr>
                      <td style="padding:6px 9px;vertical-align:middle;text-align:left;line-height:1.3;">
                        <span style="font-weight:700;font-size:11.5px;color:#000000;">${escapeHtml(grpHeaderText)}</span>
                        ${!isGrpAct ? `<span style="display:inline-block;margin-left:6px;font-size:9px;font-weight:600;color:#555555;border:1px dashed #777777;background:#ffffff;padding:0.5px 5px;border-radius:3px;">Inaktív csoport</span>` : ''}
                      </td>
                    </tr>
                  </table>
                  <table style="width:100%;border-collapse:collapse;font-size:10.5px;">
                    <thead>
                      <tr style="background:#ffffff;border-bottom:1px solid #b5b5b5;color:#333333;font-size:9px;text-transform:uppercase;letter-spacing:0.04em;">
                        <th style="padding:4.5px 7px;text-align:left;width:165px;">Megnevezés</th>
                        <th style="padding:4.5px 6px;text-align:left;width:72px;">Gyakoriság</th>
                        <th style="padding:4.5px 6px;text-align:right;width:66px;">Terv</th>
                        <th style="padding:4.5px 6px;text-align:right;width:66px;">Tény</th>
                        <th style="padding:4.5px 6px;text-align:right;width:66px;">Havi terv</th>
                        <th style="padding:4.5px 7px;text-align:left;">Megjegyzés</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${grpItemsHtml}
                    </tbody>
                  </table>
                </div>
              `;
            }).join('');

        const savingsGoalActualStr = (appState.monthlySavingsGoalActual !== null && appState.monthlySavingsGoalActual !== undefined)
          ? formatEft(appState.monthlySavingsGoalActual)
          : '—';
        const savingsGoalVar = computeVarianceMeta(totals.monthlySavingsGoalEft, appState.monthlySavingsGoalActual, 'savings', 'monthly');
        const savingsGoalActualStyle = savingsGoalVar.tone === 'empty'
          ? 'font-weight:400;color:#666666;'
          : 'font-weight:700;color:#000000;';
        const fixedSavingsGoalPrintHtml = `
          <div data-pdf-block="1" class="pdf-keep-together" style="margin-bottom:9px;border:1.5px solid #222222;border-radius:6px;overflow:hidden;background:#ffffff;break-inside:avoid;page-break-inside:avoid;">
            <table style="width:100%;border-collapse:collapse;font-size:10.5px;">
              <thead>
                <tr style="background:#f3f4f6;border-bottom:1px solid #999999;color:#333333;font-size:9px;text-transform:uppercase;letter-spacing:0.04em;">
                  <th style="padding:4.5px 7px;text-align:left;width:165px;">Megnevezés</th>
                  <th style="padding:4.5px 6px;text-align:left;width:72px;">Gyakoriság</th>
                  <th style="padding:4.5px 6px;text-align:right;width:66px;">Terv</th>
                  <th style="padding:4.5px 6px;text-align:right;width:66px;">Tény</th>
                  <th style="padding:4.5px 6px;text-align:right;width:66px;">Havi terv</th>
                  <th style="padding:4.5px 7px;text-align:left;">Megjegyzés</th>
                </tr>
              </thead>
              <tbody>
                <tr data-pdf-row="1" style="background:#ffffff;color:#000000;break-inside:avoid;page-break-inside:avoid;">
                  <td style="padding:5.5px 7px;vertical-align:top;font-weight:700;width:165px;line-height:1.35;">Rendszeres befektetés</td>
                  <td style="padding:5.5px 6px;vertical-align:top;white-space:nowrap;width:72px;line-height:1.35;color:#333333;">Havi</td>
                  <td style="padding:5.5px 6px;vertical-align:top;text-align:right;font-weight:700;white-space:nowrap;width:66px;line-height:1.35;">${formatEft(totals.monthlySavingsGoalEft)}</td>
                  <td style="padding:5.5px 6px;vertical-align:top;text-align:right;white-space:nowrap;width:66px;line-height:1.35;${savingsGoalActualStyle}">${savingsGoalActualStr}</td>
                  <td style="padding:5.5px 6px;vertical-align:top;text-align:right;font-weight:700;white-space:nowrap;width:66px;line-height:1.35;"></td>
                  <td style="padding:5.5px 7px;vertical-align:top;font-size:10px;line-height:1.4;color:#333333;">${escapeHtml(appState.monthlySavingsGoalNote || '—')}</td>
                </tr>
              </tbody>
            </table>
          </div>
        `;

        const cashflowSectionHtml = `
          <div data-pdf-block="1" data-pdf-page-break-before="1" class="pdf-keep-together pdf-page-break-before" style="margin-top:6px;margin-bottom:11px;box-sizing:border-box;break-inside:avoid;page-break-inside:avoid;">
            ${sectionHeadingHtml('2', 'Bevétel és kiadás tervező')}
            <div style="display:flex;width:100%;box-sizing:border-box;">
              <div style="flex:1 1 0;min-width:0;box-sizing:border-box;margin-right:7px;border:1.5px solid #000000;border-radius:6px;padding:8px 9px;background:#ffffff;">
                <div style="font-size:9.5px;font-weight:600;color:#444444;line-height:1.25;">1. Havi bevétel</div>
                <div style="font-size:16px;font-weight:700;color:#000000;margin-top:4px;line-height:1.2;">${formatEft(totals.totalIncome)}</div>
                ${totals.inactiveIncomeCount > 0 ? `<div style="margin-top:4px;font-size:9px;font-weight:600;color:#222222;border-top:1px dashed #999999;padding-top:3px;">Figyelem: ${totals.inactiveIncomeCount} bevételi tétel kikapcsolva.</div>` : ''}
              </div>
              <div style="flex:1 1 0;min-width:0;box-sizing:border-box;margin-right:7px;border:1.5px solid #000000;border-radius:6px;padding:8px 9px;background:#ffffff;">
                <div style="font-size:9.5px;font-weight:600;color:#444444;line-height:1.25;">2. Havi kiadás</div>
                <div style="font-size:16px;font-weight:700;color:#000000;margin-top:4px;line-height:1.2;">${formatEft(totals.totalExpense)}</div>
                <div style="margin-top:4px;padding-top:3px;border-top:1px solid #d4d4d4;font-size:8.5px;color:#333333;line-height:1.35;">
                  <div style="display:flex;justify-content:space-between;gap:4px;"><span>Rendszeres befektetés:</span><strong style="color:#000000;">${formatEft(totals.monthlySavingsGoalEft)}</strong></div>
                  <div style="display:flex;justify-content:space-between;gap:4px;"><span>Hónapban elköltve:</span><strong style="color:#000000;">${formatEft(totals.monthlyRegularExpense)}</strong></div>
                  <div style="display:flex;justify-content:space-between;gap:4px;"><span>Perselybe tenni későbbre:</span><strong style="color:#000000;">${formatEft(totals.sinkingFundExpense)}</strong></div>
                </div>
              </div>
              <div style="flex:1 1 0;min-width:0;box-sizing:border-box;margin-right:0;border:1.5px solid #000000;border-radius:6px;padding:8px 9px;background:#ffffff;display:flex;flex-direction:column;">
                <div>
                  <div style="font-size:9.5px;font-weight:700;color:#111111;line-height:1.25;">3. Havi szabad egyenleg</div>
                  <div style="font-size:16px;font-weight:700;color:#000000;margin-top:4px;line-height:1.2;">${formatSignedEft(totals.freeAfterSavingsGoal)}</div>
                  <div style="margin-top:3px;font-size:8.5px;color:#444444;line-height:1.25;">Ennyi hibát bír el a kiadási terv</div>
                </div>
                ${totals.inactiveExpenseCount > 0 ? `<div style="margin-top:auto;padding-top:4px;font-size:9px;font-weight:600;color:#222222;border-top:1px dashed #999999;">Figyelem: ${totals.inactiveExpenseCount} kiadási tétel kikapcsolva.</div>` : ''}
              </div>
            </div>
          </div>

          <div data-pdf-block="1" data-pdf-splittable-table="1" class="pdf-keep-together" style="margin-bottom:11px;border:1px solid #999999;border-radius:6px;overflow:hidden;background:#ffffff;break-inside:avoid;page-break-inside:avoid;">
            <table data-pdf-thead-block="1" style="width:100%;border-collapse:collapse;background:#f3f4f6;border-bottom:1px solid #999999;">
              <tr>
                <td style="padding:6px 9px;font-size:11.5px;font-weight:700;color:#000000;text-align:left;">Bevételek (eFt)</td>
                <td style="padding:6px 9px;font-size:11px;font-weight:700;color:#000000;text-align:right;">Összesen: ${formatEft(totals.totalIncome)}</td>
              </tr>
            </table>
            <table style="width:100%;border-collapse:collapse;font-size:10.5px;">
              <thead>
                <tr style="background:#ffffff;border-bottom:1px solid #b5b5b5;color:#333333;font-size:9px;text-transform:uppercase;letter-spacing:0.04em;">
                  <th style="padding:4.5px 7px;text-align:left;width:150px;">Bevétel megnevezése</th>
                  <th style="padding:4.5px 6px;text-align:left;width:66px;">Gyakoriság</th>
                  <th style="padding:4.5px 6px;text-align:right;width:60px;">Terv</th>
                  <th style="padding:4.5px 6px;text-align:right;width:60px;">Tény</th>
                  <th style="padding:4.5px 6px;text-align:right;width:60px;">Havi terv</th>
                  <th style="padding:4.5px 6px;text-align:left;width:96px;">Banki elfogadás</th>
                  <th style="padding:4.5px 7px;text-align:left;">Megjegyzés</th>
                </tr>
              </thead>
              <tbody>
                ${incomeRowsHtml}
              </tbody>
            </table>
          </div>

          <div data-pdf-block="1" class="pdf-keep-together" style="margin-bottom:6px;break-inside:avoid;page-break-inside:avoid;">
            <table style="width:100%;border-collapse:collapse;border-bottom:1.5px solid #222222;">
              <tr>
                <td style="padding-bottom:3px;font-size:11.5px;font-weight:700;color:#000000;text-align:left;">Kiadások (eFt)</td>
                <td style="padding-bottom:3px;font-size:11px;font-weight:700;color:#000000;text-align:right;">Aktív kiadások összesen: ${formatEft(totals.totalExpense)}</td>
              </tr>
            </table>
          </div>
          ${fixedSavingsGoalPrintHtml}
          ${expenseGroupsHtml}
        `;

        // ════════════════════════════════════════════════════════════════
        // 3. SZEKCIÓ: MEGTAKARÍTÁS TERVEZŐ (KPI-k, Grafikon, Paraméterek, Eseti tételek)
        // ════════════════════════════════════════════════════════════════
        const savReport = window.MegtakaritasModule && typeof window.MegtakaritasModule.getReportData === 'function'
          ? window.MegtakaritasModule.getReportData()
          : null;

        let savingsSectionHtml = '';
        if (savReport && savReport.sim) {
          const ms = savReport.state;
          const sim = savReport.sim;
          const goalMftStr = `${(Number(ms.basePropertyPriceM) || 0).toFixed(1).replace('.', ',')} MFt`;
          const goalName = (ms.savingsGoalName || '').trim();
          const depEft = Math.round((sim.totalOneTimeDeposit || 0) / 1000);
          const witEft = Math.round((sim.totalOneTimeWithdrawal || 0) / 1000);
          const oneTimeKpiDisplay = (depEft > 0 || witEft > 0)
            ? `+${fmtNumSp(depEft)} / −${fmtNumSp(witEft)} <span style="font-size:11px;font-weight:600;color:#444444;">eFt</span>`
            : '—';

          const yrs = Math.floor(sim.totalMonths / 12);
          const remM = sim.totalMonths % 12;
          const durationStr = yrs > 0 && remM > 0
            ? `${yrs} év ${remM} hó (${sim.totalMonths} hó)`
            : yrs > 0
              ? `${yrs} év (${sim.totalMonths} hó)`
              : `${sim.totalMonths} hó`;

          const lastIdx = Math.max(0, (sim.metaPoints || []).length - 1);
          const lastPt = sim.metaPoints[lastIdx] || {};
          const lastBalance = sim.balanceSeries[lastIdx] || 0;
          const lastPrincipal = sim.principalSeries[lastIdx] || 0;
          const lastOpt = sim.optimisticTargetSeries[lastIdx] || 0;
          const lastReal = sim.realisticTargetSeries[lastIdx] || 0;
          const lastPess = sim.pessimisticTargetSeries[lastIdx] || 0;
          const fmtInfRateShort = (r) => {
            const num = Number(r) || 0;
            return `${Number.isInteger(num) ? String(num) : num.toFixed(1).replace('.', ',')}%`;
          };
          const fmtGoalCov = (targetFt) => {
            if (!(targetFt > 0)) return '—';
            const pctInt = Math.round((sim.finalBalance / targetFt) * 100);
            const diffFt = sim.finalBalance - targetFt;
            const absMft1 = Math.round((Math.abs(diffFt) / 1000000) * 10) / 10;
            const absMftStr = absMft1.toFixed(1).replace('.', ',');
            if (diffFt < 0) return `${pctInt}% teljesült, ${absMftStr} MFt hiányzik`;
            return absMft1 > 0 ? `${pctInt}% teljesült, ${absMftStr} MFt többlet` : `${pctInt}% teljesült`;
          };
          const goalCovOptStr = fmtGoalCov(lastOpt);
          const goalCovRealStr = fmtGoalCov(lastReal);
          const goalCovPessStr = fmtGoalCov(lastPess);
          const lastInterestLabel = lastPt.isCreditMonth ? 'Jóváírt kamat' : 'Gyűlő kamat';
          const lastInterestVal = lastPt.isCreditMonth
            ? fmtSignedFt(lastPt.creditedThisMonth)
            : (lastPt.accruedUncreditedInterest > 0.5 ? fmtSignedFt(lastPt.accruedUncreditedInterest) : '—');
          const lastOneTimeParts = [];
          if (lastPt.oneTimeDepositFt > 0) lastOneTimeParts.push(`+${fmtNumSp(lastPt.oneTimeDepositFt / 1000)} eFt`);
          if (lastPt.oneTimeWithdrawalFt > 0) lastOneTimeParts.push(`−${fmtNumSp(lastPt.oneTimeWithdrawalFt / 1000)} eFt`);
          const lastOneTimeStr = lastOneTimeParts.length ? lastOneTimeParts.join(' / ') : '—';

          const periodDropdownLabels = {
            1: '1 hó (havi)',
            3: '3 hó (negyedéves)',
            6: '6 hó (féléves)',
            12: '12 hó (éves)'
          };

          const savStartAbs = ms.startYear * 12 + (ms.startMonth - 1);
          const savEndAbs = ms.endYear * 12 + (ms.endMonth - 1);

          const oneTimeRowsHtml = (!ms.oneTimeItems || ms.oneTimeItems.length === 0)
            ? `<tr><td colspan="3" style="padding:8px;text-align:center;color:#555555;font-style:italic;font-size:10px;">Nincs eseti be- vagy kifizetés rögzítve</td></tr>`
            : ms.oneTimeItems.map(item => {
                const isAct = item.enabled !== false;
                const isWit = item.type === 'withdrawal';
                const itemAbs = item.year * 12 + (item.month - 1);
                const isOutOfRange = itemAbs < savStartAbs || itemAbs > savEndAbs;
                const isCounted = isAct && !isOutOfRange;
                const ymStr = `${item.year}.${String(item.month).padStart(2, '0')}`;
                const amtStr = `${isWit ? '−' : '+'}${fmtNumSp(item.amountEft)} eFt`;
                const strikeCss = !isCounted ? 'text-decoration:line-through;' : '';
                const typeLabel = `${isWit ? 'Kifizetés' : 'Befizetés'}${isOutOfRange ? ` <span style="font-weight:500;font-size:9px;color:#888888;${strikeCss}">(időszakon kívül – nem számít bele)</span>` : ''}`;
                return `
                  <tr data-pdf-row="1" style="background:${isOutOfRange ? '#f8f8f8' : '#ffffff'};border-bottom:1px solid #d4d4d4;color:${isCounted ? '#000000' : '#888888'};${strikeCss}break-inside:avoid;page-break-inside:avoid;">
                    <td style="padding:5px 8px;width:115px;font-weight:600;${strikeCss}">${escapeHtml(ymStr)}</td>
                    <td style="padding:5px 8px;font-weight:600;${strikeCss}">${typeLabel}</td>
                    <td style="padding:5px 8px;text-align:right;font-weight:700;white-space:nowrap;${strikeCss}">${amtStr}</td>
                  </tr>
                `;
              }).join('');

          const chartSvgHtml = buildSavingsChartSvgForPdf(sim, 'IBM Plex Sans, sans-serif', clientData.birthDate);

          savingsSectionHtml = `
            <div data-pdf-block="1" data-pdf-page-break-before="1" class="pdf-keep-together pdf-page-break-before" style="margin-top:6px;margin-bottom:10px;box-sizing:border-box;break-inside:avoid;page-break-inside:avoid;">
              ${sectionHeadingHtml('3', 'Megtakarítás tervező')}
              <div style="display:flex;width:100%;box-sizing:border-box;">
                <div style="flex:1 1 0;min-width:0;box-sizing:border-box;margin-right:7px;border:1.5px solid #000000;border-radius:6px;padding:8px 9px;background:#ffffff;">
                  <div style="font-size:9.5px;font-weight:600;color:#444444;">1. Megtakarítási cél</div>
                  <div style="font-size:16px;font-weight:700;color:#000000;margin-top:4px;line-height:1.2;">${escapeHtml(goalMftStr)} <span style="font-size:10px;font-weight:500;color:#444444;">(jelenértéken)</span></div>
                  ${goalName ? `<div style="margin-top:6px;font-size:11px;font-weight:700;color:#000000;border:1px solid #888888;border-radius:4px;padding:2px 6px;display:inline-block;">${escapeHtml(goalName)}</div>` : ''}
                </div>
                <div style="flex:1 1 0;min-width:0;box-sizing:border-box;margin-right:7px;border:1.5px solid #000000;border-radius:6px;padding:8px 9px;background:#ffffff;">
                  <div style="font-size:9.5px;font-weight:700;color:#222222;">2. Várható megtakarítás (${escapeHtml(savReport.endLabel)})</div>
                  <div style="font-size:16px;font-weight:700;color:#000000;margin-top:4px;line-height:1.2;">${fmtFt(sim.finalBalance)}</div>
                  <div style="margin-top:6px;font-size:9.5px;color:#333333;line-height:1.45;">
                    <div>Nettó befizetett tőke: <strong style="color:#000000;">${fmtFt(sim.finalPrincipal)}</strong></div>
                    <div>Megtermelt hozam: <strong style="color:#000000;">${fmtSignedFt(sim.totalCreditedInterest)}</strong></div>
                  </div>
                </div>
                <div style="flex:1 1 0;min-width:0;box-sizing:border-box;margin-right:7px;border:1.5px solid #000000;border-radius:6px;padding:8px 9px;background:#ffffff;">
                  <div style="font-size:9.5px;font-weight:600;color:#444444;">3. Cél teljesülése</div>
                  <div style="margin-top:5px;font-size:9px;color:#333333;line-height:1.45;">
                    <div>Optimista (${fmtInfRateShort(ms.inflationRates.optimistic)}): <strong style="color:#000000;">${escapeHtml(goalCovOptStr)}</strong></div>
                    <div>Realista (${fmtInfRateShort(ms.inflationRates.realistic)}): <strong style="color:#000000;">${escapeHtml(goalCovRealStr)}</strong></div>
                    <div>Pesszimista (${fmtInfRateShort(ms.inflationRates.pessimistic)}): <strong style="color:#000000;">${escapeHtml(goalCovPessStr)}</strong></div>
                  </div>
                </div>
                <div style="flex:1 1 0;min-width:0;box-sizing:border-box;margin-right:0;border:1.5px solid #000000;border-radius:6px;padding:8px 9px;background:#ffffff;">
                  <div style="font-size:9.5px;font-weight:600;color:#444444;">4. Eseti be- és kifizetések</div>
                  <div style="font-size:16px;font-weight:700;color:#000000;margin-top:4px;line-height:1.2;">${oneTimeKpiDisplay}</div>
                </div>
              </div>
            </div>

            <div data-pdf-block="1" class="pdf-keep-together" style="margin-bottom:10px;border:1px solid #999999;border-radius:6px;padding:9px 10px;background:#ffffff;break-inside:avoid;page-break-inside:avoid;">
              <div style="font-size:11.5px;font-weight:700;color:#000000;">Megtakarítási egyenleg és befizetett tőke alakulása (${escapeHtml(savReport.startLabel)} – ${escapeHtml(savReport.endLabel)})</div>
              <div style="font-size:9.5px;color:#444444;margin-top:2px;margin-bottom:7px;">${escapeHtml(savReport.subtitleText)}</div>

              <!-- Jelmagyarázat f/f vonalmintákkal -->
              <div style="font-size:9px;color:#222222;margin-bottom:7px;line-height:1.6;">
                <span style="display:inline-block;margin-right:11px;"><span style="display:inline-block;width:16px;border-top:2.4px solid #000000;vertical-align:middle;margin-right:4px;"></span>Teljes megtakarítás</span>
                <span style="display:inline-block;margin-right:11px;"><span style="display:inline-block;width:16px;border-top:1.8px dashed #4b5563;vertical-align:middle;margin-right:4px;"></span>Nettó befizetett tőke</span>
                <span style="display:inline-block;margin-right:11px;"><span style="display:inline-block;width:16px;border-top:1.5px dotted #333333;vertical-align:middle;margin-right:4px;"></span>Optimista cél</span>
                <span style="display:inline-block;margin-right:11px;"><span style="display:inline-block;width:16px;border-top:1.5px dashed #111111;vertical-align:middle;margin-right:4px;"></span>Realista cél</span>
                <span style="display:inline-block;margin-right:11px;"><span style="display:inline-block;width:16px;border-top:2px dashed #000000;vertical-align:middle;margin-right:4px;"></span>Pesszimista cél</span>
                <span style="display:inline-block;margin-right:9px;">&#9670; Eseti befizetés</span>
                <span style="display:inline-block;">&#9671; Eseti kifizetés</span>
              </div>

              <!-- Záró adat-kijelző sáv (4x2, megegyezik a felület fix kijelzősávjával) -->
              <table style="width:100%;border-collapse:collapse;font-size:9.5px;border:1px solid #b5b5b5;margin-bottom:7px;table-layout:fixed;">
                <tr>
                  <td style="padding:4px 7px;border:1.4px solid #000000;background:#ebebeb;">
                    <div style="color:#111111;font-size:8.7px;font-weight:700;">Teljes megtakarítás</div>
                    <div style="font-size:10.5px;font-weight:800;color:#000000;margin-top:1px;">${fmtFt(lastBalance)}</div>
                  </td>
                  <td style="padding:4px 7px;border:1px solid #cccccc;background:#f8f8f8;">
                    <div style="color:#444444;font-size:8.5px;">Eseti be- / kifizetés</div>
                    <div style="font-weight:700;color:#000000;margin-top:1px;">${escapeHtml(lastOneTimeStr)}</div>
                  </td>
                  <td style="padding:4px 7px;border:1px solid #cccccc;background:#f8f8f8;">
                    <div style="color:#444444;font-size:8.5px;">Nettó befizetett tőke</div>
                    <div style="font-weight:700;color:#000000;margin-top:1px;">${fmtFt(lastPrincipal)}</div>
                  </td>
                  <td style="padding:4px 7px;border:1px solid #cccccc;background:#f8f8f8;">
                    <div style="color:#444444;font-size:8.5px;">${escapeHtml(lastInterestLabel)}</div>
                    <div style="font-weight:700;color:#000000;margin-top:1px;">${escapeHtml(lastInterestVal)}</div>
                  </td>
                </tr>
                <tr>
                  <td style="padding:4px 7px;border:1px solid #cccccc;background:#ffffff;">
                    <div style="color:#444444;font-size:8.5px;">Időpont (Záró)</div>
                    <div style="font-weight:700;color:#000000;margin-top:1px;">${escapeHtml(lastPt.label || savReport.endLabel)}</div>
                  </td>
                  <td style="padding:4px 7px;border:1px solid #cccccc;background:#ffffff;">
                    <div style="color:#444444;font-size:8.5px;">Optimista cél (${fmtPct1(ms.inflationRates.optimistic)})</div>
                    <div style="font-weight:700;color:#000000;margin-top:1px;">${fmtFt(lastOpt)}</div>
                  </td>
                  <td style="padding:4px 7px;border:1px solid #cccccc;background:#ffffff;">
                    <div style="color:#444444;font-size:8.5px;">Realista cél (${fmtPct1(ms.inflationRates.realistic)})</div>
                    <div style="font-weight:700;color:#000000;margin-top:1px;">${fmtFt(lastReal)}</div>
                  </td>
                  <td style="padding:4px 7px;border:1px solid #cccccc;background:#ffffff;">
                    <div style="color:#444444;font-size:8.5px;">Pesszimista cél (${fmtPct1(ms.inflationRates.pessimistic)})</div>
                    <div style="font-weight:700;color:#000000;margin-top:1px;">${fmtFt(lastPess)}</div>
                  </td>
                </tr>
              </table>

              ${chartSvgHtml}

              <div style="margin-top:5px;padding-top:4px;border-top:1px solid #d4d4d4;font-size:8.5px;color:#444444;display:flex;justify-content:space-between;gap:8px;">
                <span>* A lépcsős emelkedések a kamatjóváírásokat jelzik.</span>
                <strong style="color:#111111;">${escapeHtml(savReport.footerLabel)}</strong>
              </div>
            </div>

            <div data-pdf-block="1" class="pdf-keep-together" style="margin-bottom:10px;box-sizing:border-box;break-inside:avoid;page-break-inside:avoid;">
              <div style="display:flex;width:100%;box-sizing:border-box;font-size:10px;">
                <div style="flex:1 1 0;min-width:0;box-sizing:border-box;margin-right:7px;border:1px solid #999999;border-radius:6px;padding:7px 9px;background:#ffffff;">
                  <div style="font-weight:700;color:#000000;border-bottom:1px solid #cccccc;padding-bottom:3px;margin-bottom:5px;">Megtakarítás időtartama</div>
                  <div style="line-height:1.55;color:#333333;">
                    <div>Kezdete: <strong style="color:#000000;">${escapeHtml(savReport.startLabel)}</strong></div>
                    <div>Vége: <strong style="color:#000000;">${escapeHtml(savReport.endLabel)}</strong></div>
                    <div>Futamidő: <strong style="color:#000000;">${escapeHtml(durationStr)}</strong></div>
                  </div>
                </div>
                <div style="flex:1 1 0;min-width:0;box-sizing:border-box;margin-right:7px;border:1px solid #999999;border-radius:6px;padding:7px 9px;background:#ffffff;">
                  <div style="font-weight:700;color:#000000;border-bottom:1px solid #cccccc;padding-bottom:3px;margin-bottom:5px;">Befizetések</div>
                  <div style="line-height:1.55;color:#333333;">
                    <div>Kezdőtőke (${escapeHtml(savReport.startLabel)}): <strong style="color:#000000;">${fmtFt(ms.initialCapital)}</strong></div>
                    <div>Havi befizetés: <strong style="color:#000000;">${fmtFt(ms.monthlyDeposit)}</strong></div>
                  </div>
                </div>
                <div style="flex:1 1 0;min-width:0;box-sizing:border-box;margin-right:7px;border:1px solid #999999;border-radius:6px;padding:7px 9px;background:#ffffff;">
                  <div style="font-weight:700;color:#000000;border-bottom:1px solid #cccccc;padding-bottom:3px;margin-bottom:5px;">Hozam és kamatperiódus</div>
                  <div style="line-height:1.55;color:#333333;">
                    <div>Éves hozam: <strong style="color:#000000;">${fmtPct1(ms.annualRate)}</strong></div>
                    <div>Kamat periódusa: <strong style="color:#000000;">${escapeHtml(periodDropdownLabels[ms.interestPeriodMonths] || `${ms.interestPeriodMonths} hó`)}</strong></div>
                    <div>Első forduló: <strong style="color:#000000;">${escapeHtml(savReport.firstCreditLabel)}</strong></div>
                  </div>
                </div>
                <div style="flex:1 1 0;min-width:0;box-sizing:border-box;margin-right:0;border:1px solid #999999;border-radius:6px;padding:7px 9px;background:#ffffff;">
                  <div style="font-weight:700;color:#000000;border-bottom:1px solid #cccccc;padding-bottom:3px;margin-bottom:5px;">Infláció</div>
                  <div style="line-height:1.55;color:#333333;">
                    <div>Optimista: <strong style="color:#000000;">${fmtPct1(ms.inflationRates.optimistic)}</strong></div>
                    <div>Realista: <strong style="color:#000000;">${fmtPct1(ms.inflationRates.realistic)}</strong></div>
                    <div>Pesszimista: <strong style="color:#000000;">${fmtPct1(ms.inflationRates.pessimistic)}</strong></div>
                  </div>
                </div>
              </div>
            </div>

            <div data-pdf-block="1" data-pdf-splittable-table="1" class="pdf-keep-together" style="margin-bottom:12px;border:1px solid #999999;border-radius:6px;overflow:hidden;background:#ffffff;break-inside:avoid;page-break-inside:avoid;">
              <table data-pdf-thead-block="1" style="width:100%;border-collapse:collapse;background:#f3f4f6;border-bottom:1px solid #999999;">
                <tr>
                  <td style="padding:6px 9px;font-size:11px;font-weight:700;color:#000000;">Eseti be- és kifizetések (eFt)</td>
                </tr>
              </table>
              <table style="width:100%;border-collapse:collapse;font-size:10px;">
                <thead>
                  <tr style="background:#ffffff;border-bottom:1px solid #b5b5b5;color:#333333;font-size:9px;text-transform:uppercase;letter-spacing:0.04em;">
                    <th style="padding:4.5px 8px;text-align:left;width:115px;">Időpont</th>
                    <th style="padding:4.5px 8px;text-align:left;">Típus</th>
                    <th style="padding:4.5px 8px;text-align:right;">Összeg (eFt)</th>
                  </tr>
                </thead>
                <tbody>
                  ${oneTimeRowsHtml}
                </tbody>
              </table>
            </div>
          `;
        }

        // ════════════════════════════════════════════════════════════════
        // 4. SZEKCIÓ: LAKÁSHITEL KALKULÁTOR (KPI-k, 1. Paraméterek, 2. Költségek, 3. Megfelelőség)
        // ════════════════════════════════════════════════════════════════
        const loanReport = window.HitelModule && typeof window.HitelModule.getReportData === 'function'
          ? window.HitelModule.getReportData()
          : null;

        let loanSectionHtml = '';
        if (loanReport) {
          const ls = loanReport.state;
          const m = loanReport.metrics;
          const equityModeText = ls.equityMode === 'pure'
            ? 'A megtakarításon felül még van további forrásom, ami fedezi a járulékos költségeket'
            : 'A megtakarításból fizetem a járulékos költségeket és a vételár egy részét is';
          const equityModeShort = ls.equityMode === 'pure'
            ? 'További forrásból'
            : 'Megtakarításból';
          const dispJtm = m.actualJtmPct > 500 ? '>500%' : fmtPct1(m.actualJtmPct);

          const oneOffRowsHtml = (!loanReport.oneOffComputed || loanReport.oneOffComputed.length === 0)
            ? `<tr><td colspan="4" style="padding:8px;text-align:center;color:#555555;font-style:italic;font-size:10px;">Nincs rögzített eseti költség.</td></tr>`
            : loanReport.oneOffComputed.map(item => {
                const isAct = Boolean(item.active);
                const strikeCss = !isAct ? 'text-decoration:line-through;' : '';
                const basisStr = item.mode === 'percent'
                  ? `${String(item.value).replace('.', ',')}%`
                  : `${fmtFt(Math.round((Number(item.value) || 0) / 1000), ' eFt')}`;
                const dutyNote = (item.id === 'duty' && item.active && item.payIn12Installments)
                  ? ' [NAV 12 havi részlet]'
                  : '';
                return `
                  <tr data-pdf-row="1" style="background:#ffffff;border-bottom:1px solid #d4d4d4;color:${isAct ? '#000000' : '#888888'};${strikeCss}break-inside:avoid;page-break-inside:avoid;">
                    <td style="padding:5px 7px;font-weight:600;vertical-align:top;${strikeCss}">${escapeHtml(item.name || 'Eseti költség')}${escapeHtml(dutyNote)}</td>
                    <td style="padding:5px 7px;text-align:right;white-space:nowrap;vertical-align:top;${strikeCss}">${escapeHtml(basisStr)}</td>
                    <td style="padding:5px 7px;text-align:right;font-weight:700;white-space:nowrap;vertical-align:top;${strikeCss}">${formatEft(Math.round(item.computedFt / 1000))}</td>
                    <td style="padding:5px 7px;font-size:9.5px;color:${isAct ? '#333333' : '#888888'};vertical-align:top;${strikeCss}">${escapeHtml(item.note || '—')}</td>
                  </tr>
                `;
              }).join('');
          const extraActPrint = Boolean(ls.monthlyExtraActive);
          const extraStrikePrint = !extraActPrint ? 'text-decoration:line-through;' : '';

          loanSectionHtml = `
            <div data-pdf-block="1" data-pdf-page-break-before="1" class="pdf-keep-together pdf-page-break-before" style="margin-top:6px;margin-bottom:10px;box-sizing:border-box;break-inside:avoid;page-break-inside:avoid;">
              ${sectionHeadingHtml('4', 'Lakáshitel kalkulátor')}
              <div style="display:flex;width:100%;box-sizing:border-box;">
                <div style="flex:1 1 0;min-width:0;box-sizing:border-box;margin-right:7px;border:1.5px solid #000000;border-radius:6px;padding:8px 9px;background:#ffffff;">
                  <div style="font-size:9.5px;font-weight:600;color:#444444;">1. Szükséges hitelösszeg</div>
                  <div style="font-size:15.5px;font-weight:700;color:#000000;margin-top:4px;line-height:1.2;">${fmtFt(m.loanAmount)}</div>
                  <div style="margin-top:6px;font-size:9.5px;color:#333333;line-height:1.45;">
                    <div>Effektív önerő: <strong style="color:#000000;">${fmtFt(m.effectiveEquity)}</strong></div>
                    <div>LTV (HBÉ): <strong style="color:#000000;">${fmtPct1(m.ltvAppraisedPct)}</strong></div>
                  </div>
                </div>
                <div style="flex:1 1 0;min-width:0;box-sizing:border-box;margin-right:7px;border:1.5px solid #000000;border-radius:6px;padding:8px 9px;background:#ffffff;">
                  <div style="font-size:9.5px;font-weight:700;color:#222222;">2. Havi törlesztőrészlet</div>
                  <div style="font-size:15.5px;font-weight:700;color:#000000;margin-top:4px;line-height:1.2;">${fmtFt(m.monthlyInstallment, ' Ft/hó')}</div>
                  <div style="margin-top:6px;font-size:9.5px;color:#333333;line-height:1.45;">
                    <div>MNB limit: <strong style="color:#000000;">${fmtFt(m.maxLegalInstallment)}</strong></div>
                    <div>JTM terhelés: <strong style="color:#000000;">${escapeHtml(dispJtm)} / ${m.mnbJtmLimitPct}%</strong></div>
                  </div>
                </div>
                <div style="flex:1 1 0;min-width:0;box-sizing:border-box;margin-right:7px;border:1.5px solid #000000;border-radius:6px;padding:8px 9px;background:#ffffff;">
                  <div style="font-size:9.5px;font-weight:600;color:#444444;">3. Összes induló tőkeszükséglet</div>
                  <div style="font-size:15.5px;font-weight:700;color:#000000;margin-top:4px;line-height:1.2;">${fmtFt(m.totalInitialCash)}</div>
                  <div style="margin-top:6px;font-size:9.5px;color:#333333;line-height:1.45;">
                    <div>Eseti költségek: <strong style="color:#000000;">+${fmtFt(m.upfrontOneOffCashNeeded)}</strong></div>
                    <div>Költségek fedezete: <strong style="color:#000000;">${escapeHtml(equityModeShort)}</strong></div>
                  </div>
                </div>
                <div style="flex:1 1 0;min-width:0;box-sizing:border-box;margin-right:0;border:1.5px solid #000000;border-radius:6px;padding:8px 9px;background:#ffffff;">
                  <div style="font-size:9.5px;font-weight:600;color:#444444;">4. Teljes visszafizetendő</div>
                  <div style="font-size:15.5px;font-weight:700;color:#000000;margin-top:4px;line-height:1.2;">${fmtFt(m.totalRepayment)}</div>
                  <div style="margin-top:6px;font-size:9.5px;color:#333333;line-height:1.45;">
                    <div>Teljes kamat: <strong style="color:#000000;">${fmtFt(m.totalInterest)}</strong></div>
                    <div>Futamidő: <strong style="color:#000000;">${m.totalMonths} hónap</strong></div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Lakáshitel összevont blokk: Jövedelem, megélhetés és valós háztartási Cash-Flow -->
            <div data-pdf-block="1" class="pdf-keep-together" style="margin-bottom:10px;box-sizing:border-box;break-inside:avoid;page-break-inside:avoid;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;">
                <span style="font-size:11px;font-weight:700;color:#000000;">Jövedelem, megélhetés és valós háztartási Cash-Flow</span>
                <span style="border:1px solid #000000;border-radius:4px;padding:1px 6px;font-size:9.5px;font-weight:700;color:#000000;">${fmtSignedFt(Math.round(m.netRealCashflow / 1000), ' eFt/hó')}</span>
              </div>
              <div style="display:flex;width:100%;box-sizing:border-box;font-size:10px;">
                <div style="flex:46 1 0;min-width:0;box-sizing:border-box;margin-right:7px;border:1px solid #999999;border-radius:6px;padding:7px 9px;background:#ffffff;">
                  <div style="font-weight:700;color:#000000;border-bottom:1px solid #cccccc;padding-bottom:3px;margin-bottom:5px;">Jövedelem, megélhetés</div>
                  <div style="line-height:1.55;color:#333333;">
                    <div>Banki elfogadott jövedelem: <strong style="color:#000000;">${formatEft(Math.round(m.officialInc / 1000))}</strong></div>
                    <div>Bank által nem elfogadott: <strong style="color:#000000;">${formatEft(Math.round(m.cashInc / 1000))}</strong></div>
                    <div>Meglévő havi kiadások: <strong style="color:#000000;">${formatEft(Math.round(m.livingExp / 1000))}</strong></div>
                    <div>Banki belső JTM limit: <strong style="color:#000000;">${m.bankJtmLimitPct}%</strong></div>
                  </div>
                </div>
                <div style="flex:54 1 0;min-width:0;box-sizing:border-box;margin-right:0;border:1px solid #999999;border-radius:6px;padding:7px 9px;background:#ffffff;">
                  <div style="font-weight:700;color:#000000;border-bottom:1px solid #cccccc;padding-bottom:3px;margin-bottom:5px;">Valós háztartási Cash-Flow</div>
                  <div style="line-height:1.5;color:#333333;">
                    <div>Összes bevétel (banki elfogadott + nem elfogadott): <strong style="color:#000000;">+${formatEft(Math.round(m.totalRealIncome / 1000))}</strong></div>
                    <div>Meglévő kiadások: <strong style="color:#000000;">−${formatEft(Math.round(m.livingExp / 1000))}</strong> | Új hiteltörlesztő: <strong style="color:#000000;">−${formatEft(Math.round(m.monthlyInstallment / 1000))}</strong></div>
                    <div>Ingatlan biztosítás: <strong style="color:#000000;">−${formatEft(Math.round(m.monthlyExtra / 1000))}</strong>${m.dutyMonthly12 > 0 ? ` | 1. évi NAV illeték: <strong style="color:#000000;">−${formatEft(Math.round(m.dutyMonthly12 / 1000))}</strong>` : ''}</div>
                    <div style="margin-top:3px;padding-top:3px;border-top:1px solid #cccccc;font-weight:700;color:#000000;">Havi szabad egyenleg: ${fmtSignedFt(Math.round(m.netRealCashflow / 1000), ' eFt/hó')}</div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Lakáshitel blokk: Hitelfelvétel adatai (felületi sorrendben) -->
            <div data-pdf-block="1" class="pdf-keep-together" style="margin-bottom:10px;box-sizing:border-box;break-inside:avoid;page-break-inside:avoid;">
              <div style="font-size:11px;font-weight:700;color:#000000;margin-bottom:5px;">Hitelfelvétel adatai</div>
              <div style="border:1px solid #999999;border-radius:6px;padding:7px 9px;background:#ffffff;font-size:10px;">
                <div style="font-weight:700;color:#000000;border-bottom:1px solid #cccccc;padding-bottom:3px;margin-bottom:5px;">Hitel paraméterek</div>
                <div style="line-height:1.55;color:#333333;">
                  <div>Vásárlás időpontja: <strong style="color:#000000;">${(ls.purchaseYear && ls.purchaseMonth) ? `${ls.purchaseYear}.${String(ls.purchaseMonth).padStart(2, '0')}` : '—'}</strong> | Ingatlan vételára: <strong style="color:#000000;">${(Math.round(((Number(ls.propertyPrice) || 0) / 1000000) * 10) / 10).toFixed(1).replace('.', ',')} MFt</strong> | Megtakarítás: <strong style="color:#000000;">${(Math.round(((Number(ls.equityAmount) || 0) / 1000000) * 10) / 10).toFixed(1).replace('.', ',')} MFt</strong></div>
                  <div>A megtakarítással hogy számoljunk?: <strong style="color:#000000;">${escapeHtml(equityModeText)}</strong></div>
                  <div>Maximális hitelösszeg: <strong style="color:#000000;">${fmtFt(m.maxLoanOverall)}</strong> | Szükséges hitelösszeg: <strong style="color:#000000;">${fmtFt(m.loanAmount)}</strong>${m.missingFunds > 0 ? ` | Hiányzó forrás: <strong style="color:#000000;">${fmtFt(m.missingFunds)}</strong>` : ''}</div>
                  <div>THM (éves): <strong style="color:#000000;">${fmtPct1(ls.interestRate)}</strong> | Futamidő: <strong style="color:#000000;">${ls.termYears} év</strong> | Életkor / Max. banki életkor: <strong style="color:#000000;">${m.hasAge ? `${m.age} év` : '—'} / ${m.maxAge} év</strong></div>
                  <div>Kamatperiódus: <strong style="color:#000000;">${escapeHtml(RATE_PERIOD_LABELS[ls.ratePeriod] || ls.ratePeriod)}</strong> | HBÉ diszkont: <strong style="color:#000000;">${m.hbeDiscount}%</strong></div>
                </div>
              </div>
            </div>

            <!-- Lakáshitel blokk: Járulékos költségek -->
            <div data-pdf-block="1" data-pdf-splittable-table="1" class="pdf-keep-together" style="margin-bottom:10px;border:1px solid #999999;border-radius:6px;overflow:hidden;background:#ffffff;break-inside:avoid;page-break-inside:avoid;">
              <table data-pdf-thead-block="1" style="width:100%;border-collapse:collapse;background:#f3f4f6;border-bottom:1px solid #999999;">
                <tr>
                  <td style="padding:6px 9px;font-size:11px;font-weight:700;color:#000000;">Járulékos költségek</td>
                  <td style="padding:6px 9px;font-size:10.5px;font-weight:700;color:#000000;text-align:right;">Összesen: ${formatEft(Math.round(m.totalOneOffAll / 1000))}</td>
                </tr>
              </table>
              <table style="width:100%;border-collapse:collapse;font-size:10px;">
                <thead>
                  <tr style="background:#ffffff;border-bottom:1px solid #b5b5b5;color:#333333;font-size:9px;text-transform:uppercase;letter-spacing:0.04em;">
                    <th style="padding:4.5px 7px;text-align:left;">Megnevezés</th>
                    <th style="padding:4.5px 7px;text-align:right;width:82px;">Mérték</th>
                    <th style="padding:4.5px 7px;text-align:right;width:98px;">Összeg</th>
                    <th style="padding:4.5px 7px;text-align:left;">Megjegyzés</th>
                  </tr>
                </thead>
                <tbody>
                  ${oneOffRowsHtml}
                  <tr data-pdf-row="1" style="background:#f8f8f8;border-top:1px solid #999999;color:${extraActPrint ? '#000000' : '#888888'};${extraStrikePrint}break-inside:avoid;page-break-inside:avoid;">
                    <td style="padding:5.5px 7px;font-weight:700;${extraStrikePrint}" colspan="2">Havi járulékos lakásköltségek – Ingatlan biztosítás</td>
                    <td style="padding:5.5px 7px;text-align:right;font-weight:700;white-space:nowrap;${extraStrikePrint}">${fmtFt(Math.round(m.monthlyExtra / 1000), ' eFt/hó')}</td>
                    <td style="padding:5.5px 7px;font-size:9.5px;color:${extraActPrint ? '#333333' : '#888888'};${extraStrikePrint}">Jelzáloghitel esetén kötelező</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <!-- Lakáshitel blokk: Törvényi és banki megfelelőség -->
            <div data-pdf-block="1" class="pdf-keep-together" style="margin-bottom:12px;box-sizing:border-box;break-inside:avoid;page-break-inside:avoid;">
              <div style="font-size:11px;font-weight:700;color:#000000;margin-bottom:5px;">
                Törvényi és banki megfelelőség – <span style="border:1px solid #000000;border-radius:4px;padding:1px 6px;font-size:9.5px;">${escapeHtml(m.overallStatusText)}</span>
              </div>
              <div style="display:flex;width:100%;box-sizing:border-box;font-size:10px;margin-bottom:7px;">
                <div style="flex:1 1 0;min-width:0;box-sizing:border-box;margin-right:7px;border:1px solid #999999;border-radius:6px;padding:7px 9px;background:#ffffff;">
                  <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #cccccc;padding-bottom:3px;margin-bottom:5px;">
                    <strong style="color:#000000;">MNB HFM / LTV szabály (max. 80%)</strong>
                    <span style="border:1px solid #111111;border-radius:3px;padding:0.5px 5px;font-size:8.5px;font-weight:700;color:#000000;">${escapeHtml(m.hfmBadgeText)}</span>
                  </div>
                  <div style="line-height:1.5;color:#333333;">
                    <div>Vételár LTV: <strong style="color:#000000;">${fmtPct1(m.ltvPricePct)}</strong> | HBÉ LTV (${100 - m.hbeDiscount}%): <strong style="color:#000000;">${fmtPct1(m.ltvAppraisedPct)}</strong></div>
                    <div>Max. hitel (80%): <strong style="color:#000000;">${formatEft(Math.round(m.maxLoanHfm / 1000))}</strong></div>
                    <div style="margin-top:3px;font-size:9.5px;">${escapeHtml(m.hfmDescText)}</div>
                  </div>
                </div>
                <div style="flex:1 1 0;min-width:0;box-sizing:border-box;margin-right:0;border:1px solid #999999;border-radius:6px;padding:7px 9px;background:#ffffff;">
                  <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #cccccc;padding-bottom:3px;margin-bottom:5px;">
                    <strong style="color:#000000;">MNB JTM &amp; Banki Scoring</strong>
                    <span style="border:1px solid #111111;border-radius:3px;padding:0.5px 5px;font-size:8.5px;font-weight:700;color:#000000;">${escapeHtml(m.jtmBadgeText)}</span>
                  </div>
                  <div style="line-height:1.5;color:#333333;">
                    <div>Igazolt JTM: <strong style="color:#000000;">${escapeHtml(dispJtm)}</strong> | MNB limit: <strong style="color:#000000;">${fmtPct1(m.mnbJtmLimitPct)}</strong> (Banki: ${m.bankJtmLimitPct}%)</div>
                    <div>Igazolt bérrel max. hitel: <strong style="color:#000000;">${formatEft(Math.round(m.maxLoanCurrentIncome / 1000))}</strong></div>
                    <div>Szükséges nettó bér (MNB ${m.mnbJtmLimitPct}% / Banki ${m.bankJtmLimitPct}%): <strong style="color:#000000;">${formatEft(Math.round(m.reqIncomeMnb / 1000))} / ${formatEft(Math.round(m.reqIncomeBank / 1000))}</strong></div>
                  </div>
                </div>
              </div>
              <div style="border:1px solid #999999;border-radius:6px;padding:7px 9px;background:#ffffff;font-size:10px;">
                <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #cccccc;padding-bottom:3px;margin-bottom:5px;">
                  <strong style="color:#000000;">Életkori korlát a futamidő végén</strong>
                  <span style="border:1px solid #111111;border-radius:3px;padding:0.5px 5px;font-size:8.5px;font-weight:700;color:#000000;">${escapeHtml(m.ageBadgeText)}</span>
                </div>
                <div style="line-height:1.5;color:#333333;">
                  <div>Vásárláskor: <strong style="color:#000000;">${m.hasAge ? `${m.age} év` : '—'}</strong> + <strong style="color:#000000;">${ls.termYears} év</strong> &rarr; Lejáratkor: <strong style="color:#000000;">${m.hasAge ? `${m.maturityAge} év` : '—'}</strong></div>
                  <div style="margin-top:3px;font-size:9.5px;">${escapeHtml(m.ageDescText)}</div>
                </div>
              </div>
            </div>
          `;
        }

        const screenFooterHtml = buildPrintFooterBarHtml(
          clientDisplay,
          `Program: ${APP_VERSION} | Adat: ${DATA_VERSION}`
        );

        return `
          <div id="pdfReportRoot" style="width:800px;background:#ffffff;color:#000000;font-family:'IBM Plex Sans',sans-serif;padding:4px 6px;box-sizing:border-box;">
            
            <!-- NYOMTATÓBARÁT FEJLÉC (fehér háttér, nagy kontrasztú fekete tipográfia, kiemelt ügyfélnévvel) -->
            <div data-pdf-block="1" class="pdf-keep-together" style="margin-bottom:14px;padding-top:2px;padding-bottom:13px;border-bottom:2.5px solid #000000;box-sizing:border-box;break-inside:avoid;page-break-inside:avoid;">
              <table style="width:100%;border-collapse:collapse;">
                <tr>
                  <td style="vertical-align:bottom;text-align:left;line-height:1.25;">
                    <div style="font-size:9.5px;text-transform:uppercase;letter-spacing:0.08em;color:#444444;font-weight:700;margin-bottom:8px;">
                      Pénzügyi Tervező – Összefoglaló Kimutatás
                    </div>
                    <div style="font-size:22px;font-weight:700;color:#000000;line-height:1.25;letter-spacing:-0.01em;margin:2px 0 4px 0;">
                      ${escapeHtml(clientDisplay)}
                    </div>
                  </td>
                  <td style="vertical-align:bottom;text-align:right;font-size:10px;color:#333333;line-height:1.5;white-space:nowrap;padding-bottom:3px;">
                    <div><strong style="color:#000000;">Készült:</strong> ${escapeHtml(todayStr)}</div>
                    <div><strong style="color:#000000;">Verzió:</strong> Program ${APP_VERSION} | Adat ${DATA_VERSION}</div>
                  </td>
                </tr>
              </table>
            </div>

            ${adatokSectionHtml}
            ${cashflowSectionHtml}
            ${savingsSectionHtml}
            ${loanSectionHtml}
            ${(() => {
              const carRep = window.GepjarmuModule && typeof window.GepjarmuModule.getReportData === 'function'
                ? window.GepjarmuModule.getReportData()
                : null;
              if (!carRep || !carRep.shouldIncludeInReport) return '';
              const cs = carRep.state;
              const cm = carRep.metrics;
              const isPurch = cs.mode === 'purchase';
              const vehTitle = [cs.make, cs.model].filter(Boolean).join(' ') || 'Megadott gépjármű';
              const plateTag = cs.plate ? ` (${cs.plate})` : '';
              const recurringRowsHtml = cm.recurringItems.map(item => {
                const strike = item.active ? '' : 'text-decoration:line-through;color:#888888;';
                return `
                  <tr data-pdf-row="1" style="border-bottom:1px solid #d4d4d4;color:${item.active ? '#000000' : '#888888'};${strike}break-inside:avoid;page-break-inside:avoid;">
                    <td style="padding:5px 7px;font-weight:600;${strike}">${escapeHtml(item.label)}</td>
                    <td style="padding:5px 7px;font-size:9.5px;color:${item.active ? '#333333' : '#888888'};${strike}">${escapeHtml(item.freqLabel)}</td>
                    <td style="padding:5px 7px;text-align:right;font-weight:600;white-space:nowrap;${strike}">${fmtFt(item.annualFt, ' Ft/év')}</td>
                    <td style="padding:5px 7px;text-align:right;font-weight:700;white-space:nowrap;${strike}">${fmtFt(item.monthlyFt, ' Ft/hó')}</td>
                  </tr>
                `;
              }).join('');
              const oneOffHtml = isPurch ? `
                <div data-pdf-block="1" class="pdf-keep-together" style="margin-bottom:10px;break-inside:avoid;page-break-inside:avoid;">
                  <div style="font-size:11px;font-weight:700;color:#000000;margin-bottom:4px;">Autóvásárlás adatai</div>
                  <table style="width:100%;border-collapse:collapse;font-size:10px;border:1px solid #888888;">
                    <thead>
                      <tr style="background:#f2f2f2;border-bottom:1.5px solid #000000;">
                        <th style="padding:5px 7px;text-align:left;color:#000000;">Megnevezés</th>
                        <th style="padding:5px 7px;text-align:right;color:#000000;width:130px;">Összeg</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${cm.oneOffItems.map(it => {
                        const strike = it.active ? '' : 'text-decoration:line-through;color:#888888;';
                        return `<tr style="border-bottom:1px solid #d4d4d4;${strike}"><td style="padding:4.5px 7px;font-weight:600;${strike}">${escapeHtml(it.label)}</td><td style="padding:4.5px 7px;text-align:right;font-weight:700;white-space:nowrap;${strike}">${fmtFt(it.amountFt)}</td></tr>`;
                      }).join('')}
                      <tr style="background:#f8f8f8;border-top:1.2px solid #000000;">
                        <td style="padding:5.5px 7px;font-weight:700;color:#000000;">Induló költségek összesen (vételár nélkül)</td>
                        <td style="padding:5.5px 7px;text-align:right;font-weight:700;color:#000000;white-space:nowrap;">${fmtFt(cm.oneOffTotalFt)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              ` : '';
              return `
                <div data-pdf-block="1" data-pdf-page-break-before="1" class="pdf-keep-together pdf-page-break-before" style="margin-top:6px;margin-bottom:10px;box-sizing:border-box;break-inside:avoid;page-break-inside:avoid;">
                  ${sectionHeadingHtml('5', `Gépjármű költségtervező (${isPurch ? 'Autó vásárlása' : 'Meglévő autó'})`)}
                  <div style="display:flex;width:100%;box-sizing:border-box;">
                    <div style="flex:1 1 0;min-width:0;box-sizing:border-box;margin-right:0;border:1.5px solid #000000;border-radius:6px;padding:8px 9px;background:#ffffff;">
                      <div style="font-size:9.5px;font-weight:600;color:#444444;">Havi fenntartási költség</div>
                      <div style="font-size:15.5px;font-weight:700;color:#000000;margin-top:4px;line-height:1.2;">${fmtFt(cm.monthlyCashFt, ' Ft/hó')}</div>
                      <div style="margin-top:6px;font-size:9px;color:#333333;line-height:1.45;">
                        <div>Éves költség: <strong style="color:#000000;">${fmtFt(Math.round(cm.annualCashFt / 1000), ' eFt')}</strong></div>
                      </div>
                    </div>
                  </div>
                </div>
                ${oneOffHtml}
                <div data-pdf-block="1" class="pdf-keep-together" style="margin-bottom:10px;break-inside:avoid;page-break-inside:avoid;">
                  <div style="font-size:11px;font-weight:700;color:#000000;margin-bottom:4px;">Jármű törzsadatai – ${escapeHtml(vehTitle)}${escapeHtml(plateTag)}</div>
                  <table style="width:100%;border-collapse:collapse;font-size:10px;border:1px solid #888888;">
                    <tr>
                      <td style="padding:5px 7px;background:#f5f5f5;border:1px solid #cccccc;width:19%;color:#333333;">Gyártási év</td>
                      <td style="padding:5px 7px;border:1px solid #cccccc;width:14%;font-weight:700;">${cs.year || '—'}</td>
                      <td style="padding:5px 7px;background:#f5f5f5;border:1px solid #cccccc;width:19%;color:#333333;">Teljesítmény</td>
                      <td style="padding:5px 7px;border:1px solid #cccccc;width:15%;font-weight:700;">${cs.powerKw || 0} kW (${Math.round((cs.powerKw || 0) * 1.3596)} LE)</td>
                      <td style="padding:5px 7px;background:#f5f5f5;border:1px solid #cccccc;width:18%;color:#333333;">Üzemanyag</td>
                      <td style="padding:5px 7px;border:1px solid #cccccc;width:15%;font-weight:700;">${escapeHtml(cm.fuelLabel)}</td>
                    </tr>
                    <tr>
                      <td style="padding:5px 7px;background:#f5f5f5;border:1px solid #cccccc;color:#333333;">Hengerűrtartalom</td>
                      <td style="padding:5px 7px;border:1px solid #cccccc;font-weight:700;">${cs.displacementCc ? `${fmtNumSp(cs.displacementCc)} cm³` : '—'}</td>
                      <td style="padding:5px 7px;background:#f5f5f5;border:1px solid #cccccc;color:#333333;">Kategória / Ülések</td>
                      <td style="padding:5px 7px;border:1px solid #cccccc;font-weight:700;">${escapeHtml(cs.category)} / ${cs.seats || '—'} fő (${escapeHtml(cm.vignetteCategory)})</td>
                      <td style="padding:5px 7px;background:#f5f5f5;border:1px solid #cccccc;color:#333333;">Körny. osztály</td>
                      <td style="padding:5px 7px;border:1px solid #cccccc;font-weight:700;">${escapeHtml(cs.envClass || '—')}</td>
                    </tr>
                    <tr>
                      <td style="padding:5px 7px;background:#f5f5f5;border:1px solid #cccccc;color:#333333;">Váltó / 4×4</td>
                      <td style="padding:5px 7px;border:1px solid #cccccc;font-weight:700;">${cs.transmission === 'automatic' ? 'Automata' : 'Mechanikus'} / ${cs.awd ? '4×4' : '2WD'}</td>
                      <td style="padding:5px 7px;background:#f5f5f5;border:1px solid #cccccc;color:#333333;">Össztömeg</td>
                      <td style="padding:5px 7px;border:1px solid #cccccc;font-weight:700;">${cs.grossWeightKg ? `${fmtNumSp(cs.grossWeightKg)} kg` : '—'}</td>
                      <td style="padding:5px 7px;background:#f5f5f5;border:1px solid #cccccc;color:#333333;">Fogyasztás / Ár</td>
                      <td style="padding:5px 7px;border:1px solid #cccccc;font-weight:700;">${String(cs.consumption || 0).replace('.', ',')} ${cm.isEv ? 'kWh' : 'l'}/100 • ${fmtNumSp(cs.fuelPrice)} Ft</td>
                    </tr>
                  </table>
                </div>
                <div data-pdf-block="1" class="pdf-keep-together" style="margin-bottom:10px;break-inside:avoid;page-break-inside:avoid;">
                  <div style="font-size:11px;font-weight:700;color:#000000;margin-bottom:4px;">Jármű állapota</div>
                  <table style="width:100%;border-collapse:collapse;font-size:10px;border:1px solid #888888;">
                    <tr>
                      <td style="padding:5px 7px;background:#f5f5f5;border:1px solid #cccccc;width:19%;color:#333333;">Műszaki érvényesség</td>
                      <td style="padding:5px 7px;border:1px solid #cccccc;width:15%;font-weight:700;white-space:nowrap;">${cs.motValidUntil ? escapeHtml(String(cs.motValidUntil).replace(/-/g, '.')) : '—'}</td>
                      <td style="padding:5px 7px;background:#f5f5f5;border:1px solid #cccccc;width:18%;color:#333333;">Km. óra leolvasva</td>
                      <td style="padding:5px 7px;border:1px solid #cccccc;width:15%;font-weight:700;white-space:nowrap;">${cs.odometerDate ? escapeHtml(String(cs.odometerDate).replace(/-/g, '.')) : '—'}</td>
                      <td style="padding:5px 7px;background:#f5f5f5;border:1px solid #cccccc;width:16%;color:#333333;">Km. óra állása</td>
                      <td style="padding:5px 7px;border:1px solid #cccccc;width:17%;font-weight:700;white-space:nowrap;">${cs.odometerKm ? `${fmtNumSp(cs.odometerKm)} km` : '—'}</td>
                    </tr>
                  </table>
                </div>
                <div data-pdf-block="1" class="pdf-keep-together" style="margin-bottom:10px;break-inside:avoid;page-break-inside:avoid;">
                  <div style="font-size:11px;font-weight:700;color:#000000;margin-bottom:4px;">Rendszeres fenntartási, üzemeltetési költségek</div>
                  <table style="width:100%;border-collapse:collapse;font-size:10px;border:1px solid #888888;">
                    <thead>
                      <tr style="background:#f2f2f2;border-bottom:1.5px solid #000000;">
                        <th style="padding:5px 7px;text-align:left;color:#000000;">Költségtétel</th>
                        <th style="padding:5px 7px;text-align:left;color:#000000;width:130px;">Gyakoriság / alap</th>
                        <th style="padding:5px 7px;text-align:right;color:#000000;width:120px;">Éves összeg</th>
                        <th style="padding:5px 7px;text-align:right;color:#000000;width:110px;">Havi bontás</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr style="border-bottom:1px solid #d4d4d4;">
                        <td style="padding:5px 7px;font-weight:600;">Üzemanyag / töltés</td>
                        <td style="padding:5px 7px;font-size:9.5px;color:#333333;">${fmtNumSp(cs.annualKm)} km/év alapján</td>
                        <td style="padding:5px 7px;text-align:right;font-weight:600;white-space:nowrap;">${fmtFt(cm.annualFuelFt, ' Ft/év')}</td>
                        <td style="padding:5px 7px;text-align:right;font-weight:700;white-space:nowrap;">${fmtFt(cm.monthlyFuelFt, ' Ft/hó')}</td>
                      </tr>
                      ${cm.monthlyLoanFt > 0 ? `
                      <tr style="border-bottom:1px solid #d4d4d4;">
                        <td style="padding:5px 7px;font-weight:600;">Autóhitel / lízing törlesztő</td>
                        <td style="padding:5px 7px;font-size:9.5px;color:#333333;">${cs.loanTermMonths} hó, ${String(cs.loanRatePct).replace('.', ',')}%</td>
                        <td style="padding:5px 7px;text-align:right;font-weight:600;white-space:nowrap;">${fmtFt(cm.monthlyLoanFt * 12, ' Ft/év')}</td>
                        <td style="padding:5px 7px;text-align:right;font-weight:700;white-space:nowrap;">${fmtFt(cm.monthlyLoanFt, ' Ft/hó')}</td>
                      </tr>` : ''}
                      ${recurringRowsHtml}
                      <tr style="background:#f2f2f2;border-top:1.5px solid #000000;">
                        <td colspan="2" style="padding:5.5px 7px;font-weight:700;color:#000000;">Tényleges fenntartási kiadás összesen</td>
                        <td style="padding:5.5px 7px;text-align:right;font-weight:700;color:#000000;white-space:nowrap;">${fmtFt(cm.annualCashFt, ' Ft/év')}</td>
                        <td style="padding:5.5px 7px;text-align:right;font-weight:700;color:#000000;white-space:nowrap;">${fmtFt(cm.monthlyCashFt, ' Ft/hó')}</td>
                      </tr>
                      <tr style="background:#f8f8f8;border-top:1px solid #999999;">
                        <td colspan="2" style="padding:5px 7px;font-weight:600;color:#333333;">Teljes tulajdonlási költség (TCO, ${cm.depreciationExemptByAge ? '15 év felett értékvesztés nélkül' : `${String(cm.depreciationPctUsed).replace('.', ',')}% értékvesztéssel`})</td>
                        <td style="padding:5px 7px;text-align:right;font-weight:700;color:#000000;white-space:nowrap;">${fmtFt(cm.annualTcoFt, ' Ft/év')}</td>
                        <td style="padding:5px 7px;text-align:right;font-weight:700;color:#000000;white-space:nowrap;">${fmtFt(cm.monthlyTcoFt, ' Ft/hó')}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              `;
            })()}

            <!-- ELŐNÉZETI LÁBLÉC (nyomtatáskor a minden lapon ismétlődő lábléc veszi át a helyét) -->
            <div class="print-screen-footer" style="margin-top:10px;box-sizing:border-box;">
              ${screenFooterHtml}
            </div>

          </div>
        `;
      }

      // Tartalék nyomtatható előnézeti modál megnyitása (minden nyomtatott lapon ismétlődő lábléccel)
      function openPrintFallbackModal(triggerBrowserPrint = false) {
        const modal = document.getElementById('printFallbackModal');
        const content = document.getElementById('printFallbackContent');
        const clientDisplay = getDisplayClientName();
        const fixedFooterHtml = buildPrintFooterBarHtml(
          clientDisplay,
          `Program: ${APP_VERSION} | Adat: ${DATA_VERSION}`
        );
        content.innerHTML = `
          <table class="print-sheet-table">
            <tbody>
              <tr>
                <td>${buildPrintableReportHtml()}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td><div class="print-footer-spacer"></div></td>
              </tr>
            </tfoot>
          </table>
          <div class="print-fixed-footer">${fixedFooterHtml}</div>
        `;
        modal.classList.remove('hidden');
        if (triggerBrowserPrint) {
          requestAnimationFrame(() => {
            setTimeout(() => window.print(), 120);
          });
        }
      }

      document.getElementById('btnCloseFallbackModal').addEventListener('click', () => {
        document.getElementById('printFallbackModal').classList.add('hidden');
      });

      document.getElementById('btnFallbackWindowPrint').addEventListener('click', () => {
        window.print();
      });

      // Segédfüggvény: vektoros jelmagyarázat SVG a Megtakarítás grafikonhoz (pdfmake)
      function buildSavingsLegendSvgForPdf() {
        return `
          <svg xmlns="http://www.w3.org/2000/svg" width="760" height="16" viewBox="0 0 760 16">
            <line x1="0" y1="8" x2="18" y2="8" stroke="#000000" stroke-width="2.4" />
            <text x="23" y="11" font-family="Roboto" font-size="9.5" fill="#111111">Teljes megtakarítás</text>

            <line x1="126" y1="8" x2="144" y2="8" stroke="#4b5563" stroke-width="1.8" stroke-dasharray="5 3" />
            <text x="149" y="11" font-family="Roboto" font-size="9.5" fill="#111111">Nettó befizetett tőke</text>

            <line x1="258" y1="8" x2="276" y2="8" stroke="#444444" stroke-width="1.4" stroke-dasharray="2 3" />
            <text x="281" y="11" font-family="Roboto" font-size="9.5" fill="#111111">Optimista cél</text>

            <line x1="358" y1="8" x2="376" y2="8" stroke="#222222" stroke-width="1.5" stroke-dasharray="8 3 2 3" />
            <text x="381" y="11" font-family="Roboto" font-size="9.5" fill="#111111">Realista cél</text>

            <line x1="448" y1="8" x2="466" y2="8" stroke="#000000" stroke-width="1.7" stroke-dasharray="10 4" />
            <text x="471" y="11" font-family="Roboto" font-size="9.5" fill="#111111">Pesszimista cél</text>

            <polygon points="562,4 566,8 562,12 558,8" fill="#000000" stroke="#000000" stroke-width="1.2" />
            <text x="571" y="11" font-family="Roboto" font-size="9.5" fill="#111111">Eseti befizetés</text>

            <polygon points="658,4 662,8 658,12 654,8" fill="#ffffff" stroke="#000000" stroke-width="1.2" />
            <text x="667" y="11" font-family="Roboto" font-size="9.5" fill="#111111">Eseti kifizetés</text>
          </svg>
        `;
      }

      // Natív vektoros A4 PDF dokumentum-definíció építése (pdfmake: kijelölhető szöveg, vektoros táblázatok és SVG grafikon)
      function buildVectorPdfDocDefinition() {
        const totals = calculateTotals();
        const clientDisplay = getDisplayClientName();
        const nowDate = new Date();
        const todayDatePart = nowDate.toLocaleDateString('hu-HU', {
          year: 'numeric',
          month: 'long',
          day: 'numeric'
        });
        const todayTimePart = nowDate.toLocaleTimeString('hu-HU', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false
        });
        const todayStr = `${todayDatePart} ${todayTimePart}`;

        const fmtNumSp = (n) => Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
        const fmtFt = (n, suffix = ' Ft') => {
          const r = Math.round(Number(n) || 0);
          const absStr = Math.abs(r).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
          return `${r < 0 ? '−' : ''}${absStr}${suffix}`;
        };
        const fmtSignedFt = (n, suffix = ' Ft') => {
          const r = Math.round(Number(n) || 0);
          const absStr = Math.abs(r).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
          const sign = r > 0 ? '+' : r < 0 ? '−' : '';
          return `${sign}${absStr}${suffix}`;
        };
        const fmtPct1 = (n) => `${(Number(n) || 0).toFixed(1).replace('.', ',')}%`;
        const fmtIsoDate = (iso) => iso ? String(iso).replace(/-/g, '.') : '—';

        const MARITAL_LABELS = {
          egyedulallo: 'Egyedülálló',
          parkapcsolat: 'Párkapcsolatban él',
          hazas: 'Házas',
          elvalt: 'Elvált',
          ozvegy: 'Özvegy'
        };
        const OCCUPATION_LABELS = {
          alkalmazott: 'Alkalmazott',
          egyeni_vallalkozo: 'Egyéni vállalkozó',
          tarsas_vallalkozo: 'Társas vállalkozás tulajdonosa / vezetője',
          nyugdijas: 'Nyugdíjas',
          ostermelo: 'Őstermelő',
          megbizasi: 'Megbízási jogviszony / szabadúszó',
          ellatas: 'Ellátásban részesülő (pl. GYES/GYED)',
          egyeb: 'Egyéb'
        };
        const EMPLOYMENT_TYPE_LABELS = {
          hatarozatlan: 'Határozatlan idejű',
          hatarozott: 'Határozott idejű',
          kozoszolgalati: 'Közszolgálati jogviszony',
          megbizasi: 'Megbízási jogviszony',
          egyeb: 'Egyéb'
        };
        const NOTICE_LABELS = { igen: 'Igen', nem: 'Nem' };
        const EDUCATION_LABELS = {
          altalanos: 'Általános iskola',
          szakmunkas: 'Szakmunkásképző / Szakiskola',
          erettsegi: 'Gimnázium / Szakközépiskola (Érettségi)',
          felso_szakkepzes: 'Felsőfokú szakképzés',
          foiskola_bsc: 'Főiskola / Alapképzés (BSc/BA)',
          egyetem_msc: 'Egyetem / Mesterképzés (MSc/MA)',
          doktori: 'Doktori fokozat (PhD/DLA)'
        };
        const RATE_PERIOD_LABELS = {
          fixed_all: 'Végig fix',
          fixed_10: '10 évig fix',
          fixed_5: '5 évig fix'
        };

        const marginPt = 22.68; // 8 mm nyomtatóbiztos margó

        const kpiCardLayout = {
          hLineWidth: () => 1.5,
          vLineWidth: () => 1.5,
          hLineColor: () => '#000000',
          vLineColor: () => '#000000',
          paddingLeft: () => 6.5,
          paddingRight: () => 6.5,
          paddingTop: () => 5.5,
          paddingBottom: () => 5.5
        };

        const boxCardLayout = {
          hLineWidth: () => 0.75,
          vLineWidth: () => 0.75,
          hLineColor: () => '#999999',
          vLineColor: () => '#999999',
          paddingLeft: () => 6.5,
          paddingRight: () => 6.5,
          paddingTop: () => 5,
          paddingBottom: () => 5
        };

        const dataTableLayout = {
          hLineWidth: (i, node) => {
            if (i === 0 || i === node.table.body.length) return 0.75;
            if (i === 1) return 0.75;
            if (i === 2) return 0.75;
            return 0.5;
          },
          vLineWidth: (i, node) => (i === 0 || i === node.table.widths.length) ? 0.75 : 0,
          hLineColor: (i, node) => {
            if (i === 0 || i === node.table.body.length || i === 1) return '#999999';
            if (i === 2) return '#b5b5b5';
            return '#d4d4d4';
          },
          vLineColor: () => '#999999',
          paddingLeft: () => 5.5,
          paddingRight: () => 5.5,
          paddingTop: () => 3.5,
          paddingBottom: () => 3.5
        };

        const sectionHeadingBlock = (num, title, rightMeta = '', pageBreakBefore = false) => ({
          ...(pageBreakBefore ? { pageBreak: 'before' } : {}),
          margin: [0, pageBreakBefore ? 0 : 4, 0, 6],
          table: {
            widths: ['*', 'auto'],
            body: [[
              { text: `${num}. ${title}`, fontSize: 10.5, bold: true, color: '#000000' },
              { text: rightMeta || '', fontSize: 8.5, color: '#333333', alignment: 'right', margin: [8, 1.5, 0, 0] }
            ]]
          },
          layout: {
            hLineWidth: (i) => (i === 1 ? 1.5 : 0),
            vLineWidth: () => 0,
            hLineColor: () => '#000000',
            paddingLeft: () => 0,
            paddingRight: () => 0,
            paddingTop: () => 0,
            paddingBottom: () => 3
          }
        });

        const buildEqualHeightCardRow = (cardCells, widths, { lineWidth = 0.75, lineColor = '#999999', padX = 6.5, padY = 5, gap = 6, minHeight = null, margin = [0, 0, 0, 8] } = {}) => {
          const tableWidths = [];
          const rowCells = [];
          cardCells.forEach((cell, idx) => {
            if (idx > 0) {
              tableWidths.push(gap);
              rowCells.push({ text: '', border: [false, false, false, false] });
            }
            tableWidths.push(widths[idx] || '*');
            rowCells.push({ ...cell, border: [true, true, true, true] });
          });
          return {
            unbreakable: true,
            margin,
            table: {
              widths: tableWidths,
              ...(minHeight ? { heights: [minHeight] } : {}),
              dontBreakRows: true,
              body: [rowCells]
            },
            layout: {
              hLineWidth: () => lineWidth,
              vLineWidth: () => lineWidth,
              hLineColor: () => lineColor,
              vLineColor: () => lineColor,
              paddingLeft: (colIdx) => (colIdx % 2 === 1 ? 0 : padX),
              paddingRight: (colIdx) => (colIdx % 2 === 1 ? 0 : padX),
              paddingTop: () => padY,
              paddingBottom: () => padY
            }
          };
        };

        const buildKpiRow = (cards, minHeight = 52) => buildEqualHeightCardRow(
          cards.map(stackItems => ({ stack: stackItems })),
          cards.map(() => '*'),
          { lineWidth: 1.5, lineColor: '#000000', padX: 6.5, padY: 5.5, gap: 6, minHeight, margin: [0, 0, 0, 8] }
        );

        const content = [];

        // ════════════════════════════════════════════════════════════════
        // NYOMTATÓBARÁT FEJLÉC
        // ════════════════════════════════════════════════════════════════
        content.push({
          margin: [0, 0, 0, 10],
          table: {
            widths: ['*', 'auto'],
            body: [[
              {
                stack: [
                  { text: 'PÉNZÜGYI TERVEZŐ – ÖSSZEFOGLALÓ KIMUTATÁS', fontSize: 7.5, bold: true, color: '#444444', characterSpacing: 0.5, margin: [0, 0, 0, 5] },
                  { text: clientDisplay, fontSize: 17, bold: true, color: '#000000', margin: [0, 0, 0, 2] }
                ]
              },
              {
                stack: [
                  { text: [{ text: 'Készült: ', bold: true, color: '#000000' }, { text: todayStr, color: '#333333' }], fontSize: 8, alignment: 'right', margin: [0, 9, 0, 2] },
                  { text: [{ text: 'Verzió: ', bold: true, color: '#000000' }, { text: `Program ${APP_VERSION} | Adat ${DATA_VERSION}`, color: '#333333' }], fontSize: 8, alignment: 'right' }
                ]
              }
            ]]
          },
          layout: {
            hLineWidth: (i) => (i === 1 ? 2 : 0),
            vLineWidth: () => 0,
            hLineColor: () => '#000000',
            paddingLeft: () => 0,
            paddingRight: () => 0,
            paddingTop: () => 0,
            paddingBottom: () => 8
          }
        });

        // ════════════════════════════════════════════════════════════════
        // 1. SZEKCIÓ: ADATOK
        // ════════════════════════════════════════════════════════════════
        const plannedCount = Math.max(0, parseInt(clientData.plannedChildrenCount, 10) || 0);
        const plannedList = Array.isArray(clientData.plannedChildren) ? clientData.plannedChildren.slice(0, plannedCount) : [];
        const plannedParts = plannedList
          .map((ch) => (ch && ch.plannedYear ? String(ch.plannedYear) : ''))
          .filter(Boolean);
        const plannedSummary = plannedCount === 0
          ? '0'
          : (plannedParts.length > 0 ? `${plannedCount} (${plannedParts.join(', ')})` : `${plannedCount}`);

        const existingCount = Math.max(0, parseInt(clientData.childrenCount, 10) || 0);
        const existingList = Array.isArray(clientData.children) ? clientData.children.slice(0, existingCount) : [];
        const existingParts = existingList
          .map((ch) => {
            if (!ch) return '';
            const yr = ch.birthYear ? String(ch.birthYear) : '';
            const nm = (ch.name || '').trim();
            return [yr, nm].filter(Boolean).join(' ');
          })
          .filter(Boolean);
        const existingSummary = existingCount === 0
          ? '0'
          : (existingParts.length > 0 ? `${existingCount} (${existingParts.join(', ')})` : `${existingCount}`);

        const notesTrimmed = (clientData.notes || '').trim();
        const adatokBody = [
          [
            { text: 'Teljes név', bold: true, color: '#333333', fillColor: '#f3f4f6' },
            { text: (clientData.fullName || '').trim() || '—', bold: true, color: '#000000' }
          ],
          [
            { text: 'Születési dátum', bold: true, color: '#333333', fillColor: '#f3f4f6' },
            { text: fmtIsoDate(clientData.birthDate), bold: true, color: '#000000' }
          ],
          [
            { text: 'Családi állapot', bold: true, color: '#333333', fillColor: '#f3f4f6' },
            { text: MARITAL_LABELS[clientData.maritalStatus] || '—' }
          ],
          [
            { text: 'Foglalkozás', bold: true, color: '#333333', fillColor: '#f3f4f6' },
            { text: OCCUPATION_LABELS[clientData.occupation] || '—' }
          ],
          [
            { text: 'Munkaviszony kezdete', bold: true, color: '#333333', fillColor: '#f3f4f6' },
            { text: fmtIsoDate(clientData.employmentStartDate) }
          ],
          [
            { text: 'Munkaviszony típusa', bold: true, color: '#333333', fillColor: '#f3f4f6' },
            { text: EMPLOYMENT_TYPE_LABELS[clientData.employmentType] || '—' }
          ],
          [
            { text: 'Felmondás alatt áll?', bold: true, color: '#333333', fillColor: '#f3f4f6' },
            { text: NOTICE_LABELS[clientData.noticePeriod] || '—' }
          ],
          [
            { text: 'Iskolai végzettség', bold: true, color: '#333333', fillColor: '#f3f4f6' },
            { text: EDUCATION_LABELS[clientData.education] || '—' }
          ],
          [
            { text: 'Meglévő gyermekek', bold: true, color: '#333333', fillColor: '#f3f4f6' },
            { text: existingSummary }
          ],
          [
            { text: 'Tervezett gyermekek', bold: true, color: '#333333', fillColor: '#f3f4f6' },
            { text: plannedSummary }
          ]
        ];
        if (notesTrimmed) {
          adatokBody.push([
            { text: 'Megjegyzések', bold: true, color: '#333333', fillColor: '#f3f4f6' },
            { text: notesTrimmed, color: '#111111' }
          ]);
        }

        content.push({
          unbreakable: true,
          margin: [0, 0, 0, 10],
          stack: [
            sectionHeadingBlock('1', 'Adatok – Ügyfél személyes adatai'),
            {
              fontSize: 8.2,
              table: {
                widths: ['32%', '68%'],
                dontBreakRows: true,
                body: adatokBody
              },
              layout: {
                hLineWidth: (i, node) => (i === 0 || i === node.table.body.length) ? 0.75 : 0.5,
                vLineWidth: (i, node) => (i === 0 || i === node.table.widths.length) ? 0.75 : 0.5,
                hLineColor: (i, node) => (i === 0 || i === node.table.body.length) ? '#999999' : '#cccccc',
                vLineColor: (i, node) => (i === 0 || i === node.table.widths.length) ? '#999999' : '#cccccc',
                paddingLeft: () => 5.5,
                paddingRight: () => 5.5,
                paddingTop: () => 3.5,
                paddingBottom: () => 3.5
              }
            }
          ]
        });

        // ════════════════════════════════════════════════════════════════
        // 2. SZEKCIÓ: BEVÉTEL ÉS KIADÁS TERVEZŐ
        // ════════════════════════════════════════════════════════════════
        content.push({
          pageBreak: 'before',
          unbreakable: true,
          stack: [
            sectionHeadingBlock('2', 'Bevétel és kiadás tervező', '', false),
            buildKpiRow([
              [
                { text: '1. Havi bevétel', fontSize: 7.5, bold: true, color: '#444444' },
                { text: formatEft(totals.totalIncome), fontSize: 12.5, bold: true, color: '#000000', margin: [0, 3, 0, 0] },
                ...(totals.inactiveIncomeCount > 0 ? [{ text: `Figyelem: ${totals.inactiveIncomeCount} bevételi tétel kikapcsolva.`, fontSize: 7, bold: true, color: '#222222', margin: [0, 3, 0, 0] }] : [])
              ],
              [
                { text: '2. Havi kiadás', fontSize: 7.5, bold: true, color: '#444444' },
                { text: formatEft(totals.totalExpense), fontSize: 12.5, bold: true, color: '#000000', margin: [0, 3, 0, 0] },
                { text: [{ text: 'Rendszeres befektetés: ', color: '#333333' }, { text: formatEft(totals.monthlySavingsGoalEft), bold: true, color: '#000000' }], fontSize: 6.8, margin: [0, 3, 0, 0] },
                { text: [{ text: 'Hónapban elköltve: ', color: '#333333' }, { text: formatEft(totals.monthlyRegularExpense), bold: true, color: '#000000' }], fontSize: 6.8, margin: [0, 1, 0, 0] },
                { text: [{ text: 'Perselybe tenni későbbre: ', color: '#333333' }, { text: formatEft(totals.sinkingFundExpense), bold: true, color: '#000000' }], fontSize: 6.8, margin: [0, 1, 0, 0] }
              ],
              [
                { text: '3. Havi szabad egyenleg', fontSize: 7.5, bold: true, color: '#111111' },
                { text: formatSignedEft(totals.freeAfterSavingsGoal), fontSize: 12.5, bold: true, color: '#000000', margin: [0, 3, 0, 0] },
                { text: 'Ennyi hibát bír el a kiadási terv', fontSize: 6.8, color: '#444444', margin: [0, 2.5, 0, 0] },
                ...(totals.inactiveExpenseCount > 0 ? [{ text: `Figyelem: ${totals.inactiveExpenseCount} kiadási tétel kikapcsolva.`, fontSize: 7, bold: true, color: '#222222', margin: [0, 3.5, 0, 0] }] : [])
              ]
            ], 66)
          ]
        });

        // Bevételek tábla
        const incomeTableBody = [
          [
            { text: 'Bevételek (eFt)', colSpan: 5, bold: true, fontSize: 9, color: '#000000', fillColor: '#f3f4f6' }, {}, {}, {}, {},
            { text: `Összesen: ${formatEft(totals.totalIncome)}`, colSpan: 2, bold: true, fontSize: 8.5, color: '#000000', alignment: 'right', fillColor: '#f3f4f6' }, {}
          ],
          [
            { text: 'BEVÉTEL MEGNEVEZÉSE', fontSize: 7, bold: true, color: '#333333' },
            { text: 'GYAKORISÁG', fontSize: 7, bold: true, color: '#333333' },
            { text: 'TERV', fontSize: 7, bold: true, color: '#333333', alignment: 'right' },
            { text: 'TÉNY', fontSize: 7, bold: true, color: '#333333', alignment: 'right' },
            { text: 'HAVI TERV', fontSize: 7, bold: true, color: '#333333', alignment: 'right' },
            { text: 'BANKI ELFOGADÁS', fontSize: 7, bold: true, color: '#333333' },
            { text: 'MEGJEGYZÉS', fontSize: 7, bold: true, color: '#333333' }
          ]
        ];
        if (appState.incomes.length === 0) {
          incomeTableBody.push([
            { text: 'Nincs rögzített bevételi tétel.', colSpan: 7, alignment: 'center', italics: true, color: '#555555', fontSize: 8 }, {}, {}, {}, {}, {}, {}
          ]);
        } else {
          appState.incomes.forEach(inc => {
            const isAct = Boolean(inc.enabled);
            const tCol = isAct ? '#000000' : '#888888';
            const periodAmt = inc.periodAmount !== undefined ? inc.periodAmount : inc.amount;
            const freqLabel = getFrequencyLabel(inc.frequency);
            const actualStr = (inc.actual !== null && inc.actual !== undefined) ? formatEft(inc.actual) : '—';
            const incVar = computeVarianceMeta(periodAmt, inc.actual, 'income', inc.frequency);
            const dec = !isAct ? 'lineThrough' : undefined;
            const isBankAccepted = inc.bankAccepted !== false;
            const bankStatusText = isBankAccepted ? 'Banki elfogadott' : 'Bank nem fogadja el';
            incomeTableBody.push([
              { text: inc.name || 'Névtelen bevétel', bold: true, color: tCol, decoration: dec },
              { text: freqLabel, color: isAct ? '#333333' : '#888888', decoration: dec, noWrap: true },
              { text: formatEft(periodAmt), bold: true, alignment: 'right', color: tCol, decoration: dec, noWrap: true },
              { text: actualStr, bold: isAct && incVar.tone !== 'empty', alignment: 'right', color: !isAct ? '#888888' : (incVar.tone === 'empty' ? '#666666' : '#000000'), decoration: dec, noWrap: true },
              { text: normalizeFrequency(inc.frequency) === 'monthly' ? '' : formatEft(inc.amount), bold: true, alignment: 'right', color: tCol, decoration: dec, noWrap: true },
              { text: bankStatusText, fontSize: 7.2, bold: !isBankAccepted, color: isAct ? '#111111' : '#888888', decoration: dec, noWrap: true },
              { text: inc.note || '—', fontSize: 7.5, color: isAct ? '#333333' : '#888888', decoration: dec }
            ]);
          });
        }
        content.push({
          margin: [0, 0, 0, 8],
          fontSize: 8,
          table: {
            headerRows: 2,
            dontBreakRows: true,
            keepWithHeaderRows: 1,
            widths: [110, 48, 44, 44, 44, 76, '*'],
            body: incomeTableBody
          },
          layout: dataTableLayout
        });

        // Kiadások fejléc + csoporttáblák
        content.push({
          margin: [0, 0, 0, 5],
          table: {
            widths: ['*', 'auto'],
            body: [[
              { text: 'Kiadások (eFt)', fontSize: 9, bold: true, color: '#000000' },
              { text: `Aktív kiadások összesen: ${formatEft(totals.totalExpense)}`, fontSize: 8.5, bold: true, color: '#000000', alignment: 'right' }
            ]]
          },
          layout: {
            hLineWidth: (i) => (i === 1 ? 1.2 : 0),
            vLineWidth: () => 0,
            hLineColor: () => '#222222',
            paddingLeft: () => 0,
            paddingRight: () => 0,
            paddingTop: () => 0,
            paddingBottom: () => 2.5
          }
        });

        // Fix első kiadási elem: Rendszeres befektetés
        const pdfSavingsActualStr = (appState.monthlySavingsGoalActual !== null && appState.monthlySavingsGoalActual !== undefined)
          ? formatEft(appState.monthlySavingsGoalActual)
          : '—';
        const pdfSavingsVar = computeVarianceMeta(totals.monthlySavingsGoalEft, appState.monthlySavingsGoalActual, 'savings', 'monthly');
        content.push({
          margin: [0, 0, 0, 7],
          fontSize: 8,
          table: {
            headerRows: 1,
            dontBreakRows: true,
            widths: [122, 54, 48, 48, 48, '*'],
            body: [
              [
                { text: 'MEGNEVEZÉS', fontSize: 7, bold: true, color: '#333333', fillColor: '#f3f4f6' },
                { text: 'GYAKORISÁG', fontSize: 7, bold: true, color: '#333333', fillColor: '#f3f4f6' },
                { text: 'TERV', fontSize: 7, bold: true, color: '#333333', alignment: 'right', fillColor: '#f3f4f6' },
                { text: 'TÉNY', fontSize: 7, bold: true, color: '#333333', alignment: 'right', fillColor: '#f3f4f6' },
                { text: 'HAVI TERV', fontSize: 7, bold: true, color: '#333333', alignment: 'right', fillColor: '#f3f4f6' },
                { text: 'MEGJEGYZÉS', fontSize: 7, bold: true, color: '#333333', fillColor: '#f3f4f6' }
              ],
              [
                { text: 'Rendszeres befektetés', bold: true, color: '#000000' },
                { text: 'Havi', color: '#333333', noWrap: true },
                { text: formatEft(totals.monthlySavingsGoalEft), bold: true, alignment: 'right', color: '#000000', noWrap: true },
                { text: pdfSavingsActualStr, bold: pdfSavingsVar.tone !== 'empty', alignment: 'right', color: pdfSavingsVar.tone === 'empty' ? '#666666' : '#000000', noWrap: true },
                { text: '', alignment: 'right', noWrap: true },
                { text: appState.monthlySavingsGoalNote || '—', fontSize: 7.5, color: '#333333' }
              ]
            ]
          },
          layout: {
            ...dataTableLayout,
            hLineWidth: (i, node) => (i === 0 || i === node.table.body.length ? 1.2 : 0.75),
            vLineWidth: (i, node) => (i === 0 || i === node.table.widths.length ? 1.2 : 0.5),
            hLineColor: (i, node) => (i === 0 || i === node.table.body.length ? '#222222' : '#999999'),
            vLineColor: (i, node) => (i === 0 || i === node.table.widths.length ? '#222222' : '#cccccc')
          }
        });

        if (appState.expenseGroups.length === 0) {
          content.push({
            margin: [0, 0, 0, 8],
            table: {
              widths: ['*'],
              body: [[{ text: 'Nincs rögzített kiadási csoport.', alignment: 'center', color: '#555555', fontSize: 8 }]]
            },
            layout: boxCardLayout
          });
        } else {
          appState.expenseGroups.forEach((grp, idx) => {
            const gs = totals.groupSummaries[idx];
            const isGrpAct = Boolean(grp.enabled);
            const grpHeaderText = formatExpenseGroupHeaderText(gs || { name: grp.name || 'Névtelen csoport', sum: 0, actualSum: 0, actualFilledCount: 0 });
            const grpTitle = `${grpHeaderText}${!isGrpAct ? '  [Inaktív csoport]' : ''}`;
            const grpBody = [
              [{ text: grpTitle, colSpan: 6, bold: true, fontSize: 8.8, color: '#000000', fillColor: '#f3f4f6' }, {}, {}, {}, {}, {}],
              [
                { text: 'MEGNEVEZÉS', fontSize: 7, bold: true, color: '#333333' },
                { text: 'GYAKORISÁG', fontSize: 7, bold: true, color: '#333333' },
                { text: 'TERV', fontSize: 7, bold: true, color: '#333333', alignment: 'right' },
                { text: 'TÉNY', fontSize: 7, bold: true, color: '#333333', alignment: 'right' },
                { text: 'HAVI TERV', fontSize: 7, bold: true, color: '#333333', alignment: 'right' },
                { text: 'MEGJEGYZÉS', fontSize: 7, bold: true, color: '#333333' }
              ]
            ];
            if (grp.items.length === 0) {
              grpBody.push([
                { text: 'Nincs tétel ebben a csoportban.', colSpan: 6, alignment: 'center', italics: true, color: '#666666', fontSize: 7.8 }, {}, {}, {}, {}, {}
              ]);
            } else {
              grp.items.forEach(exp => {
                const effAct = isGrpAct && Boolean(exp.enabled);
                const tCol = effAct ? '#000000' : '#888888';
                const periodAmt = exp.periodAmount !== undefined ? exp.periodAmount : exp.amount;
                const freqLabel = getFrequencyLabel(exp.frequency);
                const actualStr = (exp.actual !== null && exp.actual !== undefined) ? formatEft(exp.actual) : '—';
                const expVar = computeVarianceMeta(periodAmt, exp.actual, 'expense', exp.frequency);
                const dec = !effAct ? 'lineThrough' : undefined;
                grpBody.push([
                  { text: exp.name || 'Névtelen kiadás', bold: true, color: tCol, decoration: dec },
                  { text: freqLabel, color: effAct ? '#333333' : '#888888', decoration: dec, noWrap: true },
                  { text: formatEft(periodAmt), bold: true, alignment: 'right', color: tCol, decoration: dec, noWrap: true },
                  { text: actualStr, bold: effAct && expVar.tone !== 'empty', alignment: 'right', color: !effAct ? '#888888' : (expVar.tone === 'empty' ? '#666666' : '#000000'), decoration: dec, noWrap: true },
                  { text: normalizeFrequency(exp.frequency) === 'monthly' ? '' : formatEft(exp.amount), bold: true, alignment: 'right', color: tCol, decoration: dec, noWrap: true },
                  { text: exp.note || '—', fontSize: 7.5, color: effAct ? '#333333' : '#888888', decoration: dec }
                ]);
              });
            }
            content.push({
              margin: [0, 0, 0, 7],
              fontSize: 8,
              table: {
                headerRows: 2,
                dontBreakRows: true,
                keepWithHeaderRows: 1,
                widths: [122, 54, 48, 48, 48, '*'],
                body: grpBody
              },
              layout: dataTableLayout
            });
          });
        }

        // ════════════════════════════════════════════════════════════════
        // 3. SZEKCIÓ: MEGTAKARÍTÁS TERVEZŐ (ÚJ OLDALON)
        // ════════════════════════════════════════════════════════════════
        const savReport = window.MegtakaritasModule && typeof window.MegtakaritasModule.getReportData === 'function'
          ? window.MegtakaritasModule.getReportData()
          : null;

        if (savReport && savReport.sim) {
          const ms = savReport.state;
          const sim = savReport.sim;
          const goalMftStr = `${(Number(ms.basePropertyPriceM) || 0).toFixed(1).replace('.', ',')} MFt`;
          const goalName = (ms.savingsGoalName || '').trim();
          const depEft = Math.round((sim.totalOneTimeDeposit || 0) / 1000);
          const witEft = Math.round((sim.totalOneTimeWithdrawal || 0) / 1000);
          const hasOneTimeKpi = depEft > 0 || witEft > 0;

          const yrs = Math.floor(sim.totalMonths / 12);
          const remM = sim.totalMonths % 12;
          const durationStr = yrs > 0 && remM > 0
            ? `${yrs} év ${remM} hó (${sim.totalMonths} hó)`
            : yrs > 0
              ? `${yrs} év (${sim.totalMonths} hó)`
              : `${sim.totalMonths} hó`;

          const lastIdx = Math.max(0, (sim.metaPoints || []).length - 1);
          const lastPt = sim.metaPoints[lastIdx] || {};
          const lastBalance = sim.balanceSeries[lastIdx] || 0;
          const lastPrincipal = sim.principalSeries[lastIdx] || 0;
          const lastOpt = sim.optimisticTargetSeries[lastIdx] || 0;
          const lastReal = sim.realisticTargetSeries[lastIdx] || 0;
          const lastPess = sim.pessimisticTargetSeries[lastIdx] || 0;
          const fmtInfRateShort = (r) => {
            const num = Number(r) || 0;
            return `${Number.isInteger(num) ? String(num) : num.toFixed(1).replace('.', ',')}%`;
          };
          const fmtGoalCov = (targetFt) => {
            if (!(targetFt > 0)) return '—';
            const pctInt = Math.round((sim.finalBalance / targetFt) * 100);
            const diffFt = sim.finalBalance - targetFt;
            const absMft1 = Math.round((Math.abs(diffFt) / 1000000) * 10) / 10;
            const absMftStr = absMft1.toFixed(1).replace('.', ',');
            if (diffFt < 0) return `${pctInt}% teljesült, ${absMftStr} MFt hiányzik`;
            return absMft1 > 0 ? `${pctInt}% teljesült, ${absMftStr} MFt többlet` : `${pctInt}% teljesült`;
          };
          const goalCovOptStr = fmtGoalCov(lastOpt);
          const goalCovRealStr = fmtGoalCov(lastReal);
          const goalCovPessStr = fmtGoalCov(lastPess);
          const lastInterestLabel = lastPt.isCreditMonth ? 'Jóváírt kamat' : 'Gyűlő kamat';
          const lastInterestVal = lastPt.isCreditMonth
            ? fmtSignedFt(lastPt.creditedThisMonth)
            : (lastPt.accruedUncreditedInterest > 0.5 ? fmtSignedFt(lastPt.accruedUncreditedInterest) : '—');
          const lastOneTimeParts = [];
          if (lastPt.oneTimeDepositFt > 0) lastOneTimeParts.push(`+${fmtNumSp(lastPt.oneTimeDepositFt / 1000)} eFt`);
          if (lastPt.oneTimeWithdrawalFt > 0) lastOneTimeParts.push(`−${fmtNumSp(lastPt.oneTimeWithdrawalFt / 1000)} eFt`);
          const lastOneTimeStr = lastOneTimeParts.length ? lastOneTimeParts.join(' / ') : '—';

          const periodDropdownLabels = {
            1: '1 hó (havi)',
            3: '3 hó (negyedéves)',
            6: '6 hó (féléves)',
            12: '12 hó (éves)'
          };

          content.push({
            pageBreak: 'before',
            unbreakable: true,
            stack: [
              sectionHeadingBlock('3', 'Megtakarítás tervező', '', false),
              buildKpiRow([
                [
                  { text: '1. Megtakarítási cél', fontSize: 7.5, bold: true, color: '#444444' },
                  { text: [{ text: `${goalMftStr} `, fontSize: 12.5, bold: true, color: '#000000' }, { text: '(jelenértéken)', fontSize: 7.5, bold: false, color: '#444444' }], margin: [0, 3, 0, 0] },
                  ...(goalName ? [{ text: goalName, fontSize: 8.5, bold: true, color: '#000000', margin: [0, 4, 0, 0] }] : [])
                ],
                [
                  { text: `2. Várható megtakarítás (${savReport.endLabel})`, fontSize: 7.5, bold: true, color: '#222222' },
                  { text: fmtFt(sim.finalBalance), fontSize: 12.5, bold: true, color: '#000000', margin: [0, 3, 0, 0] },
                  { text: [{ text: 'Nettó befizetett tőke: ', color: '#333333' }, { text: fmtFt(sim.finalPrincipal), bold: true, color: '#000000' }], fontSize: 7.2, margin: [0, 4, 0, 0] },
                  { text: [{ text: 'Megtermelt hozam: ', color: '#333333' }, { text: fmtSignedFt(sim.totalCreditedInterest), bold: true, color: '#000000' }], fontSize: 7.2, margin: [0, 1, 0, 0] }
                ],
                [
                  { text: '3. Cél teljesülése', fontSize: 7.5, bold: true, color: '#444444' },
                  { text: [{ text: `Optimista (${fmtInfRateShort(ms.inflationRates.optimistic)}): `, color: '#333333' }, { text: goalCovOptStr, bold: true, color: '#000000' }], fontSize: 6.6, lineHeight: 1.15, margin: [0, 3.5, 0, 0] },
                  { text: [{ text: `Realista (${fmtInfRateShort(ms.inflationRates.realistic)}): `, color: '#333333' }, { text: goalCovRealStr, bold: true, color: '#000000' }], fontSize: 6.6, lineHeight: 1.15, margin: [0, 1.8, 0, 0] },
                  { text: [{ text: `Pesszimista (${fmtInfRateShort(ms.inflationRates.pessimistic)}): `, color: '#333333' }, { text: goalCovPessStr, bold: true, color: '#000000' }], fontSize: 6.6, lineHeight: 1.15, margin: [0, 1.8, 0, 0] }
                ],
                [
                  { text: '4. Eseti be- és kifizetések', fontSize: 7.5, bold: true, color: '#444444' },
                  hasOneTimeKpi
                    ? { text: [{ text: `+${fmtNumSp(depEft)} / −${fmtNumSp(witEft)} `, fontSize: 11.5, bold: true, color: '#000000' }, { text: 'eFt', fontSize: 8.5, bold: true, color: '#444444' }], margin: [0, 3, 0, 0] }
                    : { text: '—', fontSize: 12.5, bold: true, color: '#000000', margin: [0, 3, 0, 0] }
                ]
              ], 68)
            ]
          });

          // Vektoros grafikon blokk
          const chartSvgStr = buildSavingsChartSvgForPdf(sim, 'Roboto', clientData.birthDate);
          const legendSvgStr = buildSavingsLegendSvgForPdf();
          const statCell = (label, val, fillColor, emphasized = false) => ({
            fillColor,
            stack: [
              { text: label, fontSize: emphasized ? 7.1 : 6.8, bold: emphasized, color: emphasized ? '#111111' : '#444444' },
              { text: val, fontSize: emphasized ? 8.8 : 8, bold: true, color: '#000000', margin: [0, 1, 0, 0] }
            ]
          });

          content.push({
            unbreakable: true,
            margin: [0, 0, 0, 8],
            table: {
              widths: ['*'],
              body: [[{
                stack: [
                  { text: `Megtakarítási egyenleg és befizetett tőke alakulása (${savReport.startLabel} – ${savReport.endLabel})`, fontSize: 9, bold: true, color: '#000000' },
                  { text: savReport.subtitleText || '', fontSize: 7.5, color: '#444444', margin: [0, 1.5, 0, 4] },
                  { svg: legendSvgStr, width: 534, margin: [0, 0, 0, 4] },
                  {
                    margin: [0, 0, 0, 5],
                    table: {
                      widths: ['*', '*', '*', '*'],
                      body: [
                        [
                          statCell('Teljes megtakarítás', fmtFt(lastBalance), '#ebebeb', true),
                          statCell('Eseti be- / kifizetés', lastOneTimeStr, '#f8f8f8'),
                          statCell('Nettó befizetett tőke', fmtFt(lastPrincipal), '#f8f8f8'),
                          statCell(lastInterestLabel, lastInterestVal, '#f8f8f8')
                        ],
                        [
                          statCell('Időpont (Záró)', lastPt.label || savReport.endLabel, '#ffffff'),
                          statCell(`Optimista cél (${fmtPct1(ms.inflationRates.optimistic)})`, fmtFt(lastOpt), '#ffffff'),
                          statCell(`Realista cél (${fmtPct1(ms.inflationRates.realistic)})`, fmtFt(lastReal), '#ffffff'),
                          statCell(`Pesszimista cél (${fmtPct1(ms.inflationRates.pessimistic)})`, fmtFt(lastPess), '#ffffff')
                        ]
                      ]
                    },
                    layout: {
                      hLineWidth: () => 0.5,
                      vLineWidth: () => 0.5,
                      hLineColor: () => '#cccccc',
                      vLineColor: () => '#cccccc',
                      paddingLeft: () => 5,
                      paddingRight: () => 5,
                      paddingTop: () => 3,
                      paddingBottom: () => 3
                    }
                  },
                  ...(chartSvgStr ? [{ svg: chartSvgStr, width: 534 }] : []),
                  {
                    margin: [0, 4, 0, 0],
                    table: {
                      widths: ['*', 'auto'],
                      body: [[
                        { text: '* A lépcsős emelkedések a kamatjóváírásokat jelzik.', fontSize: 6.8, color: '#444444' },
                        { text: savReport.footerLabel || '', fontSize: 6.8, bold: true, color: '#111111', alignment: 'right' }
                      ]]
                    },
                    layout: {
                      hLineWidth: (i) => (i === 0 ? 0.5 : 0),
                      vLineWidth: () => 0,
                      hLineColor: () => '#d4d4d4',
                      paddingLeft: () => 0,
                      paddingRight: () => 0,
                      paddingTop: () => 3,
                      paddingBottom: () => 0
                    }
                  }
                ]
              }]]
            },
            layout: boxCardLayout
          });

          // 4 paraméter kártya (azonos dinamikus magassággal)
          const paramCardCell = (title, lines) => ({
            stack: [
              { text: title, fontSize: 8, bold: true, color: '#000000', margin: [0, 0, 0, 4] },
              ...lines.map(([k, v]) => ({
                text: [{ text: `${k}: `, color: '#333333' }, { text: v, bold: true, color: '#000000' }],
                fontSize: 7.4,
                margin: [0, 0, 0, 1.5]
              }))
            ]
          });

          content.push(buildEqualHeightCardRow([
            paramCardCell('Megtakarítás időtartama', [
              ['Kezdete', savReport.startLabel],
              ['Vége', savReport.endLabel],
              ['Futamidő', durationStr]
            ]),
            paramCardCell('Befizetések', [
              [`Kezdőtőke (${savReport.startLabel})`, fmtFt(ms.initialCapital)],
              ['Havi befizetés', fmtFt(ms.monthlyDeposit)]
            ]),
            paramCardCell('Hozam és kamatperiódus', [
              ['Éves hozam', fmtPct1(ms.annualRate)],
              ['Kamat periódusa', periodDropdownLabels[ms.interestPeriodMonths] || `${ms.interestPeriodMonths} hó`],
              ['Első forduló', savReport.firstCreditLabel]
            ]),
            paramCardCell('Infláció', [
              ['Optimista', fmtPct1(ms.inflationRates.optimistic)],
              ['Realista', fmtPct1(ms.inflationRates.realistic)],
              ['Pesszimista', fmtPct1(ms.inflationRates.pessimistic)]
            ])
          ], ['*', '*', '*', '*'], { minHeight: 56, margin: [0, 0, 0, 8] }));

          // Eseti be- és kifizetések tábla
          const savStartAbs = ms.startYear * 12 + (ms.startMonth - 1);
          const savEndAbs = ms.endYear * 12 + (ms.endMonth - 1);
          const oneTimeTableBody = [
            [{ text: 'Eseti be- és kifizetések (eFt)', colSpan: 3, bold: true, fontSize: 8.8, color: '#000000', fillColor: '#f3f4f6' }, {}, {}],
            [
              { text: 'IDŐPONT', fontSize: 7, bold: true, color: '#333333' },
              { text: 'TÍPUS', fontSize: 7, bold: true, color: '#333333' },
              { text: 'ÖSSZEG (EFT)', fontSize: 7, bold: true, color: '#333333', alignment: 'right' }
            ]
          ];
          if (!ms.oneTimeItems || ms.oneTimeItems.length === 0) {
            oneTimeTableBody.push([
              { text: 'Nincs eseti be- vagy kifizetés rögzítve', colSpan: 3, alignment: 'center', italics: true, color: '#555555', fontSize: 8 }, {}, {}
            ]);
          } else {
            ms.oneTimeItems.forEach(item => {
              const isAct = item.enabled !== false;
              const isWit = item.type === 'withdrawal';
              const itemAbs = item.year * 12 + (item.month - 1);
              const isOutOfRange = itemAbs < savStartAbs || itemAbs > savEndAbs;
              const isCounted = isAct && !isOutOfRange;
              const ymStr = `${item.year}.${String(item.month).padStart(2, '0')}`;
              const amtStr = `${isWit ? '−' : '+'}${fmtNumSp(item.amountEft)} eFt`;
              const fill = isOutOfRange ? '#f8f8f8' : undefined;
              const col = isCounted ? '#000000' : '#888888';
              const dec = !isCounted ? 'lineThrough' : undefined;
              oneTimeTableBody.push([
                { text: ymStr, bold: true, color: col, decoration: dec, fillColor: fill },
                {
                  text: isOutOfRange
                    ? [
                        { text: isWit ? 'Kifizetés' : 'Befizetés', bold: true, color: col, decoration: dec },
                        { text: ' (időszakon kívül – nem számít bele)', fontSize: 7.2, color: col, decoration: dec }
                      ]
                    : { text: isWit ? 'Kifizetés' : 'Befizetés', bold: true, color: col, decoration: dec },
                  decoration: dec,
                  fillColor: fill
                },
                { text: amtStr, bold: true, alignment: 'right', color: col, decoration: dec, fillColor: fill, noWrap: true }
              ]);
            });
          }

          content.push({
            margin: [0, 0, 0, 8],
            fontSize: 8,
            table: {
              headerRows: 2,
              dontBreakRows: true,
              keepWithHeaderRows: 1,
              widths: [90, '*', 100],
              body: oneTimeTableBody
            },
            layout: dataTableLayout
          });
        }

        // ════════════════════════════════════════════════════════════════
        // 4. SZEKCIÓ: LAKÁSHITEL KALKULÁTOR (ÚJ OLDALON)
        // ════════════════════════════════════════════════════════════════
        const loanReport = window.HitelModule && typeof window.HitelModule.getReportData === 'function'
          ? window.HitelModule.getReportData()
          : null;

        if (loanReport) {
          const ls = loanReport.state;
          const m = loanReport.metrics;
          const equityModeText = ls.equityMode === 'pure'
            ? 'A megtakarításon felül még van további forrásom, ami fedezi a járulékos költségeket'
            : 'A megtakarításból fizetem a járulékos költségeket és a vételár egy részét is';
          const equityModeShort = ls.equityMode === 'pure' ? 'További forrásból' : 'Megtakarításból';
          const dispJtm = m.actualJtmPct > 500 ? '>500%' : fmtPct1(m.actualJtmPct);

          content.push({
            pageBreak: 'before',
            unbreakable: true,
            stack: [
              sectionHeadingBlock('4', 'Lakáshitel kalkulátor', '', false),
              buildKpiRow([
                [
                  { text: '1. Szükséges hitelösszeg', fontSize: 7.5, bold: true, color: '#444444' },
                  { text: fmtFt(m.loanAmount), fontSize: 12, bold: true, color: '#000000', margin: [0, 3, 0, 0] },
                  { text: [{ text: 'Effektív önerő: ', color: '#333333' }, { text: fmtFt(m.effectiveEquity), bold: true, color: '#000000' }], fontSize: 7.2, margin: [0, 4, 0, 0] },
                  { text: [{ text: 'LTV (HBÉ): ', color: '#333333' }, { text: fmtPct1(m.ltvAppraisedPct), bold: true, color: '#000000' }], fontSize: 7.2, margin: [0, 1, 0, 0] }
                ],
                [
                  { text: '2. Havi törlesztőrészlet', fontSize: 7.5, bold: true, color: '#222222' },
                  { text: fmtFt(m.monthlyInstallment, ' Ft/hó'), fontSize: 12, bold: true, color: '#000000', margin: [0, 3, 0, 0] },
                  { text: [{ text: 'MNB limit: ', color: '#333333' }, { text: fmtFt(m.maxLegalInstallment), bold: true, color: '#000000' }], fontSize: 7.2, margin: [0, 4, 0, 0] },
                  { text: [{ text: 'JTM terhelés: ', color: '#333333' }, { text: `${dispJtm} / ${m.mnbJtmLimitPct}%`, bold: true, color: '#000000' }], fontSize: 7.2, margin: [0, 1, 0, 0] }
                ],
                [
                  { text: '3. Összes induló tőkeszükséglet', fontSize: 7.5, bold: true, color: '#444444' },
                  { text: fmtFt(m.totalInitialCash), fontSize: 12, bold: true, color: '#000000', margin: [0, 3, 0, 0] },
                  { text: [{ text: 'Eseti költségek: ', color: '#333333' }, { text: `+${fmtFt(m.upfrontOneOffCashNeeded)}`, bold: true, color: '#000000' }], fontSize: 7.2, margin: [0, 4, 0, 0] },
                  { text: [{ text: 'Költségek fedezete: ', color: '#333333' }, { text: equityModeShort, bold: true, color: '#000000' }], fontSize: 7.2, margin: [0, 1, 0, 0] }
                ],
                [
                  { text: '4. Teljes visszafizetendő', fontSize: 7.5, bold: true, color: '#444444' },
                  { text: fmtFt(m.totalRepayment), fontSize: 12, bold: true, color: '#000000', margin: [0, 3, 0, 0] },
                  { text: [{ text: 'Teljes kamat: ', color: '#333333' }, { text: fmtFt(m.totalInterest), bold: true, color: '#000000' }], fontSize: 7.2, margin: [0, 4, 0, 0] },
                  { text: [{ text: 'Futamidő: ', color: '#333333' }, { text: `${m.totalMonths} hónap`, bold: true, color: '#000000' }], fontSize: 7.2, margin: [0, 1, 0, 0] }
                ]
              ], 62)
            ]
          });

          // Hitelfelvétel adatai
          const propMft = (Math.round(((Number(ls.propertyPrice) || 0) / 1000000) * 10) / 10).toFixed(1).replace('.', ',');
          const eqMft = (Math.round(((Number(ls.equityAmount) || 0) / 1000000) * 10) / 10).toFixed(1).replace('.', ',');
          const purchaseDatePdf = (ls.purchaseYear && ls.purchaseMonth)
            ? `${ls.purchaseYear}.${String(ls.purchaseMonth).padStart(2, '0')}`
            : '—';
          content.push({
            unbreakable: true,
            margin: [0, 0, 0, 8],
            stack: [
              {
                margin: [0, 0, 0, 4],
                columns: [
                  { text: 'Jövedelem, megélhetés és valós háztartási Cash-Flow', fontSize: 8.8, bold: true, color: '#000000', width: '*' },
                  { text: `[${fmtSignedFt(Math.round(m.netRealCashflow / 1000), ' eFt/hó')}]`, fontSize: 7.6, bold: true, color: '#000000', width: 'auto', alignment: 'right' }
                ]
              },
              buildEqualHeightCardRow([
                {
                  fontSize: 7.5,
                  stack: [
                    { text: 'Jövedelem, megélhetés', fontSize: 8, bold: true, color: '#000000', margin: [0, 0, 0, 4] },
                    { text: [{ text: 'Banki elfogadott jövedelem: ', color: '#333333' }, { text: formatEft(Math.round(m.officialInc / 1000)), bold: true }], margin: [0, 0, 0, 2] },
                    { text: [{ text: 'Bank által nem elfogadott: ', color: '#333333' }, { text: formatEft(Math.round(m.cashInc / 1000)), bold: true }], margin: [0, 0, 0, 2] },
                    { text: [{ text: 'Meglévő havi kiadások: ', color: '#333333' }, { text: formatEft(Math.round(m.livingExp / 1000)), bold: true }], margin: [0, 0, 0, 2] },
                    { text: [{ text: 'Banki belső JTM limit: ', color: '#333333' }, { text: `${m.bankJtmLimitPct}%`, bold: true }] }
                  ]
                },
                {
                  fontSize: 7.4,
                  stack: [
                    { text: 'Valós háztartási Cash-Flow', fontSize: 8, bold: true, color: '#000000', margin: [0, 0, 0, 4] },
                    { text: [{ text: 'Összes bevétel (banki elfogadott + nem elfogadott): ', color: '#333333' }, { text: `+${formatEft(Math.round(m.totalRealIncome / 1000))}`, bold: true }], margin: [0, 0, 0, 1.5] },
                    { text: [{ text: 'Meglévő kiadások: ', color: '#333333' }, { text: `−${formatEft(Math.round(m.livingExp / 1000))}`, bold: true }, { text: '  |  Új hiteltörlesztő: ', color: '#333333' }, { text: `−${formatEft(Math.round(m.monthlyInstallment / 1000))}`, bold: true }], margin: [0, 0, 0, 1.5] },
                    { text: [{ text: 'Ingatlan biztosítás: ', color: '#333333' }, { text: `−${formatEft(Math.round(m.monthlyExtra / 1000))}`, bold: true }, ...(m.dutyMonthly12 > 0 ? [{ text: '  |  1. évi NAV illeték: ', color: '#333333' }, { text: `−${formatEft(Math.round(m.dutyMonthly12 / 1000))}`, bold: true }] : [])], margin: [0, 0, 0, 2] },
                    { text: `Havi szabad egyenleg: ${fmtSignedFt(Math.round(m.netRealCashflow / 1000), ' eFt/hó')}`, fontSize: 7.6, bold: true, color: '#000000' }
                  ]
                }
              ], ['46%', '*'], { minHeight: 74, margin: [0, 0, 0, 0] })
            ]
          });

          content.push({
            unbreakable: true,
            margin: [0, 0, 0, 8],
            stack: [
              { text: 'Hitelfelvétel adatai', fontSize: 8.8, bold: true, color: '#000000', margin: [0, 0, 0, 4] },
              buildEqualHeightCardRow([
                {
                  fontSize: 7.6,
                  stack: [
                    { text: 'Hitel paraméterek', fontSize: 8, bold: true, color: '#000000', margin: [0, 0, 0, 4] },
                    { text: [{ text: 'Vásárlás időpontja: ', color: '#333333' }, { text: purchaseDatePdf, bold: true }, { text: '  |  Ingatlan vételára: ', color: '#333333' }, { text: `${propMft} MFt`, bold: true }, { text: '  |  Megtakarítás: ', color: '#333333' }, { text: `${eqMft} MFt`, bold: true }], margin: [0, 0, 0, 2] },
                    { text: [{ text: 'A megtakarítással hogy számoljunk?: ', color: '#333333' }, { text: equityModeText, bold: true }], margin: [0, 0, 0, 2] },
                    { text: [{ text: 'Maximális hitelösszeg: ', color: '#333333' }, { text: fmtFt(m.maxLoanOverall), bold: true }, { text: '  |  Szükséges hitelösszeg: ', color: '#333333' }, { text: fmtFt(m.loanAmount), bold: true }, ...(m.missingFunds > 0 ? [{ text: '  |  Hiányzó forrás: ', color: '#333333' }, { text: fmtFt(m.missingFunds), bold: true }] : [])], margin: [0, 0, 0, 2] },
                    { text: [{ text: 'THM (éves): ', color: '#333333' }, { text: fmtPct1(ls.interestRate), bold: true }, { text: '  |  Futamidő: ', color: '#333333' }, { text: `${ls.termYears} év`, bold: true }, { text: '  |  Életkor / Max. banki életkor: ', color: '#333333' }, { text: `${m.hasAge ? `${m.age} év` : '—'} / ${m.maxAge} év`, bold: true }], margin: [0, 0, 0, 2] },
                    { text: [{ text: 'Kamatperiódus: ', color: '#333333' }, { text: RATE_PERIOD_LABELS[ls.ratePeriod] || ls.ratePeriod, bold: true }, { text: '  |  HBÉ diszkont: ', color: '#333333' }, { text: `${m.hbeDiscount}%`, bold: true }] }
                  ]
                }
              ], ['*'], { minHeight: 68, margin: [0, 0, 0, 0] })
            ]
          });

          // Járulékos költségek tábla
          const oneOffTableBody = [
            [
              { text: 'Járulékos költségek', colSpan: 2, bold: true, fontSize: 8.8, color: '#000000', fillColor: '#f3f4f6' }, {},
              { text: `Összesen: ${formatEft(Math.round(m.totalOneOffAll / 1000))}`, colSpan: 2, bold: true, fontSize: 8.3, color: '#000000', alignment: 'right', fillColor: '#f3f4f6' }, {}
            ],
            [
              { text: 'MEGNEVEZÉS', fontSize: 7, bold: true, color: '#333333' },
              { text: 'MÉRTÉK', fontSize: 7, bold: true, color: '#333333', alignment: 'right' },
              { text: 'ÖSSZEG', fontSize: 7, bold: true, color: '#333333', alignment: 'right' },
              { text: 'MEGJEGYZÉS', fontSize: 7, bold: true, color: '#333333' }
            ]
          ];
          if (!loanReport.oneOffComputed || loanReport.oneOffComputed.length === 0) {
            oneOffTableBody.push([
              { text: 'Nincs rögzített eseti költség.', colSpan: 4, alignment: 'center', italics: true, color: '#555555', fontSize: 8 }, {}, {}, {}
            ]);
          } else {
            loanReport.oneOffComputed.forEach(item => {
              const isAct = Boolean(item.active);
              const basisStr = item.mode === 'percent'
                ? `${String(item.value).replace('.', ',')}%`
                : `${fmtFt(Math.round((Number(item.value) || 0) / 1000), ' eFt')}`;
              const dutyNote = (item.id === 'duty' && item.active && item.payIn12Installments) ? ' [NAV 12 havi részlet]' : '';
              const col = isAct ? '#000000' : '#888888';
              const dec = !isAct ? 'lineThrough' : undefined;
              oneOffTableBody.push([
                { text: `${item.name || 'Eseti költség'}${dutyNote}`, bold: true, color: col, decoration: dec },
                { text: basisStr, alignment: 'right', color: col, decoration: dec, noWrap: true },
                { text: formatEft(Math.round(item.computedFt / 1000)), bold: true, alignment: 'right', color: col, decoration: dec, noWrap: true },
                { text: item.note || '—', fontSize: 7.4, color: isAct ? '#333333' : '#888888', decoration: dec }
              ]);
            });
          }
          const extraActPdf = Boolean(ls.monthlyExtraActive);
          const extraColPdf = extraActPdf ? '#000000' : '#888888';
          const extraDecPdf = !extraActPdf ? 'lineThrough' : undefined;
          oneOffTableBody.push([
            { text: 'Havi járulékos lakásköltségek – Ingatlan biztosítás', colSpan: 2, bold: true, color: extraColPdf, decoration: extraDecPdf, fillColor: '#f8f8f8' }, {},
            { text: fmtFt(Math.round(m.monthlyExtra / 1000), ' eFt/hó'), bold: true, alignment: 'right', color: extraColPdf, decoration: extraDecPdf, fillColor: '#f8f8f8', noWrap: true },
            { text: 'Jelzáloghitel esetén kötelező', fontSize: 7.4, color: extraActPdf ? '#333333' : '#888888', decoration: extraDecPdf, fillColor: '#f8f8f8' }
          ]);

          content.push({
            margin: [0, 0, 0, 8],
            fontSize: 7.8,
            table: {
              headerRows: 2,
              dontBreakRows: true,
              keepWithHeaderRows: 1,
              widths: [170, 58, 76, '*'],
              body: oneOffTableBody
            },
            layout: dataTableLayout
          });

          // Törvényi és banki megfelelőség (soronként azonos dinamikus magasságú kártyák)
          const ruleBoxCell = (title, badgeText, bodyLines) => ({
            stack: [
              {
                margin: [0, 0, 0, 4],
                columns: [
                  { text: title, fontSize: 7.8, bold: true, color: '#000000', width: '*' },
                  { text: `[${badgeText}]`, fontSize: 7, bold: true, color: '#000000', width: 'auto', alignment: 'right' }
                ]
              },
              ...bodyLines
            ]
          });

          content.push({
            unbreakable: true,
            margin: [0, 0, 0, 6],
            stack: [
              { text: `Törvényi és banki megfelelőség – ${m.overallStatusText}`, fontSize: 8.8, bold: true, color: '#000000', margin: [0, 0, 0, 4] },
              buildEqualHeightCardRow([
                ruleBoxCell('MNB HFM / LTV szabály (max. 80%)', m.hfmBadgeText, [
                  { text: [{ text: 'Vételár LTV: ', color: '#333333' }, { text: fmtPct1(m.ltvPricePct), bold: true }, { text: `  |  HBÉ LTV (${100 - m.hbeDiscount}%): `, color: '#333333' }, { text: fmtPct1(m.ltvAppraisedPct), bold: true }], fontSize: 7.4, margin: [0, 0, 0, 1.5] },
                  { text: [{ text: 'Max. hitel (80%): ', color: '#333333' }, { text: formatEft(Math.round(m.maxLoanHfm / 1000)), bold: true }], fontSize: 7.4, margin: [0, 0, 0, 2] },
                  { text: m.hfmDescText || '', fontSize: 7.2, color: '#333333' }
                ]),
                ruleBoxCell('MNB JTM & Banki Scoring', m.jtmBadgeText, [
                  { text: [{ text: 'Igazolt JTM: ', color: '#333333' }, { text: dispJtm, bold: true }, { text: '  |  MNB limit: ', color: '#333333' }, { text: `${fmtPct1(m.mnbJtmLimitPct)} (Banki: ${m.bankJtmLimitPct}%)`, bold: true }], fontSize: 7.4, margin: [0, 0, 0, 1.5] },
                  { text: [{ text: 'Igazolt bérrel max. hitel: ', color: '#333333' }, { text: formatEft(Math.round(m.maxLoanCurrentIncome / 1000)), bold: true }], fontSize: 7.4, margin: [0, 0, 0, 1.5] },
                  { text: [{ text: `Szükséges nettó bér (MNB ${m.mnbJtmLimitPct}% / Banki ${m.bankJtmLimitPct}%): `, color: '#333333' }, { text: `${formatEft(Math.round(m.reqIncomeMnb / 1000))} / ${formatEft(Math.round(m.reqIncomeBank / 1000))}`, bold: true }], fontSize: 7.4 }
                ])
              ], ['*', '*'], { minHeight: 60, margin: [0, 0, 0, 6] }),
              buildEqualHeightCardRow([
                ruleBoxCell('Életkori korlát a futamidő végén', m.ageBadgeText, [
                  { text: [{ text: 'Vásárláskor: ', color: '#333333' }, { text: m.hasAge ? `${m.age} év` : '—', bold: true }, { text: ' + ', color: '#333333' }, { text: `${ls.termYears} év`, bold: true }, { text: ' → Lejáratkor: ', color: '#333333' }, { text: m.hasAge ? `${m.maturityAge} év` : '—', bold: true }], fontSize: 7.4, margin: [0, 0, 0, 2] },
                  { text: m.ageDescText || '', fontSize: 7.2, color: '#333333' }
                ])
              ], ['*'], { minHeight: 46, margin: [0, 0, 0, 0] })
            ]
          });
        }

        // 5. GÉPJÁRMŰ KÖLTSÉGTERVEZŐ (új oldalon, ha kitöltött)
        const carReport = window.GepjarmuModule && typeof window.GepjarmuModule.getReportData === 'function'
          ? window.GepjarmuModule.getReportData()
          : null;
        if (carReport && carReport.shouldIncludeInReport) {
          const cs = carReport.state;
          const cm = carReport.metrics;
          const isPurch = cs.mode === 'purchase';
          const vehTitle = [cs.make, cs.model].filter(Boolean).join(' ') || 'Megadott gépjármű';
          const plateTag = cs.plate ? ` (${cs.plate})` : '';

          content.push({
            pageBreak: 'before',
            unbreakable: true,
            margin: [0, 0, 0, 8],
            stack: [
              sectionHeadingBlock('5', `Gépjármű költségtervező (${isPurch ? 'Autó vásárlása' : 'Meglévő autó'})`, '', false),
              buildKpiRow([
                [
                  { text: 'Havi fenntartási költség', fontSize: 7.5, bold: true, color: '#444444' },
                  { text: fmtFt(cm.monthlyCashFt, ' Ft/hó'), fontSize: 12, bold: true, color: '#000000', margin: [0, 3, 0, 4] },
                  { text: [{ text: 'Éves költség: ', color: '#444444' }, { text: fmtFt(Math.round(cm.annualCashFt / 1000), ' eFt'), bold: true }], fontSize: 7.2 }
                ]
              ], 56)
            ]
          });

          if (isPurch) {
            const oneOffBody = [
              [
                { text: 'Autóvásárlás adatai', bold: true, fillColor: '#f2f2f2' },
                { text: 'Összeg', bold: true, alignment: 'right', fillColor: '#f2f2f2' }
              ]
            ];
            cm.oneOffItems.forEach(it => {
              const col = it.active ? '#000000' : '#888888';
              const dec = it.active ? undefined : 'lineThrough';
              oneOffBody.push([
                { text: it.label, bold: true, color: col, decoration: dec },
                { text: fmtFt(it.amountFt), bold: true, alignment: 'right', color: col, decoration: dec, noWrap: true }
              ]);
            });
            oneOffBody.push([
              { text: 'Induló költségek összesen (vételár nélkül)', bold: true, fillColor: '#f8f8f8' },
              { text: fmtFt(cm.oneOffTotalFt), bold: true, alignment: 'right', fillColor: '#f8f8f8', noWrap: true }
            ]);
            content.push({
              unbreakable: true,
              margin: [0, 0, 0, 8],
              fontSize: 7.7,
              table: {
                headerRows: 1,
                widths: ['*', 110],
                body: oneOffBody
              },
              layout: dataTableLayout
            });
          }

          content.push({
            unbreakable: true,
            margin: [0, 0, 0, 8],
            stack: [
              { text: `Jármű törzsadatai – ${vehTitle}${plateTag}`, fontSize: 8.6, bold: true, color: '#000000', margin: [0, 0, 0, 3] },
              {
                fontSize: 7.6,
                table: {
                  widths: [85, '*', 85, '*', 80, '*'],
                  body: [
                    [
                      { text: 'Gyártási év', fillColor: '#f5f5f5', color: '#333333' }, { text: String(cs.year || '—'), bold: true },
                      { text: 'Teljesítmény', fillColor: '#f5f5f5', color: '#333333' }, { text: `${cs.powerKw || 0} kW (${Math.round((cs.powerKw || 0) * 1.3596)} LE)`, bold: true },
                      { text: 'Üzemanyag', fillColor: '#f5f5f5', color: '#333333' }, { text: cm.fuelLabel, bold: true }
                    ],
                    [
                      { text: 'Hengerűrtartalom', fillColor: '#f5f5f5', color: '#333333' }, { text: cs.displacementCc ? `${fmtNumSp(cs.displacementCc)} cm³` : '—', bold: true },
                      { text: 'Kategória / Ülések', fillColor: '#f5f5f5', color: '#333333' }, { text: `${cs.category} / ${cs.seats || '—'} fő (${cm.vignetteCategory})`, bold: true },
                      { text: 'Körny. osztály', fillColor: '#f5f5f5', color: '#333333' }, { text: cs.envClass || '—', bold: true }
                    ],
                    [
                      { text: 'Váltó / 4×4', fillColor: '#f5f5f5', color: '#333333' }, { text: `${cs.transmission === 'automatic' ? 'Automata' : 'Mechanikus'} / ${cs.awd ? '4×4' : '2WD'}`, bold: true },
                      { text: 'Össztömeg', fillColor: '#f5f5f5', color: '#333333' }, { text: cs.grossWeightKg ? `${fmtNumSp(cs.grossWeightKg)} kg` : '—', bold: true },
                      { text: 'Fogyasztás / Ár', fillColor: '#f5f5f5', color: '#333333' }, { text: `${String(cs.consumption || 0).replace('.', ',')} ${cm.isEv ? 'kWh' : 'l'}/100 • ${fmtNumSp(cs.fuelPrice)} Ft`, bold: true }
                    ]
                  ]
                },
                layout: dataTableLayout
              }
            ]
          });

          content.push({
            unbreakable: true,
            margin: [0, 0, 0, 8],
            stack: [
              { text: 'Jármű állapota', fontSize: 8.6, bold: true, color: '#000000', margin: [0, 0, 0, 3] },
              {
                fontSize: 7.6,
                table: {
                  widths: [86, '*', 78, '*', 68, '*'],
                  body: [
                    [
                      { text: 'Műszaki érvényesség', fillColor: '#f5f5f5', color: '#333333' }, { text: cs.motValidUntil ? String(cs.motValidUntil).replace(/-/g, '.') : '—', bold: true, noWrap: true },
                      { text: 'Km. óra leolvasva', fillColor: '#f5f5f5', color: '#333333' }, { text: cs.odometerDate ? String(cs.odometerDate).replace(/-/g, '.') : '—', bold: true, noWrap: true },
                      { text: 'Km. óra állása', fillColor: '#f5f5f5', color: '#333333' }, { text: cs.odometerKm ? `${fmtNumSp(cs.odometerKm)} km` : '—', bold: true, noWrap: true }
                    ]
                  ]
                },
                layout: dataTableLayout
              }
            ]
          });

          const carCostBody = [
            [
              { text: 'Rendszeres fenntartási, üzemeltetési költségek', bold: true, fillColor: '#f2f2f2' },
              { text: 'Gyakoriság / alap', bold: true, fillColor: '#f2f2f2' },
              { text: 'Éves összeg', bold: true, alignment: 'right', fillColor: '#f2f2f2' },
              { text: 'Havi bontás', bold: true, alignment: 'right', fillColor: '#f2f2f2' }
            ],
            [
              { text: 'Üzemanyag / töltés', bold: true },
              { text: `${fmtNumSp(cs.annualKm)} km/év alapján`, color: '#333333' },
              { text: fmtFt(cm.annualFuelFt, ' Ft/év'), alignment: 'right', noWrap: true },
              { text: fmtFt(cm.monthlyFuelFt, ' Ft/hó'), bold: true, alignment: 'right', noWrap: true }
            ]
          ];
          if (cm.monthlyLoanFt > 0) {
            carCostBody.push([
              { text: 'Autóhitel / lízing törlesztő', bold: true },
              { text: `${cs.loanTermMonths} hó, ${String(cs.loanRatePct).replace('.', ',')}%`, color: '#333333' },
              { text: fmtFt(cm.monthlyLoanFt * 12, ' Ft/év'), alignment: 'right', noWrap: true },
              { text: fmtFt(cm.monthlyLoanFt, ' Ft/hó'), bold: true, alignment: 'right', noWrap: true }
            ]);
          }
          cm.recurringItems.forEach(item => {
            const col = item.active ? '#000000' : '#888888';
            const dec = item.active ? undefined : 'lineThrough';
            carCostBody.push([
              { text: item.label, bold: true, color: col, decoration: dec },
              { text: item.freqLabel, color: item.active ? '#333333' : '#888888', decoration: dec },
              { text: fmtFt(item.annualFt, ' Ft/év'), alignment: 'right', color: col, decoration: dec, noWrap: true },
              { text: fmtFt(item.monthlyFt, ' Ft/hó'), bold: true, alignment: 'right', color: col, decoration: dec, noWrap: true }
            ]);
          });
          carCostBody.push([
            { text: 'Tényleges fenntartási kiadás összesen', colSpan: 2, bold: true, fillColor: '#f2f2f2' }, {},
            { text: fmtFt(cm.annualCashFt, ' Ft/év'), bold: true, alignment: 'right', fillColor: '#f2f2f2', noWrap: true },
            { text: fmtFt(cm.monthlyCashFt, ' Ft/hó'), bold: true, alignment: 'right', fillColor: '#f2f2f2', noWrap: true }
          ]);
          carCostBody.push([
            { text: `Teljes tulajdonlási költség (TCO, ${cm.depreciationExemptByAge ? '15 év felett értékvesztés nélkül' : `${String(cm.depreciationPctUsed).replace('.', ',')}% értékvesztéssel`})`, colSpan: 2, bold: true, color: '#333333', fillColor: '#f8f8f8' }, {},
            { text: fmtFt(cm.annualTcoFt, ' Ft/év'), bold: true, alignment: 'right', fillColor: '#f8f8f8', noWrap: true },
            { text: fmtFt(cm.monthlyTcoFt, ' Ft/hó'), bold: true, alignment: 'right', fillColor: '#f8f8f8', noWrap: true }
          ]);

          content.push({
            unbreakable: true,
            margin: [0, 0, 0, 6],
            fontSize: 7.7,
            table: {
              headerRows: 1,
              dontBreakRows: true,
              widths: ['*', 125, 92, 86],
              body: carCostBody
            },
            layout: dataTableLayout
          });
        }

        return {
          pageSize: 'A4',
          pageOrientation: 'portrait',
          pageMargins: [marginPt, marginPt, marginPt, 34],
          info: {
            title: `Pénzügyi Tervező – ${clientDisplay}`,
            author: 'Pénzügyi Tervező',
            subject: `Pénzügyi Tervező összefoglaló kimutatás (${APP_VERSION})`,
            creator: `Pénzügyi Tervező ${APP_VERSION}`
          },
          defaultStyle: {
            font: 'Roboto',
            fontSize: 8.2,
            color: '#000000',
            lineHeight: 1.22
          },
          background: (currentPage, pageSize) => {
            if (currentPage !== 1) return null;
            const usableW = Math.max(400, (pageSize && pageSize.width ? pageSize.width : 595.28) - 2 * marginPt);
            return {
              svg: buildCoverPageWatermarkSvg(),
              width: usableW,
              margin: [marginPt, 385, marginPt, 0]
            };
          },
          footer: (currentPage, pageCount) => ({
            margin: [marginPt, 4, marginPt, 0],
            table: {
              widths: ['*', 'auto'],
              body: [[
                {
                  text: [
                    { text: 'Pénzügyi terv – ', color: '#444444' },
                    { text: clientDisplay, bold: true, color: '#000000' },
                    { text: ' részére', color: '#444444' }
                  ],
                  fontSize: 7.2
                },
                {
                  text: [
                    { text: `Program: ${APP_VERSION} | Adat: ${DATA_VERSION}  |  `, color: '#444444' },
                    { text: `${currentPage} / ${pageCount}`, bold: true, color: '#000000' }
                  ],
                  fontSize: 7.2,
                  alignment: 'right'
                }
              ]]
            },
            layout: {
              hLineWidth: (i) => (i === 0 ? 0.75 : 0),
              vLineWidth: () => 0,
              hLineColor: () => '#888888',
              paddingLeft: () => 0,
              paddingRight: () => 0,
              paddingTop: () => 4,
              paddingBottom: () => 0
            }
          }),
          content
        };
      }

      // Valódi kliensoldali vektoros PDF generálás + szabványos beágyazott JSON csatolmány
      async function exportToPdf() {
        const btn = document.getElementById('menuActionPrintPdf');
        const labelEl = document.getElementById('btnPrintPdfLabel');
        const iconNormal = document.getElementById('iconPdfNormal');
        const iconSpinner = document.getElementById('iconPdfSpinner');

        if (!window.pdfMake || typeof window.pdfMake.createPdf !== 'function') {
          openPrintFallbackModal(true);
          return;
        }

        if (btn) btn.disabled = true;
        if (labelEl) labelEl.textContent = 'PDF készítése...';
        if (iconNormal) iconNormal.classList.add('hidden');
        if (iconSpinner) iconSpinner.classList.remove('hidden');

        try {
          const docDef = buildVectorPdfDocDefinition();
          const vectorPdfBytes = await new Promise((resolve, reject) => {
            try {
              window.pdfMake.createPdf(docDef).getBuffer((buf) => {
                resolve(new Uint8Array(buf));
              });
            } catch (e) {
              reject(e);
            }
          });

          let finalPdfBytes = vectorPdfBytes;
          let attachedJsonOk = false;

          if (window.PDFLib && window.PDFLib.PDFDocument) {
            const pdfDoc = await window.PDFLib.PDFDocument.load(vectorPdfBytes);
            const payload = buildFullExportPayload();
            const jsonBytes = new TextEncoder().encode(JSON.stringify(payload, null, 2));
            await pdfDoc.attach(jsonBytes, EMBEDDED_JSON_FILENAME, {
              mimeType: 'application/json',
              description: `Pénzügyi Tervező visszatölthető JSON adatmentés (${APP_VERSION} / ${DATA_VERSION})`,
              creationDate: new Date(),
              modificationDate: new Date()
            });
            pdfDoc.setProducer(`Pénzügyi Tervező ${APP_VERSION}`);
            pdfDoc.setKeywords(['penzugyi-tervezo', APP_VERSION, DATA_VERSION, 'embedded-json']);
            finalPdfBytes = await pdfDoc.save();
            attachedJsonOk = true;
          }

          const trimmedName = getEffectiveClientName();
          const slug = trimmedName ? slugifyClientName(trimmedName) : 'uj_ugyfel';
          const now = new Date();
          const pad2 = (n) => String(n).padStart(2, '0');
          const timestampSuffix = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}_${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`;
          const filename = `penzugyi_terv_${slug}_${timestampSuffix}.pdf`;

          triggerFileDownload(finalPdfBytes, filename, 'application/pdf');
          showInfoToast(
            attachedJsonOk
              ? `PDF mentés elkészült (visszatölthető adatmentéssel): ${filename}`
              : `PDF mentés elkészült: ${filename}`
          );
        } catch (err) {
          console.error('Vektoros PDF generálási hiba:', err);
          openPrintFallbackModal(true);
        } finally {
          if (btn) btn.disabled = false;
          if (labelEl) labelEl.textContent = 'PDF mentés';
          if (iconSpinner) iconSpinner.classList.add('hidden');
          if (iconNormal) iconNormal.classList.remove('hidden');
        }
      }
