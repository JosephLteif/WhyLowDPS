import { useEffect } from 'react';
import NoticeCard from './NoticeCard';
import { NotificationDockItem } from './NotificationDock';

interface SimReturnNoticeProps {
  title: string;
  message?: string;
  onDismiss: () => void;
  autoDismissMs?: number;
}

export default function SimReturnNotice({
  title,
  message,
  onDismiss,
  autoDismissMs = 3500,
}: SimReturnNoticeProps) {
  useEffect(() => {
    if (autoDismissMs <= 0) return;
    const timer = window.setTimeout(() => {
      onDismiss();
    }, autoDismissMs);
    return () => window.clearTimeout(timer);
  }, [autoDismissMs, onDismiss]);

  return (
    <NotificationDockItem live>
      <NoticeCard variant="warning" title={title} description={message} onDismiss={onDismiss} />
    </NotificationDockItem>
  );
}
