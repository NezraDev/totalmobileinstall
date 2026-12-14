import { useRef, useState } from 'react';
import {
  DAMAGE_SIZES,
  DAMAGE_TYPES,
  GLASS_PARTS,
  readParts,
} from '../../content/damage';

// Which glass is damaged, without anything popping in or pushing the page:
// - Front and Rear cards select their one piece of glass (tap again to undo).
// - A side card swaps the cards, in the same box and at the same height, for
//   that side's windows; Done brings the cards back.
// - Chip / crack / shattered and the size are always shown underneath.
// Every choice is a real button, so it works with a keyboard and screen readers.
const AREAS = [
  { id: 'front', label: 'Front', parts: ['windshield'] },
  { id: 'back', label: 'Rear', parts: ['back_glass'] },
  {
    id: 'driver',
    label: 'Driver side',
    parts: ['driver_front', 'driver_rear', 'driver_quarter', 'driver_mirror'],
  },
  {
    id: 'passenger',
    label: 'Passenger side',
    parts: [
      'passenger_front',
      'passenger_rear',
      'passenger_quarter',
      'passenger_mirror',
    ],
  },
];

// Photos of one modern sedan, rendered from a free CC0 model ("Four-Door Fastback
// Sedan" from mint.gg, public domain: no credit needed), one per card.
const AREA_PHOTOS = {
  front: { src: '/images/damage/front.webp', width: 400, height: 263 },
  back: { src: '/images/damage/rear.webp', width: 400, height: 281 },
  driver: { src: '/images/damage/driver.webp', width: 720, height: 220 },
  passenger: { src: '/images/damage/passenger.webp', width: 720, height: 220 },
};

export default function DamagePicker({
  id,
  parts: partsValue,
  type,
  size,
  onChange,
  invalid = false,
}) {
  const parts = readParts(partsValue);
  const toggle = (part) => {
    const next = parts.includes(part)
      ? parts.filter((p) => p !== part)
      : [...parts, part];
    // Keep a fixed order so emails and admin read front to back.
    onChange({
      damagedParts: GLASS_PARTS.map((g) => g.id)
        .filter((p) => next.includes(p))
        .join(','),
    });
  };
  // null: the four cards. 'driver' / 'passenger' / 'all': a list of glass in their place.
  const [panel, setPanel] = useState(null);
  // The panel keeps the cards' height, so the page below never jumps.
  const boxRef = useRef(null);
  const [boxHeight, setBoxHeight] = useState(0);
  const openPanel = (name) => {
    setBoxHeight(boxRef.current?.offsetHeight || 0);
    setPanel(name);
  };
  const closePanel = () => {
    setPanel(null);
    // Back to the cards: keep the box in view.
    requestAnimationFrame(() =>
      boxRef.current?.querySelector('button')?.focus({ preventScroll: true }),
    );
  };
  const chooseArea = (area) => {
    if (area.parts.length === 1) toggle(area.parts[0]);
    else openPanel(area.id);
  };
  const panelArea = AREAS.find((a) => a.id === panel);
  const panelParts = panelArea ? panelArea.parts : GLASS_PARTS.map((g) => g.id);
  const sizeOn = type === 'chip' || type === 'crack';

  return (
    <div className="dmg" id={id}>
      <div
        ref={boxRef}
        className={`dmg-areas-wrap${invalid ? ' is-invalid' : ''}`}
        style={panel && boxHeight ? { minHeight: boxHeight } : undefined}
      >
        {!panel ? (
          <>
            <div
              className="dmg-areas"
              role="group"
              aria-label="Where on the car"
            >
              {AREAS.map((a) => {
                const count = a.parts.filter((p) => parts.includes(p)).length;
                const single = a.parts.length === 1;
                return (
                  <button
                    key={a.id}
                    type="button"
                    className={`dmg-area${count ? ' is-marked' : ''}`}
                    aria-pressed={single ? count > 0 : undefined}
                    onClick={() => chooseArea(a)}
                  >
                    {count > 0 && (
                      <span className="dmg-area-badge" aria-hidden="true">
                        {single ? '✓' : `${count} selected`}
                      </span>
                    )}
                    <img
                      className="dmg-area-photo"
                      src={AREA_PHOTOS[a.id].src}
                      width={AREA_PHOTOS[a.id].width}
                      height={AREA_PHOTOS[a.id].height}
                      alt=""
                      loading="lazy"
                      decoding="async"
                    />
                    <span>
                      {a.label}
                      {!single && count > 0 && (
                        <span className="sr-only">{`, ${count} selected`}</span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="dmg-all"
              onClick={() => openPanel('all')}
            >
              Sunroof, mirror or not sure? See all glass
            </button>
          </>
        ) : (
          <div className="dmg-panel">
            <p className="dmg-panel-title">
              {panelArea
                ? `Which glass on the ${panelArea.label.toLowerCase()}?`
                : 'Which glass is damaged?'}
            </p>
            <div
              className={`dmg-panel-list${panelArea ? '' : ' is-all'}`}
              role="group"
              aria-label={panelArea ? `${panelArea.label} glass` : 'All glass'}
            >
              {GLASS_PARTS.filter((g) => panelParts.includes(g.id)).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className={`dmg-chip dmg-row${parts.includes(g.id) ? ' is-on' : ''}`}
                  aria-pressed={parts.includes(g.id)}
                  onClick={() => toggle(g.id)}
                >
                  {g.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="button dmg-done"
              onClick={closePanel}
            >
              Done
            </button>
          </div>
        )}
      </div>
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
      <fieldset className="dmg-choice" disabled={!sizeOn}>
        <legend>
          About how big?
          {!sizeOn && (
            <span className="dmg-size-hint"> (for a chip or crack)</span>
          )}
        </legend>
        <div className="dmg-pills">
          {DAMAGE_SIZES.map((s) => (
            <label
              key={s.id}
              className={`dmg-pill${sizeOn && size === s.id ? ' is-on' : ''}`}
            >
              <input
                type="radio"
                name={`${id}-size`}
                value={s.id}
                checked={sizeOn && size === s.id}
                onChange={() => onChange({ damageSize: s.id })}
              />
              {s.label}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
