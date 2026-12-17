import { describe, it, expect } from 'vitest';
import {
  isRelayEmail,
  extractRealContactEmail,
  triageLocally,
  SAMPLE_PLANHUB_ITB,
} from '@/lib/bidTriage';

describe('bidTriage engine', () => {
  it('identifies and strips PlanHub and BuildingConnected relay emails', () => {
    expect(isRelayEmail('notifications@planhub.com')).toBe(true);
    expect(isRelayEmail('728832@message.planhub.com')).toBe(true);
    expect(isRelayEmail('noreply@buildingconnected.com')).toBe(true);
    expect(isRelayEmail('sjenkins@crossland.com')).toBe(false);

    expect(extractRealContactEmail(SAMPLE_PLANHUB_ITB)).toBe('sjenkins@crossland.com');
  });

  it('scores boutique Division 09 plaster PlanHub ITB as PURSUE with night-shift HEPA flag', () => {
    const res = triageLocally(SAMPLE_PLANHUB_ITB);
    expect(res.category).toBe('GC_BID_INVITE');
    expect(res.verdict).toBe('PURSUE');
    expect(res.fit_score).toBeGreaterThanOrEqual(4);
    expect(res.contact_email).toBe('sjenkins@crossland.com');
    expect(res.bid_due_date).toBe('2027-01-14');
    expect(res.flags.night_shift_hepa).toBe(true);
    expect(res.flags.crew_needed).toBe(false);
    expect(res.flags.lacquer_or_oil_warning).toBe(false);
    expect(res.reply_draft).toContain('(405) 816-0750');
    expect(res.reply_draft).not.toMatch(/\$\d+/);
  });

  it('flags >1,200 SF crew requirement and lacquer/oil-based exclusion', () => {
    const raw = `PlanHub ITB: Dallas Multi-Family Tower — Dallas, TX (232 mi).
    Scope: 09 91 00 Painting, 18,500 SF corridors, plus sprayed lacquer cabinetry and oil-based enamel doors.`;
    const res = triageLocally(raw);
    expect(res.flags.crew_needed).toBe(true);
    expect(res.flags.lacquer_or_oil_warning).toBe(true);
    expect(res.flags.travel_over_90m).toBe(true);
    expect(res.verdict).toBe('PASS');
    expect(res.reply_draft).toContain('do not spray lacquer or oil-based coatings');
  });
});
