'use client';

import {
  createContext,
  type CSSProperties,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { usePathname } from 'next/navigation';
import NoticeCard, { type NoticeVariant } from './NoticeCard';
import { NotificationDockItem, NotificationDockProvider } from './NotificationDock';

export type NotificationVariant = NoticeVariant;

export type NotificationAction = {
  label: string;
  onClick: () => void | Promise<void>;
};

export type NotificationOptions = {
  title: string;
  description?: ReactNode;
  variant?: NotificationVariant;
  durationMs?: number;
  icon?: ReactNode;
  action?: NotificationAction;
  href?: string;
  dedupeKey?: string;
  historyOnly?: boolean;
};

export const DEFAULT_NOTIFICATION_DURATION_MS = 6000;
export const NOTIFICATION_EXIT_ANIMATION_MS = 180;
const NOTIFICATION_HISTORY_STORAGE_KEY = 'whylowdps_notification_history';
const MAX_NOTIFICATION_HISTORY = 50;

export type NotificationHistoryItem = {
  id: string;
  title: string;
  description?: string;
  variant: NotificationVariant;
  action?: NotificationAction;
  href?: string;
  dedupeKey?: string;
  createdAt: number;
  read: boolean;
};

type NotificationRecord = {
  id: string;
  title: string;
  description?: ReactNode;
  variant: NotificationVariant;
  durationMs: number;
  icon?: ReactNode;
  action?: NotificationAction;
  href?: string;
  dedupeKey?: string;
  isExiting: boolean;
};

export type NotificationContextValue = {
  notify: (options: NotificationOptions) => string;
  dismiss: (id: string) => void;
  history: NotificationHistoryItem[];
  unreadCount: number;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  clearHistory: () => void;
};

const NotificationContext = createContext<NotificationContextValue | null>(null);

const progressColors: Record<NotificationVariant, string> = {
  default: 'bg-gold',
  success: 'bg-emerald-400',
  warning: 'bg-amber-400',
  error: 'bg-red-400',
  info: 'bg-sky-400',
};

let nextNotificationId = 0;

function createNotificationId() {
  nextNotificationId += 1;
  return `notification-${Date.now()}-${nextNotificationId}`;
}

function isNotificationVariant(value: unknown): value is NotificationVariant {
  return ['default', 'success', 'warning', 'error', 'info'].includes(value as string);
}

function simulationIdFromHref(href?: string): string | null {
  if (!href) return null;

  try {
    const target = new URL(href, window.location.origin);
    if (target.origin !== window.location.origin) return null;

    if (/^\/sim\/_\/?$/.test(target.pathname)) {
      return target.searchParams.get('id');
    }

    const match = target.pathname.match(/^\/sim\/([^/]+)\/?$/);
    return match?.[1] ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

function notificationDedupeKey(notification: NotificationHistoryItem): string {
  const simulationId = simulationIdFromHref(notification.href);
  return notification.dedupeKey || (simulationId ? `simulation:${simulationId}` : notification.id);
}

function sameNotificationTarget(href: string, currentHref: string): boolean {
  try {
    const target = new URL(href, window.location.origin);
    const current = new URL(currentHref, window.location.origin);
    if (target.origin !== current.origin) return false;
    if (`${target.pathname}${target.search}` === `${current.pathname}${current.search}`) {
      return true;
    }

    const targetSimulationId = simulationIdFromHref(href);
    const currentSimulationId = simulationIdFromHref(currentHref);
    return Boolean(targetSimulationId && targetSimulationId === currentSimulationId);
  } catch {
    return false;
  }
}

function loadNotificationHistory(): NotificationHistoryItem[] {
  try {
    const stored = JSON.parse(
      window.localStorage.getItem(NOTIFICATION_HISTORY_STORAGE_KEY) || 'null'
    );
    if (!Array.isArray(stored)) return [];

    const parsed = stored
      .filter((item) => item && typeof item.id === 'string' && typeof item.title === 'string')
      .map((item) => {
        const notification = {
          id: item.id,
          title: item.title,
          description: typeof item.description === 'string' ? item.description : undefined,
          variant: isNotificationVariant(item.variant) ? item.variant : 'default',
          href: typeof item.href === 'string' ? item.href : undefined,
          dedupeKey: typeof item.dedupeKey === 'string' ? item.dedupeKey : undefined,
          createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
          read: item.read === true,
        } satisfies NotificationHistoryItem;
        const simulationId = simulationIdFromHref(notification.href);
        return simulationId && !notification.dedupeKey
          ? { ...notification, dedupeKey: `simulation:${simulationId}` }
          : notification;
      });
    const compacted = new Map<string, NotificationHistoryItem>();
    parsed.forEach((notification) => {
      compacted.set(notificationDedupeKey(notification), notification);
    });
    return [...compacted.values()]
      .sort((left, right) => left.createdAt - right.createdAt)
      .slice(-MAX_NOTIFICATION_HISTORY);
  } catch {
    return [];
  }
}

function saveNotificationHistory(history: NotificationHistoryItem[]) {
  try {
    window.localStorage.setItem(
      NOTIFICATION_HISTORY_STORAGE_KEY,
      JSON.stringify(
        history.map(({ id, title, description, variant, href, dedupeKey, createdAt, read }) => ({
          id,
          title,
          description,
          variant,
          href,
          dedupeKey,
          createdAt,
          read,
        }))
      )
    );
  } catch {
    // Notifications remain available for the current session when storage is unavailable.
  }
}

function NotificationCard({
  notification,
  onDismiss,
  onMarkAsRead,
}: {
  notification: NotificationRecord;
  onDismiss: (id: string) => void;
  onMarkAsRead: (id: string) => void;
}) {
  useEffect(() => {
    if (notification.isExiting || notification.durationMs <= 0) return;

    const timer = window.setTimeout(() => onDismiss(notification.id), notification.durationMs);
    return () => window.clearTimeout(timer);
  }, [notification.durationMs, notification.id, notification.isExiting, onDismiss]);

  const { action } = notification;
  return (
    <NoticeCard
      role="status"
      title={notification.title}
      description={notification.description}
      variant={notification.variant}
      icon={notification.icon}
      onDismiss={() => onDismiss(notification.id)}
      className={`notification-card ${notification.isExiting ? 'notification-exit' : 'notification-enter'}`}
      style={{ '--notification-duration': `${notification.durationMs}ms` } as CSSProperties}
      actions={
        action && (
          <button
            type="button"
            onClick={() => {
              onMarkAsRead(notification.id);
              try {
                const result = action.onClick();
                if (result) void result.catch(() => undefined);
              } finally {
                onDismiss(notification.id);
              }
            }}
            className="btn-sm"
          >
            {action.label}
          </button>
        )
      }
    >
      {notification.durationMs > 0 ? (
        <div
          className={`notification-progress absolute inset-x-0 bottom-0 h-0.5 ${progressColors[notification.variant]}`}
        />
      ) : null}
    </NoticeCard>
  );
}

export function NotificationProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [history, setHistory] = useState<NotificationHistoryItem[]>([]);
  const [historyReady, setHistoryReady] = useState(false);
  const exitTimers = useRef(new Map<string, number>());
  const dedupeIds = useRef(new Map<string, string>());

  const dismiss = useCallback((id: string) => {
    if (exitTimers.current.has(id)) return;

    setNotifications((current) =>
      current.map((notification) =>
        notification.id === id ? { ...notification, isExiting: true } : notification
      )
    );

    const timer = window.setTimeout(() => {
      setNotifications((current) => current.filter((notification) => notification.id !== id));
      exitTimers.current.delete(id);
    }, NOTIFICATION_EXIT_ANIMATION_MS);
    exitTimers.current.set(id, timer);
  }, []);

  const notify = useCallback(
    (options: NotificationOptions) => {
      if (options.dedupeKey) {
        const existingId = dedupeIds.current.get(options.dedupeKey);
        if (existingId) {
          if (options.historyOnly) dismiss(existingId);
          setHistory((current) =>
            current.map((notification) =>
              notification.id === existingId
                ? {
                    ...notification,
                    description:
                      typeof options.description === 'string'
                        ? options.description
                        : notification.description,
                    action: options.action,
                    href: options.href ?? notification.href,
                  }
                : notification
            )
          );
          return existingId;
        }
      }

      const id = createNotificationId();
      const createdAt = Date.now();
      const notification: NotificationRecord = {
        id,
        title: options.title,
        description: options.description,
        variant: options.variant ?? 'default',
        durationMs: Math.max(0, options.durationMs ?? DEFAULT_NOTIFICATION_DURATION_MS),
        icon: options.icon,
        action: options.action,
        href: options.href,
        dedupeKey: options.dedupeKey,
        isExiting: false,
      };
      const historyItem: NotificationHistoryItem = {
        id,
        title: options.title,
        description: typeof options.description === 'string' ? options.description : undefined,
        variant: options.variant ?? 'default',
        action: options.action,
        href: options.href,
        dedupeKey: options.dedupeKey,
        createdAt,
        read: false,
      };

      if (!options.historyOnly) {
        setNotifications((current) => [...current, notification].slice(-4));
      }
      setHistory((current) => [...current, historyItem].slice(-MAX_NOTIFICATION_HISTORY));
      if (options.dedupeKey) dedupeIds.current.set(options.dedupeKey, id);
      return id;
    },
    [dismiss]
  );

  const markAsRead = useCallback((id: string) => {
    setHistory((current) =>
      current.map((notification) =>
        notification.id === id ? { ...notification, read: true } : notification
      )
    );
  }, []);

  const markAllAsRead = useCallback(() => {
    setHistory((current) => current.map((notification) => ({ ...notification, read: true })));
  }, []);

  const clearHistory = useCallback(() => {
    dedupeIds.current.clear();
    setHistory([]);
  }, []);

  useEffect(() => {
    setHistory((current) => {
      const stored = loadNotificationHistory();
      const merged = new Map<string, NotificationHistoryItem>();
      stored.forEach((notification) => {
        merged.set(notificationDedupeKey(notification), notification);
        if (notification.dedupeKey && !dedupeIds.current.has(notification.dedupeKey)) {
          dedupeIds.current.set(notification.dedupeKey, notification.id);
        }
      });
      current.forEach((notification) => {
        merged.set(notificationDedupeKey(notification), notification);
      });
      current.forEach((notification) => {
        if (notification.dedupeKey) dedupeIds.current.set(notification.dedupeKey, notification.id);
      });
      return [...merged.values()]
        .sort((left, right) => left.createdAt - right.createdAt)
        .slice(-MAX_NOTIFICATION_HISTORY);
    });
    setHistoryReady(true);
  }, []);

  useEffect(() => {
    if (historyReady) saveNotificationHistory(history);
  }, [history, historyReady]);

  useEffect(() => {
    if (!historyReady || !pathname) return;

    const currentSearch = window.location.search;
    const currentHref = `${pathname}${currentSearch}`;
    setHistory((current) => {
      let changed = false;
      const next = current.map((notification) => {
        if (notification.read || !notification.href) return notification;

        try {
          if (!sameNotificationTarget(notification.href, currentHref)) return notification;
        } catch {
          return notification;
        }

        changed = true;
        return { ...notification, read: true };
      });

      return changed ? next : current;
    });
  }, [history, historyReady, pathname]);

  useEffect(() => {
    const timers = exitTimers.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  const unreadCount = history.reduce(
    (count, notification) => count + (notification.read ? 0 : 1),
    0
  );

  return (
    <NotificationContext.Provider
      value={{ history, unreadCount, notify, dismiss, markAsRead, markAllAsRead, clearHistory }}
    >
      <NotificationDockProvider>
        {children}
        <NotificationDockItem live>
          {notifications.map((notification) => (
            <NotificationCard
              key={notification.id}
              notification={notification}
              onDismiss={dismiss}
              onMarkAsRead={markAsRead}
            />
          ))}
        </NotificationDockItem>
      </NotificationDockProvider>
    </NotificationContext.Provider>
  );
}

export function useNotifications(): NotificationContextValue {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within NotificationProvider');
  }
  return context;
}
