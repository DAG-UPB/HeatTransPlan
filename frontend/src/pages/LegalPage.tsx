/** Impressum, privacy policy and accessibility statement on one page
 *  (/legal#impressum, #datenschutz, #barrierefreiheit), linked at the
 *  bottom of the home page.
 */

import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import './LegalPage.css';

const UPB_IMPRINT = 'https://www.uni-paderborn.de/impressum';
const UPB_POLICY = 'https://www.uni-paderborn.de/datenschutzerklaerung';
const PROJECT_CONTACT = 'https://www.heattransplan.de/kontakt';
const UPB_ACCESSIBILITY = 'https://www.uni-paderborn.de/erklaerung-zur-barrierefreiheit';
const LDI_NRW = 'https://www.ldi.nrw.de';

type Section = { id: string; title: string; body: (string | string[])[] };

/** A paragraph is a string; a list is an array of strings. Links are written
 *  out as addresses and turned into links when shown. */
const DE: Section[] = [
  {
    id: 'impressum',
    title: 'Impressum',
    body: [
      `Die HeatTransPlan-App wird von der Universität Paderborn angeboten. Es gilt das Impressum der Universität: ${UPB_IMPRINT}`,
      `Kontakt zum Projekt: ${PROJECT_CONTACT}`,
    ],
  },
  {
    id: 'datenschutz',
    title: 'Datenschutzerklärung',
    body: [
      `Verantwortlich im Sinne der Datenschutz-Grundverordnung (DSGVO) ist die Universität Paderborn, Warburger Str. 100, 33098 Paderborn. Kontakt zum Projekt: ${PROJECT_CONTACT}`,
      `Datenschutzbeauftragte der Universität: datenschutz@uni-paderborn.de. Die allgemeine Datenschutzerklärung der Universität: ${UPB_POLICY}`,
      'Ihre Projektdaten',
      [
        'Ihr Projekt (Prozesse, Ströme, Standort, Ergebnisse) bleibt in Ihrem Browser. Es wird auf Ihrem Gerät zwischengespeichert, damit es nach einem Neuladen noch da ist, und auf Wunsch als Datei gespeichert.',
        'Für Berechnungen schickt die Seite die nötigen Werte an den Server der Anwendung. Der Server rechnet damit und schickt das Ergebnis zurück; er speichert keine Projektdaten.',
        'Die Adresssuche läuft über diesen Server: der Suchtext geht an den Suchdienst von OpenStreetMap (Nominatim), Ihre IP-Adresse nicht.',
      ],
      'Beim Aufruf der Anwendung',
      [
        'Technisch notwendig verarbeitet der Server Ihre IP-Adresse, Zeitpunkt, aufgerufene Adresse und Browserkennung, um die Seite auszuliefern und vor Missbrauch zu schützen (Begrenzung der Anfragen je Adresse, nur im Arbeitsspeicher).',
        'Fehlermeldungen des Webservers können IP-Adressen enthalten. Diese Protokolle sind auf zweimal 10 MB begrenzt; ältere Einträge werden dabei überschrieben.',
        'Anonyme Nutzungsstatistik: welche Seiten und Analyseschritte genutzt werden, je Tag und Besucher als Code. Der Code wird aus IP-Adresse und Browserkennung mit einem täglich neuen Schlüssel gebildet, der nur im Arbeitsspeicher liegt; die IP-Adresse wird nicht gespeichert. Einträge werden nach 90 Tagen gelöscht.',
        'Ein Protokoll der genutzten Funktionen (welche Funktion, ob sie funktioniert hat, wie lange sie dauerte) ohne Adressen und ohne Projektinhalte.',
        `Rechtsgrundlagen: wie in der Datenschutzerklärung der Universität Paderborn im Abschnitt „Rechtsgrundlagen“ beschrieben: ${UPB_POLICY}`,
      ],
      'Cookies und Speicher im Browser',
      [
        'Die Anwendung setzt keine Cookies und verwendet keine Tracking- oder Analysedienste Dritter.',
        'Im Speicher Ihres Browsers (localStorage) liegen nur: die gewählte Sprache, Ihr zwischengespeichertes Projekt und, wenn Sie eine KI verbinden, deren Schlüssel. Das ist für die von Ihnen genutzten Funktionen unbedingt erforderlich (§ 25 Abs. 2 Nr. 2 TDDDG). Sie können es jederzeit über „Zurücksetzen“ oder die Browsereinstellungen löschen.',
      ],
      'Keine Daten an andere Anbieter',
      [
        'Karte und Bild auf der Startseite: Die Kartenkacheln von OpenStreetMap und das Projektbild von www.heattransplan.de holt unser Server und gibt sie an Ihren Browser weiter. OpenStreetMap und www.heattransplan.de erhalten dabei nur die Adresse unseres Servers, nicht Ihre IP-Adresse. Die Kacheln liegen nur im Arbeitsspeicher und werden nicht protokolliert. Kartendaten © OpenStreetMap-Mitwirkende: https://www.openstreetmap.org/copyright',
        'Bericht: Der heruntergeladene HTML-Bericht enthält alles, was er zum Anzeigen braucht, und lädt beim Öffnen nichts aus dem Internet.',
      ],
      'KI-Assistent',
      [
        'Der KI-Assistent ist Ihre eigene KI (z. B. ein Konto bei einem KI-Anbieter, das Sie selbst verbinden). HeatTransPlan stellt keine KI bereit und bezahlt keine.',
        'Ihre KI kann die Anwendung für Sie bedienen: Projektdaten lesen, Prozesse und Ströme anlegen oder ändern und Analysen starten.',
        'Alles, was Ihre KI dabei liest, und alles, was Sie Ihrer KI schreiben, auch Firmendaten und private Angaben, geht an den Anbieter Ihrer KI. Dafür sind Sie und dieser Anbieter verantwortlich; es gelten dessen Bedingungen und Datenschutzerklärung. Geben Sie Ihrer KI nur, was dieser Anbieter erhalten darf.',
        'Unser Server leitet die Befehle Ihrer KI nur an Ihr geöffnetes Projekt weiter und speichert nichts davon. Download-Links für die KI gelten einmal und höchstens 10 Minuten.',
      ],
      'Ihre Rechte',
      [
        'Sie haben das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der Verarbeitung (Art. 18) und Widerspruch (Art. 21).',
        `Sie können sich bei einer Aufsichtsbehörde beschweren, z. B. bei der Landesbeauftragten für Datenschutz und Informationsfreiheit Nordrhein-Westfalen, Kavalleriestr. 2-4, 40213 Düsseldorf, Telefon +49 211 38424-0, E-Mail poststelle@ldi.nrw.de: ${LDI_NRW}`,
      ],
    ],
  },
  {
    id: 'barrierefreiheit',
    title: 'Erklärung zur Barrierefreiheit',
    body: [
      'Die HeatTransPlan-App ist teilweise barrierefrei (Selbsteinschätzung vom 18. Dezember 2026, nach BITV NRW). Nicht barrierefrei sind die Karte, die nur mit Maus oder Touch bedient wird (alle Daten lassen sich auch in den Tabellen eingeben), die Diagramme, deren Werte nicht vollständig als Text vorliegen, und einige Beschriftungen und Farbkontraste.',
      `Rückmeldungen zu Barrieren und das Durchsetzungsverfahren (Ombudsstelle für barrierefreie Informationstechnik NRW) laufen über die Erklärung zur Barrierefreiheit der Universität: ${UPB_ACCESSIBILITY}`,
    ],
  },
];

const EN: Section[] = [
  {
    id: 'impressum',
    title: 'Legal notice (Impressum)',
    body: [
      `The HeatTransPlan app is provided by Paderborn University. The university’s legal notice applies: ${UPB_IMPRINT}`,
      `Contact the project: ${PROJECT_CONTACT}`,
    ],
  },
  {
    id: 'datenschutz',
    title: 'Privacy policy',
    body: [
      `The controller under the General Data Protection Regulation (GDPR) is Paderborn University, Warburger Str. 100, 33098 Paderborn, Germany. Contact the project: ${PROJECT_CONTACT}`,
      `The university’s data protection officer: datenschutz@uni-paderborn.de. The university’s general privacy policy: ${UPB_POLICY}`,
      'Your project data',
      [
        'Your project (processes, streams, site, results) stays in your browser. It is kept on your device so that it is still there after a reload, and saved as a file when you choose.',
        'For calculations the page sends the values needed to the application’s server. The server calculates and sends the result back; it does not store project data.',
        'The address search goes through this server: the search text goes to OpenStreetMap’s search service (Nominatim), your IP address does not.',
      ],
      'When you open the application',
      [
        'The server necessarily processes your IP address, the time, the address requested and your browser identification, to deliver the page and to protect it from misuse (a limit of requests per address, in memory only).',
        'The web server’s error messages can contain IP addresses. These logs are limited to twice 10 MB; older entries are overwritten.',
        'Anonymous usage statistics: which pages and analysis steps are used, per day and visitor as a code. The code is made from the IP address and browser identification with a key that changes every day and is only held in memory; the IP address is not stored. Entries are deleted after 90 days.',
        'A log of the functions used (which function, whether it worked, how long it took), without addresses and without project content.',
        `Legal basis: as described in Paderborn University’s privacy policy, section “Rechtsgrundlagen”: ${UPB_POLICY}`,
      ],
      'Cookies and browser storage',
      [
        'The application sets no cookies and uses no third-party tracking or analytics services.',
        'Your browser’s storage (localStorage) holds only: the language chosen, your project as kept on your device and, if you connect an AI, its key. This is strictly necessary for the functions you use (§ 25(2) no. 2 TDDDG). You can delete it at any time with “Reset” or in your browser settings.',
      ],
      'No data to other providers',
      [
        'Map and home page picture: our server fetches the OpenStreetMap tiles and the project picture from www.heattransplan.de and passes them to your browser. OpenStreetMap and www.heattransplan.de only see our server’s address, not your IP address. The tiles are held in memory only and are not logged. Map data © OpenStreetMap contributors: https://www.openstreetmap.org/copyright',
        'Report: the downloaded HTML report contains everything it needs to display and loads nothing from the internet when opened.',
      ],
      'AI assistant',
      [
        'The AI assistant is your own AI (for example an account with an AI provider that you connect yourself). HeatTransPlan provides no AI and pays for none.',
        'Your AI can operate the application for you: read project data, add or change processes and streams, and run analyses.',
        'Everything your AI reads while doing so, and everything you write to your AI, including company data and private details, goes to your AI’s provider. You and that provider are responsible for it; its terms and privacy policy apply. Only give your AI what that provider may receive.',
        'Our server only passes your AI’s commands on to your open project and stores none of them. Download links for the AI work once and for at most 10 minutes.',
      ],
      'Your rights',
      [
        'You have the right of access (Art. 15 GDPR), rectification (Art. 16), erasure (Art. 17), restriction of processing (Art. 18) and to object (Art. 21).',
        `You can complain to a supervisory authority, e.g. the State Commissioner for Data Protection and Freedom of Information of North Rhine-Westphalia, Kavalleriestr. 2-4, 40213 Düsseldorf, phone +49 211 38424-0, email poststelle@ldi.nrw.de: ${LDI_NRW}`,
      ],
    ],
  },
  {
    id: 'barrierefreiheit',
    title: 'Accessibility statement',
    body: [
      'The HeatTransPlan app is partially accessible (self-assessment of 18 December 2026, under BITV NRW). Not accessible are the map, which is operated by mouse or touch only (all data can also be entered in the tables), the charts, whose values are not all given as text, and some labels and colour contrasts.',
      `Feedback on barriers and the enforcement procedure (NRW ombudsperson for accessible information technology) go through the university’s accessibility statement: ${UPB_ACCESSIBILITY}`,
    ],
  },
];

const URL_RE = /(https?:\/\/[^\s)]+)/g;

function Text({ text }: { text: string }) {
  return (
    <>
      {text.split(URL_RE).map((part, i) =>
        /^https?:\/\//.test(part) ? (
          <a key={i} href={part} target="_blank" rel="noopener noreferrer">
            {part.replace(/^https?:\/\//, '')}
          </a>
        ) : (
          part
        )
      )}
    </>
  );
}

export default function LegalPage() {
  const { i18n } = useTranslation();
  const de = (i18n.resolvedLanguage || i18n.language || 'de').startsWith('de');
  const sections = de ? DE : EN;
  const { hash } = useLocation();

  // Opened at #datenschutz etc.: scroll there.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  return (
    <article className="legal-page">
      <nav className="legal-toc" aria-label={de ? 'Inhalt' : 'Contents'}>
        {sections.map((s) => (
          <a key={s.id} href={`#${s.id}`}>
            {s.title}
          </a>
        ))}
      </nav>
      {sections.map((s) => (
        <section key={s.id} id={s.id}>
          <h1>{s.title}</h1>
          {s.body.map((b, i) => {
            if (Array.isArray(b))
              return (
                <ul key={i}>
                  {b.map((li, j) => (
                    <li key={j}>
                      <Text text={li} />
                    </li>
                  ))}
                </ul>
              );
            // A short line without a full stop is a subheading.
            if (b.length < 60 && !/[.:]$/.test(b) && !/https?:\/\//.test(b))
              return <h2 key={i}>{b}</h2>;
            return (
              <p key={i}>
                <Text text={b} />
              </p>
            );
          })}
        </section>
      ))}
    </article>
  );
}
