import React from 'react';
import { cn } from './Layout';
import { Check, Clock, AlertTriangle } from 'lucide-react';

export interface Step {
  id: string;
  label: string;
  status: 'pending' | 'current' | 'completed' | 'error' | 'warning';
  description?: string;
}

interface StepperProps {
  steps: Step[];
  className?: string;
}

export function Stepper({ steps, className }: StepperProps) {
  return (
    <div className={cn("w-full py-4", className)}>
      <div className="flex items-center w-full relative">
        {steps.map((step, index) => {
          const isLast = index === steps.length - 1;
          
          let iconBg = 'bg-slate-100 border-slate-300 text-slate-400';
          let textColor = 'text-slate-500';
          let Icon = Clock;
          
          if (step.status === 'completed') {
            iconBg = 'bg-emerald-600 border-emerald-600 text-white';
            textColor = 'text-slate-900';
            Icon = Check;
          } else if (step.status === 'current') {
            iconBg = 'bg-blue-600 border-blue-600 text-white';
            textColor = 'text-blue-700 font-medium';
            Icon = Clock;
          } else if (step.status === 'error') {
            iconBg = 'bg-rose-600 border-rose-600 text-white';
            textColor = 'text-rose-700 font-medium';
            Icon = AlertTriangle;
          } else if (step.status === 'warning') {
            iconBg = 'bg-amber-500 border-amber-500 text-white';
            textColor = 'text-amber-700 font-medium';
            Icon = AlertTriangle;
          }

          return (
            <React.Fragment key={step.id}>
              <div className="flex flex-col items-center relative z-10 w-24 shrink-0 group">
                <div className={cn(
                  "w-8 h-8 rounded-full border-2 flex items-center justify-center transition-colors shadow-sm",
                  iconBg
                )}>
                  {step.status === 'current' ? (
                    <div className="w-2.5 h-2.5 rounded-full bg-white animate-pulse" />
                  ) : (
                    <Icon size={14} strokeWidth={2.5} />
                  )}
                </div>
                <div className="mt-3 text-center">
                  <div className={cn("text-xs font-semibold uppercase tracking-wider mb-1", textColor)}>
                    {step.label}
                  </div>
                  {step.description && (
                    <div className="text-[10px] text-slate-500 leading-tight hidden md:block">
                      {step.description}
                    </div>
                  )}
                </div>
              </div>
              
              {!isLast && (
                <div className="flex-1 h-0.5 mx-2 bg-slate-200 relative -top-6">
                  {(step.status === 'completed' || step.status === 'current') && (
                    <div className="absolute top-0 left-0 h-full bg-emerald-500 transition-all duration-500 w-full" />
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
