import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT_DIR, 'app-src');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

function readText(filePath) {
  return fs.readFileSync(filePath, 'utf8');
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

function buildApp() {
  const versionJsonPath = path.join(PUBLIC_DIR, 'version.json');
  const versionData = JSON.parse(readText(versionJsonPath));

  const appVersionNum = Number(versionData.version);
  if (!Number.isInteger(appVersionNum) || appVersionNum < 1) {
    throw new Error(`Invalid version in public/version.json: ${versionData.version}`);
  }
  const appVersion = `v${appVersionNum}`;
  const appFileVersion = `v${String(appVersionNum).padStart(4, '0')}`;
  if (versionData.label !== appVersion) {
    throw new Error(`Mismatch in public/version.json: label="${versionData.label}" vs expected "${appVersion}"`);
  }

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
  const includedFiles = [];
  html = html.replace(/<!--\s*@include\s+([^\s]+)\s*-->/g, (_match, relPath) => {
    const absPath = path.join(SRC_DIR, relPath);
    if (!fs.existsSync(absPath)) {
      throw new Error(`Missing included source file: app-src/${relPath}`);
    }
    includedFiles.push(relPath);
    return readText(absPath);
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

  // Validate inline <script> blocks parse cleanly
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

  // Validate zero duplicate static HTML IDs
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

  // Verify wrapper & docs version sync (warn if out of sync, never silently corrupt)
  const warnings = [];
  const appTsx = readText(path.join(ROOT_DIR, 'src/App.tsx'));
  if (!appTsx.includes(`./${outputFilename}`) || !appTsx.includes(`(${appVersion})`)) {
    warnings.push(`src/App.tsx does not reference ./${outputFilename} / (${appVersion})`);
  }
  const indexHtml = readText(path.join(ROOT_DIR, 'index.html'));
  if (!indexHtml.includes(`<title>Pénzügyi Tervező (${appVersion})</title>`)) {
    warnings.push(`index.html title does not match (${appVersion})`);
  }

  console.log(
    `[build-app] Built public/${outputFilename} (${appVersion} | Adat: ${dataVersion}) from ${includedFiles.length} modules (${scriptCount} scripts validated, 0 duplicate IDs).`
  );
  if (removedFiles.length > 0) {
    console.log(`[build-app] Removed stale HTML file(s): ${removedFiles.join(', ')}`);
  }
  if (warnings.length > 0) {
    for (const w of warnings) {
      console.warn(`[build-app] WARNING: ${w}`);
    }
  }
}

buildApp();
