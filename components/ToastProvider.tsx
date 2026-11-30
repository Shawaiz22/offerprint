"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type ToastKind = "success" | "error" | "info";

export interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ToastContextValue {
  showToast: (input: { kind: ToastKind; message: string }) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

let nextToastId = 1;

/** Provides accessible, polite toast notifications styled with DESIGN.md tokens. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    ({ kind, message }: { kind: ToastKind; message: string }) => {
      const id = nextToastId++;
      setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    [],
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.kind === "error" ? "alert" : "status"}
            className={`animate-enter pointer-events-auto flex items-start justify-between gap-3 rounded-[8px] border bg-sheet px-4 py-3 text-[14px] shadow-md ${
              t.kind === "error"
                ? "border-rejected text-rejected"
                : t.kind === "success"
                  ? "border-verified text-verified"
                  : "border-rule text-ink"
            }`}
          >
            <div className="flex items-start gap-2">
              <span aria-hidden="true" className="mt-0.5 font-semibold">
                {t.kind === "error" ? "✕" : t.kind === "success" ? "●" : "○"}
              </span>
              <span className="text-ink">{t.message}</span>
            </div>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss notification"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] text-muted-ink hover:bg-paper hover:text-ink"
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/** Hook to trigger a transient toast message. */
export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      showToast: () => undefined,
    };
  }
  return ctx;
}

/** Shows a toast whenever a Server Action state transitions to error or success. */
export function useActionToast(
  state: { ok: boolean; error?: { message: string }; data?: unknown } | null,
  successMessage?: string,
): void {
  const { showToast } = useToast();
  const lastStateRef = useRef<unknown>(null);

  useEffect(() => {
    if (!state || state === lastStateRef.current) {
      return;
    }
    lastStateRef.current = state;
    if (!state.ok && state.error?.message) {
      showToast({ kind: "error", message: state.error.message });
    } else if (state.ok) {
      const msg =
        successMessage ??
        (typeof state.data === "object" &&
        state.data !== null &&
        "message" in state.data &&
        typeof (state.data as { message?: unknown }).message === "string"
          ? (state.data as { message: string }).message
          : undefined);
      if (msg) {
        showToast({ kind: "success", message: msg });
      }
    }
  }, [state, successMessage, showToast]);
}
