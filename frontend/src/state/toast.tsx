import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

type ToastKind = 'success' | 'error' | 'info';
interface ToastItem {
  id: number;
  kind: ToastKind;
  text: string;
  exiting?: boolean;
}

const ToastContext = createContext<((kind: ToastKind, text: string) => void) | null>(null);

export function ToastProvider({
  children,
  english = false,
}: {
  children: ReactNode;
  english?: boolean;
}) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const counter = useRef(0);
  const dismiss = useCallback((id: number) => {
    setItems((previous) =>
      previous.map((item) => (item.id === id ? { ...item, exiting: true } : item)),
    );
  }, []);
  const remove = useCallback((id: number) => {
    setItems((previous) => previous.filter((item) => item.id !== id));
  }, []);
  const push = useCallback((kind: ToastKind, text: string) => {
    counter.current += 1;
    const id = counter.current;
    setItems((prev) => [...prev.slice(-3), { id, kind, text }]);
  }, []);
  const value = useMemo(() => push, [push]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((item) => (
          <ToastMessage
            key={item.id}
            item={item}
            dismiss={dismiss}
            remove={remove}
            english={english}
          />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastMessage({
  item,
  dismiss,
  remove,
  english,
}: {
  item: ToastItem;
  dismiss: (id: number) => void;
  remove: (id: number) => void;
  english: boolean;
}) {
  const { id, kind, text, exiting } = item;
  useEffect(() => {
    if (exiting) return;
    const timeout = window.setTimeout(() => dismiss(id), 6000);
    return () => window.clearTimeout(timeout);
  }, [id, exiting, dismiss]);

  return (
    <div
      className={`toast toast-${kind}`}
      data-exiting={exiting}
      aria-hidden={exiting}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget && event.animationName === 'motion-toast-out')
          remove(id);
      }}
    >
      <span aria-hidden="true">{kind === 'success' ? '✓' : kind === 'error' ? '✕' : 'ⓘ'}</span>
      <span>{text}</span>
      <button
        type="button"
        className="icon-btn"
        aria-label={english ? 'Dismiss notification' : 'Đóng thông báo'}
        disabled={exiting}
        onClick={() => dismiss(id)}
      >
        ×
      </button>
    </div>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('ToastProvider missing');
  return ctx;
}
