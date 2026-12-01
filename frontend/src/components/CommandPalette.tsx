import { useEffect, useState, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import apiClient from '../api/client';
import { 
  Search, X, FileText, User, CornerDownLeft, 
  Layers, CheckSquare, Send, ShieldAlert, CheckCheck, Activity, Settings, Home, Stethoscope, Users, BookOpen, BarChart3
} from 'lucide-react';
import { StatusBadge } from './StatusBadge';
import { 
  formatPatientShort, formatPayerLabel, 
  formatProcedureLabel, PATIENT_MAP, PROCEDURE_MAP 
} from '../utils/clinicalLabels';
import { cn } from './Layout';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
}

interface PaletteAction {
  id: string;
  type: 'CASE' | 'PATIENT' | 'ACTION';
  title: string;
  subtitle: string;
  badge?: string;
  status?: string;
  icon?: any;
  onSelect: () => void;
}

export function CommandPalette({ isOpen, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [cases, setCases] = useState<any[]>([]);
  const [patients, setPatients] = useState<any[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  // Load cases and patient options for omnibar indexing
  useEffect(() => {
    if (!isOpen) return;

    apiClient.get('/cases')
      .then(res => setCases(res.data.data || []))
      .catch(() => {});

    apiClient.get('/cases/form-options')
      .then(res => setPatients(res.data?.data?.patients || []))
      .catch(() => {});
  }, [isOpen]);

  // Focus input and reset selection whenever opened
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  // Global keyboard shortcut to toggle CommandPalette (Cmd+K or Ctrl+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (isOpen) {
          onClose();
        } else {
          // Open palette
          const openEvent = new CustomEvent('open-command-palette');
          window.dispatchEvent(openEvent);
        }
      }
      if (e.key === 'Escape' && isOpen) {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Static navigation actions available in the palette
  const staticActions = useMemo(() => [
    {
      id: 'nav-pending',
      type: 'ACTION' as const,
      title: 'Pending Review Gate',
      subtitle: 'Review and resolve paused clinical review gates',
      badge: 'Action Required',
      icon: CheckSquare,
      onSelect: () => { onClose(); navigate('/pending-review'); }
    },
    {
      id: 'nav-cases',
      type: 'ACTION' as const,
      title: 'All Prior Auth Cases',
      subtitle: 'View and filter active prior authorization worklist',
      badge: 'Workqueue',
      icon: Layers,
      onSelect: () => { onClose(); navigate('/cases'); }
    },
    {
      id: 'nav-patients',
      type: 'ACTION' as const,
      title: 'Patients 360 Directory',
      subtitle: 'Longitudinal clinical histories, step-therapy timelines, and patient charts',
      badge: 'Directory',
      icon: Users,
      onSelect: () => { onClose(); navigate('/patients'); }
    },
    {
      id: 'nav-policies',
      type: 'ACTION' as const,
      title: 'Payer Rules & Policy Explorer',
      subtitle: 'Clinical coverage guidelines, pre-submission criteria, and CPT rules',
      badge: 'Guidelines',
      icon: BookOpen,
      onSelect: () => { onClose(); navigate('/policies'); }
    },
    {
      id: 'nav-analytics',
      type: 'ACTION' as const,
      title: 'Performance & Operational Analytics',
      subtitle: 'STP rates, turnaround time benchmarks, payer matrix, and denial causes',
      badge: 'Analytics',
      icon: BarChart3,
      onSelect: () => { onClose(); navigate('/analytics'); }
    },
    {
      id: 'nav-submissions',
      type: 'ACTION' as const,
      title: 'Submissions & Payer Decisions',
      subtitle: 'Monitor transmitted EDI packets and insurer replies',
      badge: 'Payer Responses',
      icon: Send,
      onSelect: () => { onClose(); navigate('/submissions'); }
    },
    {
      id: 'nav-appeals',
      type: 'ACTION' as const,
      title: 'Appeals Management',
      subtitle: 'Draft and track reconsideration requests for denied cases',
      badge: 'Denial Review',
      icon: ShieldAlert,
      onSelect: () => { onClose(); navigate('/appeals'); }
    },
    {
      id: 'nav-completed',
      type: 'ACTION' as const,
      title: 'Completed Cases',
      subtitle: 'Review approved prior authorizations and cost notices',
      badge: 'Finalized',
      icon: CheckCheck,
      onSelect: () => { onClose(); navigate('/completed'); }
    },
    {
      id: 'nav-audit',
      type: 'ACTION' as const,
      title: 'Audit & Compliance Log',
      subtitle: 'Inspect immutable HIPAA audit events and telemetry',
      badge: 'Compliance',
      icon: Activity,
      onSelect: () => { onClose(); navigate('/audit'); }
    },
    {
      id: 'nav-dashboard',
      type: 'ACTION' as const,
      title: 'Prior Auth Overview Dashboard',
      subtitle: 'Executive KPIs, stage breakdown, and approval status',
      badge: 'Overview',
      icon: Home,
      onSelect: () => { onClose(); navigate('/'); }
    },
    {
      id: 'nav-settings',
      type: 'ACTION' as const,
      title: 'System Settings',
      subtitle: 'Manage LLM models, test data, and system preferences',
      badge: 'Configuration',
      icon: Settings,
      onSelect: () => { onClose(); navigate('/settings'); }
    },
  ], [navigate, onClose]);

  // Compute matched results
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();

    // 1. Matched Cases
    const matchedCases: PaletteAction[] = cases
      .filter(c => {
        if (!q) return true;
        const caseId = (c.id || c.case_id || '').toLowerCase();
        const patientId = (c.patient_id || c.patient?.patient_id || '').toLowerCase();
        const patientName = formatPatientShort(patientId).toLowerCase();
        const payerId = (c.payer_id || c.request?.payer_id || '').toLowerCase();
        const payerName = formatPayerLabel(payerId).toLowerCase();
        const procId = (c.procedure_id || c.request?.procedure_id || '').toLowerCase();
        const procName = formatProcedureLabel(procId).toLowerCase();
        const cptCode = (PROCEDURE_MAP[procId]?.code || '').toLowerCase();

        return (
          caseId.includes(q) ||
          patientId.includes(q) ||
          patientName.includes(q) ||
          payerId.includes(q) ||
          payerName.includes(q) ||
          procId.includes(q) ||
          procName.includes(q) ||
          cptCode.includes(q)
        );
      })
      .slice(0, 8)
      .map(c => {
        const id = c.id || c.case_id;
        const patientId = c.patient_id || c.patient?.patient_id;
        const payerId = c.payer_id || c.request?.payer_id;
        const procId = c.procedure_id || c.request?.procedure_id;
        const status = c.workflow?.status || c.status || 'DRAFT';
        const cpt = PROCEDURE_MAP[procId]?.code ? `CPT ${PROCEDURE_MAP[procId].code} • ` : '';

        return {
          id: `case-${id}`,
          type: 'CASE',
          title: `${id} — ${formatPatientShort(patientId)}`,
          subtitle: `${formatPayerLabel(payerId)} • ${cpt}${formatProcedureLabel(procId)}`,
          status: status,
          icon: FileText,
          onSelect: () => { onClose(); navigate(`/cases/${id}`); }
        };
      });

    // 2. Matched Patients (from form-options or map)
    const patientPool = patients.length > 0 ? patients : Object.entries(PATIENT_MAP).map(([id, p]) => ({
      id,
      name: p.name,
      dob: p.dob || 'N/A'
    }));

    const matchedPatients: PaletteAction[] = patientPool
      .filter(p => {
        if (!q) return false; // only show patients when actively searching
        const name = (p.name || '').toLowerCase();
        const pid = (p.id || '').toLowerCase();
        const mrn = (p.mrn || '').toLowerCase();
        const dob = (p.dob || '').toLowerCase();
        return name.includes(q) || pid.includes(q) || mrn.includes(q) || dob.includes(q);
      })
      .slice(0, 4)
      .map(p => ({
        id: `patient-${p.id}`,
        type: 'PATIENT',
        title: p.name,
        subtitle: `DOB: ${p.dob} • MRN: ${p.mrn}`,
        badge: 'Patient 360',
        icon: User,
        onSelect: () => {
          onClose();
          navigate(`/patients/${p.id}`);
        }
      }));

    // 3. Matched Actions
    const matchedActions: PaletteAction[] = staticActions.filter(act => {
      if (!q) return true;
      return (
        act.title.toLowerCase().includes(q) ||
        act.subtitle.toLowerCase().includes(q) ||
        (act.badge && act.badge.toLowerCase().includes(q))
      );
    });

    return {
      cases: matchedCases,
      patients: matchedPatients,
      actions: matchedActions,
      all: [...matchedCases, ...matchedPatients, ...matchedActions]
    };
  }, [query, cases, patients, staticActions, navigate, onClose]);

  // Keyboard navigation through flat items list
  const handleKeyDown = (e: React.KeyboardEvent) => {
    const total = results.all.length;
    if (total === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (prev + 1) % total);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (prev - 1 + total) % total);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const current = results.all[selectedIndex];
      if (current) current.onSelect();
    }
  };

  // Keep highlighted item visible
  useEffect(() => {
    const activeEl = listRef.current?.querySelector(`[data-index="${selectedIndex}"]`);
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  if (!isOpen) return null;

  let runningIndex = 0;

  return (
    <div 
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-start justify-center pt-16 sm:pt-24 px-4 overflow-y-auto no-print animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div 
        className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[82vh] animate-in zoom-in-95 duration-150"
        onClick={e => e.stopPropagation()}
      >
        {/* Search Input Bar */}
        <div className="relative flex items-center px-4 py-3.5 border-b border-slate-200 bg-white">
          <Search size={20} className="text-slate-400 mr-3 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Search cases, patients, payers, CPT codes (e.g. 73221, Knee, Mary)..."
            className="w-full bg-transparent border-none outline-none text-slate-800 placeholder:text-slate-400 text-base"
          />
          {query && (
            <button
              type="button"
              onClick={() => { setQuery(''); inputRef.current?.focus(); }}
              className="p-1 text-slate-400 hover:text-slate-600 rounded mr-2 cursor-pointer"
            >
              <X size={16} />
            </button>
          )}
          <kbd className="hidden sm:inline-flex items-center text-[10px] font-mono font-bold text-slate-500 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded shadow-2xs">
            ESC
          </kbd>
        </div>

        {/* Results List */}
        <div ref={listRef} className="flex-1 overflow-y-auto p-2 divide-y divide-slate-100">
          {results.all.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-sm">
              <Stethoscope size={36} className="mx-auto text-slate-300 mb-2" />
              <p className="font-semibold text-slate-600">No results found for &ldquo;{query}&rdquo;</p>
              <p className="text-xs text-slate-400 mt-1">Try searching by Case ID, Patient Name, CPT Code, or Payer.</p>
            </div>
          ) : (
            <>
              {/* 1. Cases Section */}
              {results.cases.length > 0 && (
                <div className="py-1.5">
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between">
                    <span>Prior Authorization Cases</span>
                    <span>{results.cases.length} found</span>
                  </div>
                  <div className="space-y-0.5 mt-1">
                    {results.cases.map(item => {
                      const idx = runningIndex++;
                      const isSelected = selectedIndex === idx;
                      const Icon = item.icon;
                      return (
                        <div
                          key={item.id}
                          data-index={idx}
                          onMouseEnter={() => setSelectedIndex(idx)}
                          onClick={item.onSelect}
                          className={cn(
                            "px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 cursor-pointer transition-colors text-sm",
                            isSelected ? "bg-blue-50/90 text-blue-900 ring-1 ring-blue-300/60" : "hover:bg-slate-50 text-slate-800"
                          )}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className={cn(
                              "p-2 rounded-lg shrink-0",
                              isSelected ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-500"
                            )}>
                              <Icon size={16} />
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold truncate">{item.title}</p>
                              <p className="text-xs text-slate-500 truncate mt-0.5">{item.subtitle}</p>
                            </div>
                          </div>
                          <div className="shrink-0 flex items-center gap-2">
                            {item.status && <StatusBadge status={item.status} size="sm" />}
                            {isSelected && <CornerDownLeft size={14} className="text-blue-500 hidden sm:block" />}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 2. Patients Section */}
              {results.patients.length > 0 && (
                <div className="py-1.5">
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between">
                    <span>Patients</span>
                    <span>{results.patients.length} found</span>
                  </div>
                  <div className="space-y-0.5 mt-1">
                    {results.patients.map(item => {
                      const idx = runningIndex++;
                      const isSelected = selectedIndex === idx;
                      const Icon = item.icon;
                      return (
                        <div
                          key={item.id}
                          data-index={idx}
                          onMouseEnter={() => setSelectedIndex(idx)}
                          onClick={item.onSelect}
                          className={cn(
                            "px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 cursor-pointer transition-colors text-sm",
                            isSelected ? "bg-blue-50/90 text-blue-900 ring-1 ring-blue-300/60" : "hover:bg-slate-50 text-slate-800"
                          )}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className={cn(
                              "p-2 rounded-lg shrink-0",
                              isSelected ? "bg-indigo-100 text-indigo-700" : "bg-slate-100 text-slate-500"
                            )}>
                              <Icon size={16} />
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold truncate">{item.title}</p>
                              <p className="text-xs text-slate-500 truncate mt-0.5">{item.subtitle}</p>
                            </div>
                          </div>
                          <div className="shrink-0 flex items-center gap-2">
                            <span className="text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded">
                              View Chart
                            </span>
                            {isSelected && <CornerDownLeft size={14} className="text-blue-500 hidden sm:block" />}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 3. Navigation & System Actions */}
              {results.actions.length > 0 && (
                <div className="py-1.5">
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <span>Quick Navigation &amp; Actions</span>
                  </div>
                  <div className="space-y-0.5 mt-1">
                    {results.actions.map(item => {
                      const idx = runningIndex++;
                      const isSelected = selectedIndex === idx;
                      const Icon = item.icon;
                      return (
                        <div
                          key={item.id}
                          data-index={idx}
                          onMouseEnter={() => setSelectedIndex(idx)}
                          onClick={item.onSelect}
                          className={cn(
                            "px-3 py-2 rounded-xl flex items-center justify-between gap-3 cursor-pointer transition-colors text-sm",
                            isSelected ? "bg-blue-50/90 text-blue-900 ring-1 ring-blue-300/60" : "hover:bg-slate-50 text-slate-800"
                          )}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className={cn(
                              "p-2 rounded-lg shrink-0",
                              isSelected ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-500"
                            )}>
                              <Icon size={16} />
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-xs sm:text-sm truncate">{item.title}</p>
                              <p className="text-[11px] text-slate-500 truncate">{item.subtitle}</p>
                            </div>
                          </div>
                          <div className="shrink-0 flex items-center gap-2">
                            {item.badge && (
                              <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded hidden sm:inline">
                                {item.badge}
                              </span>
                            )}
                            {isSelected && <CornerDownLeft size={14} className="text-blue-500 hidden sm:block" />}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer shortcuts hint */}
        <div className="p-3 bg-slate-50 border-t border-slate-200 text-slate-400 text-[11px] flex items-center justify-between font-mono">
          <div className="flex items-center gap-3">
            <span><strong className="text-slate-600">↑ ↓</strong> Navigate</span>
            <span><strong className="text-slate-600">↵</strong> Select</span>
            <span><strong className="text-slate-600">ESC</strong> Close</span>
          </div>
          <span className="text-slate-400 font-sans hidden sm:inline">PriorAuth AI Omnibar</span>
        </div>
      </div>
    </div>
  );
}

export default CommandPalette;
