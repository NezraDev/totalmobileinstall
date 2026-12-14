import { useEffect, useRef, useState } from 'react';
import {
  DAMAGE_SIZES,
  DAMAGE_TYPES,
  GLASS_PARTS,
  partLabel,
  readParts,
} from '../../content/damage';

// Which glass is damaged: a 3D car the customer can turn and tap (three.js,
// loaded on demand), a list of named toggles that does the same (keyboard and
// screen readers), then chip / crack / shattered and a size. Devices without
// WebGL get the flat top-down drawing instead of the 3D car.
const SHAPES = {
  windshield: { d: 'M76 120 H184 L172 166 H88 Z' },
  sunroof: {
    d: 'M110 186 H150 Q156 186 156 192 V228 Q156 234 150 234 H110 Q104 234 104 228 V192 Q104 186 110 186 Z',
  },
  back_glass: { d: 'M88 300 H172 L182 338 H78 Z' },
  driver_front: { d: 'M64 172 L79 170 V226 L64 228 Z' },
  driver_rear: { d: 'M64 234 L79 232 V282 L64 284 Z' },
  driver_quarter: { d: 'M66 290 L79 289 V312 L68 310 Z' },
  passenger_front: { d: 'M196 172 L181 170 V226 L196 228 Z' },
  passenger_rear: { d: 'M196 234 L181 232 V282 L196 284 Z' },
  passenger_quarter: { d: 'M194 290 L181 289 V312 L192 310 Z' },
  driver_mirror: { d: 'M30 160 Q30 152 38 152 H52 V172 H38 Q30 172 30 164 Z' },
  passenger_mirror: {
    d: 'M230 160 Q230 152 222 152 H208 V172 H222 Q230 172 230 164 Z',
  },
};

/** The flat drawing, for devices that can't show the 3D car. */
function FlatCar({ parts, toggle }) {
  // The list of named buttons beside it is the keyboard and screen-reader control.
  return (
    <svg viewBox="0 0 260 430" aria-hidden="true">
      <text x="130" y="24" className="dmg-dir">
        FRONT
      </text>
      <text x="130" y="420" className="dmg-dir">
        REAR
      </text>
      <text x="14" y="232" className="dmg-side" transform="rotate(-90 14 232)">
        DRIVER
      </text>
      <text x="248" y="232" className="dmg-side" transform="rotate(90 248 232)">
        PASSENGER
      </text>
      {[
        [46, 88],
        [198, 88],
        [46, 292],
        [198, 292],
      ].map(([x, y]) => (
        <rect
          key={`${x}-${y}`}
          x={x}
          y={y}
          width="16"
          height="50"
          rx="6"
          className="dmg-wheel"
        />
      ))}
      <rect
        x="60"
        y="40"
        width="140"
        height="350"
        rx="48"
        className="dmg-body"
      />
      <path d="M80 70 Q130 52 180 70" className="dmg-line" />
      <path d="M84 360 Q130 374 176 360" className="dmg-line" />
      {GLASS_PARTS.map((part) => {
        const on = parts.includes(part.id);
        return (
          <path
            key={part.id}
            d={SHAPES[part.id].d}
            className={`dmg-part${on ? ' is-on' : ''}`}
            onClick={() => toggle(part.id)}
          >
            <title>{part.label}</title>
          </path>
        );
      })}
    </svg>
  );
}

const VIEW_BUTTONS = [
  ['front', 'Front'],
  ['driver', 'Driver side'],
  ['back', 'Rear'],
  ['passenger', 'Passenger side'],
  ['top', 'Top'],
];

export default function DamagePicker({
  id,
  parts: partsValue,
  type,
  size,
  onChange,
}) {
  const parts = readParts(partsValue);
  const toggle = (part) => {
    const next = parts.includes(part)
      ? parts.filter((p) => p !== part)
      : [...parts, part];
    // Keep a fixed order so the summary reads front to back.
    onChange({
      damagedParts: GLASS_PARTS.map((g) => g.id)
        .filter((p) => next.includes(p))
        .join(','),
    });
  };
  // 3D car: loaded only in the browser, on demand. 'flat' if this device can't draw it.
  const boxRef = useRef(null);
  const carRef = useRef(null);
  const toggleRef = useRef(toggle);
  toggleRef.current = toggle;
  const [mode, setMode] = useState('loading');
  const [hover, setHover] = useState(null);
  const [credit, setCredit] = useState(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const m = await import('./damageCar3d.js');
      if (cancelled || !boxRef.current) return;
      if (!m.canDraw3d()) return setMode('flat');
      const car = await m.createDamageCar(boxRef.current, {
        onToggle: (part) => toggleRef.current(part),
        onHover: setHover,
      });
      // Unmounted while the model was downloading: throw the car away.
      if (cancelled) return car.dispose();
      carRef.current = car;
      boxRef.current.__car = car;
      setCredit(m.MODEL_CREDIT);
      setMode('3d');
    })().catch(() => !cancelled && setMode('flat'));
    return () => {
      cancelled = true;
      carRef.current?.dispose();
      carRef.current = null;
    };
  }, []);
  useEffect(() => {
    carRef.current?.select(parts);
  }, [partsValue, mode]);

  return (
    <div className="dmg" id={id}>
      {mode === 'flat' ? (
        <div className="dmg-car">
          <FlatCar parts={parts} toggle={toggle} />
        </div>
      ) : (
        <div className="dmg-3d-wrap">
          <div className="dmg3d" ref={boxRef} aria-busy={mode === 'loading'}>
            {mode === 'loading' && (
              <span className="dmg3d-loading">Loading the 3D car…</span>
            )}
          </div>
          <p className="dmg3d-hint" aria-hidden="true">
            {hover
              ? partLabel(hover)
              : 'Drag to turn the car. Tap the damaged glass.'}
          </p>
          <div className="dmg-views" role="group" aria-label="Turn the car to">
            {VIEW_BUTTONS.map(([view, text]) => (
              <button
                key={view}
                type="button"
                className="dmg-view"
                disabled={mode !== '3d'}
                onClick={() => carRef.current?.view(view)}
              >
                {text}
              </button>
            ))}
          </div>
          {credit && (
            <p className="dmg3d-credit">
              3D car: “
              <a href={credit.url} target="_blank" rel="noopener noreferrer">
                {credit.title}
              </a>
              ” by {credit.author}, generated with Sloyd,{' '}
              <a
                href={credit.licenseUrl}
                target="_blank"
                rel="noopener noreferrer license"
              >
                {credit.license}
              </a>
              . Texture resized.
            </p>
          )}
        </div>
      )}
      <div className="dmg-details">
        <fieldset className="dmg-choice">
          <legend>Damaged glass</legend>
          <div className="dmg-pills dmg-parts">
            {GLASS_PARTS.map((part) => (
              <button
                key={part.id}
                type="button"
                className={`dmg-chip${parts.includes(part.id) ? ' is-on' : ''}`}
                aria-pressed={parts.includes(part.id)}
                onClick={() => toggle(part.id)}
              >
                {part.label}
              </button>
            ))}
          </div>
        </fieldset>
        <p className="dmg-summary" aria-live="polite">
          {parts.length ? (
            <>
              <strong>Damaged:</strong> {parts.map(partLabel).join(', ')}.{' '}
              <button
                type="button"
                className="appt-clear"
                onClick={() =>
                  onChange({ damagedParts: '', damageType: '', damageSize: '' })
                }
              >
                Clear
              </button>
            </>
          ) : (
            'Tap the damaged glass on the car or in the list. You can choose more than one.'
          )}
        </p>
        {parts.length > 0 && (
          <fieldset className="dmg-choice">
            <legend>What does the damage look like?</legend>
            <div className="dmg-pills">
              {DAMAGE_TYPES.map((t) => (
                <label
                  key={t.id}
                  className={`dmg-pill${type === t.id ? ' is-on' : ''}`}
                >
                  <input
                    type="radio"
                    name={`${id}-type`}
                    value={t.id}
                    checked={type === t.id}
                    onChange={() =>
                      onChange({
                        damageType: t.id,
                        ...(t.id === 'shattered' ? { damageSize: '' } : {}),
                      })
                    }
                  />
                  {t.label}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {parts.length > 0 && (type === 'chip' || type === 'crack') && (
          <fieldset className="dmg-choice">
            <legend>About how big?</legend>
            <div className="dmg-pills">
              {DAMAGE_SIZES.map((s) => (
                <label
                  key={s.id}
                  className={`dmg-pill${size === s.id ? ' is-on' : ''}`}
                >
                  <input
                    type="radio"
                    name={`${id}-size`}
                    value={s.id}
                    checked={size === s.id}
                    onChange={() => onChange({ damageSize: s.id })}
                  />
                  {s.label}
                </label>
              ))}
            </div>
          </fieldset>
        )}
      </div>
    </div>
  );
}
