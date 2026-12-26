import { CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';
import { ToastMessage } from '../types/vms';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg bg-[#161D27] border border-[#2A3547] shadow-xl text-sm text-[#E6ECF5]"
        >
          {toast.kind === 'success' && (
            <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />
          )}
          {toast.kind === 'warning' && (
            <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
          )}
          {toast.kind === 'info' && (
            <Info className="w-4 h-4 text-[#3B82F6] shrink-0 mt-0.5" />
          )}
          <span className="leading-snug flex-1">{toast.text}</span>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            className="text-[#7A8AA0] hover:text-white transition-colors shrink-0"
            aria-label="Yopish"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
