import { AlertCircle, AlertTriangle, Check, Info, X } from 'lucide-react';
import {
  ToastContainer,
  cssTransition,
  type CloseButtonProps,
  type IconProps,
} from 'react-toastify';
import useTheme from '../store/theme.ts';

const ToastTransition = cssTransition({
  enter: 'kagura-toast-enter',
  exit: 'kagura-toast-exit',
  collapse: true,
  collapseDuration: 180,
});

function ToastIcon({ type, isLoading }: IconProps) {
  if (isLoading) {
    return (
      <span
        aria-hidden="true"
        className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 bg-zinc-100 border border-zinc-200/80 dark:bg-zinc-800/90 dark:border-zinc-700/80 amoled:bg-zinc-900 amoled:border-zinc-800"
      >
        <span className="w-3.5 h-3.5 rounded-full border-2 border-zinc-300 dark:border-zinc-600 border-t-rose-600 dark:border-t-rose-500 animate-spin" />
      </span>
    );
  }

  switch (type) {
    case 'success':
      return (
        <span
          aria-hidden="true"
          className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 bg-emerald-50 text-emerald-600 border border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-400 dark:border-emerald-900/70 amoled:bg-emerald-950/45 amoled:border-emerald-900/60"
        >
          <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
        </span>
      );
    case 'error':
      return (
        <span
          aria-hidden="true"
          className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 bg-rose-50 text-rose-600 border border-rose-200/80 dark:bg-rose-950/60 dark:text-rose-400 dark:border-rose-900/70 amoled:bg-rose-950/45 amoled:border-rose-900/60"
        >
          <AlertCircle className="w-3.5 h-3.5" strokeWidth={2.25} />
        </span>
      );
    case 'warning':
      return (
        <span
          aria-hidden="true"
          className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 bg-amber-50 text-amber-600 border border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-400 dark:border-amber-900/70 amoled:bg-amber-950/45 amoled:border-amber-900/60"
        >
          <AlertTriangle className="w-3.5 h-3.5" strokeWidth={2.25} />
        </span>
      );
    default:
      return (
        <span
          aria-hidden="true"
          className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 bg-zinc-100 text-zinc-700 border border-zinc-200/80 dark:bg-zinc-800/90 dark:text-zinc-200 dark:border-zinc-700/80 amoled:bg-zinc-900 amoled:text-zinc-200 amoled:border-zinc-800"
        >
          <Info className="w-3.5 h-3.5" strokeWidth={2.25} />
        </span>
      );
  }
}

function ToastCloseButton({ closeToast }: CloseButtonProps) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        closeToast(e);
      }}
      aria-label="Dismiss notification"
      className="kagura-toast-close w-6 h-6 rounded-md inline-flex items-center justify-center shrink-0 text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-500 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 amoled:text-zinc-500 amoled:hover:text-white amoled:hover:bg-zinc-900 transition-colors cursor-pointer"
    >
      <X className="w-3.5 h-3.5" aria-hidden="true" />
    </button>
  );
}

export default function AppToastContainer() {
  const { theme } = useTheme();

  return (
    <ToastContainer
      position="top-center"
      autoClose={2800}
      limit={3}
      newestOnTop
      closeOnClick
      pauseOnFocusLoss={false}
      pauseOnHover
      draggable
      transition={ToastTransition}
      theme={theme === 'light' ? 'light' : 'dark'}
      className="kagura-toast-container"
      toastClassName={(ctx) =>
        `${ctx?.defaultClassName ?? 'Toastify__toast'} kagura-toast kagura-toast--${ctx?.type ?? 'default'}`
      }
      progressClassName={(ctx) =>
        `${ctx?.defaultClassName ?? 'Toastify__progress-bar'} kagura-toast-progress kagura-toast-progress--${ctx?.type ?? 'default'}`
      }
      icon={ToastIcon}
      closeButton={ToastCloseButton}
    />
  );
}
