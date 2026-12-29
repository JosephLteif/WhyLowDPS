'use client';

import { Download } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { isDesktopRuntime } from '../lib/api';
import NoticeCard from './shared/NoticeCard';
import { NotificationDockItem } from './shared/NotificationDock';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

const installPromptSeenKey = 'whylowdps_pwa_install_prompt_seen';
const firstVisitKey = 'whylowdps_first_visit_at';
const installPromptDelayMs = 24 * 60 * 60 * 1000;

/** Installing only makes sense to someone who has come back to the app. */
function isReturningVisitor() {
  const firstVisit = Number(window.localStorage.getItem(firstVisitKey));
  if (firstVisit > 0) return Date.now() - firstVisit >= installPromptDelayMs;
  window.localStorage.setItem(firstVisitKey, String(Date.now()));
  return false;
}

function isStandaloneDisplayMode() {
  return (
    (typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches) ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIosDevice() {
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}

function isSecureInstallContext() {
  const isLocalhost = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(window.location.hostname);
  return (window.location.protocol === 'https:' || isLocalhost) && window.isSecureContext !== false;
}

export default function PwaInstallPrompt() {
  const deferredPrompt = useRef<BeforeInstallPromptEvent | null>(null);
  const [available, setAvailable] = useState(false);
  const [open, setOpen] = useState(false);
  const [iosDevice, setIosDevice] = useState(false);

  useEffect(() => {
    if (
      isDesktopRuntime() ||
      isStandaloneDisplayMode() ||
      !isSecureInstallContext() ||
      window.localStorage.getItem(installPromptSeenKey) === '1' ||
      !isReturningVisitor()
    ) {
      return;
    }

    window.localStorage.setItem(installPromptSeenKey, '1');
    setOpen(true);
    setIosDevice(isIosDevice());

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      deferredPrompt.current = event as BeforeInstallPromptEvent;
      setAvailable(true);
    };
    const onAppInstalled = () => {
      deferredPrompt.current = null;
      setAvailable(false);
      setOpen(false);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  if (!open) return null;

  const dismiss = () => {
    deferredPrompt.current = null;
    setAvailable(false);
    setOpen(false);
  };

  const install = async () => {
    const promptEvent = deferredPrompt.current;
    if (!promptEvent) return;

    try {
      await promptEvent.prompt();
      await promptEvent.userChoice;
    } catch {
      // The browser owns the install dialog; close our prompt if it becomes unavailable.
    } finally {
      deferredPrompt.current = null;
      setAvailable(false);
      setOpen(false);
    }
  };

  const description = available
    ? 'Keep simulations one tap away.'
    : iosDevice
      ? 'Tap Share, then Add to Home Screen to install the app.'
      : 'Use your browser menu and choose Install WhyLowDPS.';

  return (
    <NotificationDockItem kind="prompt">
      <NoticeCard
        role="dialog"
        aria-label="Install WhyLowDPS"
        title="Install WhyLowDps as an app"
        description={description}
        icon={<Download className="h-4 w-4" strokeWidth={2} />}
        actions={
          <>
            <button type="button" onClick={dismiss} className="btn-sm">
              Not now
            </button>
            {available ? (
              <button type="button" onClick={() => void install()} className="btn-sm-accent">
                Install
              </button>
            ) : null}
          </>
        }
      />
    </NotificationDockItem>
  );
}
