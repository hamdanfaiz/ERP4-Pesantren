import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { AuthProvider } from './contexts/AuthContext.tsx';
import { OfflineSyncStatus } from './components/OfflineSyncStatus';
import { ConnectionProvider } from './contexts/ConnectionContext';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <ConnectionProvider>
        <App />
        <OfflineSyncStatus />
      </ConnectionProvider>
    </AuthProvider>
  </StrictMode>,
);
