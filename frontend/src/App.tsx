import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import CaseList from './pages/CaseList';
import CaseDetail from './pages/CaseDetail';
import PatientList from './pages/Patients/PatientList';
import PatientDetail from './pages/Patients/PatientDetail';
import PolicyExplorer from './pages/PolicyExplorer';
import Analytics from './pages/Analytics';
import PendingReview from './pages/PendingReview';
import Submissions from './pages/Submissions';
import Appeals from './pages/Appeals';
import Completed from './pages/Completed';
import AuditActivity from './pages/AuditActivity';
import Settings from './pages/Settings';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="cases" element={<CaseList />} />
          <Route path="cases/:id" element={<CaseDetail />} />
          <Route path="patients" element={<PatientList />} />
          <Route path="patients/:id" element={<PatientDetail />} />
          <Route path="policies" element={<PolicyExplorer />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="pending-review" element={<PendingReview />} />
          <Route path="submissions" element={<Submissions />} />
          <Route path="appeals" element={<Appeals />} />
          <Route path="completed" element={<Completed />} />
          <Route path="audit" element={<AuditActivity />} />
          <Route path="settings" element={<Settings />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
