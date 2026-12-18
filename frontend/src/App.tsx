import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ApprovalQueuePage } from './pages/ApprovalQueuePage';
import { ChatbotPage } from './pages/ChatbotPage';
import { DashboardPage } from './pages/DashboardPage';
import { EntitiesPage } from './pages/EntitiesPage';
import { KnowledgeBasePage } from './pages/KnowledgeBasePage';
import { LoginPage } from './pages/LoginPage';
import { SubmitKnowledgePage } from './pages/SubmitKnowledgePage';
import { ProtectedRoute } from './routes/ProtectedRoute';

function RoleHomeRedirect() {
  const { role } = useAuth();
  return <Navigate to={role === 'employee' ? '/chatbot' : '/dashboard'} replace />;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />

          <Route
            path="/dashboard"
            element={
              <ProtectedRoute allowedRoles={['owner', 'successor']}>
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/knowledge"
            element={
              <ProtectedRoute allowedRoles={['owner', 'successor']}>
                <KnowledgeBasePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/submit"
            element={
              <ProtectedRoute allowedRoles={['owner', 'successor']}>
                <SubmitKnowledgePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/approvals"
            element={
              <ProtectedRoute allowedRoles={['owner']}>
                <ApprovalQueuePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/entities"
            element={
              <ProtectedRoute allowedRoles={['owner', 'successor', 'employee']}>
                <EntitiesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/chatbot"
            element={
              <ProtectedRoute allowedRoles={['owner', 'successor', 'employee']}>
                <ChatbotPage />
              </ProtectedRoute>
            }
          />

          <Route path="/" element={<RoleHomeRedirect />} />
          <Route path="*" element={<RoleHomeRedirect />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
