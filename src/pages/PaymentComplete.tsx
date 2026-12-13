import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, XCircle, Phone, Mail } from 'lucide-react';
import { COMPANY_INFO } from '@/lib/legal';

const PaymentComplete: React.FC = () => {
  const [params] = useSearchParams();
  const status = params.get('status') === 'cancelled' ? 'cancelled' : 'success';
  const inv = params.get('inv')?.trim();

  return (
    <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-5 shadow-sm text-center">
        <div className="space-y-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-primary">
            {COMPANY_INFO.name}
          </p>
          <p className="text-[11px] text-muted-foreground">
            Architectural Plaster &amp; Mineral Finishes
          </p>
        </div>

        <div className="flex justify-center pt-1">
          {status === 'success' ? (
            <div className="w-14 h-14 rounded-full bg-primary/10 border border-primary/25 flex items-center justify-center text-primary">
              <CheckCircle2 size={28} />
            </div>
          ) : (
            <div className="w-14 h-14 rounded-full bg-muted border border-border flex items-center justify-center text-muted-foreground">
              <XCircle size={28} />
            </div>
          )}
        </div>

        {status === 'success' ? (
          <div className="space-y-2">
            <h1 className="font-serif text-2xl text-foreground">
              Thank You for Your Payment
            </h1>
            {inv && (
              <p className="text-xs font-semibold text-primary uppercase tracking-widest">
                Invoice {inv}
              </p>
            )}
            <p className="text-sm text-muted-foreground leading-relaxed">
              Your payment has been submitted securely via Stripe. A receipt has been emailed to you, and your invoice will update automatically once funds settle.
            </p>
            <p className="text-xs text-muted-foreground/80">
              Bank transfers (ACH) typically clear within 3–4 business days.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <h1 className="font-serif text-2xl text-foreground">
              Payment Cancelled
            </h1>
            {inv && (
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">
                Invoice {inv}
              </p>
            )}
            <p className="text-sm text-muted-foreground leading-relaxed">
              No charge was made. You can return to your payment link at any time, or pay via Check or Zelle using the instructions on your invoice.
            </p>
          </div>
        )}

        <div className="pt-4 border-t border-border space-y-1.5 text-xs text-muted-foreground">
          <p className="font-semibold text-foreground">Questions about your project?</p>
          <div className="flex flex-wrap items-center justify-center gap-4 pt-1">
            <a href="tel:4058160750" className="inline-flex items-center gap-1.5 text-primary hover:underline">
              <Phone size={12} /> (405) 816-0750
            </a>
            <a href="mailto:contact@organicfinishesllc.org" className="inline-flex items-center gap-1.5 text-primary hover:underline">
              <Mail size={12} /> contact@organicfinishesllc.org
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PaymentComplete;
