import { useEffect } from 'react';
import { CheckCircle, AlertCircle, ShieldCheck, Send, X } from 'lucide-react';

export interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  highlightBadge?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'emerald' | 'teal' | 'blue' | 'rose';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  highlightBadge,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'emerald',
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  if (!open) return null;

  const colorStyles = {
    emerald: {
      iconBg: 'bg-emerald-50 border-emerald-200 text-emerald-600',
      btn: 'bg-emerald-600 hover:bg-emerald-700 text-white',
      badge: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    },
    teal: {
      iconBg: 'bg-teal-50 border-teal-200 text-teal-600',
      btn: 'bg-teal-600 hover:bg-teal-700 text-white',
      badge: 'bg-teal-50 border-teal-200 text-teal-900',
    },
    blue: {
      iconBg: 'bg-blue-50 border-blue-200 text-blue-600',
      btn: 'bg-blue-600 hover:bg-blue-700 text-white',
      badge: 'bg-blue-50 border-blue-200 text-blue-900',
    },
    rose: {
      iconBg: 'bg-rose-50 border-rose-200 text-rose-600',
      btn: 'bg-rose-600 hover:bg-rose-700 text-white',
      badge: 'bg-rose-50 border-rose-200 text-rose-900',
    },
  }[variant];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-md w-full overflow-hidden">
        <div className="p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${colorStyles.iconBg}`}>
                {variant === 'rose' ? <AlertCircle size={22} /> : variant === 'teal' ? <Send size={20} /> : <ShieldCheck size={22} />}
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">{title}</h3>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{description}</p>
                {highlightBadge && (
                  <div className={`mt-3 inline-flex items-center gap-2 px-3 py-1 rounded-lg border text-xs font-bold font-mono ${colorStyles.badge}`}>
                    {highlightBadge}
                  </div>
                )}
              </div>
            </div>
            <button
              onClick={onCancel}
              disabled={loading}
              className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 transition-colors"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-3">
          <button
            onClick={onCancel}
            disabled={loading}
            className="px-4 py-2 text-sm font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className={`px-5 py-2 text-sm font-bold rounded-lg shadow-xs transition-colors flex items-center gap-2 disabled:opacity-50 cursor-pointer ${colorStyles.btn}`}
          >
            <CheckCircle size={16} />
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export interface ToastMessage {
  type: 'success' | 'error' | 'info';
  title: string;
  subtitle?: string;
  description?: string;
  badge?: string;
}

export function ToastNotification({
  toast,
  onClose,
}: {
  toast: ToastMessage | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => {
      onClose();
    }, 5000);
    return () => clearTimeout(timer);
  }, [toast, onClose]);

  if (!toast) return null;

  const isError = toast.type === 'error';

  return (
    <div className="fixed top-5 right-5 z-50 max-w-md w-full animate-in slide-in-from-top-2 duration-200">
      <div
        className={`rounded-xl shadow-lg border p-4 flex items-start gap-3.5 ${
          isError
            ? 'bg-rose-50 border-rose-200 text-rose-950'
            : 'bg-white border-emerald-200 text-slate-900 shadow-emerald-900/5'
        }`}
      >
        <div
          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
            isError ? 'bg-rose-100 text-rose-600' : 'bg-emerald-50 border border-emerald-200 text-emerald-600'
          }`}
        >
          {isError ? <AlertCircle size={20} /> : <CheckCircle size={20} />}
        </div>
        <div className="flex-1 min-w-0">
          {(toast.subtitle || toast.description) && (
            <div className="text-xs text-slate-600 mt-0.5 leading-relaxed">
              {toast.subtitle || toast.description}
            </div>
          )}
          {toast.badge && (
            <div className="mt-2 inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-bold font-mono bg-emerald-50 text-emerald-800 border border-emerald-200">
              {toast.badge}
            </div>
          )}
        </div>
        <button
          onClick={onClose}
          className="text-slate-400 hover:text-slate-600 p-1 rounded-md hover:bg-slate-100 transition-colors"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
