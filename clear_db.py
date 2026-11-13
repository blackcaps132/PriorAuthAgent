import sqlite3
import os

db_path = 'backend/app.db' if os.path.exists('backend/app.db') else 'app.db'
conn = sqlite3.connect(db_path)
c = conn.cursor()

tables = [
    'cases', 'intake_results', 'audit_logs', 'policy_requirements',
    'evidence_results', 'evidence_revisions', 'packets', 'packet_revisions',
    'payer_responses', 'submissions', 'appeals', 'cost_estimates',
    'cost_estimate_revisions', 'insurer_decisions'
]

for t in tables:
    c.execute(f'DELETE FROM {t};')

c.execute('DELETE FROM documents WHERE case_id IS NOT NULL;')
conn.commit()
c.execute('VACUUM;')
conn.close()

# Remove LangGraph checkpoints
cp_dir = 'backend' if os.path.exists('backend') else '.'
for cp in ['workflow_checkpoints.db', 'workflow_checkpoints.db-shm', 'workflow_checkpoints.db-wal']:
    p = os.path.join(cp_dir, cp)
    if os.path.exists(p):
        try:
            os.remove(p)
        except Exception:
            pass

print('All cases cleared! Demo patients, payers, procedures, and base PDFs preserved.')
