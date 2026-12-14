import {createRoot, hydrateRoot} from 'react-dom/client';
import {BrowserRouter} from 'react-router-dom';
import App from './App.tsx';
import './index.css';

const rootEl = document.getElementById('root')!;
const hasPrerenderedContent =
  rootEl.firstElementChild !== null &&
  !rootEl.innerHTML.trim().startsWith('<!--app-html-->');

const app = (
  <BrowserRouter>
    <App />
  </BrowserRouter>
);

if (hasPrerenderedContent) {
  hydrateRoot(rootEl, app);
} else {
  createRoot(rootEl).render(app);
}
