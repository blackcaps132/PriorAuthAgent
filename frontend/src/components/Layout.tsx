import { useEffect, useState, useRef } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Home, Activity, Layers, CheckSquare, Send, ShieldAlert, Settings, Bell, Search, X, ArrowRight, CheckCircle2, XCircle, CheckCheck } from 'lucide-react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import apiClient from '../api/client';
import { StatusBadge } from './StatusBadge';
import { formatPatientShort, formatPayerLabel, formatProcedureLabel } from '../utils/clinicalLabels';

export function cn(...inputs: (string | undefined | null | false)[]) {
  return twMerge(clsx(inputs));
}

export function Sidebar() {
  const location = useLocation();
  const [systemStatus, setSystemStatus] = useState<any>(null);
  const [isOnline, setIsOnline] = useState<boolean>(true);

  useEffect(() => {
    const checkStatus = () => {
      apiClient.get('/system/status')
        .then((res) => {
          setSystemStatus(res.data);
          setIsOnline(true);
        })
        .catch(() => {
          setIsOnline(false);
        });
    };

    checkStatus();
    const interval = setInterval(checkStatus, 25000);
    return () => clearInterval(interval);
  }, []);

  const mainNav = [
    { name: 'Dashboard', path: '/', icon: Home, active: true },
    { name: 'Cases', path: '/cases', icon: Layers, active: true },
  ];

  const secondaryNav = [
    { name: 'Pending Review', path: '/pending-review', icon: CheckSquare, active: true },
    { name: 'Submissions', path: '/submissions', icon: Send, active: true },
    { name: 'Appeals', path: '/appeals', icon: ShieldAlert, active: true },
    { name: 'Completed', path: '/completed', icon: CheckCheck, active: true },
    { name: 'Audit & Activity', path: '/audit', icon: Activity, active: true },
    { name: 'Settings', path: '/settings', icon: Settings, active: true },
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
    <aside className="w-64 bg-[#0B1120] text-white flex flex-col h-screen fixed top-0 left-0 border-r border-slate-800/50 z-20 no-print print:hidden">
      <div className="p-5 flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg">
            <Activity className="text-white" size={18} />
          </div>
          <span className="font-bold text-lg tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-white to-slate-400">PriorAuth AI</span>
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
            {systemStatus?.llm_model && (
              <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-800/60 font-mono">
                <span className="text-slate-500">Model:</span>
                <span className="text-slate-300 truncate max-w-[130px]" title={systemStatus.llm_model}>
                  {systemStatus.llm_model}
                </span>
              </div>
            )}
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
          <div className="px-3 text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Main Menu</div>
          {renderNav(mainNav)}
        </nav>
        
        <nav className="px-3 space-y-1">
          <div className="px-3 text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Operations</div>
          {renderNav(secondaryNav)}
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

export function Header() {
  const [cases, setCases] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isBellOpen, setIsBellOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const fetchCases = () => {
    apiClient.get('/cases')
      .then(res => {
        const raw = res.data.data || [];
        setCases(raw);
      })
      .catch(() => {});
  };

  useEffect(() => {
    fetchCases();
  }, []);

  // Filter cases for search
  const filteredCases = searchQuery.trim() === '' ? [] : cases.filter(c => {
    const q = searchQuery.toLowerCase();
    const caseId = (c.id || c.case_id || '').toLowerCase();
    const patientId = (c.patient_id || c.patient?.patient_id || '').toLowerCase();
    const patientName = formatPatientShort(c.patient_id || c.patient?.patient_id).toLowerCase();
    const payerId = (c.payer_id || c.request?.payer_id || '').toLowerCase();
    const procedureId = (c.procedure_id || c.request?.procedure_id || '').toLowerCase();

    return caseId.includes(q) || patientId.includes(q) || patientName.includes(q) || payerId.includes(q) || procedureId.includes(q);
  }).slice(0, 6);

  // Cases that received an insurer reply (Approved or Denied decisions from payers)
  const getInsurerDecision = (c: any): 'APPROVED' | 'DENIED' | null => {
    const ins = c.insurer || {};
    const status = c.status;
    const wf = c.workflow || {};
    const stage = wf.current_stage || '';
    const wfStatus = wf.status || '';

    if (wfStatus === 'POLICY_NOT_FOUND' || status === 'POLICY_NOT_FOUND') return null;

    if (ins.decision === 'APPROVED' || status === 'APPROVED' || wfStatus === 'APPROVED' || stage === 'human_cost_review_gate') {
      return 'APPROVED';
    }
    if (ins.decision === 'DENIED' || status === 'DENIED' || wfStatus === 'DENIED' || stage === 'human_appeal_review_gate') {
      return 'DENIED';
    }
    return null;
  };

  const decisionCases = cases
    .filter(c => getInsurerDecision(c) !== null)
    .sort((a, b) => {
      const dateA = a.insurer?.decision_date || a.updated_at || a.created_at || '';
      const dateB = b.insurer?.decision_date || b.updated_at || b.created_at || '';
      return dateB.localeCompare(dateA);
    });

  const approvedCount = decisionCases.filter(c => getInsurerDecision(c) === 'APPROVED').length;
  const deniedCount = decisionCases.filter(c => getInsurerDecision(c) === 'DENIED').length;

  // Handle outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setIsSearchOpen(false);
      }
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) {
        setIsBellOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <header className="h-16 bg-white border-b border-slate-200 flex items-center px-6 justify-between sticky top-0 z-30 w-full shadow-xs no-print print:hidden">
      {/* Functional Search Bar */}
      <div ref={searchRef} className="relative w-96">
        <div className="flex items-center bg-slate-50 hover:bg-slate-100/80 rounded-lg px-3 py-1.5 border border-slate-200 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 focus-within:bg-white transition-all">
          <Search size={16} className="text-slate-400 mr-2 shrink-0" />
          <input 
            type="text" 
            placeholder="Search cases, patients, or payers..." 
            value={searchQuery}
            onFocus={() => {
              setIsSearchOpen(true);
              fetchCases();
            }}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setIsSearchOpen(true);
            }}
            className="bg-transparent border-none outline-hidden text-sm w-full text-slate-800 placeholder:text-slate-400"
          />
          {searchQuery && (
            <button 
              type="button" 
              onClick={() => setSearchQuery('')}
              className="text-slate-400 hover:text-slate-600 p-0.5"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {/* Search Results Dropdown */}
        {isSearchOpen && searchQuery.trim() !== '' && (
          <div className="absolute top-full left-0 mt-1.5 w-full bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden z-50 animate-in fade-in duration-150">
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              <span>Matching Cases ({filteredCases.length})</span>
              <span className="text-[10px] text-slate-400 font-normal">Esc to close</span>
            </div>
            {filteredCases.length > 0 ? (
              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {filteredCases.map(c => {
                  const id = c.id || c.case_id;
                  const patientId = c.patient_id || c.patient?.patient_id;
                  const payerId = c.payer_id || c.request?.payer_id;
                  const procId = c.procedure_id || c.request?.procedure_id;
                  const status = c.workflow?.status || c.status || 'DRAFT';

                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setIsSearchOpen(false);
                        setSearchQuery('');
                        navigate(`/cases/${id}`);
                      }}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-blue-50/70 transition-colors flex items-center justify-between gap-3 group cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-slate-900 text-xs group-hover:text-blue-600">{id}</span>
                          <span className="text-slate-300">•</span>
                          <span className="text-xs font-semibold text-slate-700 truncate">{formatPatientShort(patientId)}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 truncate flex items-center gap-1.5">
                          <span>{formatPayerLabel(payerId)}</span>
                          {procId && (
                            <>
                              <span className="text-slate-300">•</span>
                              <span className="text-slate-600">{formatProcedureLabel(procId)}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="shrink-0">
                        <StatusBadge status={status} size="sm" />
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="p-4 text-center text-xs text-slate-400">
                No matching cases found for "{searchQuery}"
              </div>
            )}
          </div>
        )}
      </div>

      {/* Notification Bell with Dropdown */}
      <div ref={bellRef} className="relative">
        <button 
          onClick={() => {
            setIsBellOpen(!isBellOpen);
            fetchCases();
          }}
          className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 relative transition-colors cursor-pointer"
          title="Insurer Decision Notifications"
        >
          <Bell size={20} />
          {decisionCases.length > 0 && (
            <span className="absolute top-1 right-1 flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold text-white bg-blue-600 rounded-full border-2 border-white shadow-xs">
              {decisionCases.length}
            </span>
          )}
        </button>

        {/* Notifications Popover */}
        {isBellOpen && (
          <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden z-50">
            <div className="p-3.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Send size={15} className="text-blue-600" />
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Insurer Replies ({decisionCases.length})
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                  {approvedCount} Approved
                </span>
                <span className="text-[10px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
                  {deniedCount} Denied
                </span>
              </div>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
              {decisionCases.length > 0 ? (
                decisionCases.map(c => {
                  const id = c.id || c.case_id;
                  const patientId = c.patient_id || c.patient?.patient_id;
                  const payerId = c.payer_id || c.request?.payer_id;
                  const procId = c.procedure_id || c.request?.procedure_id;
                  const decision = getInsurerDecision(c);
                  const isApproved = decision === 'APPROVED';
                  const authNum = c.insurer?.authorization_number;
                  const date = c.insurer?.decision_date;

                  return (
                    <div 
                      key={id} 
                      onClick={() => {
                        setIsBellOpen(false);
                        navigate(`/cases/${id}`);
                      }}
                      className="p-3 hover:bg-slate-50 transition-colors cursor-pointer flex items-start justify-between gap-3 group"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-xs font-bold text-slate-900 group-hover:text-blue-600">{id}</span>
                          <span className="text-slate-300">•</span>
                          <span className="font-sans font-semibold text-slate-700 text-xs truncate max-w-[120px]">
                            {formatPatientShort(patientId)}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                          {formatPayerLabel(payerId)} {procId && `• ${formatProcedureLabel(procId)}`}
                        </div>
                        {authNum && (
                          <div className="text-[10px] font-mono font-medium text-emerald-700 mt-0.5">
                            Auth: {authNum}
                          </div>
                        )}
                        {date && (
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            Decided: {date}
                          </div>
                        )}
                      </div>
                      <div className="shrink-0 flex flex-col items-end gap-1">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                          isApproved 
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}>
                          {isApproved ? <CheckCircle2 size={11} /> : <XCircle size={11} />}
                          {isApproved ? 'Approved' : 'Denied'}
                        </span>
                        <span className="text-[11px] text-blue-600 font-semibold group-hover:underline flex items-center gap-0.5 mt-0.5">
                          View <ArrowRight size={11} />
                        </span>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="p-6 text-center text-xs text-slate-400">
                  No insurer adjudication replies received yet.
                </div>
              )}
            </div>

            <div className="p-2.5 bg-slate-50 border-t border-slate-100 text-center">
              <Link 
                to="/submissions" 
                onClick={() => setIsBellOpen(false)}
                className="text-xs font-bold text-slate-600 hover:text-blue-600 inline-flex items-center gap-1"
              >
                View All Submissions & Payer Decisions &rarr;
              </Link>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}

export default function Layout() {
  return (
    <div className="min-h-screen bg-[#F8FAFC] flex font-sans text-slate-900 print:bg-white print:block">
      <Sidebar />
      <div className="flex-1 flex flex-col w-full pl-64 print:pl-0 print:block">
        <Header />
        <main className="flex-1 p-8 max-w-7xl mx-auto w-full print:p-0 print:max-w-none print:w-full print:block">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
