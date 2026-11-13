import type { WorkflowStatus } from '../../types/domain';
// Obsolete: Replaced by Stepper in CaseDetail.tsx
import { CheckCircle2, Circle, Clock } from 'lucide-react';
import { cn } from '../../components/Layout';

const STAGES = [
  { id: 'intake_node', label: 'Intake' },
  { id: 'policy_node', label: 'Policy' },
  { id: 'evidence_node', label: 'Evidence' },
  { id: 'packet_node', label: 'Packet Generation' },
  { id: 'human_packet_review_gate', label: 'Review Packet' },
  { id: 'submission_node', label: 'Submission' },
  { id: 'wait_for_insurer_gate', label: 'Insurer Decision' },
  { id: 'status_appeal_node', label: 'Decision Processing' },
  { id: 'cost_estimator_node', label: 'Cost Estimation' }
];

export function WorkflowProgress({ workflow }: { workflow: WorkflowStatus | null }) {
  if (!workflow) return null;

  const currentIndex = STAGES.findIndex(s => s.id === workflow.current_stage);

  return (
    <div className="bg-white p-6 rounded-lg shadow-sm border border-slate-200">
      <h3 className="text-sm font-semibold text-slate-800 mb-4 uppercase tracking-wider">Workflow Progress</h3>
      
      <div className="flex flex-wrap gap-y-4">
        {STAGES.map((stage, idx) => {
          const isCompleted = currentIndex > idx || workflow.workflow_status === 'COMPLETED';
          const isCurrent = currentIndex === idx && workflow.workflow_status !== 'COMPLETED';
          

          return (
            <div key={stage.id} className="flex items-center">
              <div className={cn(
                "flex items-center gap-2",
                isCompleted ? "text-emerald-600" : isCurrent ? "text-blue-600 font-medium" : "text-slate-400"
              )}>
                {isCompleted ? <CheckCircle2 size={18} /> : isCurrent ? <Clock size={18} /> : <Circle size={18} />}
                <span className="text-sm">{stage.label}</span>
              </div>
              {idx < STAGES.length - 1 && (
                <div className={cn(
                  "w-8 h-px mx-4",
                  isCompleted ? "bg-emerald-600" : "bg-slate-200"
                )} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
