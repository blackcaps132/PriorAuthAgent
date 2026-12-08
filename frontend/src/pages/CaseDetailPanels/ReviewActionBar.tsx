import { AlertCircle, Edit, Send, XCircle } from 'lucide-react';

interface ReviewActionBarProps {
  title: string;
  subtitle: string;
  approveLabel: string;
  comment: string;
  onCommentChange: (value: string) => void;
  validationError: string | null;
  submitting: boolean;
  isEditing: boolean;
  onApprove: () => void;
  onReject: () => void;
  onToggleEdit: () => void;
}

export function ReviewActionBar({
  title,
  subtitle,
  approveLabel,
  comment,
  onCommentChange,
  validationError,
  submitting,
  isEditing,
  onApprove,
  onReject,
  onToggleEdit,
}: ReviewActionBarProps) {
  return (
    <div className="border-t border-slate-200 bg-slate-50/70 p-4 space-y-3 no-print">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h4 className="font-bold text-slate-900 text-sm">{title}</h4>
          <p className="text-xs text-slate-500">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleEdit}
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Edit size={13} /> {isEditing ? 'Cancel Edit' : 'Edit'}
          </button>

          <button
            type="button"
            onClick={onReject}
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
          >
            <XCircle size={13} /> Request Revision
          </button>

          <button
            type="button"
            onClick={onApprove}
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg transition-colors shadow-xs disabled:opacity-50 cursor-pointer"
          >
            <Send size={13} /> {submitting ? 'Sending...' : approveLabel}
          </button>
        </div>
      </div>

      <div>
        <input
          type="text"
          className={`w-full bg-white border rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-2 ${
            validationError
              ? 'border-rose-400 focus:ring-rose-200'
              : 'border-slate-200 focus:ring-blue-500/20 focus:border-blue-400'
          }`}
          placeholder="Optional reviewer note (required if requesting revision)..."
          value={comment}
          onChange={(e) => onCommentChange(e.target.value)}
        />
        {validationError && (
          <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-600 mt-1.5">
            <AlertCircle size={13} />
            <span>{validationError}</span>
          </div>
        )}
      </div>
    </div>
  );
}
