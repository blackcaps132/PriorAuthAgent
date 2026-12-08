import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import CaseList from './pages/CaseList';
import CaseDetail from './pages/CaseDetail';
import PatientList from './pages/Patients/PatientList';
import PatientDetail from './pages/Patients/PatientDetail';
import PolicyExplorer from './pages/PolicyExplorer';
import Analytics from './pages/Analytics';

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
          <Route path="pending-review" element={<Navigate to="/cases?view=review" replace />} />
          <Route path="submissions" element={<Navigate to="/cases?view=submitted" replace />} />
          <Route path="appeals" element={<Navigate to="/cases?view=appeals" replace />} />
          <Route path="completed" element={<Navigate to="/cases?view=completed" replace />} />
          <Route path="audit" element={<Navigate to="/" replace />} />
          <Route path="settings" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
