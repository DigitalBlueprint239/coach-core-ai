import React, { useState, useEffect } from 'react';
import { AIProvider } from './ai-brain/AIContext';
import Dashboard from './components/Dashboard';
import ErrorBoundary from './components/common/ErrorBoundary';
import ToastManager from './components/ToastManager';
import LoadingSpinner from './components/LoadingSpinner';
import { AuthProvider } from './components/AuthProvider';
import { TeamProvider } from './contexts/TeamContext';
import { MigrationBanner } from './components/MigrationBanner';
import { OnboardingModal } from './components/OnboardingModal';
import { PWAInstallPrompt, registerServiceWorker } from './components/PWAInstallPrompt';
const SmartPlaybook = React.lazy(() => import('./components/SmartPlaybook/SmartPlaybook'));

const FirebaseTest = React.lazy(() => import('./components/FirebaseTest'));

const App: React.FC = () => {
  const [currentView] = useState<'dashboard' | 'playbook' | 'test'>('dashboard');
  const [showOnboarding, setShowOnboarding] = useState(false);

  useEffect(() => {
    // Register service worker for PWA
    registerServiceWorker();
    // A generic pre-sign-in tour. No permissions or team data are associated with this preference.
    try { setShowOnboarding(localStorage.getItem('onboardingComplete') !== 'true'); }
    catch { setShowOnboarding(true); }
  }, []);

  const handleOnboardingClose = () => {
    setShowOnboarding(false);
    try { localStorage.setItem('onboardingComplete', 'true'); }
    catch { /* Dismissing the tour must still work when storage is unavailable. */ }
  };

  const renderContent = () => {
    switch (currentView) {
      case 'dashboard':
        return <Dashboard />;
      case 'playbook':
        return (
          <React.Suspense fallback={<LoadingSpinner text="Loading Smart Playbook..." />}>
            <ErrorBoundary>
              <SmartPlaybook />
            </ErrorBoundary>
          </React.Suspense>
        );
      case 'test':
        return (
          <React.Suspense fallback={<LoadingSpinner text="Loading Firebase Test..." />}>
            <FirebaseTest />
          </React.Suspense>
        );
      default:
        return <Dashboard />;
    }
  };

  return (
    <ErrorBoundary children={
      <ToastManager>
        <AuthProvider>
          <TeamProvider>
            <AIProvider>
              <div className="min-h-screen bg-gray-50">
                <MigrationBanner />
                {renderContent()}
                <PWAInstallPrompt showOnLoad={true} />
                <OnboardingModal
                  open={showOnboarding}
                  onClose={handleOnboardingClose}
                  onComplete={handleOnboardingClose}
                />
              </div>
            </AIProvider>
          </TeamProvider>
        </AuthProvider>
      </ToastManager>
    } />
  );
};

export default App;
