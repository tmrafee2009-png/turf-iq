import React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useClub } from '../../context/ClubContext';

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useClub();
  if (toasts.length === 0) return null;

  return (
    <div className="no-print fixed bottom-20 right-4 lg:bottom-5 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)]">
      {toasts.map((toast) => {
        const Icon =
          toast.type === 'success' ? CheckCircle2 : toast.type === 'error' ? AlertCircle : Info;
        const border =
          toast.type === 'success'
            ? 'border-emerald-500/40 bg-navy-800/95 text-emerald-100'
            : toast.type === 'error'
              ? 'border-rose-500/40 bg-navy-800/95 text-rose-100'
              : 'border-sky-500/40 bg-navy-800/95 text-sky-100';
        return (
          <div
            key={toast.id}
            className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 shadow-xl backdrop-blur animate-fade-up ${border}`}
          >
            <Icon className="h-4 w-4 shrink-0 mt-0.5" />
            <p className="text-xs font-medium flex-1">{toast.text}</p>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="text-slate-400 hover:text-white"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
