import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { AuthProvider } from './contexts/AuthContext.tsx';
import { OfflineSyncStatus } from './components/OfflineSyncStatus';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <App />
      <OfflineSyncStatus />
    </AuthProvider>
  </StrictMode>,
);
