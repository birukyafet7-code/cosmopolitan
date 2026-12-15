import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {applyPageMetaTags, getSiteUrl, PRERENDER_ROUTES} from '../src/config/siteMeta.js';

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
  const template = fs.readFileSync(htmlPath, 'utf-8');
  const siteUrl = getSiteUrl();

  for (const route of PRERENDER_ROUTES) {
    const appHtml = render(route);
    const withMeta = applyPageMetaTags(template, route, siteUrl);
    const renderedHtml = withMeta.replace('<!--app-html-->', appHtml);

    if (route === '/') {
      fs.writeFileSync(htmlPath, renderedHtml, 'utf-8');
    } else {
      const routeDir = path.join(distDir, route.replace(/^\/+/, ''));
      fs.mkdirSync(routeDir, {recursive: true});
      fs.writeFileSync(path.join(routeDir, 'index.html'), renderedHtml, 'utf-8');
    }
  }

  fs.rmSync(serverDir, {recursive: true, force: true});
  console.log(
    `Prerendered ${PRERENDER_ROUTES.length} routes with per-page OG meta tags (${siteUrl}).`,
  );
}

prerender().catch((err) => {
  console.error('Prerender failed:', err);
  process.exit(1);
});
