      // --- TELJES KÉPERNYŐ KAPCSOLÓ (A HAMBURGER MENÜ ELSŐ ELEME) ---
      const btnFullscreen = document.getElementById('btnFullscreen');

      function isDocumentFullscreen() {
        return Boolean(
          document.fullscreenElement ||
          document.webkitFullscreenElement ||
          document.mozFullScreenElement
        );
      }

      function updateFullscreenUI() {
        const isFs = isDocumentFullscreen();
        document.body.classList.toggle('is-fullscreen', isFs);
        const appHeaderEl = document.getElementById('appHeader');
        if (appHeaderEl) {
          appHeaderEl.classList.toggle('hidden', isFs);
        }
        const fsAppBarEl = document.getElementById('fullscreenAppBar');
        if (fsAppBarEl) {
          fsAppBarEl.classList.toggle('hidden', !isFs);
        }
        document.getElementById('iconFsExpand').classList.toggle('hidden', isFs);
        document.getElementById('iconFsCompress').classList.toggle('hidden', !isFs);
        const label = isFs ? 'Kilépés a teljes képernyőből' : 'Teljes képernyő';
        const labelEl = document.getElementById('btnFullscreenLabel');
        if (labelEl) labelEl.textContent = label;
        btnFullscreen.setAttribute('aria-label', label);
        btnFullscreen.title = label;
        updateStickyOffsets();
        requestAnimationFrame(updateStickyOffsets);
      }

      btnFullscreen.addEventListener('click', async () => {
        const mainMenuDropdownEl = document.getElementById('mainMenuDropdown');
        const btnMainMenuEl = document.getElementById('btnMainMenu');
        if (mainMenuDropdownEl) mainMenuDropdownEl.classList.add('hidden');
        if (btnMainMenuEl) {
          btnMainMenuEl.setAttribute('aria-expanded', 'false');
          btnMainMenuEl.classList.remove('bg-slate-700', 'text-white');
        }
        try {
          if (!isDocumentFullscreen()) {
            const docEl = document.documentElement;
            if (docEl.requestFullscreen) {
              await docEl.requestFullscreen();
            } else if (docEl.webkitRequestFullscreen) {
              await docEl.webkitRequestFullscreen();
            } else if (docEl.mozRequestFullScreen) {
              await docEl.mozRequestFullScreen();
            }
          } else {
            if (document.exitFullscreen) {
              await document.exitFullscreen();
            } else if (document.webkitExitFullscreen) {
              await document.webkitExitFullscreen();
            } else if (document.mozCancelFullScreen) {
              await document.mozCancelFullScreen();
            }
          }
          updateFullscreenUI();
        } catch (err) {
          showInfoToast('A beágyazott előnézet tiltja a teljes képernyőt – használd az ablak teljes méretű nézetét.');
        }
      });

      function updateStickyOffsets() {
        const chromeEl = document.getElementById('topStickyChrome');
        const headerEl = document.getElementById('appHeader') || document.querySelector('header');
        const tabBarEl = document.getElementById('tabBar');
        const isFs = isDocumentFullscreen() || document.body.classList.contains('is-fullscreen');
        if (chromeEl) {
          const totalH = Math.floor(chromeEl.getBoundingClientRect().height);
          document.documentElement.style.setProperty('--header-h', '0px');
          document.documentElement.style.setProperty('--tabbar-h', `${totalH}px`);
          updateTabBarScrollHint();
          return;
        }
        if (headerEl) {
          document.documentElement.style.setProperty('--header-h', isFs ? '0px' : `${Math.floor(headerEl.getBoundingClientRect().height)}px`);
        }
        if (tabBarEl) {
          document.documentElement.style.setProperty('--tabbar-h', `${Math.floor(tabBarEl.getBoundingClientRect().height)}px`);
        }
        updateTabBarScrollHint();
      }

      function updateTabBarScrollHint() {
        const listEl = document.getElementById('tabBarList');
        const hintRightEl = document.getElementById('tabBarScrollHintRight');
        if (!listEl || !hintRightEl) return;
        const hasOverflowRight = (listEl.scrollWidth - listEl.clientWidth - listEl.scrollLeft) > 3;
        hintRightEl.classList.toggle('hidden', !hasOverflowRight);
      }

      const tabBarListForHint = document.getElementById('tabBarList');
      if (tabBarListForHint) {
        tabBarListForHint.addEventListener('scroll', updateTabBarScrollHint, { passive: true });
      }
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(updateTabBarScrollHint).catch(() => {});
      }

      if (typeof ResizeObserver !== 'undefined') {
        const stickyObserver = new ResizeObserver(() => {
          updateStickyOffsets();
          updateTabBarScrollHint();
        });
        const chromeEl = document.getElementById('topStickyChrome');
        const headerEl = document.getElementById('appHeader') || document.querySelector('header');
        const tabBarEl = document.getElementById('tabBar');
        if (chromeEl) stickyObserver.observe(chromeEl);
        if (headerEl) stickyObserver.observe(headerEl);
        if (tabBarEl) stickyObserver.observe(tabBarEl);
        if (tabBarListForHint) stickyObserver.observe(tabBarListForHint);
      }

      document.addEventListener('fullscreenchange', updateFullscreenUI);
      document.addEventListener('webkitfullscreenchange', updateFullscreenUI);
      document.addEventListener('mozfullscreenchange', updateFullscreenUI);
      window.addEventListener('resize', () => {
        updateStickyOffsets();
        updateTabBarScrollHint();
        autoResizeAllTextareas();
      });


      // ═══════════════════════════════════════════════════════════════
      // FÜLRENDSZER (Tab switching) & ADATOK FÜL
      // ═══════════════════════════════════════════════════════════════
      function calculateAge(dateStr) {
        if (!dateStr) return null;
        const birth = new Date(dateStr);
        if (isNaN(birth.getTime())) return null;
        const today = new Date();
        let age = today.getFullYear() - birth.getFullYear();
        const monthDiff = today.getMonth() - birth.getMonth();
        if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
          age--;
        }
        return age >= 0 ? age : null;
      }

      function calculateAgeAtYearMonth(birthDateStr, targetYear, targetMonth) {
        if (!birthDateStr || !targetYear || !targetMonth) return null;
        const parts = String(birthDateStr).trim().split('-');
        if (parts.length < 2) return null;
        const bYear = parseInt(parts[0], 10);
        const bMonth = parseInt(parts[1], 10);
        if (!Number.isFinite(bYear) || !Number.isFinite(bMonth)) return null;
        let age = targetYear - bYear;
        if (targetMonth < bMonth) age--;
        return age >= 0 ? Math.min(85, age) : null;
      }

      function parseYearMonth(raw) {
        if (!raw) return { year: null, month: null, formatted: '' };
        const digits = String(raw).replace(/\D/g, '');
        if (digits.length === 0) return { year: null, month: null, formatted: '' };
        
        let y = null;
        let m = null;

        if (digits.length <= 4) {
          y = parseInt(digits, 10);
          return { year: y, month: null, formatted: digits };
        } else {
          y = parseInt(digits.slice(0, 4), 10);
          const monthDigits = digits.slice(4, 6);
          let mNum = parseInt(monthDigits, 10);
          if (mNum > 12) mNum = 12;
          if (monthDigits.length === 2 && mNum < 1) mNum = 1;
          m = mNum;
          const mStr = mNum < 10 && monthDigits.length === 2 ? `0${mNum}` : monthDigits;
          return { year: y, month: m, formatted: `${digits.slice(0, 4)}.${mStr}` };
        }
      }

      function formatStoredYearMonth(y, m) {
        if (!y) return '';
        if (!m) return String(y);
        const mStr = m < 10 ? `0${m}` : String(m);
        return `${y}.${mStr}`;
      }

      function renderChildrenList() {
        const container = document.getElementById('childrenListContainer');
        if (!container) return;

        let count = parseInt(clientData.childrenCount, 10) || 0;
        if (count > 20) count = 20;
        if (count < 0) count = 0;
        if (!Array.isArray(clientData.children)) {
          clientData.children = [];
        }

        while (clientData.children.length < count) {
          clientData.children.push({ birthYear: null, birthMonth: null, name: '' });
        }
        if (clientData.children.length > count) {
          clientData.children = clientData.children.slice(0, count);
        }

        if (count > 0) {
          container.innerHTML = clientData.children.map((ch, idx) => {
            const ymVal = formatStoredYearMonth(ch.birthYear, ch.birthMonth);
            return `
              <div data-child-idx="${idx}" class="bg-white border border-slate-200/90 shadow-2xs rounded-xl p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
                <div class="flex items-center gap-1.5 w-16 shrink-0">
                  <span class="w-5 h-5 rounded-md bg-sky-100 text-sky-800 text-[11px] font-bold flex items-center justify-center shrink-0">
                    ${idx + 1}.
                  </span>
                  <span class="text-xs font-semibold text-slate-600">gyerek</span>
                </div>

                <!-- 1. Születési év-hó -->
                <div class="w-full sm:w-44 shrink-0">
                  <div class="relative flex items-center">
                    <input type="text" data-child-field="yearMonthInput" inputmode="numeric" value="${escapeHtml(ymVal)}"
                      placeholder="ÉÉÉÉ.HH" maxlength="7"
                      class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-white focus:bg-white text-sm font-bold text-slate-900 focus:border-sky-500 focus:outline-none transition tabular-nums" />
                  </div>
                </div>

                <!-- 2. Gyermek neve -->
                <div class="flex-1 min-w-0">
                  <input type="text" data-child-field="name" value="${escapeHtml(ch.name || '')}"
                    placeholder="Gyermek neve (opcionális)..."
                    class="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-slate-300 focus:border-sky-500 text-sm font-semibold text-slate-900 focus:outline-none transition" />
                </div>
              </div>
            `;
          }).join('');

          container.querySelectorAll('[data-child-idx]').forEach(row => {
            const idx = parseInt(row.dataset.childIdx, 10);
            const ymInput = row.querySelector('[data-child-field="yearMonthInput"]');
            const nameInput = row.querySelector('[data-child-field="name"]');

            if (ymInput) {
              ymInput.addEventListener('input', (e) => {
                const parsed = parseYearMonth(e.target.value);
                e.target.value = parsed.formatted;
                clientData.children[idx].birthYear = parsed.year;
                clientData.children[idx].birthMonth = parsed.month;
                saveClientData();
              });
            }
            if (nameInput) {
              nameInput.addEventListener('input', (e) => {
                clientData.children[idx].name = e.target.value;
                saveClientData();
              });
            }
          });
        } else {
          container.innerHTML = '';
        }
      }

      function renderPlannedChildrenList() {
        const container = document.getElementById('plannedChildrenListContainer');
        if (!container) return;

        let count = parseInt(clientData.plannedChildrenCount, 10) || 0;
        if (count > 20) count = 20;
        if (count < 0) count = 0;
        if (!Array.isArray(clientData.plannedChildren)) {
          clientData.plannedChildren = [];
        }

        while (clientData.plannedChildren.length < count) {
          clientData.plannedChildren.push({ plannedYear: null, plannedMonth: null });
        }
        if (clientData.plannedChildren.length > count) {
          clientData.plannedChildren = clientData.plannedChildren.slice(0, count);
        }

        if (count > 0) {
          container.innerHTML = clientData.plannedChildren.map((ch, idx) => {
            const ymVal = formatStoredYearMonth(ch.plannedYear, ch.plannedMonth);
            return `
              <div data-planned-child-idx="${idx}" class="bg-white border border-slate-200/90 shadow-2xs rounded-xl p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
                <div class="flex items-center gap-2 w-36 shrink-0">
                  <span class="w-5 h-5 rounded-md bg-indigo-100 text-indigo-800 text-[11px] font-bold flex items-center justify-center shrink-0">
                    ${idx + 1}.
                  </span>
                  <span class="text-xs font-semibold text-slate-700">tervezett gyerek</span>
                </div>

                <!-- Tervezett érkezés ÉÉÉÉ.HH -->
                <div class="flex-1 sm:max-w-[240px]">
                  <div class="relative flex items-center">
                    <input type="text" data-planned-field="yearMonthInput" inputmode="numeric" value="${escapeHtml(ymVal)}"
                      placeholder="ÉÉÉÉ.HH" maxlength="7"
                      class="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-white focus:bg-white text-sm font-bold text-slate-900 focus:border-indigo-500 focus:outline-none transition tabular-nums" />
                  </div>
                </div>
              </div>
            `;
          }).join('');

          container.querySelectorAll('[data-planned-child-idx]').forEach(row => {
            const idx = parseInt(row.dataset.plannedChildIdx, 10);
            const ymInput = row.querySelector('[data-planned-field="yearMonthInput"]');

            if (ymInput) {
              ymInput.addEventListener('input', (e) => {
                const parsed = parseYearMonth(e.target.value);
                e.target.value = parsed.formatted;
                clientData.plannedChildren[idx].plannedYear = parsed.year;
                clientData.plannedChildren[idx].plannedMonth = parsed.month;
                saveClientData();
              });
            }
          });
        } else {
          container.innerHTML = '';
        }
      }

      // ── Gyors magyar dátumválasztó (ÉÉÉÉ.HH.NN gépelés + Év/Hónap legördülő + kattintható naptár) ──
      const HU_MONTH_NAMES = [
        'Január', 'Február', 'Március', 'Április', 'Május', 'Június',
        'Július', 'Augusztus', 'Szeptember', 'Október', 'November', 'December'
      ];
      const HU_WEEKDAY_SHORT = ['H', 'K', 'Sz', 'Cs', 'P', 'Sz', 'V'];
      const huDatePickerInstances = [];

      function parseIsoDateParts(iso) {
        const m = String(iso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return null;
        const y = parseInt(m[1], 10);
        const mo = parseInt(m[2], 10);
        const d = parseInt(m[3], 10);
        if (mo < 1 || mo > 12) return null;
        const maxD = new Date(y, mo, 0).getDate();
        if (d < 1 || d > maxD) return null;
        return { year: y, month: mo, day: d };
      }

      function formatIsoFromParts(y, mo, d) {
        return `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }

      function formatHuDisplayFromIso(iso) {
        const p = parseIsoDateParts(iso);
        if (!p) return '';
        return `${String(p.year).padStart(4, '0')}.${String(p.month).padStart(2, '0')}.${String(p.day).padStart(2, '0')}`;
      }

      function closeAllHuDatePickers(exceptWrapper) {
        huDatePickerInstances.forEach(inst => {
          if (inst.wrapper !== exceptWrapper) inst.close();
        });
      }

      function syncAllHuDatePickers() {
        huDatePickerInstances.forEach(inst => inst.syncFromHidden());
      }

      function initHuDatePickers() {
        const now = new Date();
        const currentYear = now.getFullYear();
        const currentMonth = now.getMonth() + 1;
        const currentDay = now.getDate();

        document.querySelectorAll('[data-hu-date-picker]').forEach(wrapper => {
          const hiddenInput = wrapper.querySelector('input[type="hidden"][data-hu-date-value], input[type="hidden"][data-client-field]');
          const displayInput = wrapper.querySelector('[data-hu-date-display]');
          const toggleBtn = wrapper.querySelector('[data-hu-date-toggle]');
          const clearBtn = wrapper.querySelector('[data-hu-date-clear]');
          const popover = wrapper.querySelector('[data-hu-date-popover]');
          if (!hiddenInput || !displayInput || !popover) return;

          const minYear = parseInt(wrapper.dataset.minYear, 10) || 1925;
          const maxYearOffset = parseInt(wrapper.dataset.maxYearOffset, 10) || 0;
          const maxYear = currentYear + maxYearOffset;
          const defaultYearAttr = wrapper.dataset.defaultYear;
          const fallbackYear = defaultYearAttr === 'current' ? currentYear : (parseInt(defaultYearAttr, 10) || 1990);
          const fallbackMonth = defaultYearAttr === 'current' ? currentMonth : 1;

          let viewYear = fallbackYear;
          let viewMonth = fallbackMonth;
          let isOpen = false;

          function updateClearBtn() {
            if (!clearBtn) return;
            const hasVal = Boolean((hiddenInput.value || '').trim() || (displayInput.value || '').trim());
            clearBtn.classList.toggle('hidden', !hasVal);
          }

          function commitIsoValue(isoStr) {
            if (hiddenInput.value !== isoStr) {
              hiddenInput.value = isoStr;
              hiddenInput.dispatchEvent(new Event('input', { bubbles: true }));
            }
            displayInput.value = formatHuDisplayFromIso(isoStr);
            updateClearBtn();
          }

          function renderPopover() {
            const selected = parseIsoDateParts(hiddenInput.value);
            const yMin = Math.min(minYear, viewYear);
            const yMax = Math.max(maxYear, viewYear);
            const yearOptions = [];
            for (let y = yMax; y >= yMin; y--) {
              yearOptions.push(`<option value="${y}" ${y === viewYear ? 'selected' : ''}>${y}</option>`);
            }
            const monthOptions = HU_MONTH_NAMES.map((name, idx) => {
              const mNum = idx + 1;
              return `<option value="${mNum}" ${mNum === viewMonth ? 'selected' : ''}>${name}</option>`;
            });

            const firstWeekday = (new Date(viewYear, viewMonth - 1, 1).getDay() + 6) % 7; // 0 = Hétfő
            const daysInMonth = new Date(viewYear, viewMonth, 0).getDate();
            const dayCells = [];
            for (let i = 0; i < firstWeekday; i++) {
              dayCells.push('<div></div>');
            }
            for (let d = 1; d <= daysInMonth; d++) {
              const isSel = selected && selected.year === viewYear && selected.month === viewMonth && selected.day === d;
              const isToday = viewYear === currentYear && viewMonth === currentMonth && d === currentDay;
              let cls = 'h-8 w-full rounded-lg text-xs font-semibold flex items-center justify-center transition cursor-pointer tabular-nums ';
              if (isSel) {
                cls += 'bg-sky-600 text-white font-bold shadow-xs hover:bg-sky-700';
              } else if (isToday) {
                cls += 'bg-sky-50 text-sky-700 font-bold ring-1 ring-sky-400 hover:bg-sky-100';
              } else {
                cls += 'text-slate-700 hover:bg-slate-100 hover:text-slate-900';
              }
              dayCells.push(`<button type="button" data-hu-day="${d}" class="${cls}">${d}</button>`);
            }

            popover.innerHTML = `
              <div class="flex items-center gap-1.5 mb-2.5">
                <button type="button" data-hu-nav="-1" title="Előző hónap" aria-label="Előző hónap"
                  class="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 flex items-center justify-center shrink-0 transition cursor-pointer">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" /></svg>
                </button>
                <select data-hu-year aria-label="Év választása"
                  class="w-[74px] px-1.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-white text-xs font-bold text-slate-900 focus:border-sky-500 focus:outline-none cursor-pointer tabular-nums">
                  ${yearOptions.join('')}
                </select>
                <select data-hu-month aria-label="Hónap választása"
                  class="flex-1 min-w-0 px-1.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-white text-xs font-bold text-slate-900 focus:border-sky-500 focus:outline-none cursor-pointer">
                  ${monthOptions.join('')}
                </select>
                <button type="button" data-hu-nav="1" title="Következő hónap" aria-label="Következő hónap"
                  class="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 flex items-center justify-center shrink-0 transition cursor-pointer">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" /></svg>
                </button>
              </div>
              <div class="grid grid-cols-7 gap-1 mb-1">
                ${HU_WEEKDAY_SHORT.map(w => `<div class="text-center text-[10px] font-bold uppercase text-slate-400 py-0.5">${w}</div>`).join('')}
              </div>
              <div class="grid grid-cols-7 gap-1">
                ${dayCells.join('')}
              </div>
              <div class="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                <button type="button" data-hu-today
                  class="px-2.5 py-1 rounded-lg text-[11px] font-bold text-sky-700 bg-sky-50 hover:bg-sky-100 transition cursor-pointer">
                  Ma
                </button>
                <button type="button" data-hu-clear-pop
                  class="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer">
                  Törlés
                </button>
              </div>
            `;
          }

          function open() {
            closeAllHuDatePickers(wrapper);
            const selected = parseIsoDateParts(hiddenInput.value);
            if (selected) {
              viewYear = selected.year;
              viewMonth = selected.month;
            } else {
              viewYear = fallbackYear;
              viewMonth = fallbackMonth;
            }
            renderPopover();
            popover.classList.remove('hidden');
            isOpen = true;
          }

          function close() {
            popover.classList.add('hidden');
            isOpen = false;
          }

          function syncFromHidden() {
            displayInput.value = formatHuDisplayFromIso(hiddenInput.value);
            updateClearBtn();
            if (isOpen) {
              const selected = parseIsoDateParts(hiddenInput.value);
              if (selected) {
                viewYear = selected.year;
                viewMonth = selected.month;
              }
              renderPopover();
            }
          }

          popover.addEventListener('change', (e) => {
            if (e.target.matches('[data-hu-year]')) {
              viewYear = parseInt(e.target.value, 10) || viewYear;
              renderPopover();
            } else if (e.target.matches('[data-hu-month]')) {
              viewMonth = parseInt(e.target.value, 10) || viewMonth;
              renderPopover();
            }
          });

          popover.addEventListener('click', (e) => {
            const navBtn = e.target.closest('[data-hu-nav]');
            if (navBtn) {
              const delta = parseInt(navBtn.dataset.huNav, 10) || 0;
              const nextDate = new Date(viewYear, viewMonth - 1 + delta, 1);
              viewYear = nextDate.getFullYear();
              viewMonth = nextDate.getMonth() + 1;
              renderPopover();
              return;
            }
            const dayBtn = e.target.closest('[data-hu-day]');
            if (dayBtn) {
              const dayNum = parseInt(dayBtn.dataset.huDay, 10);
              commitIsoValue(formatIsoFromParts(viewYear, viewMonth, dayNum));
              close();
              return;
            }
            if (e.target.closest('[data-hu-today]')) {
              commitIsoValue(formatIsoFromParts(currentYear, currentMonth, currentDay));
              close();
              return;
            }
            if (e.target.closest('[data-hu-clear-pop]')) {
              commitIsoValue('');
              close();
            }
          });

          if (toggleBtn) {
            toggleBtn.addEventListener('click', (e) => {
              e.stopPropagation();
              if (isOpen) close();
              else open();
            });
          }

          if (clearBtn) {
            clearBtn.addEventListener('click', (e) => {
              e.stopPropagation();
              commitIsoValue('');
              close();
            });
          }

          displayInput.addEventListener('click', () => {
            if (!isOpen) open();
          });

          displayInput.addEventListener('input', () => {
            const rawDigits = displayInput.value.replace(/\D/g, '').slice(0, 8);
            let formatted = rawDigits;
            if (rawDigits.length > 6) {
              formatted = `${rawDigits.slice(0, 4)}.${rawDigits.slice(4, 6)}.${rawDigits.slice(6, 8)}`;
            } else if (rawDigits.length > 4) {
              formatted = `${rawDigits.slice(0, 4)}.${rawDigits.slice(4, 6)}`;
            }
            displayInput.value = formatted;
            updateClearBtn();

            if (rawDigits.length === 0) {
              if (hiddenInput.value !== '') {
                hiddenInput.value = '';
                hiddenInput.dispatchEvent(new Event('input', { bubbles: true }));
              }
              if (isOpen) renderPopover();
              return;
            }
            if (rawDigits.length === 8) {
              const y = parseInt(rawDigits.slice(0, 4), 10);
              const mo = parseInt(rawDigits.slice(4, 6), 10);
              const d = parseInt(rawDigits.slice(6, 8), 10);
              const clampedMo = Math.min(12, Math.max(1, mo));
              const maxD = new Date(y, clampedMo, 0).getDate();
              const clampedD = Math.min(maxD, Math.max(1, d));
              const iso = formatIsoFromParts(y, clampedMo, clampedD);
              displayInput.value = formatHuDisplayFromIso(iso);
              if (hiddenInput.value !== iso) {
                hiddenInput.value = iso;
                hiddenInput.dispatchEvent(new Event('input', { bubbles: true }));
              }
              viewYear = y;
              viewMonth = clampedMo;
              if (isOpen) renderPopover();
            }
          });

          displayInput.addEventListener('blur', () => {
            // Ha nem teljes a begépelt dátum, állítsuk vissza a legutóbbi érvényes mentett értékre
            setTimeout(() => {
              if (!wrapper.contains(document.activeElement)) {
                displayInput.value = formatHuDisplayFromIso(hiddenInput.value);
                updateClearBtn();
              }
            }, 120);
          });

          displayInput.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' || e.key === 'Enter') {
              close();
              if (e.key === 'Enter') displayInput.blur();
            }
          });

          huDatePickerInstances.push({ wrapper, open, close, syncFromHidden });
          syncFromHidden();
        });

        document.addEventListener('mousedown', (e) => {
          huDatePickerInstances.forEach(inst => {
            if (!inst.wrapper.contains(e.target)) {
              inst.close();
            }
          });
        });
      }

      initHuDatePickers();

      function renderClientDataForm() {
        document.querySelectorAll('[data-client-field]').forEach(el => {
          const field = el.dataset.clientField;
          if (field && clientData[field] !== undefined) {
            el.value = clientData[field];
          }
        });
        syncAllHuDatePickers();
        renderPlannedChildrenList();
        renderChildrenList();
      }

      // Eseménykezelők az Adatok űrlaphoz
      document.querySelectorAll('[data-client-field]').forEach(el => {
        el.addEventListener('input', (e) => {
          const field = e.target.dataset.clientField;
          if (!field) return;
          if (field === 'childrenCount' || field === 'plannedChildrenCount') {
            let num = parseInt(e.target.value, 10);
            if (isNaN(num)) {
              clientData[field] = '';
            } else {
              if (num < 0) { num = 0; e.target.value = 0; }
              if (num > 20) { num = 20; e.target.value = 20; }
              clientData[field] = String(num);
            }
            if (field === 'childrenCount') renderChildrenList();
            if (field === 'plannedChildrenCount') renderPlannedChildrenList();
          } else {
            clientData[field] = e.target.value;
          }
          saveClientData();
          if (field === 'fullName') {
            appState.clientName = e.target.value;
            saveState();
            syncClientNameUI();
          }
          if (field === 'birthDate') {
            if (window.MegtakaritasModule) {
              if (typeof window.MegtakaritasModule.syncPeriodBoundsFromClient === 'function') {
                window.MegtakaritasModule.syncPeriodBoundsFromClient();
              } else if (typeof window.MegtakaritasModule.refreshChart === 'function') {
                window.MegtakaritasModule.refreshChart();
              }
            }
            if (window.HitelModule && typeof window.HitelModule.syncAgeFromClient === 'function') {
              window.HitelModule.syncAgeFromClient();
            }
          }
        });
      });

      // Léptető gombok a számmezőkhöz
      document.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-stepper-target]');
        if (!btn) return;
        const targetId = btn.dataset.stepperTarget;
        const step = parseInt(btn.dataset.stepperStep, 10) || 0;
        const input = document.getElementById(targetId);
        if (!input) return;

        let current = parseInt(input.value, 10) || 0;
        let next = current + step;
        if (next < 0) next = 0;
        if (next > 20) next = 20;

        input.value = next;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });

      function switchTab(tabId) {
        const tabs = document.querySelectorAll('[role="tab"]');
        const panels = document.querySelectorAll('[role="tabpanel"]');

        let selectedTabEl = null;
        tabs.forEach(tab => {
          const isSelected = tab.id === tabId;
          tab.setAttribute('aria-selected', isSelected ? 'true' : 'false');
          if (isSelected) {
            selectedTabEl = tab;
            tab.classList.remove('text-slate-300', 'font-semibold');
            tab.classList.add('bg-white', 'text-slate-900', 'font-bold');
          } else {
            tab.classList.remove('bg-white', 'text-slate-900', 'font-bold');
            tab.classList.add('text-slate-300', 'font-semibold');
          }
        });

        const tabBarListEl = document.getElementById('tabBarList');
        if (selectedTabEl && tabBarListEl && tabBarListEl.scrollWidth > tabBarListEl.clientWidth) {
          const listRect = tabBarListEl.getBoundingClientRect();
          const tabRect = selectedTabEl.getBoundingClientRect();
          if (tabRect.left < listRect.left || tabRect.right > listRect.right) {
            const tabOffsetLeft = (tabRect.left - listRect.left) + tabBarListEl.scrollLeft;
            const targetLeft = Math.max(0, tabOffsetLeft - (tabBarListEl.clientWidth - tabRect.width) / 2);
            tabBarListEl.scrollTo({ left: targetLeft, behavior: 'smooth' });
          }
        }

        panels.forEach(panel => {
          const targetId = 'panel-' + tabId.replace('tab-', '');
          if (panel.id === targetId) {
            panel.classList.add('active');
          } else {
            panel.classList.remove('active');
          }
        });

        activeTabId = tabId;
        updateAppFooterVisibility();
        saveStateNow();

        if (tabId === 'tab-megtakaritas') {
          if (window.MegtakaritasModule) {
            window.MegtakaritasModule.resizeChart();
          }
        }
        if (tabId === 'tab-hitel') {
          if (window.HitelModule) {
            window.HitelModule.syncAgeFromClient();
            if (typeof window.HitelModule.syncFromSavings === 'function') {
              window.HitelModule.syncFromSavings();
            }
            if (typeof window.HitelModule.syncFromCashflow === 'function') {
              window.HitelModule.syncFromCashflow();
            }
          }
        }
      }

      document.querySelectorAll('[role="tab"]').forEach(tab => {
        tab.addEventListener('click', () => switchTab(tab.id));
      });

