import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runSmokeTests } from './smoke-test.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT_DIR, 'app-src');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const REQUIRED_MODULE_IDS = [
  'tab-adatok', 'panel-adatok',
  'tab-gepjarmu', 'panel-gepjarmu',
  'tab-cashflow', 'panel-cashflow',
  'tab-megtakaritas', 'panel-megtakaritas',
  'tab-hitel', 'panel-hitel',
];

function readText(filePath) {
  return fs.readFileSync(filePath, 'utf8');
}

function writeIfChanged(filePath, nextContent) {
  const prevContent = fs.existsSync(filePath) ? readText(filePath) : null;
  if (prevContent === nextContent) return false;
  fs.writeFileSync(filePath, nextContent, 'utf8');
  return true;
}

function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function formatBudapestIsoNow(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Budapest',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZoneName: 'shortOffset',
  }).formatToParts(date);

  const byType = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const tzRaw = byType.timeZoneName || 'GMT+1';
  const offsetMatch = tzRaw.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
  let offset = '+01:00';
  if (offsetMatch) {
    const sign = offsetMatch[1];
    const hh = String(offsetMatch[2]).padStart(2, '0');
    const mm = String(offsetMatch[3] || '00').padStart(2, '0');
    offset = `${sign}${hh}:${mm}`;
  }
  const hour = byType.hour === '24' ? '00' : byType.hour;
  return `${byType.year}-${byType.month}-${byType.day}T${hour}:${byType.minute}:${byType.second}${offset}`;
}

function maybeBumpVersion(versionJsonPath) {
  const bumpIdx = process.argv.indexOf('--bump');
  if (bumpIdx === -1) return null;

  const summary = (process.argv[bumpIdx + 1] || '').trim();
  if (!summary || summary.startsWith('--')) {
    throw new Error('Usage: node scripts/build-app.mjs --bump "<rövid változásleírás>"');
  }

  const versionData = JSON.parse(readText(versionJsonPath));
  const prevNum = Number(versionData.version);
  if (!Number.isInteger(prevNum) || prevNum < 1) {
    throw new Error(`Invalid current version in public/version.json: ${versionData.version}`);
  }
  const nextNum = prevNum + 1;
  const nextLabel = `v${nextNum}`;
  const entry = {
    version: nextLabel,
    releasedAt: formatBudapestIsoNow(),
    timezone: 'Europe/Budapest',
    summary,
  };

  versionData.version = nextNum;
  versionData.label = nextLabel;
  versionData.changelog = [entry, ...(Array.isArray(versionData.changelog) ? versionData.changelog : [])];

  fs.writeFileSync(versionJsonPath, `${JSON.stringify(versionData, null, 2)}\n`, 'utf8');
  console.log(`[build-app] Bumped public/version.json: v${prevNum} -> ${nextLabel}`);
  return versionData;
}

function validateVersionData(versionData) {
  const appVersionNum = Number(versionData.version);
  if (!Number.isInteger(appVersionNum) || appVersionNum < 1) {
    throw new Error(`Invalid version in public/version.json: ${versionData.version}`);
  }
  const appVersion = `v${appVersionNum}`;
  if (versionData.label !== appVersion) {
    throw new Error(`Mismatch in public/version.json: label="${versionData.label}" vs expected "${appVersion}"`);
  }
  if (!Array.isArray(versionData.changelog) || versionData.changelog.length === 0) {
    throw new Error('public/version.json must contain a non-empty changelog array.');
  }
  const latest = versionData.changelog[0];
  if (!latest || latest.version !== appVersion) {
    throw new Error(`Latest changelog entry (${latest && latest.version}) does not match current version (${appVersion}).`);
  }
  if (!latest.summary || !String(latest.summary).trim()) {
    throw new Error(`Latest changelog entry (${appVersion}) has an empty summary.`);
  }
  if (latest.releasedAt && Number.isNaN(Date.parse(latest.releasedAt))) {
    throw new Error(`Latest changelog entry (${appVersion}) has invalid releasedAt: ${latest.releasedAt}`);
  }
  const seenVersions = new Set();
  for (const entry of versionData.changelog) {
    if (!entry || !entry.version) {
      throw new Error('Changelog contains an entry without a version field.');
    }
    if (seenVersions.has(entry.version)) {
      throw new Error(`Duplicate version "${entry.version}" found in public/version.json changelog.`);
    }
    seenVersions.add(entry.version);
  }
  return {
    appVersionNum,
    appVersion,
    appFileVersion: `v${String(appVersionNum).padStart(4, '0')}`,
  };
}

function formatEmbeddedChangelog(entries) {
  const indent = '      ';
  const itemIndent = '        ';
  const propIndent = '          ';
  const lines = ['['];
  entries.forEach((entry, idx) => {
    const comma = idx < entries.length - 1 ? ',' : '';
    const props = [`${propIndent}version: ${JSON.stringify(entry.version)}`];
    if (entry.releasedAt !== undefined) {
      props.push(`${propIndent}releasedAt: ${JSON.stringify(entry.releasedAt)}`);
    }
    if (entry.timezone !== undefined) {
      props.push(`${propIndent}timezone: ${JSON.stringify(entry.timezone)}`);
    }
    props.push(`${propIndent}summary: ${JSON.stringify(entry.summary)}`);
    lines.push(`${itemIndent}{`);
    lines.push(props.join(',\n'));
    lines.push(`${itemIndent}}${comma}`);
  });
  lines.push(`${indent}]`);
  return lines.join('\n');
}

function syncWrapperFiles(appVersion, outputFilename) {
  const syncedFiles = [];

  // 1. Sync src/App.tsx iframe src and title
  const appTsxPath = path.join(ROOT_DIR, 'src/App.tsx');
  const appTsxOrig = readText(appTsxPath);
  const appTsxNext = appTsxOrig
    .replace(/src="\.\/penzugyi_tervezo_v\d+\.html"/, `src="./${outputFilename}"`)
    .replace(/title="Pénzügyi Tervező \(v\d+\)"/, `title="Pénzügyi Tervező (${appVersion})"`);

  if (!appTsxNext.includes(`src="./${outputFilename}"`) || !appTsxNext.includes(`title="Pénzügyi Tervező (${appVersion})"`)) {
    throw new Error(`Failed to sync version references in src/App.tsx for ${appVersion}`);
  }
  if (writeIfChanged(appTsxPath, appTsxNext)) {
    syncedFiles.push('src/App.tsx');
  }

  // 2. Sync index.html <title>
  const indexHtmlPath = path.join(ROOT_DIR, 'index.html');
  const indexHtmlOrig = readText(indexHtmlPath);
  const indexHtmlNext = indexHtmlOrig.replace(
    /<title>Pénzügyi Tervező \(v\d+\)<\/title>/,
    `<title>Pénzügyi Tervező (${appVersion})</title>`
  );

  if (!indexHtmlNext.includes(`<title>Pénzügyi Tervező (${appVersion})</title>`)) {
    throw new Error(`Failed to sync <title> in index.html for ${appVersion}`);
  }
  if (writeIfChanged(indexHtmlPath, indexHtmlNext)) {
    syncedFiles.push('index.html');
  }

  return syncedFiles;
}

function validateAssembledApp(html, includedSources) {
  // 1. Validate inline <script> blocks parse cleanly
  const scriptRegex = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  let scriptCount = 0;
  let match;
  while ((match = scriptRegex.exec(html)) !== null) {
    scriptCount += 1;
    try {
      new Function(match[1]);
    } catch (err) {
      throw new Error(`Inline script #${scriptCount} syntax error: ${err.message}`);
    }
  }

  // 2. Collect static HTML IDs & validate zero duplicates
  const htmlWithoutScripts = html.replace(/<script[\s\S]*?<\/script>/gi, '');
  const idCounts = new Map();
  const idRegex = /\bid="([^"]+)"/g;
  while ((match = idRegex.exec(htmlWithoutScripts)) !== null) {
    idCounts.set(match[1], (idCounts.get(match[1]) || 0) + 1);
  }
  const duplicateIds = [...idCounts.entries()].filter(([, count]) => count > 1);
  if (duplicateIds.length > 0) {
    throw new Error(`Duplicate static HTML IDs found: ${duplicateIds.map(([id, c]) => `${id}(${c})`).join(', ')}`);
  }
  const staticIds = new Set(idCounts.keys());

  // 3. Validate all 5 required module tabs & panels exist + favicon integrity
  const missingCoreIds = REQUIRED_MODULE_IDS.filter((id) => !staticIds.has(id));
  if (missingCoreIds.length > 0) {
    throw new Error(`Missing required module tab/panel IDs: ${missingCoreIds.join(', ')}`);
  }
  if (!html.includes('rel="icon" type="image/svg+xml" href="data:image/svg+xml,')) {
    throw new Error('Standalone HTML is missing its inline SVG favicon.');
  }
  if (!fs.existsSync(path.join(PUBLIC_DIR, 'favicon.svg'))) {
    throw new Error('Missing public/favicon.svg asset.');
  }

  // 4. Collect dynamically constructed IDs across JS modules
  const dynamicIds = new Set();
  const jsModules = includedSources.filter((src) => src.relPath.endsWith('.js'));
  const htmlModules = includedSources.filter((src) => src.relPath.endsWith('.html'));

  for (const mod of jsModules) {
    const dynAttrRe = /\bid=["']([A-Za-z_][A-Za-z0-9_-]*)["']/g;
    while ((match = dynAttrRe.exec(mod.content)) !== null) dynamicIds.add(match[1]);
    const dynPropRe = /\.id\s*=\s*['"]([A-Za-z_][A-Za-z0-9_-]*)['"]/g;
    while ((match = dynPropRe.exec(mod.content)) !== null) dynamicIds.add(match[1]);
  }
  const knownIds = new Set([...staticIds, ...dynamicIds]);

  // 5. Validate HTML attribute ID references (for, aria-controls, aria-labelledby, aria-describedby)
  const brokenHtmlRefs = [];
  let htmlRefCount = 0;
  for (const mod of htmlModules) {
    const attrRe = /\b(for|aria-controls|aria-labelledby|aria-describedby)="([^"]+)"/g;
    while ((match = attrRe.exec(mod.content)) !== null) {
      const attr = match[1];
      const line = lineNumberAt(mod.content, match.index);
      for (const refId of match[2].trim().split(/\s+/)) {
        if (!refId) continue;
        htmlRefCount += 1;
        if (!knownIds.has(refId)) {
          brokenHtmlRefs.push(`app-src/${mod.relPath}:${line} ${attr}="${refId}"`);
        }
      }
    }
  }
  if (brokenHtmlRefs.length > 0) {
    throw new Error(`Broken HTML ID reference(s) found:\n  - ${brokenHtmlRefs.join('\n  - ')}`);
  }

  // 6. Validate JS -> DOM ID references (getElementById, querySelector('#id'), and binding helpers)
  const brokenJsRefs = [];
  const checkedJsIds = new Set();
  const jsRefPatterns = [
    { label: 'getElementById', re: /\bgetElementById\(\s*['"]([A-Za-z_][A-Za-z0-9_-]*)['"]\s*\)/g },
    { label: 'querySelector', re: /\bquerySelector(?:All)?\(\s*['"]#([A-Za-z_][A-Za-z0-9_-]*)(?=[\s.,:[>~+'"])/g },
    {
      label: 'domHelper',
      re: /\b(?:setVal|setChecked|bindNumeric|bindGroupedIntInput|bindServiceEftInput|bindFixedEftInput|bindText|bindCheckbox)\(\s*['"]([A-Za-z_][A-Za-z0-9_-]*)['"]/g,
    },
  ];

  for (const mod of jsModules) {
    for (const { label, re } of jsRefPatterns) {
      re.lastIndex = 0;
      while ((match = re.exec(mod.content)) !== null) {
        const refId = match[1];
        checkedJsIds.add(refId);
        if (!knownIds.has(refId)) {
          const line = lineNumberAt(mod.content, match.index);
          brokenJsRefs.push(`app-src/${mod.relPath}:${line} ${label}('${refId}')`);
        }
      }
    }
  }
  if (brokenJsRefs.length > 0) {
    throw new Error(`Missing DOM ID(s) referenced from JS:\n  - ${brokenJsRefs.join('\n  - ')}`);
  }

  // 7. Warn if data_protection_check.md is non-empty
  const dpPath = path.join(ROOT_DIR, 'data_protection_check.md');
  const dpNonEmpty = fs.existsSync(dpPath) && readText(dpPath).trim().length > 0;

  return {
    scriptCount,
    staticIdCount: staticIds.size,
    checkedJsIdCount: checkedJsIds.size,
    htmlRefCount,
    dpNonEmpty,
  };
}

function buildApp() {
  const versionJsonPath = path.join(PUBLIC_DIR, 'version.json');
  const bumpedData = maybeBumpVersion(versionJsonPath);
  const versionData = bumpedData || JSON.parse(readText(versionJsonPath));
  const { appVersionNum, appVersion, appFileVersion } = validateVersionData(versionData);

  const coreStatePath = path.join(SRC_DIR, 'js/01-core-state.js');
  const coreStateSrc = readText(coreStatePath);
  const dataVerMatch = coreStateSrc.match(/const\s+DATA_VERSION_NUM\s*=\s*(\d+)\s*;/);
  if (!dataVerMatch) {
    throw new Error('Could not find DATA_VERSION_NUM in app-src/js/01-core-state.js');
  }
  const dataVersionNum = Number(dataVerMatch[1]);
  const dataVersion = `v${dataVersionNum}`;

  const templatePath = path.join(SRC_DIR, 'template.html');
  let html = readText(templatePath);

  // Resolve <!-- @include relative/path --> directives
  const includedSources = [];
  html = html.replace(/<!--\s*@include\s+([^\s]+)\s*-->/g, (_match, relPath) => {
    const absPath = path.join(SRC_DIR, relPath);
    if (!fs.existsSync(absPath)) {
      throw new Error(`Missing included source file: app-src/${relPath}`);
    }
    const content = readText(absPath);
    includedSources.push({ relPath, content });
    return content;
  });

  if (/<!--\s*@include\b/.test(html)) {
    throw new Error('Unresolved @include directive remained after assembly.');
  }

  // Inject build-time version & changelog tokens
  const changelogEntries = Array.isArray(versionData.changelog) ? versionData.changelog : [];
  const formattedChangelog = formatEmbeddedChangelog(changelogEntries);

  html = html
    .replaceAll('__APP_VERSION__', appVersion)
    .replaceAll('__APP_FILE_VERSION__', appFileVersion)
    .replaceAll('__DATA_VERSION__', dataVersion)
    .replace(/\/\*\s*@build:APP_VERSION_NUM\s*\*\/\s*\d+/g, String(appVersionNum))
    .replace(/\/\*\s*@build:EMBEDDED_CHANGELOG\s*\*\/\s*\[\s*\]/g, formattedChangelog);

  if (/__APP_VERSION__|__APP_FILE_VERSION__|__DATA_VERSION__|@build:/.test(html)) {
    throw new Error('Unresolved build token remained in assembled HTML.');
  }

  // Run comprehensive integrity & DOM ID cross-checks
  const stats = validateAssembledApp(html, includedSources);

  // Run automated runtime calculation & F5 persistence smoke tests
  const smokePassed = runSmokeTests(html);

  // Write single-file standalone output
  const outputFilename = `penzugyi_tervezo_${appFileVersion}.html`;
  const outputPath = path.join(PUBLIC_DIR, outputFilename);
  fs.writeFileSync(outputPath, html, 'utf8');

  // Remove older generated penzugyi_tervezo_v*.html files
  const removedFiles = [];
  for (const entry of fs.readdirSync(PUBLIC_DIR)) {
    if (/^penzugyi_tervezo_v\d+\.html$/.test(entry) && entry !== outputFilename) {
      fs.unlinkSync(path.join(PUBLIC_DIR, entry));
      removedFiles.push(entry);
    }
  }

  // Auto-sync wrapper files (src/App.tsx, index.html) to match public/version.json
  const syncedFiles = syncWrapperFiles(appVersion, outputFilename);

  console.log(
    `[build-app] Built public/${outputFilename} (${appVersion} | Adat: ${dataVersion}) from ${includedSources.length} modules ` +
    `(${stats.scriptCount} scripts OK, ${stats.staticIdCount} IDs / 0 dupes, ${stats.checkedJsIdCount} JS + ${stats.htmlRefCount} HTML ID refs OK, ${smokePassed.length} runtime tests OK: ${smokePassed.join(', ')}).`
  );
  if (syncedFiles.length > 0) {
    console.log(`[build-app] Synced wrapper file(s): ${syncedFiles.join(', ')}`);
  }
  if (removedFiles.length > 0) {
    console.log(`[build-app] Removed stale HTML file(s): ${removedFiles.join(', ')}`);
  }
  if (stats.dpNonEmpty) {
    console.warn('[build-app] WARNING: data_protection_check.md is non-empty! Review before releasing.');
  }
}

buildApp();
