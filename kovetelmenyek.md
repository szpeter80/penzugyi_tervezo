# Alkalmazás követelmények és fejlesztési szabályok

> **Karbantartási elv:** Az aktuális programverzió egyetlen hiteles forrása a `public/version.json`, az adatverzióé pedig a `DATA_VERSION_NUM` az `app-src/js/01-core-state.js` fájlban. Ez a fájl nem tartalmaz kézzel ismételt aktuális verziószámokat (`vX` / `vXXXX` jelölést használ), így csak valódi szabály- vagy funkcióváltozáskor kell frissíteni.

---

## 1. Verziókezelés, build és fejlesztési folyamat

* **Verzióléptetés:** Minden alkalmazásmódosításnál eggyel nő a programverzió (`public/version.json` `version` és `label`). Adatstruktúra-változáskor a `DATA_VERSION_NUM` is nő.
* **Fájlnév- és jelölésformátum:**
  * Önálló HTML: négyjegyű, nullákkal kiegészített verzió (`public/penzugyi_tervezo_vXXXX.html`).
  * Felület, mentés, PDF: előnullák nélküli rövid formátum (`Program: vX | Adat: vY`).
  * Mentett PDF fájlnév: `ééééhhnn_óóppmp` időbélyegre végződik (pl. `penzugyi_terv_ugyfel_20261127_143025.pdf`).
* **Verzió megjelenítése:** Statikus `Program: vX | Adat: vY` jelenik meg a hamburger menü alján, a Szerviz menü alján, a balra zárt képernyős láblécen (magyarázó szöveg nélkül), valamint a vektoros PDF minden oldalán; a mentett JSON/böngésző adat mindkettőt rögzíti.
* **Changelog (`public/version.json`):** Minden kiadásnál új bejegyzés: `version`, másodpercre pontos `releasedAt`, `timezone: "Europe/Budapest"` és tömör `summary`.
* **Moduláris forrás és build:** Minden módosítás az `app-src/` forrásfájlokban történik (`template.html`, `styles/main.css`, `html/*.html`, `js/00-utils.js` + `01-*.js`–`08-*.js`, ahol a nagyobb modulok motor/adat és felület fájlokra vannak bontva). Az egyfájlos `public/penzugyi_tervezo_vXXXX.html` kimenetet a `npm run build:app` (`scripts/build-app.mjs`) állítja elő automatikus ellenőrzésekkel (JS szintaxis, duplikált HTML ID-k, JS → HTML és `for`/`aria-*` ID-kereszthivatkozások, kötelező modulok, favicon, changelog-séma, adatvédelmi figyelmeztetés, valamint a `scripts/smoke-test.mjs` automata számítási és F5 mentés–visszatöltés tesztjei), szinkronizálja a `src/App.tsx` és `index.html` verzióhivatkozásait, és törli a korábbi HTML-t (opcionálisan `--bump "<összefoglaló>"` kapcsolóval a `public/version.json` verzióját és budapesti időbélyegű changelogját is lépteti).
* **Böngészős mentés és adatverzió-határ:** A böngésző `localStorage` kulcsa az adatverzióhoz kötött (`penzugyi_tervezo_state_vY`); gépelés közben a mentés 200 ms-os késleltetéssel fut, oldalelhagyáskor (`pagehide` / `beforeunload` / `visibilitychange`) és kritikus műveleteknél azonnal kiíródik. Tiszta lap az `Adat: v11` verziótól: a `v10` és korábbi adatmentések nem tölthetők vissza (importnál hibaablak jelzi).
* **Tipográfia:** Egységesen `IBM Plex Sans`, üres közepű nullával (`"zero" 0`) és egymás alá igazodó számjegyekkel (`"tnum" 1`).
* **Favicon:** Smaragdzöld lekerekített jelvényen fehér dollárjel vektoros SVG (`public/favicon.svg` a webes kerethez, beágyazott data-URI az önálló HTML-ben offline megnyitáshoz).
* **TODO lista (`todo.md`):** A `TODO: ...` kéréseket kódmódosítás és verzióléptetés nélkül, sorszámozva és rövid technikai tervvel kell rögzíteni; megvalósításkor `[x]` + verziószámmal jelölendők.
* **Adatvédelmi ellenőrzés (`data_protection_check.md`):** Ha a fájl létezik és nem üres, minden válaszban kifejezetten figyelmeztetni kell adatvédelmi aggályokra, amíg ki nem ürül.

---

## 2. Keretrendszer, fejléc, modulválasztó és menük

* **Modulok sorrendje és megnevezése:** A fő szekciókat **moduloknak** nevezzük; sorrendjük: *Adatok* (notesz ikon), *Gépjármű költségtervező*, *Bevétel és kiadás tervező*, *Megtakarítás tervező*, *Lakáshitel kalkulátor*.
* **Tapadó felső sáv (`#topStickyChrome`):** Egységes sötét tapadó konténer rés nélkül; aktív modul inverz megjelenéssel (világos háttéren sötét szöveg/ikon). Asztali nézetben egy sorban teljes nevek, mobilon vízszintesen görgethető, jobbra kilógó moduloknál teljes menümagasságú, helyet nem foglaló `>>` jelzéssel.
* **Ügyfélnév kijelző:** Szöveges címke nélkül, csak user ikon + függőleges elválasztó + név. Álló mobilon a felső fejléc külön sorában (teljes képernyőn rejtve); fekvő/nagyobb nézetben a felső fejléc rejtve, az ügyfélnév a modulsor jobb szélén látható (teljes képernyőn is).
* **Teljes képernyős felső fejléc:** Normál módban nincs főcím, verziójelvény vagy műveleti gomb a felső fejlécben; kizárólag fullscreen módban jelenik meg a modulsor felett egy balra zárt *Pénzügyi Tervező* sáv a mobilos kamera-sziget elkerülésére.
* **Hamburger menü (bal szélen fix):** Modulmagasságú, ~60%-os szélességű gomb, az első modultól 2× térközzel (`gap-3` vs `gap-1.5`). Külön *JSON mentés* és *Nyomtatás* gomb nincs. Sorrendje:
  1. Fejléc: **Pénzügyi Tervező** főcím + jobbra zárt, hangsúlyos **láncszem** ikongomb (a menü bezárása után megnyitja a `https://szpeter80.github.io/penzugyi_tervezo/` vektoros SVG QR-kód és kattintható link ablakát).
  2. **Teljes képernyő** (*Teljes képernyő* / *Kilépés a teljes képernyőből*).
  3. **PDF mentés** (vektoros A4 PDF beágyazott JSON mentéssel).
  4. **PDF betöltés** (PDF + kompatibilitásból régi JSON; hibás/mentés nélküli fájlnál csak *Rendben* gombbal zárható hibaablak).
  5. Elválasztó → **Szerviz**.
  6. Elválasztó → **Ügyfél adatok törlése** (megerősítő ablak + Undo; a Szerviz menüben nem szerepel).
  7. Elválasztó → statikus `Program: vX | Adat: vY`.
* **Szerviz menü, Változásjegyzék és frissítésfigyelés:**
  * A *Szerviz menü* böngészőben menti az állapotait; nincs alcíme, tételleírása, webcím-blokkja, törlés gombja és alsó Bezárás gombja (`✕`, háttérkattintás vagy `Escape` zárja), alján `Program: vX | Adat: vY`.
  * Első eleme a letisztult (ikon, leírás és nyíl nélküli) **Változásjegyzék megtekintése** gomb → *Változásjegyzék* ablak (élő `version.json` + beépített tartalék, másodperces `Europe/Budapest` időbélyeg, időzóna-jelvény és alsó Bezárás gomb nélkül).
  * Frissítésfigyelés: alapértelmezetten 60 mp + fülre visszaváltáskor ellenőrzi a `version.json`-t; `fastUpdateCheck` (*Frissítés figyelése (1 mp)*) kapcsolóval 1 mp; új verziónál diszkrét sáv a modulsor alatt adatvesztés nélküli *Frissítés* gombbal.
* **Tiszta indulás és személytelen helykitöltők:** Mentett adat nélküli első megnyitáskor és *Ügyfél adatok törlése* után azonos tiszta alapállapot indul (szövegek `""`, numerikusak `0`, kivéve a Megtakarítás `3% / 5% / 7%` inflációja és `4%` éves hozama, valamint a Lakáshitel rögzített gyári alapértékei). Minden placeholder személytelen (minta nevek, dátumok és autóadatok nélkül).

---

## 3. Modulok szabályai

### 3.1. Adatok
* Nincs életkor-kijelző mező és nincsenek apró betűs magyarázó szövegek a mezők alatt.
* Dátummezők (*Születési dátum*, *Munkaviszony kezdete*): egyedi magyar (`ÉÉÉÉ.HH.NN`) dátumválasztó közvetlen gépeléssel, Év/Hónap legördülővel és napválasztó ráccsal.
* Gyermekek sorrendje (felületen és PDF-ben is): *Gyermekek száma (meglévő)* → *Tervezett további gyermekek száma*.

### 3.2. Gépjármű költségtervező
* Feature flag és „Fejlesztés alatt” képernyő nélkül, a többi modullal azonosan fixen elérhető; a lábléc itt is látható.
* Hasábok nélküli, teljes szélességű egymás alatti blokkok; a szövegekben `+` és `&` helyett vessző szerepel.
* Felső tapadó sávban 1 KPI: **Havi fenntartási költség** (alatta 1 sor: *Éves költség … eFt*). Külön *Havi költségmegoszlás* blokk nincs.
* Összecsukható blokkok sorrendje:
  1. **Autóvásárlás adatai** (csak *Autó vásárlása* módban): vételár, éves értékvesztés (alapért. 10%, >15 évesnél nem számolt, letiltva `--`), finanszírozás/hitel, 2026-os hatósági átírási illeték, eredetiségvizsgálat, okmánydíj, átvizsgálás, kezdő szerviz + egyedi tételek.
  2. **Jármű törzsadatai:** fejlécben rendszámjelvény, összecsukott összefoglaló, jobb oldalon *Meglévő autó / Autó vásárlása* legördülő; tetején közvetlen *JSZP lekérdezés (magyarorszag.hu)* link (`https://magyarorszag.hu/jszp_szuf`) és *JSZP PDF beolvasása* gomb (kliensoldali `pdf.js` X/Y sorépítés, kötelező ellenőrző előnézeti modállal); egymás melletti címke–mező műszaki adatok (max. 4 jegyű gyártási év); 2027-es e-matrica kategória (`D1`/`D2`/`D1M`) és 2026-os NAV gépjárműadó (mobilon pont nélkül egymás alatt; `5E`/`5Z`/elektromos adó- és illetékmentes).
  3. **Jármű állapota:** egymás melletti mezők (*Műszaki érvényesség* és *Km. óra leolvasva* az *Adatok* modullal azonos egyedi magyar `ÉÉÉÉ.HH.NN` dátumválasztóval, max. 7 jegyű *Km. óra állása*, meglévő módban *Becsült piaci érték*, 10%-os értékvesztés / >15 évesnél `--`, TCO értékvesztés-kijelző, JSZP óraállás-előzmény).
  4. **Szerviz költségek:** gyári tételek (*Időszakos szerviz, olajcsere*, *Gumiabroncs, nyári / 4 évszakos*, *Gumiabroncs, téli*, *Akkumulátor* [alapból 5 év], *Váratlan javítási tartalék*) + egyedi tételek; név után **Periódus** oszlop (`hó`/`év`/`km`), max. 4 jegyű pénzügyi ezres tagolású `eFt` összeg és `… eFt/hó` havi bontás (`km`-nél éves futásból számolva).
  5. **Fix fenntartási költségek:** gépjárműadó (automatikus 2026-os NAV díj `eFt`-ra kerekítve), biztosítások, műszaki vizsga, kézzel beírható éves e-matrica (legördülő nélkül), *Parkolás, garázs*, önálló *Mosás, autókozmetika* + egyedi tételek — valamennyi tétel és bontás `eFt` mértékegységben (`eFt/év`, `eFt/2év`, `eFt/hó`), szükség esetén `eFt`-ra kerekítve.
  6. **Futásteljesítménnyel arányos költségek:** éves futás, átlagfogyasztás, üzemanyag egységár + egyedi tételek.
* A modul minden pénzügyi összegmezője (vételár, önerő, induló díjak, piaci érték, szerviz, fix és futásarányos tételek, beleértve az egyedi sorokat) jobbra zárt, pénzügyi ezres tagolású (`1 234`) bevitelt használ. Mind a 4 költségblokk fejlécében fehér keretes *Új tétel* gomb és jobbra zárt `… eFt/hó` összesítő van; a kézzel felvett tételek a költségtervező sorstílusát követik (aktív checkbox, szerkeszthető név, piros kuka törlés). A `gepjarmuData` bekerül a mentésbe, Undo-ba és (kitöltötten) a nyomtatásba/PDF-be.

### 3.3. Bevétel és kiadás tervező
* **3 tapadó KPI:** (1) *Havi bevétel*, (2) *Havi kiadás* (fix Rendszeres befektetés + aktív kiadások; alatta 3 sor: *Rendszeres befektetés*, *Hónapban elköltve*, *Perselybe tenni későbbre*), (3) *Havi szabad egyenleg* (*„Ennyi hibát bír el a kiadási terv”*, legalul kikapcsolt tételek figyelmeztetése).
* **Fix első kiadási elem – Rendszeres befektetés:** nem törölhető és nem kikapcsolható, színes bal sáv nélküli palaszürke kártya, fix *Havi* gyakoriság, Terv/Tény `eFt`, induló megjegyzése: *„Havi rendszerességű befizetés a hosszú távú megtakarításba”*.
* **Fix első két kiadási blokk (*Lakhatás és alapvető megélhetés*, *Közlekedés*):** rögzített helyűek (`systemKey: 'housing'` és `'transport'`), nem törölhetők, nem átrendezhetők és nem kapcsolhatók ki (fejlécükből elhagyva a sorrendező fogantyú, a csoportkapcsoló és a törlés gomb; a 3. blokktól lefelé mindez megmarad). A blokkokon belüli tételek szabadon szerkeszthetők, rendezhetők, kikapcsolhatók és törölhetők, kivéve a *Közlekedés* első 4 sorát.
* **4 linkelt gépjármű tétel a *Közlekedés* blokk elején:** rögzített sorrendű, nem törölhető és nem áthelyezhető tételek a *Gépjármű költségtervező* sarokszámaihoz élőben kapcsolva: **Üzemanyag** (*Havi*, futásarányos költségek), **Fix fenntartás** (*Éves*, fix költségek éves összege → *Perselybe tenni későbbre* KPI), **Szerviz tartalék** (*Éves*, szerviz költségek éves összege → *Perselybe tenni későbbre* KPI) és **Autóhitel** (*Havi*, havi törlesztő). Mind a 4 tétel külön-külön kikapcsolható, a *Művelet* oszlop semleges lánc ikonjával pedig leválasztható / visszakapcsolható (kapcsolt állapotban a *Gyakoriság* és *Terv* zárolt; leválasztva kézzel szerkeszthető; *Tény* és *Megjegyzés* mindig szerkeszthető). A gyári *Tankolás* és *Autókozmetika* sorok kikerültek (alattuk a *Havi bérlet* maradt).
* **Táblázat oszlopai:** Megnevezés → *Gyakoriság* (`Havi`, `Negyedéves`, `Féléves`, `Éves`) → *Terv* (`eFt`, max. 5 jegy, szigorúan csak számjegy) → *Tény* (azonos gyakoriságú, max. 5 jegy, szigorúan csak számjegy) → *Havi terv* (Havi tételnél üres) → *Bevételeknél* kattintható **Banki elfogadás** (`bankAccepted`, alapért. zöld *„Banki elfogadott”* ↔ borostyán *„Bank nem fogadja el”*, JTM tooltiptel) → *Megjegyzés* (*„Megjegyzés, számítási mód, stb”*). Külön *Eltérés* oszlop nincs.
* **Tény színezés és csoportcímsor:** Kiadásnál `Tény <= Terv` zöld / `> Terv` piros; bevételnél `Tény >= Terv` zöld / `< Terv` piros; üresen semleges. Kiadási csoport címsora: `Csoportnév (tervezett havi X eFt[, túllépve Y eFt-tal / megmaradt Y eFt])` tételszám nélkül; az eltérés csak a kitöltött *Tény* tételek tervéhez viszonyít.
* **Gombok:** Mindkét fő blokk fejlécében **Tény adatok nullázása** gomb (Undo-val); az összes hozzáadás és nullázás gomb egységes fehér hátterű, keretezett stílusú.
* **Reszponzivitás:** Álló mobilon a sor mezői 1 oszlopban egymás alatt; `< 1280px` tableten a *Megjegyzés* külön teljes szélességű sorban; `>= 1280px` egy sorban.
* **Drag & drop:** Bevételek, a 3. blokktól induló kiadási csoportok és a nem linkelt kiadási tételek (csoportok között és üres/összecsukott csoportba is, a *Közlekedés* első 4 linkelt sora alá) egérrel, érintéssel és billentyűzettel (`Fel`/`Le`) átrendezhetők; fogantyúk `.no-print`.

### 3.4. Megtakarítás tervező
* **Színvilág:** Minden megtakarítási/befizetési elem egységesen smaragdzöld (`#059669` / `emerald`).
* **4 tapadó KPI:**
  1. *Megtakarítási cél:* statikus, `xx,x MFt (jelenértéken)`, alul teljes szélességű kiemelt sávban a cél neve (üresen `—`).
  2. *Várható megtakarítás:* alul *Nettó befizetett tőke*, alatta zöld `+` *Megtermelt hozam*.
  3. *Cél teljesülése:* Optimista / Realista / Pesszimista szövegesen, egész `%` és 1 tizedes MFt, semleges színnel (pl. *„74% teljesült, 12,7 MFt hiányzik”* / *„103% teljesült, 1,2 MFt többlet”* / *„100% teljesült”*).
  4. *Eseti be- és kifizetések:* `+x / −y eFt` vagy `—`, jelvény és alsó sor nélkül.
* **Terv paraméterei panel** (jobbra keskeny sávba összecsukható), sorrend:
  1. *Megtakarítási cél:* név + `MFt` összeg egy sorban, alcímkék nélkül.
  2. *Infláció:* alapból összecsukott blokk (fejlécben a 3 érték; lenyitva 3 forgatókönyv; induló és törlés utáni gyári alapértékek: `3% / 5% / 7%`).
  3. *Hozam és kamatperiódus:* alapból összecsukott blokk (`0%`–`40%`, induló és törlés utáni gyári alapérték: `4%`; `1`/`3`/`6`/`12` hó + első kamatforduló; kamat havonta időarányosan gyűlik és fordulókor tőkésedik).
  4. *Megtakarítás időtartama:* év + hónap választók (legkorábbi év: születési év vagy `2025`; a *Vége* legördülők kizárólag a *Kezdete* utáni dátumokat kínálják fel, a kezdettel azonos vagy korábbi hónapok/évek nem szerepelnek köztük).
  5. *Befizetések:* csúszka nélküli, max. 5 jegyű, ezres tagolású `eFt` mezők (*Kezdőtőke* és **kapcsolt** *Havi befizetés* `monthlyDepositLinked` ← Rendszeres befektetés, semleges link ikonnal). Fedezethiánynál (üres költségtervezőt kivéve) csak a számérték piros.
  6. *Eseti be- és kifizetések (eFt):* fix típusú tételek, max. 5 jegy, ezres tagolás, nincs alsó összegző/össztörlés; üresen *„Nincs eseti be- vagy kifizetés rögzítve”*. Időszakváltás nem írja át a dátumokat; kilógó tétel sárga sor + figyelmeztetés az időtartam blokkban, és kimarad a számításból.
* **Grafikon:** Nincs lebegő tooltip; fix 4×2-es kijelzősáv felette (1. sor: kiemelt *Teljes megtakarítás* jobbra zárt aktuális `ÉÉÉÉ.HH` időponttal, *Eseti be- / kifizetés*, *Nettó befizetett tőke*, *Jóváírt / Gyűlő kamat*; 2. sor: kiemelt *A cél megvalósulása* a *Realista* célhoz mérve – hiánynál pirosas, elérésnél/többletnél zöld, pl. `34% | 12,5 MFt hiányzik` / `102% | 234 eFt többlet` –, *Optimista / Realista / Pesszimista cél*); függőleges kurzorvonal; 5-tel osztható kerek születésnapok szaggatott vonallal (külön jelmagyarázat nélkül); időtengely-vezérlők alul (átviteli gomb nélkül). Teljes képernyős nagyítás (`Escape`-pel zárható), álló mobilon (`< 768px`) automatikus 90°-os fekvő elforgatással.

### 3.5. Lakáshitel kalkulátor
* **4 tapadó KPI:** Megtakarítás stílusában, bal színes sáv nélkül; HFM/LTV `>80%` (1. KPI) vagy MNB JTM túllépés (2. KPI) esetén az adott KPI, negatív havi szabad egyenleg esetén pedig mind a 4 KPI piros keretet és hátteret kap (`border-rose-500`, `bg-rose-50/65`).
* **Összevont Cash-Flow blokk (KPI-k alatt, teljes szélességben):** **Jövedelem, megélhetés és valós háztartási Cash-Flow** (fejlécben szabad egyenleg jelvény). Balra 3 **kapcsolt** `eFt` (max. 4 jegy) mező — *Banki elfogadott jövedelem* (`officialIncomeLinked`), *Bank által nem elfogadott* (`cashIncomeLinked`), *Meglévő havi kiadások* (`livingExpensesLinked`, Rendszeres befektetés nélkül) — + max. 2 jegyű *Banki belső JTM scoring limit* (`%`, piros kiemeléssel, ha meghaladja az MNB limitet); jobbra vizuális megoszlási sáv és részletes sorok. Negatív havi szabad egyenlegnél a jobb oldali Cash-Flow doboz (`border-rose-200 bg-rose-50/40`) és a fejléc-jelvény (`bg-rose-600 text-white`) a törvényi hibakártyákkal azonos piros stílust kap, miközben a 3. oszlop összesítő státusza kizárólag a törvényi/banki feltételeket tükrözi.
* **3 számozás nélküli oszlop:**
  1. **Hitelfelvétel adatai** (mintaadat gomb nélkül): **kapcsolt** *Vásárlás időpontja* (`purchaseDateLinked`, Megtakarítás vége + 1 hó), **kapcsolt** *Ingatlan vételára* (`propertyPriceLinked`, reális cél 0,1 MFt), **kapcsolt** *Megtakarítás* (`equityLinked`, várható megtakarítás záróegyenlege 0,1 MFt, csúszka nélkül), *„A megtakarítással hogy számoljunk?”*, *Maximális hitelösszeg*, *Szükséges hitelösszeg* (túllépésnél piros + alatta azonos stílusú piros **Hiányzó forrás** mező a `Szükséges − Maximális` különbséggel), *THM (éves)* és *Futamidő* (csúszka + érték egy sorban; *Futamidő* vörös, ha lejáratkori életkor > banki max. életkor), külön-külön egy sorban *Életkor vásárláskor* (**kapcsolt** `buyerAgeLinked`, születésnap hónapjában a magasabb kor) és *Banki max. életkor*, alatta két hasábban *Kamatperiódus* és *HBÉ diszkont (%)*.
  2. **Járulékos költségek:** 5 kötelező eseti tétel (*Vagyonszerzési illeték*, *Ügyvédi munkadíj*, *Értékbecslés*, *Hitel folyósítási díj*, *Közjegyzői okirat díja*) + havi *Ingatlan biztosítás* (*„Jelzáloghitel esetén kötelező”*) nem törölhető/átnevezhető (lakat ikon, világoskék `sky` stílus), kikapcsolható. Illeték és ügyvéd zárójelben mutatja a számított összeget és megtartja a `%` / `eFt` váltógombot; illeték alatt NAV 12 havi részletfizetés kapcsoló. *„Eseti költségek a vételáron felül”* alatt *„+ Új eseti költség”* gomb. Minden összeg `eFt` (max. 5 jegy), fix tételeknél nincs `Ft` gomb.
  3. **Törvényi és banki megfelelőség:** 3 számozás nélküli alblokk (*MNB HFM / LTV szabály (max. 80%)*, *MNB JTM & Banki Scoring* — ha a banki belső JTM limit meghaladja az MNB korlátot, a banki limit és a hozzá tartozó bérigény-számítás áthúzva jelenik meg a felületen és a PDF-ben is —, *Életkori korlát a futamidő végén*). A 2. és 3. oszlop minden összege `eFt`.
* **Tiszta / törlés utáni gyári alapértékek:** **Banki belső JTM scoring limit** `45%`, **THM** `6%`, **Futamidő** `25 év`, **HBÉ diszkont** `10%`, **Vagyonszerzési illeték** `4%`, **Ügyvédi munkadíj** `200 eFt` (fix), **Közjegyzői okirat díja** `110 eFt` (többi numerikus `0`).

---

## 4. Vektoros PDF export

* **Technológia és visszaolvashatóság:** Natív vektoros PDF (`pdfmake` + vektoros SVG grafikon) kijelölhető szöveggel, amelyhez `pdf-lib` szabványos mellékletként (`penzugyi_terv_adat.json`) csatolja a teljes JSON mentést; a *PDF betöltés* innen visszaállítja a teljes tervet. Külön offline/tartalék nyomtatható HTML előnézeti nézet nincs; ha a PDF-könyvtár nem érhető el vagy hiba történik, rövid hibaüzenet jelenik meg.
* **1:1 felületi egyezés:** Csak a felületen is szereplő adatok jelennek meg (nincs külön *Aktív* oszlop: kikapcsolt/időszakon kívüli sor halvány és áthúzott).
* **F/f lézernyomtató-barát stílus:** Fehér alap, 8 mm margó, `1.5px solid #000000` KPI-keretek, eltérő grafikon-vonalminták, azonos magasságú kártyasorok, pontos jobb oldali igazítás.
* **Oldalszerkezet, fejléc és lábléc:**
  * *1. Adatok* borítóoldal: kéthasábos (*egy adat – egy sor*), gyermekek röviden (`2 (2018 Gyermek 1, 2021)`), alsó üres részen halvány geometrikus vízjel.
  * A modulok a felület sorrendjében következnek, mindegyik új oldalon, folyamatos sorszámozással (kihagyás nélkül): kitöltött *Gépjármű költségtervező*, *Bevétel és kiadás tervező*, *Megtakarítás tervező* és *Lakáshitel kalkulátor* (felesleges szekciófejléc-megjegyzések nélkül: nincs *Mértékegység: eFt*, *futamidő* vagy *Státusz*).
  * Fejlécben hangsúlyos ügyfélnév + `ÓÓ:PP` *Készült* időbélyeg; minden oldalon ismétlődő lábléc ügyfélnévvel, oldalszámmal és `Program: vX | Adat: vY` jelöléssel, nyomtatási optimalizálásra utaló szöveg nélkül.
