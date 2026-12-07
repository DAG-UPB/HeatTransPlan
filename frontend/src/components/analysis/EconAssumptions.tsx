/** Every assumption of the economic analysis in one table: the value in use,
 *  its unit, what it means and where it comes from (the same text as its ⓘ;
 *  the first line says what it is, the rest gives the source). A button opens
 *  it, another saves it as a CSV file for Excel. Asked for on 2026-12-07:
 *  "a table with all the assumptions, where they come from, to download". */

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, ListChecks, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { BOOL_FIELDS, FIELDS, GROUPS, type Form, type RefType } from './econConfig';
import { formatDe } from '../../utils/numberFormat';
import { xlsxBlob } from '../../utils/xlsx';
import './EconAssumptions.css';

interface Props {
  form: Form;
  refType: RefType;
  fuel: string;
  refName: string;
  unitLabel: (u: string) => string;
}

interface Row {
  group: string;
  name: string;
  value: string;
  unit: string;
  meaning: string;
  source: string;
}

// The help texts carry a little markup (sub- and superscripts); the table and
// the file want plain text.
const plain = (s: string) =>
  s
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .trim();

/** Decimals as fine as the input's step (0,05 → 2), at most 3. */
const digitsOf = (step: number) =>
  step >= 1 ? 0 : Math.min(3, String(step).split('.')[1]?.length ?? 0);

function assumptionRows(t: TFunction, p: Props): Row[] {
  const { form, fuel, refName, unitLabel } = p;
  const rows: Row[] = [];
  // Meaning: the field's explanation (as under its ⓘ), without the note
  // that the project set the value: that is what the source column says.
  const project = t('economics.assume.project_note');
  const help = (key: string) => ({
    meaning: plain(t(`economics.input_help.${key}`, { fuel }))
      .split('\n')
      .map((l: string) => l.replace(project, '').trim())
      .filter(Boolean)
      .join(' '),
    // Each input has its source; none given: set in the project.
    source: t(`economics.assume_src.${key}`, { defaultValue: 'HeatTransPlan' }),
  });
  for (const g of GROUPS)
    for (const [key, unit, group, range] of FIELDS) {
      if (group !== g) continue;
      // The reference heater itself heads its block.
      if (key === 'eta')
        rows.push({
          group: t('economics.groups.reference'),
          name: t('economics.inputs.refType'),
          value: refName,
          unit: '',
          ...help('refType'),
        });
      const v = form[key];
      // A year is a year: 2027, no thousands separator, no unit.
      if (key === 'year') {
        rows.push({
          group: t(`economics.groups.${g}`),
          name: plain(t(`economics.inputs.${key}`, { fuel })),
          value: String(v),
          unit: '',
          ...help(key),
        });
        continue;
      }
      const value = BOOL_FIELDS.includes(key)
        ? t(v ? 'economics.yes' : 'economics.no')
        : v == null || Number.isNaN(v)
          ? '–'
          : formatDe(v, digitsOf(range.step), true, digitsOf(range.step));
      rows.push({
        group: t(`economics.groups.${g}`),
        name: plain(t(`economics.inputs.${key}`, { fuel })),
        value,
        unit: unit === '-' ? '' : unitLabel(unit),
        ...help(key),
      });
    }
  return rows;
}

/** CSV for Excel: semicolons, quoted fields, a BOM so umlauts survive. */
function csv(rows: Row[], head: string[]) {
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const lines = [head, ...rows.map((r) => [r.group, r.name, r.value, r.unit, r.meaning, r.source])];
  return '﻿' + lines.map((l) => l.map(q).join(';')).join('\r\n');
}

export default function EconAssumptions(p: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [open]);

  const rows = open ? assumptionRows(t, p) : [];
  const head = [
    t('economics.assume.group'),
    t('economics.assume.name'),
    t('economics.assume.value'),
    t('economics.assume.unit'),
    t('economics.assume.meaning'),
    t('economics.assume.source'),
  ];
  const save = (blob: Blob, ext: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${t('economics.assume.file')}_${new Date().toISOString().slice(0, 10)}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const download = () =>
    save(new Blob([csv(assumptionRows(t, p), head)], { type: 'text/csv;charset=utf-8' }), 'csv');
  const downloadXlsx = () => {
    const body = assumptionRows(t, p).map((r) => [
      r.group,
      r.name,
      r.value,
      r.unit,
      r.meaning,
      r.source,
    ]);
    save(xlsxBlob(t('economics.assume.sheet'), [head, ...body], [24, 34, 14, 10, 60, 70]), 'xlsx');
  };

  return (
    <>
      <button type="button" className="btn btn-sm econ-assume-btn" onClick={() => setOpen(true)}>
        <ListChecks size={14} /> {t('economics.assume.open')}
      </button>
      {open &&
        createPortal(
          <div className="econ-assume-backdrop" onClick={() => setOpen(false)}>
            <div
              className="econ-assume-modal"
              role="dialog"
              aria-label={t('economics.assume.title')}
              onClick={(e) => e.stopPropagation()}
            >
              <header>
                <strong>{t('economics.assume.title')}</strong>
                <button type="button" className="btn btn-sm btn-primary" onClick={downloadXlsx}>
                  <Download size={14} /> {t('economics.assume.download_xlsx')}
                </button>
                <button type="button" className="btn btn-sm" onClick={download}>
                  <Download size={14} /> {t('economics.assume.download')}
                </button>
                <button
                  type="button"
                  className="econ-assume-close"
                  onClick={() => setOpen(false)}
                  aria-label={t('economics.assume.close')}
                >
                  <X size={18} />
                </button>
              </header>
              <p className="econ-assume-note">{t('economics.assume.note')}</p>
              <div className="econ-assume-scroll">
                <table>
                  <thead>
                    <tr>
                      {head.map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, k) => (
                      <tr key={k}>
                        <td className="econ-assume-group">
                          {k === 0 || rows[k - 1].group !== r.group ? r.group : ''}
                        </td>
                        <td>{r.name}</td>
                        <td className="econ-assume-num">{r.value}</td>
                        <td>{r.unit}</td>
                        <td>{r.meaning}</td>
                        <td className="econ-assume-src">{r.source}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
