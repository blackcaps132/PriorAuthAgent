import { useEffect, useState } from 'react';
import apiClient from '../api/client';
import { useNavigate } from 'react-router-dom';
import { Activity, RefreshCw, Search, Filter, Shield, Terminal, ArrowUpRight } from 'lucide-react';
import { ActorBadge } from '../components/StatusBadge';
import { ListCardSkeleton } from '../components/Skeleton';

interface AuditEvent {
  event_id: string;
  case_id: string;
  event_type: string;
  actor: string;
  timestamp: string;
  metadata?: { details?: string };
}

export default function AuditActivity() {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [actorFilter, setActorFilter] = useState('ALL');
  const navigate = useNavigate();

  const fetchAudit = () => {
    setLoading(true);
    apiClient.get('/audit')
      .then(res => {
        setEvents(res.data?.events || []);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchAudit();
  }, []);

  const formatTimestamp = (ts: string) => {
    if (!ts) return '-';
    try {
      const d = new Date(ts);
      return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch {
      return ts;
    }
  };

  const filtered = events.filter(e => {
    const matchesActor = actorFilter === 'ALL' || e.actor.toLowerCase().includes(actorFilter.toLowerCase());
    const query = search.toLowerCase();
    const matchesSearch = 
      e.case_id.toLowerCase().includes(query) ||
      e.event_type.toLowerCase().includes(query) ||
      e.actor.toLowerCase().includes(query) ||
      (e.metadata?.details || '').toLowerCase().includes(query);
    return matchesActor && matchesSearch;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2.5">
            <Activity className="text-indigo-600" size={26} />
            Global Audit Trail & Agent Activity Stream
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Tamper-evident chronological audit log recording every automated agent evaluation, payer interaction, and human gate approval.
          </p>
        </div>
        <button
          onClick={fetchAudit}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 shadow-2xs transition-colors self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh Feed
        </button>
      </div>

      {/* Log Feed Container */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <input 
              type="text"
              placeholder="Search event type, Case ID, or metadata details..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-hidden focus:border-indigo-500"
            />
            <Search size={14} className="absolute left-3 top-3 text-slate-400" />
          </div>

          <div className="flex items-center gap-2">
            <Filter size={14} className="text-slate-400" />
            <select
              value={actorFilter}
              onChange={(e) => setActorFilter(e.target.value)}
              className="text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg px-2.5 py-2 focus:outline-hidden"
            >
              <option value="ALL">All Actors</option>
              <option value="Agent">AI Agents</option>
              <option value="Staff">Hospital Staff</option>
              <option value="System">System / Listener</option>
            </select>
            <span className="text-xs font-semibold text-slate-400 ml-2">
              {filtered.length} events
            </span>
          </div>
        </div>

        {loading ? (
          <ListCardSkeleton count={5} />
        ) : filtered.length === 0 ? (
          <div className="p-16 text-center text-slate-400 flex flex-col items-center">
            <Terminal size={36} className="text-slate-300 mb-2" />
            <div className="text-base font-semibold text-slate-700">No Audit Events Logged</div>
            <p className="text-xs text-slate-400 max-w-sm mt-1">
              Events will be streamed here in real time as cases are created, evaluated, and transmitted.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 font-mono text-xs">
            {filtered.map(e => (
              <div key={e.event_id} className="p-4 hover:bg-slate-50/70 transition-colors flex items-start gap-3">
                <div className="pt-0.5 text-slate-400 shrink-0">
                  <Shield size={16} className="text-indigo-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="font-bold text-slate-900 font-sans">{e.event_type.replace(/_/g, ' ')}</span>
                    <ActorBadge actor={e.actor} />
                    <button
                      onClick={() => navigate(`/cases/${e.case_id}`)}
                      className="font-mono text-blue-600 hover:text-blue-800 hover:underline flex items-center gap-0.5 cursor-pointer ml-auto sm:ml-0"
                    >
                      {e.case_id} <ArrowUpRight size={10} />
                    </button>
                    <span className="text-[11px] text-slate-400 font-sans ml-auto">
                      {formatTimestamp(e.timestamp)}
                    </span>
                  </div>
                  {e.metadata?.details && (
                    <div className="text-slate-600 font-sans text-xs bg-slate-50 p-2 rounded border border-slate-100 mt-1 break-words">
                      {e.metadata.details}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
