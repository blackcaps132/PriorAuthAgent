import { cn } from './Layout';
import { CheckCircle2, Clock, AlertTriangle, XCircle, Activity, User } from 'lucide-react';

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
    case 'EVIDENCE_VERIFIED':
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
    case 'PACKET_HUMAN_REVIEW':
    case 'APPEAL_HUMAN_REVIEW':
    case 'COST_ESTIMATION':
    case 'COST_HUMAN_REVIEW':
    case 'INTAKE_CONFLICT':
    case 'EDITED':
    case 'UNCLEAR':
      // Healthcare Token: Warm amber with pulse indicator for human review items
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

    case 'SUBMITTED':
    case 'APPEAL_SUBMITTED':
    case 'BENEFITS_SYNCED':
    case 'ESTIMATE_READY':
    case 'DRAFT_READY':
      colorClasses = 'bg-blue-50 text-blue-700 border-blue-200 font-semibold';
      Icon = CheckCircle2;
      break;

    case 'AI_AUTONOMOUS':
    case 'AI_AGENT':
    case 'AUTO':
    case 'PROCESSING':
      colorClasses = 'bg-blue-50 text-blue-700 border-blue-200 font-medium';
      Icon = Clock;
      break;

    case 'POLICY_NOT_FOUND':
    case 'POLICY_UNCERTAIN':
      colorClasses = 'bg-slate-100 text-slate-700 border-slate-300 font-medium';
      Icon = Clock;
      break;

    case 'PENDING':
    case 'CREATED':
    case 'INTAKE_COMPLETED':
    case 'IN_PROGRESS':
    case 'WAITING_FOR_INSURER':
    default:
      colorClasses = 'bg-blue-50 text-blue-700 border-blue-200 font-medium';
      Icon = Clock;
      break;
  }

  const labelMap: Record<string, string> = {
    COMPLETED: 'Completed',
    APPROVED: 'Approved',
    DENIED: 'Denied',
    MET: 'Met',
    MISSING: 'Missing',
    UNCLEAR: 'Unclear',
    FAILED: 'Failed',
    ERROR: 'Error',
    CREATED: 'New',
    PENDING: 'Pending',
    IN_PROGRESS: 'In Progress',
    PROCESSING: 'Processing',
    SUBMITTED: 'Submitted',
    APPEAL_SUBMITTED: 'Appeal Sent',
    WAITING_FOR_INSURER: 'Awaiting Decision',
    INCOMPLETE: 'Needs Docs',
    WAITING_FOR_EVIDENCE: 'Needs Docs',
    REVIEW_REQUIRED: 'Needs Review',
    WAITING_FOR_HUMAN: 'Needs Review',
    PACKET_HUMAN_REVIEW: 'Draft Review',
    APPEAL_HUMAN_REVIEW: 'Appeal Review',
    COST_ESTIMATION: 'Cost Review',
    COST_HUMAN_REVIEW: 'Cost Review',
    EVIDENCE_VERIFIED: 'Evidence Met',
    POLICY_NOT_FOUND: 'No Policy Needed',
    POLICY_UNCERTAIN: 'Policy Unclear',
    BENEFITS_SYNCED: 'Benefits Ready',
    ESTIMATE_READY: 'Estimate Ready',
    DRAFT_READY: 'Draft Ready',
    INTAKE_COMPLETED: 'Intake Ready',
    INTAKE_CONFLICT: 'Intake Conflict',
    EDITED: 'Edited',
  };

  label =
    labelMap[normalizedStatus] ||
    (status || 'Unknown')
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase());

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

  const actorMap: Record<string, string> = {
    'user-001': 'Reviewer',
    'hospitalstaff': 'Clinical Staff',
    'packetreviewer': 'Reviewer',
    'appealreviewer': 'Reviewer',
    'system': 'System',
  };
  const displayActor = actorMap[norm] || actor.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

  if (isBot) {
    return (
      <span className={cn(
        "inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-md",
        "bg-slate-100 text-slate-700 border border-slate-200 shadow-2xs",
        className
      )}>
        <Activity size={12} className="text-slate-500 shrink-0" />
        <span>{displayActor}</span>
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
      <span>{displayActor}</span>
    </span>
  );
}
