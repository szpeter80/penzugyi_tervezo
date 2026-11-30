# Fejlesztési TODO lista

> **Működési szabály:** Amikor a felhasználó `TODO: ...` formában új igényt ír, az új sorszámozott tételként ide kerül feljegyzésre (rövid megvalósítási tervvel együtt), a program kódjának azonnali módosítása nélkül. Később ebből a listából választjuk ki és valósítjuk meg a feladatokat, a kész tételeket pedig `[x]` jelöléssel és verziószámmal zárjuk le.

---

## Nyitott feladatok

- [ ] **TODO-001: Lakáshitel vételár (`Ingatlan vételára`) összelinkelése a Megtakarítás tervező reális inflációval növelt megtakarítási céljával**
  * **Felhasználói kérés:** Linkeljük össze a Lakáshitel kalkulátorban a vételárat a Megtakarítás tervező *Megtakarítási cél* reális inflációval növelt értékével.
  * **Megvalósítási terv:**
    1. **Állapot (`HitelModule`):** Új `propertyPriceLinked` boolean mező felvétele (alapértelmezetten `true` tiszta alapállapotban, régi mentések visszatöltésekor pedig csak akkor `true`, ha a mentett `propertyPrice` `0,1 MFt` pontossággal egyezik a számított célösszeggel, adatvesztés elkerülésére).
    2. **Adatforrás és élő szinkron:** A már meglévő `window.MegtakaritasModule.getRealisticInflatedGoalFt()` függvény (0,1 MFt-ra kerekítve `parseMftToFt(formatMft1(...))`) bekötése `getLinkedPropertyPriceFt()` segédfüggvényen keresztül a `syncFromSavings()`, `init()`, `loadState()`, `resetState()` folyamatokba. Ha a *Vételár* változik, a 2. oszlop százalékos tételei (`renderOneOffCosts()`) és a teljes számítás (`recalculate()`) is frissüljön.
    3. **Felület (UI):** Az *Ingatlan vételára* címke mellé a meglévő kapcsolt mezőkkel (*Havi befizetés*, *Megtakarítás*, *Életkor vásárláskor*) azonos semleges színű link ikon gomb (`#btnTogglePropertyPriceLink`, `#iconPropertyPriceLinked`, `#iconPropertyPriceUnlinked`) elhelyezése, kapcsolt módban `readOnly` beviteli mezővel, kattintással feloldható/visszakapcsolható működéssel és pontosan magyarázó tooltiptel (pl. *„Összekapcsolja a vételárat a Megtakarítás tervező reális inflációval növelt megtakarítási céljával”*).
    4. **Rögzített döntés:** A *Megtakarítás* mező megnevezése és működése változatlan marad (nem nevezzük át „Várható megtakarítás”-ra, mivel a kalkulátor önállóan, meglévő megtakarítással is használható; a link ikon tooltipje ad egyértelmű magyarázatot).
    5. **Dokumentáció & verzió:** Változás rögzítése a `kovetelmenyek.md`-ben és szokásos verzióléptetés mind az 5 szinkronizált fájlban.

- [ ] **TODO-002: Lakáshitel „Vásárlás időpontja” mező és életkor-számítás átalakítása**
  * **Felhasználói kérés:** Az *Ingatlan vételára* előtt legyen egy *Vásárlás időpontja* adat, összelinkelve a *Megtakarítás tervező* lejárata utáni első hónappal (`endYear`/`endMonth` + 1 hónap). Az *Életkor vásárláskor* mező összelinkelt állapotban ebből a dátumból és az *Adatok* modul születési dátumából számoljon.
  * **Rögzített döntések:**
    * **Formátum:** Év + Hónap választó (a *Megtakarítás tervező* felbontásához igazodva).
    * **Üres / 0 hónapos indulás:** Mindig a megtakarítás lejárata + 1 hónap (tiszta alapállapotban is `+1 hónap`).
    * **Születésnap hónapja:** Ha a vásárlás a születés hónapjába esik, a már betöltött új (magasabb) életkort számoljuk (konzervatív banki megközelítés, `calculateAgeAtYearMonth`).
    * **Megnevezés & tooltip:** A *Megtakarítás* mező változatlan marad; minden kapcsolt mezőnél a link ikon tooltipje magyarázza el, mihez kapcsolódik.
  * **Megvalósítási terv:**
    1. **Állapot (`HitelModule`):** Új mezők: `purchaseYear`, `purchaseMonth`, `purchaseDateLinked` (alapértelmezetten `true`; régi mentések visszatöltésekor visszafelé kompatibilis kezelés).
    2. **Kapcsolt dátum számítása:** A *Megtakarítás tervező* lejárati hónapjához (`endYear`, `endMonth`) mindig +1 hónap hozzáadása (december → következő év január), élő frissítés `syncFromSavings()` híváson keresztül a megtakarítás időszakának módosításakor.
    3. **Felület (UI):** A *Hitel paraméterek* blokk legelejére, az *Ingatlan vételára* fölé *Vásárlás időpontja* sor (Év + Hónap választó + semleges link ikon kapcsoló `#btnTogglePurchaseDateLink` magyarázó tooltiptel), kapcsolt módban tiltott/csak olvasható választókkal, feloldva kézzel állíthatóan.
    4. **Életkor vásárláskor (`buyerAgeLinked`):** A `getLinkedClientAge()` átírása a `calculateAgeAtYearMonth(birthDate, purchaseYear, purchaseMonth)` logikára, hogy a mai nap helyett a *Vásárlás időpontja* és a születési dátum alapján számoljon; újraszámolás mind a születési dátum, mind a vásárlás időpontja (vagy a megtakarítás lejárata) változásakor.
    5. **Nyomtatás / PDF / mentés:** A *Vásárlás időpontja* megjelenítése a *Hitel paraméterek* kártyán, mentés/betöltés támogatása, `kovetelmenyek.md` frissítése és verzióléptetés.

- [ ] **TODO-003: „Banki belső JTM scoring limit” mező max. 2 számjegyű korlátozása és keskenyítése**
  * **Felhasználói kérés:** A *Jövedelem, megélhetés* blokkban a *Banki belső JTM scoring limit* értéke max. kétjegyű, és a mező szélessége is tükrözze ezt.
  * **Megvalósítási terv:**
    1. **HTML (`#inputBankJtmBuffer`):** A `w-16` szélesség csökkentése 2 számjegyhez igazított méretre (`w-8` / `w-9`), `maxlength="2"` és számjegyszűrés bevezetése (`type="text" inputmode="numeric"` a böngészőfelesleges number-nyilak elhagyásával, a felette lévő `eFt` mezőkkel egységesen).
    2. **JS (`bindEvents` / `syncInputsFromState`):** Bemenet szűrése legfeljebb 2 számjegyre (`0`–`70` vagy `0`–`60` tartomány egységesítése, jelenleg HTML-ben `max="60"`, JS-ben `70`).
    3. **Dokumentáció & verzió:** Változás rögzítése a `kovetelmenyek.md`-ben és verzióléptetés.

- [ ] **TODO-004: „Alkalmazás webcíme” blokk eltávolítása a Szerviz menüből és QR-kód ikon áthelyezése a hamburger menü fejlécébe**
  * **Felhasználói kérés:** A *Szerviz menüből* vegyük ki az *Alkalmazás webcíme* blokkot. A QR-kódot megnyitó ikont tegyük át a hamburger menü *„Pénzügyi Tervező”* sorába, jobbra zárva; legyen nagyobb és hangsúlyosabb, mint a többi menüpont ikonja, így a *Pénzügyi Tervező* szöveg is címszerűbb, hangsúlyosabb lehet.
  * **Megvalósítási terv:**
    1. **Szerviz menü (`#featureFlagsModal`):** Az *„Alkalmazás webcíme”* blokk (`#serviceMenuAppLink`, `#btnCopyServiceAppLink` és a jelenlegi QR-kód gomb konténere) teljes eltávolítása; a hozzá tartozó felesleges másoló eseménykezelő letisztítása (a QR-kód generáló és megjelenítő ablak marad változatlanul).
    2. **Hamburger menü fejléc (`#mainMenuDropdown`):** A felső sor `flex items-center justify-between gap-2` elrendezésre alakítása: bal oldalon nagyobb, címszerűbb **Pénzügyi Tervező** főcím (pl. `text-base font-extrabold tracking-tight text-slate-900`), jobb oldalon a többi `w-4 h-4` menüpont-ikonnál nagyobb és hangsúlyosabb QR-kód ikongomb (pl. `w-6 h-6` ikon kiemelt keretezett/tónusos gombban, tooltippel: *„QR-kód megjelenítése”*).
    3. **JS viselkedés:** A QR-kód gombra kattintva záródjon be a hamburger menü (`#mainMenuDropdown`), majd nyíljon meg a vektoros SVG QR-kód ablak.
    4. **Dokumentáció & verzió:** A hamburger menüre és a *Szerviz menüre* vonatkozó szabályok frissítése a `kovetelmenyek.md`-ben és verzióléptetés.

- [ ] **TODO-005: Alsó „Bezárás” gomb eltávolítása a Szerviz menüből**
  * **Felhasználói kérés:** A *Szerviz menü* aljára nem kell a *Bezárás* gomb, mert fent már van `✕` bezárás ikon.
  * **Megvalósítási terv:**
    1. **HTML (`#featureFlagsModal`):** Az alsó `#btnDoneFeatureFlagsModal` (*Bezárás*) gomb eltávolítása (és ha a mellette lévő `#featureFlagsVersionNote` sáv üres vagy redundáns, az alsó láblécsáv letisztítása, hogy az *Ügyfél adatok törlése* gomb legyen valóban az ablak alja).
    2. **JS:** A `#btnDoneFeatureFlagsModal` kattintáskezelőjének biztonságos eltávolítása / null-ellenőrzése; a felső `✕` (`#btnCloseFeatureFlagsModal`), háttérre kattintás és `Escape` bezárás marad érintetlenül.
    3. **Dokumentáció & verzió:** Változás rögzítése a `kovetelmenyek.md`-ben és verzióléptetés.

- [ ] **TODO-006: Számozás (`1`, `2`, `3`) eltávolítása a Lakáshitel három fő blokkjának címsora elől**
  * **Felhasználói kérés:** A *„Hitelfelvétel adatai”*, *„Járulékos költségek”* és *„Törvényi és banki megfelelőség”* elől vegyük le a számokat.
  * **Megvalósítási terv:**
    1. **Felület (UI):** A három fekete számozott jelvény (`1`, `2`, `3` `<span>` elemek) eltávolítása a *Hitelfelvétel adatai*, *Járulékos költségek* és *Törvényi és banki megfelelőség* oszlopfejlécekből.
    2. **Nyomtatási nézet és PDF (1:1 felületi egyezés):** Az `1. `, `2. `, `3. ` előtagok eltávolítása ugyanebből a három címsorból a nyomtatható nézetben és a `pdfmake` exportban is.
    3. **Dokumentáció & verzió:** Változás rögzítése a `kovetelmenyek.md`-ben és verzióléptetés.

- [ ] **TODO-007: Számozás (`1.`, `2.`, `3.`, `4.`) eltávolítása a „Törvényi és banki megfelelőség” alblokkjainak fejlécéből**
  * **Felhasználói kérés:** A *„Törvényi és banki megfelelőség”* blokkjai fejlécéből is vegyük le a számokat.
  * **Megvalósítási terv:**
    1. **Felület (UI), nyomtatási nézet és PDF (1:1 felületi egyezés):** Az `1. `, `2. `, `3. `, `4. ` előtagok eltávolítása mind a négy kártyafejlécből:
       * *MNB HFM / LTV szabály (max. 80%)*
       * *MNB JTM & Banki Scoring*
       * *Életkori korlát a futamidő végén*
       * *Valós háztartási Cash-Flow*
    2. **Dokumentáció & verzió:** Változás rögzítése a `kovetelmenyek.md`-ben és verzióléptetés.

---

## Elvégzett feladatok

- [x] **TODO-008: Adatvédelmi ellenőrzés (`data_protection_check.md`)** *(elvégzve: 2026-11-29; minden talált adatvédelmi aggály megtisztítva: `v122`, a `data_protection_check.md` kiürítve)*
