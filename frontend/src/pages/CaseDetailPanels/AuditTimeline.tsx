import { useEffect, useState } from 'react';
import apiClient from '../../api/client';
import type { AuditResponse } from '../../types/domain';
import { History } from 'lucide-react';
import { ActorBadge } from '../../components/StatusBadge';

export function AuditTimeline({ caseId }: { caseId: string }) {
  const [data, setData] = useState<AuditResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiClient.get(`/cases/${caseId}/audit`)
      .then(res => setData(res.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [caseId]);

  if (loading || !data || data.events.length === 0) return null;

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 mt-6 overflow-hidden">
      <div className="p-5 border-b border-slate-200 bg-slate-50 flex items-center gap-3 text-slate-800 font-bold tracking-tight">
        <History size={20} className="text-slate-500" />
        AUDIT TIMELINE
      </div>
      
      <div className="p-8">
        <div className="relative border-l-2 border-slate-200 ml-4 space-y-8">
          {data.events.map((event, index) => (
            <div key={event.event_id || index} className="relative pl-8">
              <div className="absolute -left-[11px] top-1.5 w-5 h-5 rounded-full bg-white border-2 border-slate-200 flex items-center justify-center">
                <div className="w-2 h-2 rounded-full bg-slate-400" />
              </div>
              
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 shadow-xs hover:border-slate-300 transition-colors">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-2">
                  <h4 className="font-bold text-slate-800 text-sm tracking-tight">{event.event_type.replace(/_/g, ' ')}</h4>
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{new Date(event.timestamp).toLocaleString()}</span>
                </div>
                <div className="flex items-center gap-2 text-sm text-slate-600">
                  <ActorBadge actor={event.actor} />
                  {event.metadata?.details && <span className="text-slate-500">- {event.metadata.details}</span>}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
