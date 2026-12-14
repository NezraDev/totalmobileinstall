import { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Camera,
  ChevronDown,
  Phone,
  CheckCircle2,
  LoaderCircle,
  X,
} from 'lucide-react';
import {
  compressPhoto,
  PHOTO_MAX_COUNT,
  sizeText,
} from '../../integrations/photoCompress';
import { Link, useNavigate } from 'react-router-dom';
import {
  findService,
  services,
  serviceSpecialties,
} from '../../content/services';
import { business } from '../../content/business';
import { formCopy as c } from '../../content/ui';
import {
  isContactConfigured,
  validateContactRequest,
  submitContactRequest,
} from '../../integrations/emailClient';
import {
  heardFromNeedsDetail,
  heardFromOptions,
  requestTypes,
} from '../../integrations/contactValidation';
import { decodeVin, fetchModels } from '../../integrations/vehicleClient';
import { saveLead } from '../../integrations/leadClient';
import { fetchAvailability } from '../../integrations/scheduleClient';
import { DEFAULT_SCHEDULE, findWindow } from '../../content/schedule';
import AppointmentPicker from '../ui/AppointmentPicker';
import DamagePicker from '../ui/DamagePicker';
import { GLASS_SERVICES } from '../../content/damage';
import { rangeText } from '../../content/pricing';
import { fetchEstimate } from '../../integrations/estimateClient';
import {
  OTHER_MAKE,
  isVin,
  vehicleMakes,
  vehicleYears,
} from '../../content/vehicles';

const OTHER = 'other';
// The unsent request is kept for this browser tab, so a refresh doesn't lose it.
// It is removed once the request is sent, and ignored after 12 hours.
const DRAFT_KEY = 'tmi-request-draft';
const DRAFT_MS = 12 * 60 * 60 * 1000;
// Photos are kept separately, and only rewritten when they change.
const PHOTO_DRAFT_KEY = 'tmi-request-photos';
const LEAD_KEY = 'tmi-request-lead';
// Cities and neighborhoods from the 57-place service area, grouped by parish.
const areaGroups = business.serviceAreas.map((parish) => ({
  name: parish.name,
  options: [
    ...parish.places,
    ...(parish.neighborhoods || []).map((n) => `${n}, New Orleans`),
  ],
}));

// One topic per screen: damage, contact, vehicle, then the day and time.
const fieldSteps = {
  serviceId: 1,
  // Glass services: where the damage is, picked on big picture cards.
  damagedParts: 1,
  damageType: 1,
  damageSize: 1,
  requestType: 1,
  fullName: 2,
  phone: 2,
  email: 2,
  area: 2,
  location: 2,
  vehicleYear: 3,
  vehicleMake: 3,
  vehicleModel: 3,
  vehicleOther: 3,
  vehicle: 3,
  // Optional extras, tucked under "Add details" on the vehicle step.
  vinNumber: 3,
  plateNumber: 3,
  heardFrom: 3,
  heardFromDetail: 3,
  message: 3,
  photos: 3,
  // No calendar here: the time is picked from the quote email.
  preferredDate: 3,
  preferredWindow: 3,
};
const EXTRAS = [
  'plateNumber',
  'heardFrom',
  'heardFromDetail',
  'message',
  'photos',
];
const lastStep = c.stepLabels.length;

export default function BookingForm({
  stepped = false,
  compact = false,
  initialService = '',
  initialLocation = '',
  // ?type=appointment / quotation / urgent from links such as the instant quote page.
  initialType = '',
}) {
  // Old ?service= links use pre-rename IDs; findService maps them to current ones.
  const initialMatch = findService(initialService);
  const selectedInitialService = initialMatch?.unavailable
    ? undefined
    : initialMatch;
  const formId = useId(),
    formRef = useRef(null),
    pendingRef = useRef(false);
  const [values, setValues] = useState(() => ({
    fullName: '',
    phone: '',
    email: '',
    serviceId: selectedInitialService?.id || '',
    // The form asks for a quote. The day and time are booked later, from the
    // quote email, once the customer and the owner agree on the price.
    requestType: 'quotation',
    vehicle: '',
    vehicleYear: '',
    vehicleMake: '',
    vehicleModel: '',
    vehicleOther: '',
    area: '',
    vinNumber: '',
    plateNumber: '',
    damagedParts: '',
    damageType: '',
    damageSize: '',
    location: initialLocation,
    preferredDate: '',
    preferredWindow: '',
    heardFrom: '',
    heardFromDetail: '',
    message: '',
    website: '',
  }));
  const [errors, setErrors] = useState({}),
    [status, setStatus] = useState('idle');
  const [requestError, setRequestError] = useState('');
  // The "Didn't finish" lead saved after the contact step: { id, key }.
  const leadRef = useRef(null);
  // Optional extras stay folded away until the customer opens them.
  const [showExtras, setShowExtras] = useState(false);
  // ...or until one of them needs fixing.
  useEffect(() => {
    if (Object.keys(errors).some((k) => EXTRAS.includes(k)))
      setShowExtras(true);
  }, [errors]);
  const [copySent, setCopySent] = useState(false);
  // Damage photos, already shrunk in the browser: { id, dataUrl, bytes }.
  const [photos, setPhotos] = useState([]);
  const [photoBusy, setPhotoBusy] = useState(false);
  // Estimated price from the owner's price book (null when it can't be priced).
  const [estimate, setEstimate] = useState(null);
  const [step, setStep] = useState(1);
  const [models, setModels] = useState({ state: 'idle', list: [] });
  const [vinCheck, setVinCheck] = useState({ state: 'idle' });
  const lastVinRef = useRef('');
  // The owner's schedule and held windows; the defaults until they load.
  const [slots, setSlots] = useState({
    state: 'loading',
    taken: {},
    schedule: DEFAULT_SCHEDULE,
  });
  const [slotsVersion, setSlotsVersion] = useState(0);
  // Saving starts only after the kept draft has been put back, so it is never overwritten.
  const [draftReady, setDraftReady] = useState(false);
  const isUrgent = values.requestType === 'urgent';
  // Instant estimate opens the shop's Omega EDI quoter (/instant-quote); nothing is sent from here.
  const isEstimate = values.requestType === 'estimate';
  const navigate = useNavigate();
  // Quotations come first; the customer books a time after agreeing to the quote.
  const isQuotation = values.requestType === 'quotation';
  const noCalendar = isUrgent || isQuotation || isEstimate;
  const needsSlot = values.requestType === 'appointment';

  // Bring back an unsent request after a refresh. Links that name a service or
  // map location still win for those fields.
  useEffect(() => {
    try {
      const draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null');
      const keptLead = JSON.parse(sessionStorage.getItem(LEAD_KEY) || 'null');
      if (keptLead?.id && keptLead?.key) leadRef.current = keptLead;
      if (draft?.values && Date.now() - draft.savedAt < DRAFT_MS) {
        const keep = Object.fromEntries(
          Object.entries(draft.values).filter(
            ([key, value]) =>
              key !== 'website' && key in values && typeof value === 'string',
          ),
        );
        setValues((v) => ({
          ...v,
          ...keep,
          ...(initialService
            ? { serviceId: selectedInitialService?.id || '' }
            : {}),
          ...(initialLocation ? { location: initialLocation } : {}),
          requestType: 'quotation',
        }));
        // Reopen the extras if the kept draft has something in them.
        if (['plateNumber', 'message', 'heardFrom'].some((k) => keep[k]))
          setShowExtras(true);
        if (draft.vinCheck?.state === 'found' && keep.vinNumber) {
          lastVinRef.current = keep.vinNumber;
          setVinCheck(draft.vinCheck);
        }
        if (stepped && Number.isInteger(draft.step))
          setStep(Math.min(Math.max(1, draft.step), lastStep));
        const kept = JSON.parse(
          sessionStorage.getItem(PHOTO_DRAFT_KEY) || '[]',
        );
        if (Array.isArray(kept))
          setPhotos(
            kept
              .filter(
                (p) =>
                  typeof p?.dataUrl === 'string' &&
                  p.dataUrl.startsWith('data:image/'),
              )
              .slice(0, PHOTO_MAX_COUNT),
          );
      }
    } catch {
      // Storage blocked or a bad draft: start empty.
    }
    setDraftReady(true);
  }, []);
  useEffect(() => {
    if (!draftReady || status === 'submitted') return;
    try {
      const { website, ...rest } = values;
      sessionStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          savedAt: Date.now(),
          step,
          values: rest,
          vinCheck: vinCheck.state === 'found' ? vinCheck : null,
        }),
      );
    } catch {
      // Storage full or blocked: the form still works, it just isn't kept.
    }
  }, [draftReady, values, step, vinCheck, status]);
  useEffect(() => {
    if (!draftReady || status === 'submitted') return;
    try {
      if (photos.length)
        sessionStorage.setItem(PHOTO_DRAFT_KEY, JSON.stringify(photos));
      else sessionStorage.removeItem(PHOTO_DRAFT_KEY);
    } catch {
      // Too big for this browser's storage: photos just won't survive a refresh.
    }
  }, [draftReady, photos, status]);

  // Ask for an estimate when the service, damaged glass or make change.
  const isGlass = GLASS_SERVICES.includes(values.serviceId);
  useEffect(() => {
    if (!values.serviceId) return setEstimate(null);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetchEstimate({
        serviceId: values.serviceId,
        damagedParts: isGlass ? values.damagedParts : '',
        vehicleMake: values.vehicleMake,
        signal: controller.signal,
      })
        .then(setEstimate)
        .catch(() => setEstimate(null));
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [values.serviceId, values.damagedParts, values.vehicleMake, isGlass]);

  async function addPhotos(event) {
    const files = [...(event.target.files || [])];
    event.target.value = '';
    const room = PHOTO_MAX_COUNT - photos.length;
    if (!files.length || room <= 0) return;
    setErrors((current) => ({
      ...current,
      photos: files.length > room ? c.photoTooMany : undefined,
    }));
    setPhotoBusy(true);
    for (const file of files.slice(0, room)) {
      try {
        const small = await compressPhoto(file);
        setPhotos((list) =>
          list.length >= PHOTO_MAX_COUNT
            ? list
            : [
                ...list,
                {
                  id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                  dataUrl: small.dataUrl,
                  bytes: small.bytes,
                },
              ],
        );
      } catch (error) {
        setErrors((current) => ({ ...current, photos: error.message }));
      }
    }
    setPhotoBusy(false);
  }

  // Which appointment windows are already held.
  useEffect(() => {
    const controller = new AbortController();
    fetchAvailability({ signal: controller.signal })
      .then(({ taken, schedule }) =>
        setSlots({ state: 'ready', taken, schedule }),
      )
      .catch(() => {
        if (!controller.signal.aborted)
          setSlots({ state: 'failed', taken: {}, schedule: DEFAULT_SCHEDULE });
      });
    return () => controller.abort();
  }, [slotsVersion]);
  // A kept or chosen window that someone else has since taken, or that the
  // owner no longer offers, is cleared.
  useEffect(() => {
    const { preferredDate: d, preferredWindow: w } = values;
    if (!w || slots.state === 'loading') return;
    const gone = !findWindow(w, slots.schedule);
    if (gone || (d && (slots.taken[d] || []).includes(w))) {
      setValues((v) => ({ ...v, preferredWindow: '' }));
      setErrors((e) => ({
        ...e,
        preferredWindow: gone ? c.slotChanged : c.slotTaken,
      }));
    }
  }, [slots]);
  function chooseSlot({ date, window: w }) {
    setValues((v) => ({ ...v, preferredDate: date, preferredWindow: w }));
    setErrors((current) => {
      const next = { ...current };
      delete next.preferredDate;
      delete next.preferredWindow;
      return next;
    });
    if (status === 'failed') setStatus('idle');
  }
  const years = vehicleYears();
  const makeIsOther = values.vehicleMake === OTHER_MAKE;
  // Type the model when the make is not listed, the list failed, or it is not in the list.
  const typeModel =
    makeIsOther || models.state === 'failed' || values.vehicleModel === OTHER;
  const modelOptions = [
    ...new Set(
      [...models.list, values.vehicleModel].filter((m) => m && m !== OTHER),
    ),
  ];

  // Load models for the chosen make and year.
  useEffect(() => {
    const { vehicleMake: make, vehicleYear: year } = values;
    if (!make || !year || make === OTHER_MAKE) {
      setModels({ state: 'idle', list: [] });
      return undefined;
    }
    const controller = new AbortController();
    setModels({ state: 'loading', list: [] });
    fetchModels(make, year, controller.signal)
      .then((list) => setModels({ state: 'ready', list }))
      .catch(() => {
        if (!controller.signal.aborted)
          setModels({ state: 'failed', list: [] });
      });
    return () => controller.abort();
  }, [values.vehicleMake, values.vehicleYear]);

  // Fill year, make and model from a complete VIN.
  useEffect(() => {
    const vin = values.vinNumber;
    if (!draftReady) return undefined;
    if (!isVin(vin) || vin === lastVinRef.current) {
      if (!isVin(vin)) setVinCheck({ state: 'idle' });
      return undefined;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setVinCheck({ state: 'loading' });
      decodeVin(vin, controller.signal)
        .then((found) => {
          lastVinRef.current = vin;
          const listed = vehicleMakes.includes(found.make);
          setValues((v) => ({
            ...v,
            vehicleYear: found.year ? String(found.year) : v.vehicleYear,
            vehicleMake: listed ? found.make : OTHER_MAKE,
            vehicleModel: listed ? found.model : '',
            vehicleOther: listed ? '' : `${found.make} ${found.model}`,
          }));
          setErrors((current) => {
            const next = { ...current };
            delete next.vehicle;
            return next;
          });
          setVinCheck({ state: 'found', ...found });
        })
        .catch((error) => {
          if (controller.signal.aborted) return;
          setVinCheck({
            state: error.status === 404 ? 'unknown' : 'failed',
          });
        });
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [draftReady, values.vinNumber]);
  const hiddenStep = (name) =>
    (stepped && fieldSteps[name] !== step) ||
    (isEstimate && name !== 'serviceId' && name !== 'requestType') ||
    (EXTRAS.includes(name) && !showExtras);
  const focusField = (selector) =>
    setTimeout(() => formRef.current?.querySelector(selector)?.focus(), 0);
  const configured = isContactConfigured();
  function update(e) {
    const { name } = e.target;
    let { value } = e.target;
    if (name === 'vinNumber') value = value.toUpperCase().replace(/\s+/g, '');
    setValues((v) => ({
      ...v,
      [name]: value,
      ...(name === 'vehicleMake' || name === 'vehicleYear'
        ? { vehicleModel: '' }
        : {}),
    }));
    setErrors((current) => {
      const next = { ...current };
      delete next[name];
      if (name.startsWith('vehicle')) delete next.vehicle;
      if (name === 'area') delete next.location;
      return next;
    });
    if (status === 'failed') setStatus('idle');
  }
  // One readable line each for the team, built from the dropdowns.
  const vehicleText = [
    values.vehicleYear,
    makeIsOther ? '' : values.vehicleMake,
    typeModel ? values.vehicleOther.trim() : values.vehicleModel,
  ]
    .filter(Boolean)
    .join(' ');
  const vehicleComplete = Boolean(
    values.vehicleYear &&
    values.vehicleMake &&
    (typeModel ? values.vehicleOther.trim() : values.vehicleModel),
  );
  const areaText = values.area === OTHER ? '' : values.area;
  const locationText = [values.location.trim(), areaText]
    .filter(Boolean)
    .join(', ');
  // VIN, plate and camera features go as their own fields, never inside the message.
  const cameraFeatures =
    vinCheck.state === 'found' && vinCheck.cameraFeatures?.length
      ? vinCheck.cameraFeatures.join(', ')
      : '';
  const messageMaxLength = 3000;
  const buildPayload = () => {
    const payload = { ...values, lead: leadRef.current };
    payload.vinNumber = values.vinNumber.trim();
    payload.plateNumber = values.plateNumber.trim();
    payload.cameraFeatures = cameraFeatures;
    payload.vehicle = vehicleComplete ? vehicleText : '';
    payload.location = values.location.trim() ? locationText : '';
    // The detail only goes with Referral or Other.
    if (!heardFromNeedsDetail(values.heardFrom)) payload.heardFromDetail = '';
    // Urgent requests are handled as soon as possible, and quotations are booked
    // later, so neither sends a calendar time.
    if (noCalendar) {
      payload.preferredDate = '';
      payload.preferredWindow = '';
    }
    return payload;
  };
  function validate(payload) {
    const nextErrors = validateContactRequest(
      payload,
      Date.now(),
      slots.schedule,
    );
    if (!vehicleComplete)
      nextErrors.vehicle = makeIsOther
        ? 'Choose the year and type your make and model.'
        : typeModel
          ? 'Choose the year and make, and type your model.'
          : 'Choose your vehicle year, make, and model.';
    if (!values.area) nextErrors.area = 'Choose your city or neighborhood.';
    // Glass jobs: where the damage is comes first (the instant quote asks Omega instead).
    if (isGlass && !isEstimate && !values.damagedParts)
      nextErrors.damagedParts = 'Choose where your damaged glass is.';
    if (!values.location.trim())
      nextErrors.location = 'Enter the street address or ZIP code.';
    if (
      payload.preferredDate &&
      payload.preferredDate <
        new Intl.DateTimeFormat('en-CA', {
          timeZone: business.timezone,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date())
    )
      nextErrors.preferredDate = 'Choose today or a future date.';
    if (
      payload.preferredWindow &&
      (slots.taken[payload.preferredDate] || []).includes(
        payload.preferredWindow,
      )
    )
      nextErrors.preferredWindow = c.slotTaken;
    return nextErrors;
  }
  function firstStepWithError(fieldErrors) {
    return Math.min(
      step,
      ...Object.keys(fieldErrors).map((name) => fieldSteps[name] ?? step),
    );
  }
  function goToNextStep() {
    if (isEstimate) return navigate('/instant-quote');
    const stepErrors = Object.fromEntries(
      Object.entries(validate(buildPayload())).filter(
        ([name]) => fieldSteps[name] === step,
      ),
    );
    if (Object.keys(stepErrors).length) {
      setErrors(stepErrors);
      setStatus('validation');
      focusField('[aria-invalid="true"]');
      return;
    }
    setErrors({});
    setStatus('idle');
    // Contact step done: save a lead so the team can call back if they leave now.
    if (stepped && fieldSteps.phone === step)
      saveLead(values, leadRef.current).then((lead) => {
        leadRef.current = lead;
        try {
          if (lead) sessionStorage.setItem(LEAD_KEY, JSON.stringify(lead));
        } catch {
          // Storage off: the lead still works for this visit.
        }
      });
    setStep(step + 1);
    focusField('.form-field:not([hidden]) :is(input, select, textarea)');
  }
  function goToPreviousStep() {
    setStatus('idle');
    setStep(step - 1);
    focusField('.form-field:not([hidden]) :is(input, select, textarea)');
  }
  async function submit(e) {
    e.preventDefault();
    if (pendingRef.current) return;
    // Instant estimate opens the Omega quoter page; nothing is sent from the form.
    if (isEstimate) {
      navigate('/instant-quote');
      return;
    }
    if (stepped && step < lastStep) {
      goToNextStep();
      return;
    }
    const payload = buildPayload();
    const nextErrors = validate(payload);
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      setStatus('validation');
      if (stepped) setStep(firstStepWithError(nextErrors));
      focusField('[aria-invalid="true"]');
      return;
    }
    pendingRef.current = true;
    setRequestError('');
    setStatus('submitting');
    try {
      const result = await submitContactRequest({
        ...payload,
        photos: photos.map((p) => p.dataUrl),
      });
      setCopySent(result.copySent);
      setStatus('submitted');
      try {
        sessionStorage.removeItem(DRAFT_KEY);
        sessionStorage.removeItem(LEAD_KEY);
        leadRef.current = null;
        sessionStorage.removeItem(PHOTO_DRAFT_KEY);
        setPhotos([]);
      } catch {
        // Nothing to clear.
      }
    } catch (error) {
      if (error.code === 'slot_taken') {
        setValues((v) => ({ ...v, preferredWindow: '' }));
        setSlotsVersion((n) => n + 1);
      }
      setErrors(error.fieldErrors || {});
      if (stepped) setStep(firstStepWithError(error.fieldErrors || {}));
      setRequestError(error.message || c.error);
      setStatus('failed');
    } finally {
      pendingRef.current = false;
    }
  }
  const field = (name, type = 'text', required = false, hint) => (
    <div
      className={`form-field ${name === 'vehicle' ? 'field-wide' : ''}`}
      hidden={hiddenStep(name)}
    >
      <label htmlFor={`${formId}-${name}`}>
        {c.labels[name]}
        {required && <span aria-hidden="true"> *</span>}
      </label>
      <input
        id={`${formId}-${name}`}
        name={name}
        type={type}
        required={required}
        autoComplete={
          {
            fullName: 'name',
            phone: 'tel',
            email: 'email',
            vehicle: 'off',
            vinNumber: 'off',
            plateNumber: 'off',
            location: 'street-address',
          }[name]
        }
        value={values[name]}
        onChange={update}
        aria-invalid={Boolean(errors[name])}
        aria-describedby={
          errors[name]
            ? `${formId}-${name}-error`
            : hint
              ? `${formId}-${name}-hint`
              : undefined
        }
        maxLength={
          {
            fullName: 100,
            phone: 30,
            email: 254,
            vehicle: 160,
            vinNumber: 17,
            plateNumber: 20,
            location: 150,
          }[name]
        }
        min={
          name === 'preferredDate'
            ? new Intl.DateTimeFormat('en-CA', {
                timeZone: business.timezone,
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
              }).format(new Date())
            : undefined
        }
      />
      {hint && <small id={`${formId}-${name}-hint`}>{hint}</small>}
      {errors[name] && (
        <small className="field-error" id={`${formId}-${name}-error`}>
          {errors[name]}
        </small>
      )}
    </div>
  );
  // A dropdown in the same style as the other fields. errorKey lets the year,
  // make and model share the single "vehicle" error.
  const selectField = (
    name,
    options,
    {
      placeholder,
      hint,
      errorKey = name,
      showError = true,
      disabled = false,
      wide = false,
    } = {},
  ) => {
    const invalid = Boolean(errors[errorKey]) && !values[name];
    const describedBy =
      [
        hint && `${formId}-${name}-hint`,
        errors[errorKey] && `${formId}-${errorKey}-error`,
      ]
        .filter(Boolean)
        .join(' ') || undefined;
    return (
      <div
        className={`form-field ${wide ? 'field-wide' : ''}`}
        hidden={hiddenStep(name)}
      >
        <label htmlFor={`${formId}-${name}`}>
          {c.labels[name]}
          <span aria-hidden="true"> *</span>
        </label>
        <select
          id={`${formId}-${name}`}
          name={name}
          value={values[name]}
          onChange={update}
          required
          disabled={disabled}
          aria-invalid={invalid}
          aria-describedby={describedBy}
        >
          <option value="">{placeholder}</option>
          {options}
        </select>
        {hint && <small id={`${formId}-${name}-hint`}>{hint}</small>}
        {showError && errors[errorKey] && (
          <small className="field-error" id={`${formId}-${errorKey}-error`}>
            {errors[errorKey]}
          </small>
        )}
      </div>
    );
  };
  const vinMessage = {
    loading: c.vinChecking,
    found: vinCheck.state === 'found' && c.vinFound(vinCheck),
    unknown: c.vinUnknown,
    failed: c.vinFailed,
  }[vinCheck.state];
  if (status === 'submitted')
    return (
      <div className="form-success" role="status">
        <CheckCircle2 size={40} />
        <h3>{c.successTitle}</h3>
        <p>{c.success}</p>
        {copySent && <p>{c.copySent(values.email)}</p>}
        <button
          className="button button-secondary"
          onClick={() => {
            setStep(1);
            setStatus('idle');
          }}
        >
          {c.retry}
        </button>
      </div>
    );
  return (
    <div className={`booking-form-wrap ${compact ? 'compact' : ''}`}>
      <h3>{c.title}</h3>
      <p className="form-intro">{c.description}</p>
      {!configured && (
        <div className="form-email-fallback" role="note">
          <strong>{c.emailFallbackTitle}</strong>
          <p>{c.emailFallbackDescription}</p>
          <div>
            <a href={business.phoneHref}>
              <Phone size={15} />
              {business.phone}
            </a>
            <a href={`mailto:${business.email}`}>
              {business.email}
              <ArrowUpRight size={15} />
            </a>
          </div>
        </div>
      )}
      <form ref={formRef} onSubmit={submit} noValidate>
        {stepped && (
          <>
            <ol className="form-steps">
              {c.stepLabels.map((label, index) => (
                <li
                  key={label}
                  className={index + 1 < step ? 'done' : undefined}
                  aria-current={index + 1 === step ? 'step' : undefined}
                >
                  <b>{index + 1}</b>
                  {index === 0 && !isGlass ? c.serviceStepLabel : label}
                </li>
              ))}
            </ol>
            <p className="form-step-status" aria-live="polite">
              {c.stepStatus(step, lastStep)}
            </p>
            <h3 className="form-step-title">
              {step === 1 && isGlass ? c.damageTitle : c.stepTitles[step - 1]}
            </h3>
          </>
        )}
        <div className="form-grid">
          <div
            className="form-field field-wide"
            hidden={hiddenStep('serviceId')}
          >
            <label htmlFor={`${formId}-serviceId`}>
              {c.labels.serviceId} <span aria-hidden="true">*</span>
            </label>
            <select
              id={`${formId}-serviceId`}
              name="serviceId"
              value={values.serviceId}
              onChange={update}
              required
              aria-invalid={Boolean(errors.serviceId)}
              aria-describedby={
                errors.serviceId ? `${formId}-serviceId-error` : undefined
              }
            >
              <option value="">{c.selectService}</option>
              {serviceSpecialties.map((specialty) => (
                <optgroup key={specialty.id} label={specialty.name}>
                  {services
                    .filter(
                      (serviceOption) =>
                        specialty.id === serviceOption.specialtyId,
                    )
                    .map((serviceOption) => (
                      <option
                        key={serviceOption.id}
                        value={serviceOption.id}
                        disabled={serviceOption.unavailable}
                      >
                        {serviceOption.name}
                        {serviceOption.unavailable
                          ? ` (${c.notAvailable})`
                          : ''}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
            {errors.serviceId && (
              <small className="field-error" id={`${formId}-serviceId-error`}>
                {errors.serviceId}
              </small>
            )}
          </div>
          {isGlass && (
            <div
              className="form-field field-wide dmg-field"
              hidden={hiddenStep('damagedParts')}
            >
              <p className="photo-label" id={`${formId}-damage-label`}>
                {c.labels.damagedParts}
                {!isEstimate && <span> *</span>}
              </p>
              <DamagePicker
                id={`${formId}-damage`}
                parts={values.damagedParts}
                type={values.damageType}
                size={values.damageSize}
                invalid={Boolean(errors.damagedParts)}
                onChange={(patch) => setValues((v) => ({ ...v, ...patch }))}
              />
              {(errors.damagedParts ||
                errors.damageType ||
                errors.damageSize) && (
                <small className="field-error" role="alert">
                  {errors.damagedParts ||
                    errors.damageType ||
                    errors.damageSize}
                </small>
              )}
            </div>
          )}
          {field('fullName', 'text', true)}
          {field('phone', 'tel', true)}
          {selectField(
            'area',
            <>
              {areaGroups.map((group) => (
                <optgroup key={group.name} label={group.name}>
                  {group.options.map((place) => (
                    <option key={place} value={place}>
                      {place}
                    </option>
                  ))}
                </optgroup>
              ))}
              <option value={OTHER}>{c.otherArea}</option>
            </>,
            { placeholder: c.selectArea, hint: c.areaHint },
          )}
          {field(
            'location',
            'text',
            true,
            initialLocation
              ? 'Map pin coordinates are included. Add the street address or ZIP code to help us confirm your visit.'
              : c.locationHint,
          )}
          {/* VIN first: it fills year, make and model by itself. */}
          <div
            className="form-field field-wide vin-top"
            hidden={hiddenStep('vinNumber')}
          >
            <label htmlFor={`${formId}-vinNumber`}>
              {c.vinTopLabel}
              <span className="label-optional"> (optional)</span>
            </label>
            <input
              id={`${formId}-vinNumber`}
              name="vinNumber"
              type="text"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck="false"
              value={values.vinNumber}
              onChange={update}
              maxLength={17}
              aria-invalid={Boolean(errors.vinNumber)}
              aria-describedby={`${formId}-vinNumber-hint ${formId}-vinNumber-status${errors.vinNumber ? ` ${formId}-vinNumber-error` : ''}`}
            />
            <small id={`${formId}-vinNumber-hint`}>{c.vinHint}</small>
            <small
              id={`${formId}-vinNumber-status`}
              className={`vin-status vin-status-${vinCheck.state}`}
              role="status"
            >
              {vinMessage || ''}
              {vinCheck.state === 'found' && vinCheck.cameraFeatures?.length ? (
                <span className="vin-camera">{c.vinCamera}</span>
              ) : null}
            </small>
            {errors.vinNumber && (
              <small className="field-error" id={`${formId}-vinNumber-error`}>
                {errors.vinNumber}
              </small>
            )}
          </div>
          {stepped && step === fieldSteps.vinNumber && (
            <p className="vin-or">{c.vinOr}</p>
          )}
          {selectField(
            'vehicleYear',
            years.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            )),
            {
              placeholder: c.selectYear,
              errorKey: 'vehicle',
              showError: false,
            },
          )}
          {selectField(
            'vehicleMake',
            <>
              {vehicleMakes.map((make) => (
                <option key={make} value={make}>
                  {make}
                </option>
              ))}
              <option value={OTHER_MAKE}>{c.otherMake}</option>
            </>,
            {
              placeholder: c.selectMake,
              errorKey: 'vehicle',
              showError: false,
            },
          )}
          {!makeIsOther &&
            selectField(
              'vehicleModel',
              <>
                {modelOptions.map((model) => (
                  <option key={model} value={model}>
                    {model}
                  </option>
                ))}
                {values.vehicleMake && values.vehicleYear && (
                  <option value={OTHER}>{c.otherModel}</option>
                )}
              </>,
              {
                placeholder:
                  models.state === 'loading' ? c.loadingModels : c.selectModel,
                hint:
                  models.state === 'failed' ? c.modelsUnavailable : undefined,
                errorKey: 'vehicle',
                showError: !typeModel,
                disabled:
                  !values.vehicleMake ||
                  !values.vehicleYear ||
                  models.state === 'loading' ||
                  models.state === 'failed',
                wide: !typeModel,
              },
            )}
          {typeModel && (
            <div
              className={`form-field ${makeIsOther ? 'field-wide' : ''}`}
              hidden={hiddenStep('vehicleOther')}
            >
              <label htmlFor={`${formId}-vehicleOther`}>
                {makeIsOther
                  ? c.labels.vehicleOtherMake
                  : c.labels.vehicleOtherModel}
                <span aria-hidden="true"> *</span>
              </label>
              <input
                id={`${formId}-vehicleOther`}
                name="vehicleOther"
                type="text"
                required
                autoComplete="off"
                maxLength={120}
                value={values.vehicleOther}
                onChange={update}
                aria-invalid={
                  Boolean(errors.vehicle) && !values.vehicleOther.trim()
                }
                aria-describedby={`${formId}-vehicleOther-hint${errors.vehicle ? ` ${formId}-vehicle-error` : ''}`}
              />
              <small id={`${formId}-vehicleOther-hint`}>
                {makeIsOther ? c.otherMakeHint : c.otherModelHint}
              </small>
              {errors.vehicle && (
                <small className="field-error" id={`${formId}-vehicle-error`}>
                  {errors.vehicle}
                </small>
              )}
            </div>
          )}
          <div
            className="form-field field-wide appt-field"
            hidden={isQuotation || hiddenStep('preferredWindow')}
          >
            <p className="appt-label" id={`${formId}-slot-label`}>
              {c.labels.preferredWindow}
              {needsSlot ? (
                <span aria-hidden="true"> *</span>
              ) : (
                !noCalendar && (
                  <span className="appt-optional"> (optional)</span>
                )
              )}
            </p>
            {isUrgent ? (
              <p className="appt-urgent">{c.urgentNote}</p>
            ) : isQuotation ? (
              <p className="appt-urgent appt-quote">
                {c.quotationNote}{' '}
                <Link to="/instant-quote">{c.instantQuoteLink}</Link>
              </p>
            ) : (
              <>
                <small id={`${formId}-slot-hint`}>{c.scheduleHint}</small>
                <AppointmentPicker
                  id={`${formId}-slot`}
                  date={values.preferredDate}
                  window={values.preferredWindow}
                  taken={slots.taken}
                  schedule={slots.schedule}
                  status={slots.state}
                  required={needsSlot}
                  invalid={Boolean(
                    errors.preferredWindow || errors.preferredDate,
                  )}
                  describedBy={[
                    `${formId}-slot-label`,
                    `${formId}-slot-hint`,
                    (errors.preferredWindow || errors.preferredDate) &&
                      `${formId}-slot-error`,
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onChange={chooseSlot}
                />
              </>
            )}
            {!noCalendar &&
              (errors.preferredWindow || errors.preferredDate) && (
                <small
                  className="field-error"
                  id={`${formId}-slot-error`}
                  role="alert"
                >
                  {errors.preferredWindow || errors.preferredDate}
                </small>
              )}
          </div>
          <div
            className="form-field field-wide form-alt"
            hidden={hiddenStep('vinNumber')}
          >
            {/* Quiet links: Send stays the one red button on this screen. */}
            <p className="form-alt-title">
              {c.altTitle} <Link to="/instant-quote">{c.altQuote}</Link>
              {' · '}
              <a href={business.phoneHref}>
                <Phone size={14} aria-hidden="true" />
                {c.callLine}
              </a>
            </p>
          </div>
          {field('email', 'email', true)}
          {!isEstimate && (
            <div
              className="form-field field-wide extras-toggle"
              hidden={stepped && step !== fieldSteps.vinNumber}
            >
              <button
                type="button"
                className="extras-button"
                aria-expanded={showExtras}
                aria-controls={`${formId}-extras-note`}
                onClick={() => setShowExtras((v) => !v)}
              >
                <span>
                  <strong>{c.extrasTitle}</strong>
                  <small id={`${formId}-extras-note`}>{c.extrasHint}</small>
                </span>
                <ChevronDown size={20} aria-hidden="true" />
              </button>
            </div>
          )}
          {field('plateNumber', 'text', false, c.plateHint)}
          <div className="form-field field-wide" hidden={hiddenStep('message')}>
            <label htmlFor={`${formId}-message`}>{c.labels.message}</label>
            <textarea
              id={`${formId}-message`}
              name="message"
              rows="4"
              value={values.message}
              onChange={update}
              maxLength={messageMaxLength}
              aria-invalid={Boolean(errors.message)}
              aria-describedby={
                errors.message ? `${formId}-message-error` : undefined
              }
            />
            {errors.message && (
              <small className="field-error" id={`${formId}-message-error`}>
                {errors.message}
              </small>
            )}
          </div>
          {estimate && (
            <div
              className="form-field field-wide estimate-box"
              hidden={stepped && step !== lastStep}
              aria-live="polite"
            >
              <p className="estimate-title">
                Estimated price{' '}
                <span>
                  {rangeText(estimate.total.low, estimate.total.high)}
                </span>
              </p>
              <ul>
                {estimate.lines.map((line, i) => (
                  <li key={i}>
                    <span>{line.label}</span>
                    <span>{rangeText(line.low, line.high)}</span>
                  </li>
                ))}
                {estimate.tax.rate > 0 && (
                  <li>
                    <span>Tax ({estimate.tax.rate}%)</span>
                    <span>
                      {rangeText(estimate.tax.low, estimate.tax.high)}
                    </span>
                  </li>
                )}
              </ul>
              <small>{c.estimateNote}</small>
            </div>
          )}
          <div
            className="form-field field-wide photo-field"
            hidden={hiddenStep('photos')}
          >
            <p className="photo-label" id={`${formId}-photos-label`}>
              {c.labels.photos}
              <span className="label-optional"> (optional)</span>
            </p>
            <small id={`${formId}-photos-hint`}>{c.photoHint}</small>
            <div className="photo-grid">
              {photos.map((photo, i) => (
                <figure className="photo-thumb" key={photo.id}>
                  <img src={photo.dataUrl} alt={`Damage photo ${i + 1}`} />
                  <figcaption>{sizeText(photo.bytes)}</figcaption>
                  <button
                    type="button"
                    className="photo-remove"
                    aria-label={`Remove photo ${i + 1}`}
                    onClick={() =>
                      setPhotos((list) => list.filter((p) => p.id !== photo.id))
                    }
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </figure>
              ))}
              {photos.length < PHOTO_MAX_COUNT && (
                <label className={`photo-add${photoBusy ? ' is-busy' : ''}`}>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="sr-only"
                    disabled={photoBusy}
                    onChange={addPhotos}
                    aria-describedby={`${formId}-photos-label ${formId}-photos-hint${errors.photos ? ` ${formId}-photos-error` : ''}`}
                  />
                  {photoBusy ? (
                    <LoaderCircle
                      className="spin"
                      size={22}
                      aria-hidden="true"
                    />
                  ) : (
                    <Camera size={22} aria-hidden="true" />
                  )}
                  <span>
                    {photoBusy
                      ? c.photoBusy
                      : photos.length
                        ? c.photoMore
                        : c.photoAdd}
                  </span>
                </label>
              )}
            </div>
            {errors.photos && (
              <small
                className="field-error"
                id={`${formId}-photos-error`}
                role="alert"
              >
                {errors.photos}
              </small>
            )}
          </div>
          <div className="form-field" hidden={hiddenStep('heardFrom')}>
            <label htmlFor={`${formId}-heardFrom`}>
              {c.labels.heardFrom}
              <span className="label-optional"> (optional)</span>
            </label>
            <select
              id={`${formId}-heardFrom`}
              name="heardFrom"
              value={values.heardFrom}
              onChange={update}
              aria-invalid={Boolean(errors.heardFrom)}
              aria-describedby={
                errors.heardFrom ? `${formId}-heardFrom-error` : undefined
              }
            >
              <option value="">{c.heardFromPlaceholder}</option>
              {Object.entries(heardFromOptions).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
            {errors.heardFrom && (
              <small className="field-error" id={`${formId}-heardFrom-error`}>
                {errors.heardFrom}
              </small>
            )}
          </div>
          {heardFromNeedsDetail(values.heardFrom) && (
            <div className="form-field" hidden={hiddenStep('heardFromDetail')}>
              <label htmlFor={`${formId}-heardFromDetail`}>
                {values.heardFrom === 'other'
                  ? c.labels.heardFromOther
                  : c.labels.heardFromReferral}
                {values.heardFrom === 'other' ? (
                  <span aria-hidden="true"> *</span>
                ) : (
                  <span className="label-optional"> (optional)</span>
                )}
              </label>
              <input
                id={`${formId}-heardFromDetail`}
                name="heardFromDetail"
                type="text"
                required={values.heardFrom === 'other'}
                autoComplete="off"
                maxLength={120}
                placeholder={
                  values.heardFrom === 'other'
                    ? c.heardFromOtherPlaceholder
                    : c.heardFromReferralPlaceholder
                }
                value={values.heardFromDetail}
                onChange={update}
                aria-invalid={Boolean(errors.heardFromDetail)}
                aria-describedby={
                  errors.heardFromDetail
                    ? `${formId}-heardFromDetail-error`
                    : undefined
                }
              />
              {errors.heardFromDetail && (
                <small
                  className="field-error"
                  id={`${formId}-heardFromDetail-error`}
                >
                  {errors.heardFromDetail}
                </small>
              )}
            </div>
          )}
          <div className="honeypot" aria-hidden="true">
            <label htmlFor={`${formId}-extra-check`}>
              Leave this field blank
            </label>
            <input
              id={`${formId}-extra-check`}
              name="company_profile_url_check"
              tabIndex="-1"
              value={values.website}
              onChange={(event) =>
                setValues((current) => ({
                  ...current,
                  website: event.target.value,
                }))
              }
              autoComplete="new-password"
            />
          </div>
        </div>
        <div aria-live="polite" className="form-status">
          {status === 'failed' && (
            <p role="alert" className="field-error">
              {requestError || c.error}
            </p>
          )}
          {status === 'validation' && (
            <p className="field-error">{c.validationSummary}</p>
          )}
        </div>
        {stepped && step < lastStep ? (
          <div className="form-step-nav">
            {step > 1 && (
              <button
                type="button"
                className="button button-secondary"
                onClick={goToPreviousStep}
              >
                {c.back}
              </button>
            )}
            <button className="button button-primary">
              {isEstimate ? c.estimateGo : c.next}
              <ArrowUpRight size={18} />
            </button>
          </div>
        ) : (
          <div className={stepped ? 'form-step-nav is-final' : undefined}>
            {stepped && (
              <button
                type="button"
                className="button button-secondary"
                onClick={goToPreviousStep}
              >
                {c.back}
              </button>
            )}
            <button
              className="button button-primary form-submit"
              disabled={(!configured && !isEstimate) || status === 'submitting'}
            >
              {status === 'submitting' ? (
                <>
                  <LoaderCircle className="spin" size={18} />
                  {c.submitting}
                </>
              ) : (
                <>
                  {isEstimate ? c.estimateGo : c.submit}
                  <ArrowUpRight size={18} />
                </>
              )}
            </button>
          </div>
        )}
        <p className="form-privacy">
          {c.privacy} <Link to="/privacy-policy">{c.privacyLabel}</Link>
        </p>
      </form>
    </div>
  );
}
