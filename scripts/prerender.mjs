import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const serverDir = path.join(distDir, 'server');
const htmlPath = path.join(distDir, 'index.html');

async function prerender() {
  const serverEntry = path.join(serverDir, 'entry-server.js');
  if (!fs.existsSync(serverEntry)) {
    throw new Error(`Missing SSR bundle at ${serverEntry}`);
  }
  const {render} = await import(pathToFileURL(serverEntry).href);
  const appHtml = render();
  const template = fs.readFileSync(htmlPath, 'utf-8');
  const renderedHtml = template.replace('<!--app-html-->', appHtml);
  fs.writeFileSync(htmlPath, renderedHtml, 'utf-8');
  fs.rmSync(serverDir, {recursive: true, force: true});
  console.log('Prerendered landing page HTML written to dist/index.html');
}

prerender().catch((err) => {
  console.error('Prerender failed:', err);
  process.exit(1);
});
