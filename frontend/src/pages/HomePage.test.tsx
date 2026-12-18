/** The preview page in both languages: every text is there in that language
 *  (no raw keys, no English left on the German page), with the project link
 *  and both QR codes. */

import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n';
import en from '../locales/en.json';
import HomePage from './HomePage';

afterEach(cleanup);

function page(lng: string) {
  void i18n.changeLanguage(lng);
  const { container } = render(
    <MemoryRouter>
      <HomePage />
    </MemoryRouter>
  );
  return container;
}

describe('home preview', () => {
  it.each(['en', 'de'])('shows every text in %s, none as a raw key', (lng) => {
    const text = page(lng).textContent ?? '';
    expect(text).not.toMatch(/home_preview\.|analysis\.parts\.|appshell\.|home\.[a-z_]+/);
  });

  it('is German on the German page, part titles as on the analysis page', () => {
    const text = page('de').textContent ?? '';
    for (const word of [
      'So funktioniert es',
      'Potenzialanalyse',
      'Was macht die Pinch-Analyse?',
      'Zur Projekt-Website',
    ])
      expect(text).toContain(word);
    for (const english of [
      en.home_preview.how_title,
      en.home_preview.integration_more_title,
      en.home_preview.project_link,
    ])
      expect(text).not.toContain(english);
    expect(text).toContain(i18n.t('analysis.parts.heat_pump', { lng: 'de' }));
  });

  it('links the project website and shows both QR codes, drawn in the page', async () => {
    const c = page('en');
    expect(c.querySelector('a[href="https://www.heattransplan.de/"]')).not.toBeNull();
    // Drawn here, not by an online QR service (it would get every visitor's address).
    await waitFor(() =>
      expect(c.querySelectorAll('figure img[src^="data:image/svg+xml"]')).toHaveLength(2)
    );
    const links = [...c.querySelectorAll('figure a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(['https://www.heattransplan.de/', `${window.location.origin}/`]);
  });
});
