import {renderToString} from 'react-dom/server';
import {StaticRouter} from 'react-router-dom';
import App from './App';
import i18n from './i18n';

export function render(): string {
  i18n.changeLanguage('en');
  return renderToString(
    <StaticRouter location="/">
      <App />
    </StaticRouter>,
  );
}
