import React, { useEffect, useRef, useState } from 'react';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { Drawer, DrawerContent } from '@/components/ui/drawer';
import { useAIAssistantOptional } from '@/contexts/AIAssistantContext';
import { AIChat } from './AIChat';

const useIsDesktop = () => {
  const [v, setV] = useState(typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : false);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const handler = (e: MediaQueryListEvent) => setV(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);
  return v;
};

export const AIAssistant: React.FC = () => {
  const ctx = useAIAssistantOptional();
  const isDesktop = useIsDesktop();

  // Safe-fall handoff: another page can hand a prompt to the assistant through
  // ?aiPrompt=...&autoRun=1. Stash it, strip it from the URL, and open the chat.
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const aiPrompt = params.get('aiPrompt');
    if (!aiPrompt) return;

    const autoRun = params.get('autoRun') === '1';
    try {
      window.sessionStorage.setItem(
        'of-safefall-handoff',
        JSON.stringify({ prompt: aiPrompt, autoRun })
      );
    } catch {
      /* sessionStorage unavailable — nothing to hand off */
    }

    params.delete('aiPrompt');
    params.delete('autoRun');
    const query = params.toString();
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`
    );

    ctxRef.current?.setOpen(true);
  }, []);

  if (!ctx) return null;
  const { open, setOpen } = ctx;

  if (isDesktop) {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full sm:max-w-2xl p-0 flex flex-col">
          <div className="flex-1 overflow-hidden"><AIChat /></div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Drawer open={open} onOpenChange={setOpen}>
      <DrawerContent className="h-[85vh] p-0 flex flex-col">
        <div className="flex-1 overflow-hidden"><AIChat /></div>
      </DrawerContent>
    </Drawer>
  );
};
