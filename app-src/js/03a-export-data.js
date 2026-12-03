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
        if (importedDataVersionNum < MIN_SUPPORTED_DATA_VERSION_NUM) {
          const foundLabel = importedDataVersionNum > 0 ? `v${importedDataVersionNum}` : 'ismeretlen';
          showImportErrorModal(
            'Nem támogatott régebbi adatverzió',
            `Ez a mentés régebbi adatverzióval (${foundLabel}) készült. A jelenlegi verzió tiszta adatstruktúrát használ, ezért csak Adat: ${DATA_VERSION} vagy újabb mentések tölthetők vissza.`,
            fileName
          );
          return false;
        }

        isHydratingState = true;
        try {
          appState = {
            appVersion: APP_VERSION,
            appVersionNumber: APP_VERSION_NUM,
            dataVersion: DATA_VERSION,
            dataVersionNumber: DATA_VERSION_NUM,
            clientName: typeof candidate.clientName === 'string' ? candidate.clientName : '',
            monthlySavingsGoalEft: Number.isFinite(Number(candidate.monthlySavingsGoalEft))
              ? Math.max(0, Number(candidate.monthlySavingsGoalEft))
              : TARGET_SAVINGS_EFT,
            monthlySavingsGoalActual: (candidate.monthlySavingsGoalActual !== null && candidate.monthlySavingsGoalActual !== undefined && String(candidate.monthlySavingsGoalActual).trim() !== '')
              ? sanitizeOptionalCashflowAmount(candidate.monthlySavingsGoalActual, MAX_ACTUAL_DIGITS, MAX_ACTUAL_AMOUNT).numeric
              : null,
            monthlySavingsGoalNote: typeof candidate.monthlySavingsGoalNote === 'string'
              ? candidate.monthlySavingsGoalNote
              : DEFAULT_SAVINGS_GOAL_NOTE,
            activeTabId: VALID_TAB_IDS.has(parsed.activeTabId) ? parsed.activeTabId : activeTabId,
            incomes: candidate.incomes.map(inc => normalizeCashflowItem(inc, 'inc')),
            expenseGroups: ensureFixedExpenseStructure(candidate.expenseGroups.map(grp => ({
              id: grp.id || generateId('grp'),
              systemKey: grp.systemKey,
              name: String(grp.name || 'Kiadási csoport'),
              enabled: grp.enabled !== false,
              collapsed: Boolean(grp.collapsed),
              items: Array.isArray(grp.items) ? grp.items.map(item => normalizeCashflowItem(item, 'exp')) : []
            })))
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

          if (typeof window.syncCashflowFromGepjarmu === 'function') {
            window.syncCashflowFromGepjarmu({ skipRender: true, skipSave: true });
          }

          renderAll();
          switchTab(activeTabId);
        } finally {
          isHydratingState = false;
        }
        saveStateNow();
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
                'Ez a PDF fájl nem tartalmaz beágyazott Pénzügyi Tervező adatmentést. Csak az alkalmazásból a „PDF mentés” gombbal letöltött (Adat: v11+ verziójú) PDF tölthető vissza.',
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

