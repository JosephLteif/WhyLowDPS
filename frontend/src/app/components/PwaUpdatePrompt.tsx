'use client';

import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PWA_UPDATE_EVENT } from './PwaRegistration';
import NoticeCard from './shared/NoticeCard';
import { NotificationDockItem } from './shared/NotificationDock';

export default function PwaUpdatePrompt() {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    const onUpdate = () => setAvailable(true);
    window.addEventListener(PWA_UPDATE_EVENT, onUpdate);
    return () => window.removeEventListener(PWA_UPDATE_EVENT, onUpdate);
  }, []);

  if (!available) return null;

  const applyUpdate = () => {
    navigator.serviceWorker?.controller?.postMessage({ type: 'SKIP_WAITING' });
    window.location.reload();
  };

  return (
    <NotificationDockItem kind="prompt" live>
      <NoticeCard
        title="Update ready"
        description="Refresh to use the new version of WhyLowDps."
        icon={<Download className="h-4 w-4" strokeWidth={2} />}
        actions={
          <button type="button" onClick={applyUpdate} className="btn-sm-accent">
            Refresh
          </button>
        }
      />
    </NotificationDockItem>
  );
}
