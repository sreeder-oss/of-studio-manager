export type CalendarEventKind = 'site_walk' | 'job_block' | 'follow_up';

export interface CalendarEventDraft {
  kind: CalendarEventKind;
  title: string;
  /** YYYY-MM-DD */
  startDate: string;
  /** HH:mm (24h) when allDay is false */
  startTime?: string;
  /** Duration in minutes when allDay is false */
  durationMinutes?: number;
  /** Number of calendar days when allDay is true (min 1) */
  durationDays?: number;
  allDay: boolean;
  location?: string;
  details?: string;
  guestEmail?: string;
}

export const JOB_DURATION_PRESETS = [
  { label: '2–3 Days (Standard Feature Wall)', days: 3 },
  { label: '3–5 Days (Multi-Room / Fireplace)', days: 5 },
  { label: '7–10 Days (Waterproof Shower / Wet Area)', days: 8 },
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function toCompactDate(ymd: string): string {
  return ymd.replace(/-/g, '');
}

function toLocalDateTimeStamp(ymd: string, hhmm: string, addMinutes = 0): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const [hh, mm] = (hhmm || '09:00').split(':').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1, hh || 9, (mm || 0) + addMinutes, 0);
  return (
    `${dt.getFullYear()}${pad2(dt.getMonth() + 1)}${pad2(dt.getDate())}` +
    `T${pad2(dt.getHours())}${pad2(dt.getMinutes())}00`
  );
}

/** Build a Google Calendar event creation URL (works on Desktop, Android, and iOS). */
export function buildGoogleCalendarUrl(event: CalendarEventDraft): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title.trim() || 'Organic Finishes LLC Appointment',
  });

  if (event.allDay) {
    const days = Math.max(1, Math.round(event.durationDays ?? 1));
    const start = toCompactDate(event.startDate);
    const end = toCompactDate(addDaysYmd(event.startDate, days));
    params.set('dates', `${start}/${end}`);
  } else {
    const duration = Math.max(15, Math.round(event.durationMinutes ?? 60));
    const start = toLocalDateTimeStamp(event.startDate, event.startTime || '09:00', 0);
    const end = toLocalDateTimeStamp(event.startDate, event.startTime || '09:00', duration);
    params.set('dates', `${start}/${end}`);
  }

  if (event.location?.trim()) {
    params.set('location', event.location.trim());
  }
  if (event.details?.trim()) {
    params.set('details', event.details.trim());
  }
  if (event.guestEmail?.trim() && event.guestEmail.includes('@')) {
    params.set('add', event.guestEmail.trim());
  }

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

/** Generate an RFC 5545 .ics calendar file string for Apple Calendar, Outlook, or offline mobile import. */
export function buildIcsContent(event: CalendarEventDraft): string {
  const uid = `of-studio-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@organicfinishesllc.org`;
  const nowUtc = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Organic Finishes LLC//OF Studio Manager//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${nowUtc}`,
  ];

  if (event.allDay) {
    const days = Math.max(1, Math.round(event.durationDays ?? 1));
    lines.push(`DTSTART;VALUE=DATE:${toCompactDate(event.startDate)}`);
    lines.push(`DTEND;VALUE=DATE:${toCompactDate(addDaysYmd(event.startDate, days))}`);
  } else {
    const duration = Math.max(15, Math.round(event.durationMinutes ?? 60));
    lines.push(`DTSTART:${toLocalDateTimeStamp(event.startDate, event.startTime || '09:00', 0)}`);
    lines.push(`DTEND:${toLocalDateTimeStamp(event.startDate, event.startTime || '09:00', duration)}`);
  }

  lines.push(`SUMMARY:${escapeIcsText(event.title.trim() || 'Organic Finishes LLC Appointment')}`);
  if (event.location?.trim()) {
    lines.push(`LOCATION:${escapeIcsText(event.location.trim())}`);
  }
  if (event.details?.trim()) {
    lines.push(`DESCRIPTION:${escapeIcsText(event.details.trim())}`);
  }
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.join('\r\n');
}

export function downloadIcsFile(event: CalendarEventDraft, filenameBase = 'organic-finishes-event'): void {
  const content = buildIcsContent(event);
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenameBase.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase()}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Helper to build a default calendar draft from Project / Estimate / Contact metadata. */
export function createDefaultCalendarDraft(params: {
  kind: CalendarEventKind;
  projectName?: string | null;
  clientName?: string | null;
  clientPhone?: string | null;
  clientEmail?: string | null;
  address?: string | null;
  startDate?: string | null;
  scopeNote?: string | null;
  todayYmd: string;
}): CalendarEventDraft {
  const label = params.projectName || params.clientName || 'Client Project';
  const contactLine = [params.clientName, params.clientPhone, params.clientEmail].filter(Boolean).join(' · ');
  const detailsParts = [
    contactLine ? `Client: ${contactLine}` : '',
    params.scopeNote ? `Scope: ${params.scopeNote}` : '',
    'Organic Finishes LLC · Direct (405) 816-0750',
  ].filter(Boolean);

  if (params.kind === 'site_walk') {
    return {
      kind: 'site_walk',
      title: `Site Walk — ${label}`,
      startDate: params.startDate || addDaysYmd(params.todayYmd, 1),
      startTime: '10:00',
      durationMinutes: 60,
      allDay: false,
      location: params.address || '',
      details: detailsParts.join('\n'),
      guestEmail: params.clientEmail || '',
    };
  }

  if (params.kind === 'follow_up') {
    return {
      kind: 'follow_up',
      title: `Proposal Follow-Up — ${label}`,
      startDate: addDaysYmd(params.todayYmd, 3),
      startTime: '09:30',
      durationMinutes: 30,
      allDay: false,
      location: params.address || '',
      details: detailsParts.join('\n'),
      guestEmail: '',
    };
  }

  return {
    kind: 'job_block',
    title: `Plaster / Finish Install — ${label}`,
    startDate: params.startDate || addDaysYmd(params.todayYmd, 7),
    durationDays: 3,
    allDay: true,
    location: params.address || '',
    details: `${detailsParts.join('\n')}\nIncludes staging, application coats & cure cycle.`,
    guestEmail: '',
  };
}
