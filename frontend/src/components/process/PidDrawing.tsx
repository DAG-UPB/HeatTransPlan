/** A process model's P&ID drawn here from its parts (lines, shapes, texts at
 *  the positions matplotlib gave them; process_models/pid_kit.py to_shapes),
 *  instead of a picture: sharp at any size, real text. */

import { forwardRef, type SVGProps } from 'react';
import type { PidParts } from '../../api/processModels';

const ink = (c: { color: string; opacity: number } | null | undefined) =>
  c ? { color: c.color, opacity: c.opacity } : { color: 'none', opacity: 1 };

interface Props {
  drawing: PidParts;
  label: string;
  /** The inputs that can be changed here: their numbers react to a click. */
  editable?: Set<string>;
  /** A click on an input's number, with the line's place on screen. */
  onEdit?: (key: string, at: DOMRect) => void;
  /** An input's name and unit, shown on hover. */
  hint?: (key: string) => string;
}

const PidDrawing = forwardRef<SVGSVGElement, Props>(function PidDrawing(
  { drawing, label, editable, onEdit, hint },
  ref
) {
  const { width, height, parts } = drawing;
  return (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${width} ${height}`}
      className="pm-pid-svg"
      role="img"
      aria-label={label}
      // matplotlib's default font, where the browser has it: the texts
      // were laid out with it.
      fontFamily="'DejaVu Sans', Verdana, Arial, sans-serif"
    >
      <rect width={width} height={height} fill="#fff" />
      <defs>
        {parts.map((p, k) =>
          p.kind === 'path' && p.hatch ? (
            <pattern
              key={k}
              id={`pid-hatch-${k}`}
              patternUnits="userSpaceOnUse"
              width={p.hatch.size}
              height={p.hatch.size}
            >
              <path
                d={p.hatch.d}
                fill="none"
                stroke={p.hatch.color ?? '#000'}
                strokeWidth={p.hatch.width}
              />
            </pattern>
          ) : null
        )}
      </defs>
      {parts.map((p, k) => {
        if (p.kind === 'path') {
          const fill = ink(p.fill);
          const stroke = ink(p.stroke);
          const common: SVGProps<SVGPathElement> = {
            d: p.d,
            strokeWidth: p.width,
            strokeLinecap: p.cap === 'projecting' ? 'square' : (p.cap as 'butt' | 'round'),
            strokeLinejoin: p.join as 'miter' | 'round' | 'bevel',
            strokeDasharray: p.dash?.join(' '),
          };
          return (
            <g key={k}>
              <path
                {...common}
                fill={fill.color}
                fillOpacity={fill.opacity}
                stroke={stroke.color}
                strokeOpacity={stroke.opacity}
              />
              {p.hatch && <path d={p.d} fill={`url(#pid-hatch-${k})`} stroke="none" />}
            </g>
          );
        }
        return (
          <text
            key={k}
            fontSize={p.size}
            fontWeight={p.weight}
            fill={p.color ?? '#000'}
            textAnchor={p.align}
          >
            {p.lines.map((l, i) =>
              l.key && editable?.has(l.key) ? (
                <tspan
                  key={i}
                  x={l.x}
                  y={l.y}
                  className="pm-pid-value"
                  data-key={l.key}
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation();
                    onEdit?.(l.key!, (e.currentTarget as SVGTSpanElement).getBoundingClientRect());
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onEdit?.(
                        l.key!,
                        (e.currentTarget as SVGTSpanElement).getBoundingClientRect()
                      );
                    }
                  }}
                >
                  {hint && <title>{hint(l.key)}</title>}
                  {l.text}
                </tspan>
              ) : (
                <tspan key={i} x={l.x} y={l.y}>
                  {l.text}
                </tspan>
              )
            )}
          </text>
        );
      })}
    </svg>
  );
});

export default PidDrawing;
