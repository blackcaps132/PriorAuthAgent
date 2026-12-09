import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { Home, Activity, Layers, Users, BookOpen, BarChart3 } from 'lucide-react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import apiClient from '../api/client';
import { CommandPalette } from './CommandPalette';

export function cn(...inputs: (string | undefined | null | false)[]) {
  return twMerge(clsx(inputs));
}

export function Sidebar() {
  const location = useLocation();
  const [isOnline, setIsOnline] = useState<boolean>(true);

  useEffect(() => {
    const checkStatus = () => {
      if (document.hidden) return;
      apiClient.get('/system/status')
        .then(() => {
          setIsOnline(true);
        })
        .catch(() => {
          setIsOnline(false);
        });
    };

    checkStatus();
    const interval = setInterval(checkStatus, 120000);
    return () => clearInterval(interval);
  }, []);

  const mainNav = [
    { name: 'Dashboard', path: '/', icon: Home, active: true },
    { name: 'Cases', path: '/cases', icon: Layers, active: true },
    { name: 'Patients', path: '/patients', icon: Users, active: true },
    { name: 'Policies', path: '/policies', icon: BookOpen, active: true },
    { name: 'Analytics', path: '/analytics', icon: BarChart3, active: true },
  ];

  const renderNav = (items: any[]) => items.map((item) => {
    const Icon = item.icon;
    const isActive = location.pathname === item.path || (item.path !== '/' && location.pathname.startsWith(item.path));
    
    return (
      <Link
        key={item.name}
        to={item.path}
        className={cn(
          "flex items-center gap-3 px-3 py-2 rounded-md transition-colors text-sm font-medium",
          !item.active ? "text-slate-500 opacity-60 cursor-not-allowed pointer-events-none" :
          isActive ? "bg-blue-600/10 text-blue-400" : "text-slate-300 hover:bg-slate-800 hover:text-white"
        )}
      >
        <Icon size={18} />
        <span>{item.name}</span>
        {!item.active && <span className="ml-auto text-[10px] uppercase tracking-wider bg-slate-800 px-1.5 py-0.5 rounded text-slate-500">Coming Soon</span>}
      </Link>
    );
  });

  return (
    <aside className="w-64 z-40 bg-[#0B1120] text-white flex flex-col h-screen fixed top-0 left-0 border-r border-slate-800/50 z-20 no-print print:hidden">
      <div className="p-5 flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg">
            <Activity className="text-white" size={18} />
          </div>
          <span className="font-bold text-lg tracking-tight text-white">PriorAuth AI</span>
        </div>
        
        {/* Real System Health Indicator */}
        {isOnline ? (
          <div className="mt-1 px-2.5 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800 flex flex-col gap-1 shadow-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
                <span className="text-[11px] font-semibold text-emerald-400 tracking-wide">
                  SYSTEM ONLINE
                </span>
              </div>
              <span className="text-[10px] text-slate-500 font-mono">LIVE</span>
            </div>
          </div>
        ) : (
          <div className="mt-1 px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/20 flex items-center gap-2 text-rose-400">
            <span className="h-2 w-2 rounded-full bg-rose-500"></span>
            <span className="text-xs font-semibold">Backend Disconnected</span>
          </div>
        )}
      </div>
      
      <div className="flex-1 overflow-y-auto py-2 flex flex-col gap-6">
        <nav className="px-3 space-y-1">
          {renderNav(mainNav)}
        </nav>
      </div>
      
      <div className="p-4 border-t border-slate-800/50 bg-slate-900/60">
        <div className="flex items-center gap-3">
          <div className="relative">
            <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center text-white font-semibold text-xs shadow-inner">
              SJ
            </div>
            <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-slate-900" title="Active Reviewer"></span>
          </div>
          <div className="flex flex-col min-w-0">
            <span className="text-xs font-semibold text-slate-200 truncate">Dr. Sarah Jenkins, MD</span>
            <span className="text-[11px] text-slate-400 truncate">Prior Auth Reviewer</span>
          </div>
        </div>
      </div>
    </aside>
  );
}

export default function Layout() {
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const handleOpen = () => setPaletteOpen(true);
    window.addEventListener('open-command-palette', handleOpen);
    return () => window.removeEventListener('open-command-palette', handleOpen);
  }, []);

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex font-sans text-slate-900 print:bg-white print:block">
      <Sidebar />
      <div className="flex-1 flex flex-col w-full pl-64 print:pl-0 print:block">
        <main className="flex-1 w-full print:p-0 print:max-w-none print:w-full print:block">
          <Outlet />
        </main>
      </div>
      <CommandPalette isOpen={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
