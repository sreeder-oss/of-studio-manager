import { describe, it, expect } from 'vitest';
import {
  buildGoogleCalendarUrl,
  buildIcsContent,
  createDefaultCalendarDraft,
} from '@/lib/googleCalendar';

describe('Google Calendar helpers', () => {
  it('builds a timed Google Calendar URL for a Site Walk with guest and location', () => {
    const url = buildGoogleCalendarUrl({
      kind: 'site_walk',
      title: 'Site Walk — Smith Residence',
      startDate: '2026-12-20',
      startTime: '10:00',
      durationMinutes: 60,
      allDay: false,
      location: '123 Maple St, Tulsa, OK',
      details: 'Inspect fireplace drywall.',
      guestEmail: 'smith@example.com',
    });

    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(parsed.searchParams.get('action')).toBe('TEMPLATE');
    expect(parsed.searchParams.get('text')).toBe('Site Walk — Smith Residence');
    expect(parsed.searchParams.get('dates')).toBe('20261220T100000/20261220T110000');
    expect(parsed.searchParams.get('location')).toBe('123 Maple St, Tulsa, OK');
    expect(parsed.searchParams.get('add')).toBe('smith@example.com');
  });

  it('builds an all-day multi-day Google Calendar URL for a plaster/cure job block', () => {
    const url = buildGoogleCalendarUrl({
      kind: 'job_block',
      title: 'Plaster Install — Shower',
      startDate: '2026-12-28',
      durationDays: 8,
      allDay: true,
    });
    const parsed = new URL(url);
    expect(parsed.searchParams.get('dates')).toBe('20261228/20270105');
  });

  it('generates valid RFC 5545 .ics content', () => {
    const ics = buildIcsContent({
      kind: 'job_block',
      title: 'Tadelakt Install, Master Bath',
      startDate: '2026-12-22',
      durationDays: 5,
      allDay: true,
      location: 'Tulsa, OK',
      details: 'Line 1\nLine 2',
    });
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261222');
    expect(ics).toContain('DTEND;VALUE=DATE:20261227');
    expect(ics).toContain('SUMMARY:Tadelakt Install\\, Master Bath');
    expect(ics).toContain('DESCRIPTION:Line 1\\nLine 2');
    expect(ics).toContain('END:VCALENDAR');
  });

  it('creates sensible defaults for site_walk, job_block, and follow_up', () => {
    const sw = createDefaultCalendarDraft({
      kind: 'site_walk',
      projectName: 'Utica Square Fireplace',
      clientName: 'Jane Designer',
      address: 'Tulsa, OK',
      todayYmd: '2026-12-17',
    });
    expect(sw.allDay).toBe(false);
    expect(sw.startDate).toBe('2026-12-18');
    expect(sw.title).toContain('Site Walk');

    const fu = createDefaultCalendarDraft({
      kind: 'follow_up',
      projectName: 'Utica Square Fireplace',
      todayYmd: '2026-12-17',
    });
    expect(fu.startDate).toBe('2026-12-20');
  });
});
