import { describe, it, expect } from 'vitest';
import {
  cleanTranscriptText,
  structureSiteWalkTranscript,
  appendTranscriptNotesToProject,
  buildEstimatePromptFromNotes,
} from '@/lib/scriptivox';

describe('Scriptivox site-walk transcript helpers', () => {
  it('strips SRT/WebVTT timestamps and Scriptivox inline timecodes', () => {
    const srt = `1
00:00:01,000 --> 00:00:04,500
[00:00:01] Speaker 1: Fireplace wall is 12 ft by 10 ft.

2
00:00:05,000 --> 00:00:09,000
They want Venetian Marmorino in Romabio Bianco.`;

    const cleaned = cleanTranscriptText(srt);
    expect(cleaned).not.toContain('-->');
    expect(cleaned).not.toContain('[00:00:01]');
    expect(cleaned).toContain('Fireplace wall is 12 ft by 10 ft.');
    expect(cleaned).toContain('Venetian Marmorino');
  });

  it('extracts finishes, substrates, sq ft, and flags canonical Organic Finishes LLC guardrails', () => {
    const raw =
      'Great room is 1,450 sq ft of Level 4 drywall. Client asked about Limewash and also asked if we can spray lacquer on the cabinets. Need to send estimate and mention custom sample board after deposit.';
    const res = structureSiteWalkTranscript(raw, { dateLabel: '12/17/2026' });

    expect(res.systemsMentioned).toContain('Limewash');
    expect(res.substratesMentioned.some((s) => s.includes('Drywall'))).toBe(true);
    expect(res.estimatedTotalSf).toBe(1450);
    expect(res.warnings.some((w) => w.includes('1,200 sq ft'))).toBe(true);
    expect(res.warnings.some((w) => w.toLowerCase().includes('lacquer'))).toBe(true);
    expect(res.warnings.some((w) => w.includes('50% deposit'))).toBe(true);
    expect(res.actionItems.length).toBeGreaterThan(0);
    expect(res.formattedBlock).toContain('12/17/2026');
  });

  it('appends formatted notes cleanly without overwriting existing project notes', () => {
    const combined = appendTranscriptNotesToProject('Existing gate code: 4412', '--- Scriptivox ---\nFinishes: Tadelakt');
    expect(combined).toBe('Existing gate code: 4412\n\n--- Scriptivox ---\nFinishes: Tadelakt');

    const fresh = appendTranscriptNotesToProject(null, '--- Scriptivox ---\nFinishes: Tadelakt');
    expect(fresh).toBe('--- Scriptivox ---\nFinishes: Tadelakt');
  });

  it('builds a concise AI estimate handoff prompt', () => {
    const structured = structureSiteWalkTranscript('Shower microcement 180 sq ft.');
    const prompt = buildEstimatePromptFromNotes('Master Bath', structured);
    expect(prompt).toContain('Master Bath');
    expect(prompt).toContain('Microcement');
    expect(prompt).toContain('180 sq ft');
  });
});
