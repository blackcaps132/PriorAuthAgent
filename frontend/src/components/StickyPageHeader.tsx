import React from 'react';
import { Search } from 'lucide-react';
import { cn } from './Layout';

interface StickyPageHeaderProps {
  title: React.ReactNode;
  subtitle?: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  bottomContent?: React.ReactNode;
  maxWidthClass?: string;
  showSearch?: boolean;
  className?: string;
}

export function openQuickSearch() {
  window.dispatchEvent(new CustomEvent('open-command-palette'));
}

export function QuickSearchButton() {
  return (
    <button
      type="button"
      onClick={openQuickSearch}
      title="Quick Search (Ctrl+K)"
      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 text-xs font-medium transition-colors cursor-pointer"
    >
      <Search size={14} className="text-slate-500" />
      <kbd className="hidden sm:inline text-[10px] font-mono font-bold text-slate-500">Ctrl K</kbd>
    </button>
  );
}

export function StickyPageHeader({
  title,
  subtitle,
  icon,
  actions,
  bottomContent,
  maxWidthClass = 'max-w-7xl',
  showSearch = true,
  className,
}: StickyPageHeaderProps) {
  return (
    <div
      className={cn(
        'sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-2xs no-print print:hidden',
        className
      )}
    >
      <div className={cn(maxWidthClass, 'mx-auto px-6 sm:px-8 py-3.5 space-y-3')}>
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              {icon}
              <h1 className="text-xl font-bold text-slate-900 tracking-tight truncate">{title}</h1>
            </div>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5 truncate">{subtitle}</p>}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {actions}
            {showSearch && <QuickSearchButton />}
          </div>
        </div>

        {bottomContent}
      </div>
    </div>
  );
}
