import { act, screen, waitFor } from '@testing-library/react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const nothing = vi.hoisted(() => () => ({ default: () => null }));

vi.mock('next/script', nothing);
vi.mock('@fontsource-variable/inter', () => ({}));
vi.mock('./globals.css', () => ({}));
vi.mock('next/navigation', () => ({ usePathname: () => '/' }));

vi.mock('./components/SimContext', () => ({ SimProvider: () => null }));
vi.mock('./components/AuthContext', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('./components/ActiveCharacterContext', () => ({
  ActiveCharacterProvider: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('./components/GuidedTour', () => ({
  GuidedTourProvider: ({ children }: { children: React.ReactNode }) => children,
}));
// Signed out: the guard shows the login screen instead of the app.
vi.mock('./components/DataGuard', () => ({ default: () => <div>Login screen</div> }));

vi.mock('./components/SimSharedConfig', nothing);
vi.mock('./components/Sidebar', nothing);
vi.mock('./components/TopHeader', nothing);
vi.mock('./components/CloseBehaviorPrompt', nothing);
vi.mock('./components/ChangelogPopup', nothing);
vi.mock('./components/ScrollToTopOnRouteChange', nothing);
vi.mock('./components/InitialSidebarRoute', nothing);
vi.mock('./components/MainScrollShell', nothing);
vi.mock('./components/DesktopIntegrationListener', nothing);
vi.mock('./components/DesktopRichPresence', nothing);
vi.mock('./components/CommandPalette', nothing);
vi.mock('./components/LanSessionLifecycle', nothing);
vi.mock('./components/PwaRegistration', nothing);
vi.mock('./components/PwaUpdatePrompt', nothing);
vi.mock('./components/PwaInstallPrompt', nothing);
vi.mock('./components/shared/TooltipLayer', nothing);
vi.mock('./components/SimulationActivity', nothing);
vi.mock('./components/SharedResultIntegrationListener', nothing);

// True for the update check itself, false for the listeners that need a real Tauri window.
vi.mock('./lib/api', () => ({
  isDesktopRuntime: vi.fn().mockReturnValueOnce(true).mockReturnValue(false),
}));
vi.mock('@tauri-apps/api/app', () => ({ getVersion: () => Promise.resolve('5.0.1') }));

import RootLayout from './layout';

describe('RootLayout', () => {
  let root: Root;

  beforeEach(() => {
    window.electronAPI = {
      checkForUpdate: vi.fn().mockResolvedValue({ version: '999.0.0' }),
    } as any;
    root = createRoot(document);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    delete (window as any).electronAPI;
  });

  it('offers an app update while the login screen replaces the app', async () => {
    await act(async () => root.render(<RootLayout>App</RootLayout>));

    expect(screen.getByText('Login screen')).toBeInTheDocument();
    await waitFor(() => expect(window.electronAPI?.checkForUpdate).toHaveBeenCalled());
    expect(await screen.findByText('App update')).toBeInTheDocument();
  });
});
