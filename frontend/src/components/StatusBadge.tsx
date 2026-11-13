import { cn } from './Layout';
import { CheckCircle2, Clock, AlertTriangle, XCircle, Activity, Sparkles, User } from 'lucide-react';

interface StatusBadgeProps {
  status: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  showDot?: boolean;
}

export function StatusBadge({ status, size = 'md', className, showDot }: StatusBadgeProps) {
  const normalizedStatus = status?.toUpperCase() || 'UNKNOWN';

  let colorClasses = 'bg-slate-100 text-slate-700 border-slate-200';
  let Icon = Activity;
  let label = status;
  let isHumanGate = false;

  switch (normalizedStatus) {
    case 'COMPLETED':
    case 'APPROVED':
    case 'MET':
      // Healthcare Token: Emerald green with subtle glow
      colorClasses = 'bg-emerald-50 text-emerald-800 border-emerald-300/80 shadow-[0_0_10px_rgba(16,185,129,0.20)] font-semibold';
      Icon = CheckCircle2;
      break;

    case 'REVIEW_REQUIRED':
    case 'WAITING_FOR_HUMAN':
    case 'WAITING_FOR_EVIDENCE':
    case 'ACTION_REQUIRED':
    case 'INCOMPLETE':
    case 'HUMAN_REVIEW':
    case 'EDITED':
    case 'UNCLEAR':
      // Healthcare Token: Warm amber with pulse indicator for human gates
      colorClasses = 'bg-amber-50 text-amber-900 border-amber-300 font-semibold ring-1 ring-amber-400/25';
      Icon = AlertTriangle;
      isHumanGate = true;
      break;

    case 'DENIED':
    case 'FAILED':
    case 'MISSING':
    case 'ERROR':
      // Healthcare Token: Crisp rose red
      colorClasses = 'bg-rose-50 text-rose-800 border-rose-300 shadow-xs font-semibold';
      Icon = XCircle;
      break;

    case 'AI_AUTONOMOUS':
    case 'AI_AGENT':
    case 'AUTO':
    case 'PROCESSING':
    case 'SUBMITTED':
    case 'APPEAL_SUBMITTED':
      // Healthcare Token: AI Autonomous indigo / violet styling
      colorClasses = 'bg-violet-50 text-violet-800 border-violet-200 ring-1 ring-violet-400/20 font-semibold shadow-2xs';
      Icon = Sparkles;
      break;

    case 'PENDING':
    case 'CREATED':
    case 'IN_PROGRESS':
    case 'WAITING_FOR_INSURER':
    default:
      colorClasses = 'bg-blue-50 text-blue-700 border-blue-200 font-medium';
      Icon = Clock;
      break;
  }

  // Override labels for clarity
  if (normalizedStatus === 'INCOMPLETE' || normalizedStatus === 'WAITING_FOR_EVIDENCE') {
    label = 'Action Required';
  } else if (normalizedStatus === 'REVIEW_REQUIRED' || normalizedStatus === 'WAITING_FOR_HUMAN') {
    label = 'Review Required';
  } else if (normalizedStatus === 'EDITED') {
    label = 'Edited';
  } else if (normalizedStatus === 'APPEAL_SUBMITTED') {
    label = 'Appeal Transmitted';
  } else if (normalizedStatus === 'WAITING_FOR_INSURER') {
    label = 'Awaiting Insurer';
  }

  const sizeClasses = {
    sm: 'text-xs px-2 py-0.5 gap-1',
    md: 'text-sm px-2.5 py-1 gap-1.5',
    lg: 'text-base px-3 py-1.5 gap-2'
  };

  const iconSizes = {
    sm: 12,
    md: 14,
    lg: 16
  };

  return (
    <span className={cn(
      "inline-flex items-center border rounded-full transition-all",
      colorClasses,
      sizeClasses[size],
      className
    )}>
      {/* Pulse indicator beacon for Human Review Gate */}
      {(isHumanGate || showDot) && (
        <span className="relative flex h-2 w-2 mr-0.5 shrink-0">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
          <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
        </span>
      )}
      {!isHumanGate && <Icon size={iconSizes[size]} className="shrink-0" />}
      <span className="truncate">{label}</span>
    </span>
  );
}

export function ActorBadge({ actor, className }: { actor: string; className?: string }) {
  const norm = (actor || '').toLowerCase();
  const isBot = norm.includes('agent') || 
                norm.includes('system') || 
                norm.includes('listener') ||
                norm.includes('ai') ||
                norm.includes('bot');

  if (isBot) {
    return (
      <span className={cn(
        "inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-md",
        "bg-violet-50 text-violet-800 border border-violet-200 ring-1 ring-violet-400/20 shadow-2xs",
        className
      )}>
        <Sparkles size={12} className="text-violet-600 shrink-0" />
        <span className="font-mono">{actor.replace(/_/g, ' ')}</span>
      </span>
    );
  }

  return (
    <span className={cn(
      "inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-md",
      "bg-emerald-50 text-emerald-800 border border-emerald-200 shadow-2xs",
      className
    )}>
      <User size={12} className="text-emerald-600 shrink-0" />
      <span>{actor.replace(/_/g, ' ')}</span>
    </span>
  );
}
