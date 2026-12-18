import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './i18n';
// The font is served by the app itself, not by Google Fonts: loading it from
// Google sends every visitor's address to Google (LG München I, 3 O 17493/20).
import '@fontsource-variable/inter';
import './index.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
);
