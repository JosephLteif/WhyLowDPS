import NoticeCard from './NoticeCard';
import { NotificationDockItem } from './NotificationDock';

type ClipboardBannerProps = {
  message: string;
  onDismiss: () => void;
};

export default function ClipboardBanner({ message, onDismiss }: ClipboardBannerProps) {
  return (
    <NotificationDockItem live>
      <NoticeCard variant="success" title={message} onDismiss={onDismiss} />
    </NotificationDockItem>
  );
}
