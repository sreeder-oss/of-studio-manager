import React, { useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, Menu, Sparkles, X } from 'lucide-react';
import {
  DashboardIcon,
  EstimatesIcon,
  InvoicesIcon,
  ProjectsIcon,
  ReceiptsIcon,
  TaxSummaryIcon,
  ContactsIcon,
  OutreachIcon,
  VisualizerIcon,
  PriceBookIcon,
  SystemsLibraryIcon,
  SettingsIcon,
  HandbookIcon,
} from '@/components/icons/StudioIcons';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import logoSrc from '@/assets/of-letters.svg';
import { FloatingAIButton } from '@/components/ai/FloatingAIButton';
import { AIAssistant } from '@/components/ai/AIAssistant';

type NavTone = 'green' | 'gold';

interface NavItem {
  path: string;
  label: string;
  icon: React.ComponentType<{ size?: string | number; className?: string; strokeWidth?: string | number }>;
  tone: NavTone;
  badge?: string;
}

const coreNav: NavItem[] = [
  { path: '/', label: 'Dashboard', icon: DashboardIcon, tone: 'green' },
  { path: '/estimates', label: 'Estimates', icon: EstimatesIcon, tone: 'green' },
  { path: '/invoices', label: 'Invoices', icon: InvoicesIcon, tone: 'green' },
  { path: '/projects', label: 'Projects', icon: ProjectsIcon, tone: 'green' },
  { path: '/receipts', label: 'Receipts', icon: ReceiptsIcon, tone: 'gold' },
  { path: '/reports/tax', label: 'Tax Summary', icon: TaxSummaryIcon, tone: 'gold' },
];

const studioNav: NavItem[] = [
  { path: '/contacts', label: 'Contacts', icon: ContactsIcon, tone: 'gold' },
  { path: '/outreach', label: 'Outreach', icon: OutreachIcon, tone: 'gold' },
  { path: '/growth', label: 'Growth Studio', icon: Sparkles, tone: 'green' },
  { path: '/visualizer', label: 'Finish Visualizer', icon: VisualizerIcon, tone: 'green' },
  { path: '/services', label: 'Price Book', icon: PriceBookIcon, tone: 'gold' },
  { path: '/systems', label: 'Systems Library', icon: SystemsLibraryIcon, tone: 'green' },
  { path: '/handbook', label: 'Handbook', icon: HandbookIcon, tone: 'green' },
  { path: '/settings', label: 'Settings', icon: SettingsIcon, tone: 'gold' },
];

// Mobile primary bar items
const mobilePrimaryNav: NavItem[] = [
  { path: '/', label: 'Home', icon: DashboardIcon, tone: 'green' },
  { path: '/estimates', label: 'Estimates', icon: EstimatesIcon, tone: 'green' },
  { path: '/invoices', label: 'Invoices', icon: InvoicesIcon, tone: 'green' },
  { path: '/contacts', label: 'Contacts', icon: ContactsIcon, tone: 'gold' },
];

const AppLayout: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleSignOut = async () => {
    await signOut();
    navigate('/login');
  };

  const isNavActive = (path: string) => {
    if (path === '/') return location.pathname === '/';
    return location.pathname.startsWith(path);
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex">
      {/* ============================================================ */}
      {/* DESKTOP / LAPTOP SIDEBAR (md:flex)                           */}
      {/* ============================================================ */}
      <aside className="hidden md:flex flex-col w-64 border-r border-border bg-card/60 backdrop-blur-xl h-screen sticky top-0 shrink-0 z-30 select-none">
        {/* Brand Header */}
        <div className="px-4 py-3.5 border-b border-border/70 flex flex-col items-center gap-1">
          <img
            src="/of-email-logo.png"
            alt="Organic Finishes — Paint & Plaster"
            className="w-40 h-auto rounded-lg"
          />
          <p className="text-[9px] text-primary uppercase tracking-[0.22em] font-semibold">
            Studio Manager
          </p>
        </div>

        {/* Navigation Sections */}
        <div className="flex-1 overflow-y-auto p-4 space-y-6 no-scrollbar">
          {/* Operations Section */}
          <div className="space-y-1">
            <p className="px-3 text-[10px] font-bold uppercase tracking-widest text-muted-foreground/85 mb-2">
              Operations
            </p>
            {coreNav.map(({ path, label, icon: Icon, tone }) => {
              const active = isNavActive(path);
              const isGold = tone === 'gold';
              return (
                <button
                  key={path}
                  onClick={() => navigate(path)}
                  className={cn(
                    'w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium transition-all group text-left',
                    active
                      ? isGold
                        ? 'bg-[#d9a441]/12 text-[#d9a441] font-semibold shadow-sm'
                        : 'bg-primary/12 text-primary font-semibold shadow-sm'
                      : 'text-muted-foreground hover:text-foreground hover:bg-accent/60'
                  )}
                >
                  <Icon
                    size={18}
                    className={cn(
                      'shrink-0 transition-colors',
                      active
                        ? isGold
                          ? 'text-[#d9a441]'
                          : 'text-primary'
                        : isGold
                          ? 'text-[#d9a441]/70 group-hover:text-[#d9a441]'
                          : 'text-primary/70 group-hover:text-primary'
                    )}
                    strokeWidth={active ? 2.1 : 1.75}
                  />
                  <span className="flex-1 truncate">{label}</span>
                  {active && (
                    <span
                      className={cn(
                        'w-1.5 h-1.5 rounded-full shrink-0',
                        isGold ? 'bg-[#d9a441]' : 'bg-primary shadow-glow'
                      )}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Studio & Settings Section */}
          <div className="space-y-1">
            <p className="px-3 text-[10px] font-bold uppercase tracking-widest text-muted-foreground/85 mb-2">
              Catalog & Studio
            </p>
            {studioNav.map(({ path, label, icon: Icon, tone }) => {
              const active = isNavActive(path);
              const isGold = tone === 'gold';
              return (
                <button
                  key={path}
                  onClick={() => navigate(path)}
                  className={cn(
                    'w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium transition-all group text-left',
                    active
                      ? isGold
                        ? 'bg-[#d9a441]/12 text-[#d9a441] font-semibold shadow-sm'
                        : 'bg-primary/12 text-primary font-semibold shadow-sm'
                      : 'text-muted-foreground hover:text-foreground hover:bg-accent/60'
                  )}
                >
                  <Icon
                    size={18}
                    className={cn(
                      'shrink-0 transition-colors',
                      active
                        ? isGold
                          ? 'text-[#d9a441]'
                          : 'text-primary'
                        : isGold
                          ? 'text-[#d9a441]/70 group-hover:text-[#d9a441]'
                          : 'text-primary/70 group-hover:text-primary'
                    )}
                    strokeWidth={active ? 2.1 : 1.75}
                  />
                  <span className="flex-1 truncate">{label}</span>
                  {active && (
                    <span
                      className={cn(
                        'w-1.5 h-1.5 rounded-full shrink-0',
                        isGold ? 'bg-[#d9a441]' : 'bg-primary shadow-glow'
                      )}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* User Profile Card at Bottom of Sidebar */}
        <div className="p-3 border-t border-border/70 bg-card/40">
          <div className="flex items-center gap-2.5 p-2 rounded-xl bg-accent/40 border border-border/50">
            {user?.user_metadata?.avatar_url ? (
              <img
                src={user.user_metadata.avatar_url}
                alt=""
                className="h-8 w-8 rounded-full border border-border shrink-0 object-cover"
              />
            ) : (
              <div className="h-8 w-8 rounded-full bg-primary/20 text-primary flex items-center justify-center font-bold text-xs shrink-0">
                SR
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-foreground truncate">
                {user?.user_metadata?.full_name || 'Shawn Reeder'}
              </p>
              <p className="text-[10px] text-muted-foreground truncate">
                {user?.email || 'Organic Finishes'}
              </p>
            </div>
            <button
              onClick={handleSignOut}
              title="Sign Out"
              aria-label="Sign Out"
              className="p-1.5 text-muted-foreground hover:text-destructive rounded-lg hover:bg-destructive/10 transition-colors shrink-0"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </aside>

      {/* ============================================================ */}
      {/* MAIN VIEWPORT                                                */}
      {/* ============================================================ */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        {/* Mobile Top Header (< md) */}
        <header className="md:hidden px-4 pt-3 pb-2.5 flex items-center justify-between border-b border-border/60 bg-card/80 backdrop-blur-lg sticky top-0 z-20">
          <div className="flex items-center gap-2.5" onClick={() => navigate('/')}>
            <img src={logoSrc} alt="OF" className="h-7 w-auto" />
            <div>
              <h1 className="font-serif text-foreground text-xs font-bold tracking-wide leading-none">
                OF STUDIO
              </h1>
              <p className="text-[10px] text-primary uppercase tracking-[0.18em] font-semibold">
                manager
              </p>
            </div>
          </div>
          {user && (
            <div className="flex items-center gap-2">
              {user.user_metadata?.avatar_url && (
                <img
                  src={user.user_metadata.avatar_url}
                  alt=""
                  className="h-6 w-6 rounded-full border border-border"
                />
              )}
              <button
                onClick={handleSignOut}
                aria-label="Sign out"
                className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center text-muted-foreground hover:text-foreground rounded-lg"
              >
                <LogOut size={16} />
              </button>
            </div>
          )}
        </header>

        {/* Content Viewport */}
        <main className="flex-1 p-4 md:p-8 lg:p-10 pb-[calc(5.75rem+env(safe-area-inset-bottom))] md:pb-10 overflow-y-auto no-scrollbar">
          <Outlet />
        </main>

        {/* ============================================================ */}
        {/* MOBILE BOTTOM NAVIGATION BAR (< md)                          */}
        {/* ============================================================ */}
        <nav
          aria-label="Mobile primary navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 bg-card/95 backdrop-blur-lg border-t border-border z-40 pb-[env(safe-area-inset-bottom)]"
        >
          <div className="flex justify-around items-center py-1.5 px-1 max-w-md mx-auto">
            {mobilePrimaryNav.map(({ path, label, icon: Icon }) => {
              const active = isNavActive(path);
              return (
                <button
                  key={path}
                  onClick={() => {
                    setMobileMenuOpen(false);
                    navigate(path);
                  }}
                  className={cn(
                    'flex flex-col items-center justify-center gap-0.5 px-3 py-1.5 min-h-[44px] min-w-[52px] rounded-xl transition-all',
                    active ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <Icon size={19} strokeWidth={active ? 2.5 : 1.75} />
                  <span className="text-[10px] font-semibold uppercase tracking-wider leading-none">{label}</span>
                </button>
              );
            })}

            {/* "More" toggle for mobile */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className={cn(
                'flex flex-col items-center justify-center gap-0.5 px-3 py-1.5 min-h-[44px] min-w-[52px] rounded-xl transition-all',
                mobileMenuOpen ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {mobileMenuOpen ? <X size={19} /> : <Menu size={19} />}
              <span className="text-[10px] font-semibold uppercase tracking-wider leading-none">More</span>
            </button>
          </div>
        </nav>

        {/* Mobile "More" Drawer Overlay */}
        {mobileMenuOpen && (
          <div
            className="md:hidden fixed inset-0 bg-background/80 backdrop-blur-md z-30 pb-20 pt-16 px-4 animate-fade-in flex flex-col justify-end"
            onClick={() => setMobileMenuOpen(false)}
          >
            <div
              className="bg-card border border-border rounded-2xl p-4 shadow-2xl space-y-3 mb-2"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between items-center border-b border-border/70 pb-2">
                <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                  Studio Navigation
                </p>
                <button
                  onClick={() => setMobileMenuOpen(false)}
                  className="text-muted-foreground p-1"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                {[
                  { path: '/outreach', label: 'Outreach', icon: OutreachIcon, tone: 'gold' as NavTone },
                  { path: '/growth', label: 'Growth Studio', icon: Sparkles, tone: 'green' as NavTone },
                  { path: '/visualizer', label: 'Finish Visualizer', icon: VisualizerIcon, tone: 'green' as NavTone },
                  { path: '/receipts', label: 'Receipts', icon: ReceiptsIcon, tone: 'gold' as NavTone },
                  { path: '/projects', label: 'Projects', icon: ProjectsIcon, tone: 'green' as NavTone },
                  { path: '/reports/tax', label: 'Tax Summary', icon: TaxSummaryIcon, tone: 'gold' as NavTone },
                  { path: '/services', label: 'Price Book', icon: PriceBookIcon, tone: 'gold' as NavTone },
                  { path: '/systems', label: 'Systems Library', icon: SystemsLibraryIcon, tone: 'green' as NavTone },
                  { path: '/handbook', label: 'Handbook', icon: HandbookIcon, tone: 'green' as NavTone },
                  { path: '/settings', label: 'Settings', icon: SettingsIcon, tone: 'gold' as NavTone },
                ].map(({ path, label, icon: Icon, tone }) => {
                  const active = isNavActive(path);
                  const isGold = tone === 'gold';
                  return (
                    <button
                      key={path}
                      onClick={() => {
                        setMobileMenuOpen(false);
                        navigate(path);
                      }}
                      className={cn(
                        'flex items-center gap-2 p-2.5 rounded-xl border border-border bg-accent/30 text-left transition-colors',
                        active
                          ? isGold
                            ? 'border-[#d9a441]/50 text-[#d9a441] font-bold'
                            : 'border-primary/40 text-primary font-bold'
                          : 'text-foreground'
                      )}
                    >
                      <Icon
                        size={17}
                        className={cn('shrink-0', isGold ? 'text-[#d9a441]' : 'text-primary')}
                      />
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        <FloatingAIButton />
        <AIAssistant />
      </div>
    </div>
  );
};

export default React.memo(AppLayout);
