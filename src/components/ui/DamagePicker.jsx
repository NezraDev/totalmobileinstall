import { Fragment, useState } from 'react';
import {
  DAMAGE_SIZES,
  DAMAGE_TYPES,
  GLASS_PARTS,
  partLabel,
  readParts,
} from '../../content/damage';

// Which glass is damaged: four large picture cards (front, rear and each side of
// the car), then the glass on that side, then chip / crack / shattered and a size.
// Every choice is a real button, so it works with a keyboard and screen readers.
// The picture cards: where on the car is the damage?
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

// Photos of one real-looking car, rendered from a CC BY 3D model (credited below the cards).
const AREA_PHOTOS = {
  front: { src: '/images/damage/front.webp', width: 341, height: 249 },
  back: { src: '/images/damage/rear.webp', width: 344, height: 257 },
  driver: { src: '/images/damage/driver.webp', width: 682, height: 214 },
  passenger: { src: '/images/damage/passenger.webp', width: 682, height: 214 },
};
const PHOTO_CREDIT = {
  title: 'A Red Mid-sized Four-door Sedan, 1990s To Early 2000s',
  author: 'TopoSphere',
  url: 'https://www.sloyd.ai/free-3d-models/model/a-red-mid-sized-four-door-sedan-1990s-to-early-2000s-04dtwkw5',
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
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
    // Keep a fixed order so the summary reads front to back.
    onChange({
      damagedParts: GLASS_PARTS.map((g) => g.id)
        .filter((p) => next.includes(p))
        .join(','),
    });
  };
  const [area, setArea] = useState(null);
  // The full glass list (sunroof, mirrors), when no card fits.
  const [allGlass, setAllGlass] = useState(false);
  const chooseArea = (next) => {
    setArea(next.id);
    setAllGlass(false);
    // Front and back have one piece of glass: choosing the card marks it.
    if (next.parts.length === 1 && !parts.includes(next.parts[0]))
      toggle(next.parts[0]);
  };
  const shownParts = area
    ? AREAS.find((a) => a.id === area).parts
    : GLASS_PARTS.map((g) => g.id);
  // The windows to pick from: under the tapped card, or the full list.
  const glassChoice = (
    <fieldset className="dmg-choice">
      <legend>
        {area
          ? `${AREAS.find((a) => a.id === area).label} glass`
          : 'Damaged glass'}
      </legend>
      <div className="dmg-pills dmg-parts">
        {GLASS_PARTS.filter((part) => shownParts.includes(part.id)).map(
          (part) => (
            <button
              key={part.id}
              type="button"
              className={`dmg-chip${parts.includes(part.id) ? ' is-on' : ''}`}
              aria-pressed={parts.includes(part.id)}
              onClick={() => toggle(part.id)}
            >
              {part.label}
            </button>
          ),
        )}
      </div>
    </fieldset>
  );

  return (
    <div className="dmg" id={id}>
      <div className={`dmg-areas-wrap${invalid ? ' is-invalid' : ''}`}>
        <div className="dmg-areas" role="group" aria-label="Where on the car">
          {AREAS.map((a) => {
            const marked = a.parts.some((p) => parts.includes(p));
            return (
              <Fragment key={a.id}>
                <button
                  type="button"
                  className={`dmg-area${area === a.id ? ' is-active' : ''}${marked ? ' is-marked' : ''}`}
                  aria-pressed={area === a.id}
                  onClick={() => chooseArea(a)}
                >
                  <img
                    className="dmg-area-photo"
                    src={AREA_PHOTOS[a.id].src}
                    width={AREA_PHOTOS[a.id].width}
                    height={AREA_PHOTOS[a.id].height}
                    alt=""
                    loading="lazy"
                    decoding="async"
                  />
                  <span>{a.label}</span>
                </button>
                {area === a.id && (
                  <div className="dmg-inline">{glassChoice}</div>
                )}
              </Fragment>
            );
          })}
        </div>
        <p className="dmg-credit">
          Car images: “
          <a href={PHOTO_CREDIT.url} target="_blank" rel="noopener noreferrer">
            {PHOTO_CREDIT.title}
          </a>
          ” by {PHOTO_CREDIT.author},{' '}
          <a
            href={PHOTO_CREDIT.licenseUrl}
            target="_blank"
            rel="noopener noreferrer license"
          >
            {PHOTO_CREDIT.license}
          </a>
          .
        </p>
      </div>
      <div className="dmg-details">
        {!area && (allGlass || parts.length > 0) && glassChoice}
        {!allGlass && (
          <button
            type="button"
            className="dmg-all"
            onClick={() => {
              setArea(null);
              setAllGlass(true);
            }}
          >
            Sunroof, mirror or not sure? See all glass
          </button>
        )}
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
          ) : null}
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
