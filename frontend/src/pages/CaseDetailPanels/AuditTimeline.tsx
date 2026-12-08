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

  if (loading) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-8 text-center text-xs text-slate-500">
        Loading activity log...
      </div>
    );
  }

  if (!data || data.events.length === 0) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-8 text-center text-xs text-slate-500">
        No activity recorded yet for this case.
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
        <div className="flex items-center gap-2.5 text-slate-800 font-bold text-sm">
          <History size={18} className="text-slate-500" />
          Activity Log
        </div>
        <span className="text-xs font-medium text-slate-500">{data.events.length} events</span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-5 py-2.5 w-44">Time</th>
              <th className="px-4 py-2.5 w-52">Event</th>
              <th className="px-4 py-2.5 w-36">Actor</th>
              <th className="px-5 py-2.5">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.events.map((event, index) => (
              <tr key={event.event_id || index} className="hover:bg-slate-50/60 align-top">
                <td className="px-5 py-2.5 text-slate-500 whitespace-nowrap font-mono text-[11px]">
                  {new Date(event.timestamp).toLocaleString()}
                </td>
                <td className="px-4 py-2.5 font-semibold text-slate-800">
                  {event.event_type.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase())}
                </td>
                <td className="px-4 py-2.5">
                  <ActorBadge actor={event.actor} />
                </td>
                <td className="px-5 py-2.5 text-slate-600">
                  {event.metadata?.details || '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
