      // ═══════════════════════════════════════════════════════════════════════
      // KÖZÖS SEGÉDFÜGGVÉNYEK (formázás, számbevitel, kurzorkezelés, alapműveletek)
      // ═══════════════════════════════════════════════════════════════════════
      function cloneData(obj) {
        return JSON.parse(JSON.stringify(obj));
      }

      function generateId(prefix) {
        return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      }

      function escapeHtml(str) {
        if (str == null) return '';
        return String(str)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }

      function pad2(n) {
        const num = Number(n) || 0;
        return num < 10 ? `0${num}` : String(num);
      }

      function slugifyClientName(name) {
        return String(name || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '') || 'uj_ugyfel';
      }

      // Egész szám formázása szóközös ezres tagolással
      function formatGroupedInt(val) {
        const num = Math.round(Number(val) || 0);
        const sign = num < 0 ? '-' : '';
        const absStr = Math.abs(num).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
        return `${sign}${absStr}`;
      }

      function formatFtAmount(val, suffix = ' Ft') {
        return `${formatGroupedInt(val)}${suffix}`;
      }

      function formatSignedFtAmount(val, suffix = ' Ft', minusChar = '−') {
        const num = Math.round(Number(val) || 0);
        const absStr = Math.abs(num).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
        if (num > 0) return `+${absStr}${suffix}`;
        if (num < 0) return `${minusChar}${absStr}${suffix}`;
        return `0${suffix}`;
      }

      // Számformázás ezer forintban (eFt, max. 2 tizedesjegyig)
      function formatEftNumber(val) {
        const num = Number(val) || 0;
        const isNeg = num < 0;
        const absVal = Math.abs(num);
        const rounded = Math.round(absVal * 100) / 100;
        const parts = rounded.toString().split('.');
        parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
        const formatted = parts.length > 1 ? `${parts[0]},${parts[1]}` : parts[0];
        return `${isNeg ? '−' : ''}${formatted}`;
      }

      function formatEft(val) {
        return `${formatEftNumber(val)} eFt`;
      }

      function formatSignedEft(val) {
        const num = Number(val) || 0;
        if (num > 0) return `+${formatEftNumber(num)} eFt`;
        if (num < 0) return `−${formatEftNumber(Math.abs(num))} eFt`;
        return '0 eFt';
      }

      function formatPct(val, decimals = 1) {
        const num = Number(val) || 0;
        return `${num.toFixed(decimals).replace('.', ',')}%`;
      }

      // Kurzormegtartó szóközös számbeviteli segédfüggvények
      function countDigitsBefore(str, index) {
        let count = 0;
        const s = String(str || '');
        const limit = Math.min(index, s.length);
        for (let i = 0; i < limit; i++) {
          if (s[i] >= '0' && s[i] <= '9') count++;
        }
        return count;
      }

      function setCaretByDigitOffset(inputEl, digitOffset) {
        if (!inputEl || document.activeElement !== inputEl || typeof inputEl.setSelectionRange !== 'function') return;
        const val = inputEl.value;
        if (digitOffset <= 0) {
          inputEl.setSelectionRange(0, 0);
          return;
        }
        let seen = 0;
        for (let i = 0; i < val.length; i++) {
          if (val[i] >= '0' && val[i] <= '9') {
            seen++;
            if (seen === digitOffset) {
              inputEl.setSelectionRange(i + 1, i + 1);
              return;
            }
          }
        }
        inputEl.setSelectionRange(val.length, val.length);
      }

      function sanitizeGroupedIntInput(rawValue, maxDigits, maxValue) {
        const digitsOnly = String(rawValue ?? '').replace(/\D/g, '').slice(0, maxDigits);
        if (!digitsOnly) return { display: '', numeric: 0 };
        const numeric = Math.min(maxValue, Math.max(0, parseInt(digitsOnly, 10) || 0));
        return { display: formatGroupedInt(numeric), numeric };
      }

      const ALLOWED_NUMERIC_NAV_KEYS = new Set([
        'Backspace', 'Delete', 'Tab', 'Escape', 'Enter',
        'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'
      ]);

      function enforceDigitsOnlyKeydown(e) {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (ALLOWED_NUMERIC_NAV_KEYS.has(e.key)) return;
        if (/^[0-9]$/.test(e.key)) return;
        e.preventDefault();
      }

      function enforceDigitsOnlyBeforeInput(e) {
        if (!e.inputType || e.inputType.startsWith('delete') || e.inputType.startsWith('history')) return;
        if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') return;
        if (typeof e.data === 'string' && /[^\d]/.test(e.data)) {
          e.preventDefault();
        }
      }

      function handleDigitsOnlyPaste(e, maxDigits) {
        const input = e.target;
        const pasted = (e.clipboardData || window.clipboardData)?.getData('text') || '';
        const digitsOnly = pasted.replace(/[^\d]/g, '');
        e.preventDefault();
        if (!digitsOnly) return;
        const start = typeof input.selectionStart === 'number' ? input.selectionStart : input.value.length;
        const end = typeof input.selectionEnd === 'number' ? input.selectionEnd : input.value.length;
        const combined = (input.value.slice(0, start) + digitsOnly + input.value.slice(end)).replace(/[^\d]/g, '').slice(0, maxDigits);
        input.value = combined;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
