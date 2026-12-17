import React, { useEffect, useState } from 'react';
import { Calendar, Download, ExternalLink } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import {
  buildGoogleCalendarUrl,
  createDefaultCalendarDraft,
  downloadIcsFile,
  JOB_DURATION_PRESETS,
  type CalendarEventDraft,
  type CalendarEventKind,
} from '@/lib/googleCalendar';
import { todayLocal } from '@/lib/utils';
import { toast } from 'sonner';

interface ScheduleCalendarModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultKind?: CalendarEventKind;
  projectName?: string | null;
  clientName?: string | null;
  clientPhone?: string | null;
  clientEmail?: string | null;
  address?: string | null;
  startDate?: string | null;
  scopeNote?: string | null;
}

const inputCls =
  'w-full bg-accent border border-border rounded-lg px-3 py-2 text-base sm:text-xs text-foreground outline-none focus:ring-1 focus:ring-primary';
const labelCls = 'block text-[9px] font-bold uppercase tracking-widest text-muted-foreground mb-1';

export const ScheduleCalendarModal: React.FC<ScheduleCalendarModalProps> = ({
  open,
  onOpenChange,
  defaultKind = 'site_walk',
  projectName,
  clientName,
  clientPhone,
  clientEmail,
  address,
  startDate,
  scopeNote,
}) => {
  const [draft, setDraft] = useState<CalendarEventDraft>(() =>
    createDefaultCalendarDraft({
      kind: defaultKind,
      projectName,
      clientName,
      clientPhone,
      clientEmail,
      address,
      startDate,
      scopeNote,
      todayYmd: todayLocal(),
    }),
  );

  useEffect(() => {
    if (!open) return;
    setDraft(
      createDefaultCalendarDraft({
        kind: defaultKind,
        projectName,
        clientName,
        clientPhone,
        clientEmail,
        address,
        startDate,
        scopeNote,
        todayYmd: todayLocal(),
      }),
    );
  }, [open, defaultKind, projectName, clientName, clientPhone, clientEmail, address, startDate, scopeNote]);

  const switchKind = (kind: CalendarEventKind) => {
    setDraft(
      createDefaultCalendarDraft({
        kind,
        projectName,
        clientName,
        clientPhone,
        clientEmail,
        address,
        startDate,
        scopeNote,
        todayYmd: todayLocal(),
      }),
    );
  };

  const handleOpenGoogleCalendar = () => {
    const url = buildGoogleCalendarUrl(draft);
    window.open(url, '_blank', 'noopener,noreferrer');
    toast.success('Opened Google Calendar event');
    onOpenChange(false);
  };

  const handleDownloadIcs = () => {
    downloadIcsFile(draft, draft.title || 'organic-finishes-event');
    toast.success('Downloaded .ics calendar invite');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-serif">
            <Calendar size={16} className="text-primary" />
            Schedule to Google Calendar
          </DialogTitle>
          <DialogDescription>
            Create a Site Walk, Multi-Day Plaster/Cure Job Block, or Proposal Follow-Up.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {/* Event Type Switcher */}
          <div className="grid grid-cols-3 gap-1.5 bg-accent/60 p-1 rounded-xl border border-border">
            {(
              [
                ['site_walk', 'Site Walk'],
                ['job_block', 'Job Block'],
                ['follow_up', 'Follow-Up'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => switchKind(k)}
                className={`py-1.5 px-2 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all ${
                  draft.kind === k
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div>
            <label className={labelCls}>Event Title</label>
            <input
              type="text"
              className={inputCls}
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className={labelCls}>Start Date</label>
              <input
                type="date"
                className={inputCls}
                value={draft.startDate}
                onChange={(e) => setDraft({ ...draft, startDate: e.target.value })}
              />
            </div>

            {draft.allDay ? (
              <div>
                <label className={labelCls}>Duration (Days)</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  inputMode="numeric"
                  className={inputCls}
                  value={draft.durationDays ?? 3}
                  onChange={(e) => setDraft({ ...draft, durationDays: Math.max(1, Number(e.target.value) || 1) })}
                />
              </div>
            ) : (
              <div>
                <label className={labelCls}>Start Time</label>
                <input
                  type="time"
                  className={inputCls}
                  value={draft.startTime ?? '10:00'}
                  onChange={(e) => setDraft({ ...draft, startTime: e.target.value })}
                />
              </div>
            )}
          </div>

          {draft.allDay && (
            <div className="flex flex-wrap gap-1.5">
              {JOB_DURATION_PRESETS.map((p) => (
                <button
                  key={p.days}
                  type="button"
                  onClick={() => setDraft({ ...draft, durationDays: p.days })}
                  className={`px-2.5 py-1 rounded-lg border text-[10px] font-semibold transition-colors ${
                    draft.durationDays === p.days
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-border bg-accent/50 text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}

          <div>
            <label className={labelCls}>Jobsite Address / Location</label>
            <input
              type="text"
              placeholder="Jobsite address..."
              className={inputCls}
              value={draft.location ?? ''}
              onChange={(e) => setDraft({ ...draft, location: e.target.value })}
            />
          </div>

          {!draft.allDay && (
            <div>
              <label className={labelCls}>Invite Client Email (Optional)</label>
              <input
                type="email"
                inputMode="email"
                placeholder="client@example.com"
                className={inputCls}
                value={draft.guestEmail ?? ''}
                onChange={(e) => setDraft({ ...draft, guestEmail: e.target.value })}
              />
            </div>
          )}

          <div>
            <label className={labelCls}>Notes &amp; Scope</label>
            <textarea
              className={`${inputCls} h-20 resize-none`}
              value={draft.details ?? ''}
              onChange={(e) => setDraft({ ...draft, details: e.target.value })}
            />
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-2 flex-col sm:flex-row">
          <button
            type="button"
            onClick={handleDownloadIcs}
            className="px-3.5 py-2 rounded-xl border border-border bg-accent hover:border-primary/40 text-foreground text-[10px] font-bold uppercase tracking-widest inline-flex items-center justify-center gap-1.5"
          >
            <Download size={12} /> Download .ics
          </button>
          <button
            type="button"
            onClick={handleOpenGoogleCalendar}
            className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-[10px] font-bold uppercase tracking-widest inline-flex items-center justify-center gap-1.5 shadow-glow"
          >
            <ExternalLink size={12} /> Open in Google Calendar
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
