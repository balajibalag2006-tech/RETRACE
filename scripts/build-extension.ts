/**
 * RETRACE Extension Production Builder
 * Compiles TypeScript source files, bundles dependencies, and packages
 * the unpacked extension into extension/dist/ ready for Chromium loading.
 */

import * as fs from 'fs';
import * as path from 'path';
import ts from 'typescript';

function compileTsCode(code: string): string {
  const result = ts.transpileModule(code, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      removeComments: false,
    },
  });
  return result.outputText;
}

function ensureDir(dirPath: string) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

async function build() {
  console.log('====================================================');
  console.log('  RETRACE BROWSER EXTENSION BUILDER (MANIFEST V3)');
  console.log('====================================================\n');

  const rootDir = path.resolve(__dirname, '..');
  const extDir = path.join(rootDir, 'extension');
  const srcDir = path.join(extDir, 'src');
  const distDir = path.join(extDir, 'dist');

  ensureDir(distDir);
  ensureDir(path.join(distDir, 'icons'));

  // 1. Copy Manifest
  const manifestSrc = path.join(extDir, 'manifest.json');
  const manifestDest = path.join(distDir, 'manifest.json');
  fs.copyFileSync(manifestSrc, manifestDest);
  console.log('✓ Copied manifest.json');

  // 2. Copy Icons
  const iconSizes = [16, 48, 128];
  for (const size of iconSizes) {
    const iconName = `icon-${size}.png`;
    const iconSrc = path.join(extDir, 'icons', iconName);
    const iconDest = path.join(distDir, 'icons', iconName);
    if (fs.existsSync(iconSrc)) {
      fs.copyFileSync(iconSrc, iconDest);
      console.log(`✓ Copied icon: icons/${iconName}`);
    } else {
      console.warn(`! Missing icon: ${iconSrc}`);
    }
  }

  // 3. Copy Popup HTML and CSS
  fs.copyFileSync(path.join(srcDir, 'popup', 'popup.html'), path.join(distDir, 'popup.html'));
  fs.copyFileSync(path.join(srcDir, 'popup', 'popup.css'), path.join(distDir, 'popup.css'));
  console.log('✓ Copied popup.html and popup.css');

  // 4. Compile Background Service Worker
  const swCode = fs.readFileSync(path.join(srcDir, 'background', 'serviceWorker.ts'), 'utf8');
  // Strip import statements for types
  const cleanSwCode = swCode.replace(/import\s+.*from\s+['"].*['"];?/g, '');
  const compiledSw = compileTsCode(cleanSwCode);
  fs.writeFileSync(path.join(distDir, 'background.js'), compiledSw, 'utf8');
  console.log('✓ Compiled background.js');

  // 5. Compile Content Script
  const contentCode = fs.readFileSync(path.join(srcDir, 'content', 'contentScript.ts'), 'utf8');
  const cleanContentCode = contentCode.replace(/import\s+.*from\s+['"].*['"];?/g, '');
  const compiledContent = compileTsCode(cleanContentCode);
  fs.writeFileSync(path.join(distDir, 'content.js'), compiledContent, 'utf8');
  console.log('✓ Compiled content.js');

  // 6. Bundle & Compile Popup Script
  const urlValCode = fs.readFileSync(path.join(srcDir, 'utils', 'urlValidation.ts'), 'utf8');
  const payloadValCode = fs.readFileSync(path.join(srcDir, 'utils', 'payloadValidation.ts'), 'utf8');
  const popupCode = fs.readFileSync(path.join(srcDir, 'popup', 'popup.ts'), 'utf8');

  // Combine into single self-contained bundle for popup
  const combinedPopupCode = `
// --- Inlined urlValidation ---
${urlValCode.replace(/import\s+.*from\s+['"].*['"];?/g, '').replace(/export\s+/g, '')}

// --- Inlined payloadValidation ---
${payloadValCode.replace(/import\s+.*from\s+['"].*['"];?/g, '').replace(/export\s+/g, '')}

// --- Popup Controller ---
${popupCode.replace(/import\s+.*from\s+['"].*['"];?/g, '')}
  `;

  const compiledPopup = compileTsCode(combinedPopupCode);
  fs.writeFileSync(path.join(distDir, 'popup.js'), compiledPopup, 'utf8');
  console.log('✓ Compiled and bundled popup.js');

  console.log('\n----------------------------------------------------');
  console.log(`Extension production build ready at: ${distDir}`);
  console.log('To load in Chromium: chrome://extensions → Enable Developer mode → Load unpacked → select extension/dist/');
  console.log('----------------------------------------------------');
}

build().catch((err) => {
  console.error('Fatal extension build error:', err);
  process.exit(1);
});
