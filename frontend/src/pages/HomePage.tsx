/** The home page: the app's own structure (1 Data Collection, 2–4 the parts
 *  of Potential Analysis, the results), each card opening the guided tour at
 *  its place, and the ways to start. The titles are the banners' own labels
 *  (PARTS in tour/guidedTour.ts). */

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { track } from '../api/usage';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BookOpen, Bot, CirclePlay, FileText, FolderOpen } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useFeatures } from '../hooks/useFeatures';
import LiveSetup from '../live/LiveSetup';
import { CHAPTERS, PARTS, type PartNumber } from '../tour/guidedTour';
import {
  TRY_EXAMPLE,
  hasOwnData,
  loadExampleProject,
  tourWithExample,
} from '../tour/tourWithExample';
import styles from './HomePage.module.css';

const PROJECT_URL = 'https://www.heattransplan.de/';
const PROJECT_IMG_URL = '/api/tiles/home-image';

/** A QR code for a link, drawn in the browser: an online QR service would
 *  get every visitor's address. */
function QrCode({ url, alt }: { url: string; alt: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let live = true;
    // SVG: drawn without a canvas, sharp at any size.
    QRCode.toString(url, { type: 'svg', margin: 2 })
      .then((svg) => live && setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [url]);
  return src ? <img src={src} alt={alt} width={200} height={200} /> : null;
}

interface Card {
  key: string;
  chapter: number;
  /** One of the app's numbered steps: number and title as its banner shows them. */
  part?: PartNumber;
  icon?: LucideIcon;
  /** Bullets for "more about it", folded away: home_preview.<key>_more_<n>. */
  more?: number;
}

/** The app's structure: its pages, and the three parts of Potential Analysis. */
const GROUPS: Array<{ label: string; cards: Card[] }> = [
  {
    label: 'appshell.nav.data_collection',
    cards: [{ key: 'collect', chapter: CHAPTERS.collect, part: 1 }],
  },
  {
    label: 'appshell.nav.potential_analysis',
    cards: [
      { key: 'integration', chapter: CHAPTERS.integration, part: 2, more: 4 },
      { key: 'heat_pump', chapter: CHAPTERS.heat_pump, part: 3 },
      { key: 'costs', chapter: CHAPTERS.costs, part: 4 },
    ],
  },
  {
    label: 'home_preview.results_group',
    cards: [{ key: 'results', chapter: CHAPTERS.results, icon: FileText }],
  },
];

export default function HomePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const features = useFeatures();
  const [setupOpen, setSetupOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Busy while the example loads; a failure shows under the buttons.
  const withExample = async (run: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await run();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const tour = (from: number) => {
    track('ui:tour');
    return withExample(() => tourWithExample(navigate, t, from));
  };

  const tryExample = async () => {
    if (hasOwnData() && !window.confirm(t('home_preview.example_replace'))) return;
    track('ui:try_example');
    await withExample(async () => {
      await loadExampleProject(TRY_EXAMPLE);
      navigate('/data-collection');
    });
  };

  return (
    <div className={styles.page}>
      {/* The name between the project's picture and the QR codes. */}
      <header className={styles.hero}>
        <a href={PROJECT_URL} target="_blank" rel="noopener noreferrer" className={styles.heroImg}>
          <img src={PROJECT_IMG_URL} alt={t('home_preview.project_img_alt')} />
        </a>
        <div className={styles.heroMain}>
          <h1 className="notranslate">HeatTransPlan</h1>
          <p className={styles.lead}>{t('home_preview.lead')}</p>
          <p className={styles.project}>
            {t('home_preview.project_text')}{' '}
            <a href={PROJECT_URL} target="_blank" rel="noopener noreferrer">
              {t('home_preview.project_link')} ↗
            </a>
          </p>
          <div className={styles.heroActions}>
            <button className="btn btn-primary" onClick={() => void tour(0)} disabled={busy}>
              <CirclePlay size={16} /> {t('home_preview.start_tour')}
            </button>
            <button className="btn" onClick={() => void tryExample()} disabled={busy}>
              <FolderOpen size={16} /> {t('home_preview.try_example')}
            </button>
          </div>
          <p className={styles.heroHint}>{t('home_preview.tour_hint')}</p>
          {error && <p className={styles.error}>{error}</p>}
        </div>
        <div className={styles.qrs}>
          {[
            { url: PROJECT_URL, label: t('home.project_website') },
            // This app's own address: right on a laptop and on the server alike.
            { url: `${window.location.origin}/`, label: t('home.app') },
          ].map(({ url, label }) => (
            <figure key={label}>
              <a href={url} target="_blank" rel="noopener noreferrer">
                <QrCode url={url} alt={t('home_preview.qr_alt', { name: label })} />
              </a>
              <figcaption>{label}</figcaption>
            </figure>
          ))}
        </div>
      </header>

      <section aria-labelledby="hp-how">
        <h2 id="hp-how">{t('home_preview.how_title')}</h2>
        <div className={styles.flow}>
          {GROUPS.map((group, gi) => (
            <div key={group.label} className={styles.groupWrap}>
              {gi > 0 && (
                <span className={styles.arrow} aria-hidden="true">
                  →
                </span>
              )}
              <div className={styles.group}>
                <span className={styles.groupLabel}>{t(group.label)}</span>
                <ol className={styles.cards}>
                  {group.cards.map(({ key, chapter, part, icon: Icon, more }) => (
                    <li key={key} className={styles.step}>
                      <div className={styles.stepHead}>
                        {part ? (
                          <span className={styles.num}>{part}</span>
                        ) : (
                          Icon && <Icon size={20} aria-hidden="true" />
                        )}
                      </div>
                      {/* A step keeps its banner's own title. */}
                      <h3>
                        {/* A card may have its own title (with soft hyphens, so a long
                            German word breaks inside the narrow card). */}
                        {part
                          ? t(`home_preview.${key}_title`, { defaultValue: t(PARTS[part].title) })
                          : t(`home_preview.${key}_title`)}
                      </h3>
                      <p>{t(`home_preview.${key}_text`)}</p>
                      <p className={styles.need}>
                        <strong>{t(`home_preview.${key}_need_label`)}</strong>{' '}
                        {t(`home_preview.${key}_need`)}
                      </p>
                      {more && (
                        <details className={styles.details}>
                          <summary>{t(`home_preview.${key}_more_title`)}</summary>
                          <ul>
                            {Array.from({ length: more }, (_, n) => (
                              <li key={n}>{t(`home_preview.${key}_more_${n + 1}`)}</li>
                            ))}
                          </ul>
                        </details>
                      )}
                      <button
                        className={styles.showMe}
                        onClick={() => void tour(chapter)}
                        disabled={busy}
                      >
                        {t('home_preview.show_me')} ▶
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="hp-more">
        <h2 id="hp-more">{t('home_preview.more_title')}</h2>
        <div className={styles.more}>
          {features.ai && (
            <button className={styles.moreCard} onClick={() => setSetupOpen(true)}>
              <Bot size={20} aria-hidden="true" />
              <span>
                <strong>{t('home_preview.ai_title')}</strong>
                <span>{t('home_preview.ai_text')}</span>
              </span>
            </button>
          )}
          <a className={styles.moreCard} href="/docs/" target="_blank" rel="noopener noreferrer">
            <BookOpen size={20} aria-hidden="true" />
            <span>
              <strong>{t('home_preview.docs_title')}</strong>
              <span>{t('home_preview.docs_text')}</span>
            </span>
          </a>
        </div>
      </section>

      <section aria-labelledby="hp-good" className={styles.good}>
        <h2 id="hp-good">{t('home_preview.good_title')}</h2>
        <ul>
          <li>{t('home_preview.good_data')}</li>
          {features.ai && <li>{t('home_preview.good_ai')}</li>}
        </ul>
      </section>

      <footer className={styles.legal}>
        <Link to="/legal#impressum">{t('home_preview.legal_imprint')}</Link>
        <Link to="/legal#datenschutz">{t('home_preview.legal_privacy')}</Link>
        <Link to="/legal#barrierefreiheit">{t('home_preview.legal_accessibility')}</Link>
      </footer>

      {setupOpen && <LiveSetup onClose={() => setSetupOpen(false)} />}
    </div>
  );
}
