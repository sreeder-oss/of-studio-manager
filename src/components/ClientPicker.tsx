import React, { useMemo, useRef, useState, useEffect } from 'react';
import { Search, ChevronDown, Check, UserPlus, X } from 'lucide-react';
import { filterEstimateClientCandidates, type FilterableContact } from '@/lib/contactFilters';

interface ClientPickerProps<T extends FilterableContact> {
  contacts: T[];
  value: string;
  onChange: (contactId: string) => void;
  placeholder?: string;
  onCreateNew?: () => void;
  allowOutreachToggle?: boolean;
  className?: string;
}

export function ClientPicker<T extends FilterableContact>({
  contacts,
  value,
  onChange,
  placeholder = 'Select client...',
  onCreateNew,
  allowOutreachToggle = true,
  className = '',
}: ClientPickerProps<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [includeLeads, setIncludeLeads] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(
    () => contacts.find((c) => c.id === value) ?? null,
    [contacts, value],
  );

  const leadCount = useMemo(
    () => contacts.filter((c) => c.type === 'Lead').length,
    [contacts],
  );

  const candidates = useMemo(
    () => filterEstimateClientCandidates(contacts, query, includeLeads),
    [contacts, query, includeLeads],
  );

  useEffect(() => {
    if (!open) return;
    setTimeout(() => searchRef.current?.focus(), 0);
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const handleSelect = (id: string) => {
    onChange(id);
    setOpen(false);
    setQuery('');
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="listbox"
        className="w-full bg-card border border-border rounded-lg py-2 px-2.5 text-left text-xs text-foreground outline-none focus:ring-1 focus:ring-primary flex items-center justify-between gap-2 min-h-[36px]"
      >
        <span className={`truncate ${selected ? 'text-foreground font-medium' : 'text-muted-foreground'}`}>
          {selected ? selected.name : placeholder}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {selected && (
            <span
              role="button"
              tabIndex={0}
              aria-label="Clear selected client"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  onChange('');
                }
              }}
              className="p-0.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground"
            >
              <X size={12} />
            </span>
          )}
          <ChevronDown size={13} className={`text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
        </div>
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-50 mt-1 bg-card border border-border rounded-xl shadow-lg overflow-hidden">
          <div className="p-2 border-b border-border bg-accent/40">
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search clients..."
                aria-label="Search clients"
                className="w-full bg-background border border-border rounded-lg py-1.5 pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:ring-1 focus:ring-primary"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>

          <div role="listbox" className="max-h-56 overflow-y-auto divide-y divide-border/50">
            {candidates.length === 0 ? (
              <div className="px-3 py-4 text-center text-[11px] text-muted-foreground">
                {query
                  ? `No clients matching "${query}".`
                  : 'No active clients yet. Add a client below or include outreach leads.'}
              </div>
            ) : (
              candidates.map((c) => {
                const isSelected = c.id === value;
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelect(c.id)}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-accent transition-colors ${
                      isSelected ? 'bg-primary/10 text-foreground' : 'text-foreground'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate flex items-center gap-1.5">
                        <span className="truncate">{c.name}</span>
                        {c.type === 'Lead' && (
                          <span className="text-[8px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-muted text-muted-foreground shrink-0">
                            Lead
                          </span>
                        )}
                      </p>
                      {(c.email || c.phone) && (
                        <p className="text-[10px] text-muted-foreground truncate">
                          {c.email || c.phone}
                        </p>
                      )}
                    </div>
                    {isSelected && <Check size={13} className="text-primary shrink-0" />}
                  </button>
                );
              })
            )}
          </div>

          <div className="p-2 border-t border-border bg-accent/30 flex items-center justify-between gap-2 flex-wrap">
            {allowOutreachToggle && leadCount > 0 ? (
              <label className="inline-flex items-center gap-1.5 text-[10px] text-muted-foreground cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeLeads}
                  onChange={(e) => setIncludeLeads(e.target.checked)}
                  className="rounded border-border accent-primary"
                />
                <span>Include Outreach Leads ({leadCount})</span>
              </label>
            ) : (
              <span className="text-[10px] text-muted-foreground">Clients only</span>
            )}

            {onCreateNew && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setQuery('');
                  onCreateNew();
                }}
                className="text-[10px] font-bold uppercase tracking-wider text-primary hover:underline inline-flex items-center gap-1"
              >
                <UserPlus size={11} /> New Client
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
