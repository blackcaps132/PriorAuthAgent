import React from 'react';
import { cn } from './Layout';
import { Check, Clock, AlertTriangle } from 'lucide-react';

export interface Step {
  id: string;
  label: string;
  status: 'pending' | 'current' | 'completed' | 'error' | 'warning';
  description?: string;
  disabled?: boolean;
}

interface StepperProps {
  steps: Step[];
  activeStepId?: string;
  onSelectStep?: (stepId: string) => void;
  className?: string;
}

export function Stepper({ steps, activeStepId, onSelectStep, className }: StepperProps) {
  return (
    <div className={cn('w-full', className)}>
      <div className="flex items-center w-full overflow-x-auto py-1 scrollbar-none">
        {steps.map((step, index) => {
          const isLast = index === steps.length - 1;
          const isSelected = activeStepId === step.id;
          const isClickable = Boolean(onSelectStep) && !step.disabled;

          let iconBg = 'bg-slate-100 border-slate-300 text-slate-400';
          let labelColor = 'text-slate-400';
          let Icon = Clock;

          if (step.status === 'completed') {
            iconBg = 'bg-emerald-600 border-emerald-600 text-white';
            labelColor = 'text-slate-700';
            Icon = Check;
          } else if (step.status === 'current') {
            iconBg = 'bg-blue-600 border-blue-600 text-white';
            labelColor = 'text-blue-700';
            Icon = Clock;
          } else if (step.status === 'error') {
            iconBg = 'bg-rose-600 border-rose-600 text-white';
            labelColor = 'text-rose-700';
            Icon = AlertTriangle;
          } else if (step.status === 'warning') {
            iconBg = 'bg-amber-500 border-amber-500 text-white';
            labelColor = 'text-amber-800';
            Icon = AlertTriangle;
          }

          return (
            <React.Fragment key={step.id}>
              <button
                type="button"
                disabled={!isClickable}
                onClick={() => isClickable && onSelectStep?.(step.id)}
                title={step.disabled ? `${step.label} (not reached yet)` : `Open ${step.label}`}
                className={cn(
                  'flex items-center gap-2 px-2.5 py-1.5 rounded-lg border transition-all shrink-0 text-left',
                  isSelected
                    ? 'bg-blue-50/90 border-blue-300 shadow-2xs ring-1 ring-blue-500/20'
                    : isClickable
                      ? 'bg-transparent border-transparent hover:bg-slate-100/80 cursor-pointer'
                      : 'bg-transparent border-transparent opacity-55 cursor-not-allowed'
                )}
              >
                <span
                  className={cn(
                    'w-6 h-6 rounded-full border flex items-center justify-center shrink-0 transition-colors',
                    iconBg
                  )}
                >
                  {step.status === 'current' ? (
                    <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                  ) : (
                    <Icon size={12} strokeWidth={2.5} />
                  )}
                </span>
                <span
                  className={cn(
                    'text-xs font-semibold tracking-tight whitespace-nowrap',
                    isSelected ? 'text-blue-700 font-bold' : labelColor
                  )}
                >
                  {step.label}
                </span>
              </button>

              {!isLast && (
                <div className="flex-1 min-w-4 h-0.5 mx-1 bg-slate-200 relative rounded-full overflow-hidden">
                  {step.status === 'completed' && (
                    <div className="absolute inset-0 bg-emerald-500 transition-all duration-300" />
                  )}
                  {step.status === 'current' && (
                    <div className="absolute inset-y-0 left-0 w-1/2 bg-blue-500 transition-all duration-300" />
                  )}
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}
