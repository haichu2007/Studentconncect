import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

export const MOTION_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function PageTransition({
  viewKey,
  children,
  className = '',
}: {
  viewKey: string;
  children: ReactNode;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={viewKey}
        initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
        transition={{ duration: prefersReduced ? 0 : 0.22, ease: MOTION_EASE }}
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

export function FadeIn({
  children,
  delay = 0,
  y = 12,
  duration = 0.28,
  className = '',
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  duration?: number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <motion.div
      initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: prefersReduced ? 0 : duration, delay: prefersReduced ? 0 : delay, ease: MOTION_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function SlideUp({
  children,
  delay = 0,
  className = '',
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <motion.div
      initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 14, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: prefersReduced ? 0 : 0.2, delay: prefersReduced ? 0 : delay, ease: MOTION_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function ScaleIn({
  children,
  delay = 0,
  className = '',
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <motion.div
      initial={prefersReduced ? { opacity: 1 } : { opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: prefersReduced ? 0 : 0.24, delay: prefersReduced ? 0 : delay, ease: MOTION_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function HoverLift({
  children,
  className = '',
  liftY = -3,
}: {
  children: ReactNode;
  className?: string;
  liftY?: number;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <motion.div
      whileHover={prefersReduced ? undefined : { y: liftY, transition: { duration: 0.18, ease: MOTION_EASE } }}
      whileTap={prefersReduced ? undefined : { scale: 0.985, transition: { duration: 0.1 } }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function ModalTransition({
  open,
  onClose,
  children,
  panelClassName = 'max-w-lg w-full',
  zIndexClass = 'z-50',
  ariaLabel,
}: {
  open: boolean;
  onClose?: () => void;
  children: ReactNode;
  panelClassName?: string;
  zIndexClass?: string;
  ariaLabel?: string;
}) {
  const prefersReduced = useReducedMotion();
  const content = (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReduced ? 0 : 0.18 }}
          className={`fixed inset-0 ${zIndexClass} bg-slate-900/55 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto`}
          onClick={(e) => {
            if (e.target === e.currentTarget && onClose) onClose();
          }}
        >
          <motion.div
            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: prefersReduced ? 0 : 0.22, ease: MOTION_EASE }}
            className={panelClassName}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
  if (typeof document !== 'undefined') {
    return createPortal(content, document.body);
  }
  return content;
}

export function DropdownTransition({
  open,
  children,
  className = '',
}: {
  open: boolean;
  children: ReactNode;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -4, scale: 0.99 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -2, transition: { duration: 0.08 } }}
          transition={{ duration: prefersReduced ? 0 : 0.14, ease: MOTION_EASE }}
          className={className}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function ToastNotification({
  message,
  tone = 'success',
}: {
  message: string | null;
  tone?: 'success' | 'error' | 'info';
}) {
  const prefersReduced = useReducedMotion();
  const toneStyle =
    tone === 'error'
      ? 'bg-rose-600 text-white'
      : tone === 'info'
        ? 'bg-slate-900 text-white'
        : 'bg-emerald-600 text-white';

  return (
    <AnimatePresence>
      {message && (
        <motion.div
          role="status"
          aria-live="polite"
          initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 16, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.97 }}
          transition={{ duration: prefersReduced ? 0 : 0.2, ease: MOTION_EASE }}
          className={`fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-50 px-4 py-2.5 rounded-2xl shadow-lg text-xs font-semibold max-w-sm ${toneStyle}`}
        >
          {message}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function SkeletonBlock({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-slate-200/75 ${className}`} aria-hidden="true" />;
}

export function TypingDots() {
  const prefersReduced = useReducedMotion();
  if (prefersReduced) {
    return (
      <span className="inline-flex items-center gap-1 px-1" aria-label="Đang nhập">
        <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
        <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
        <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-1" aria-label="Đang nhập">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="w-1.5 h-1.5 rounded-full bg-slate-400"
          animate={{ y: [0, -4, 0], opacity: [0.45, 1, 0.45] }}
          transition={{
            duration: 0.9,
            repeat: Infinity,
            delay: i * 0.16,
            ease: 'easeInOut',
          }}
        />
      ))}
    </span>
  );
}

export function AnimatedProgressBar({
  percent,
  barClassName = 'bg-gradient-to-r from-rose-500 to-teal-500',
  trackClassName = 'bg-slate-100',
}: {
  percent: number;
  barClassName?: string;
  trackClassName?: string;
}) {
  const prefersReduced = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div
      className={`h-2.5 w-full rounded-full overflow-hidden ${trackClassName}`}
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <motion.div
        className={`h-full w-full rounded-full ${barClassName}`}
        style={{ transformOrigin: 'left' }}
        initial={{ scaleX: 0 }}
        animate={{ scaleX: clamped / 100 }}
        transition={{ duration: prefersReduced ? 0 : 0.45, ease: MOTION_EASE }}
      />
    </div>
  );
}

const CONFETTI_PIECES = [
  { x: -110, y: -95, rot: -45, color: 'bg-rose-500' },
  { x: -75, y: -125, rot: 25, color: 'bg-amber-400' },
  { x: -35, y: -115, rot: -20, color: 'bg-teal-500' },
  { x: 10, y: -130, rot: 35, color: 'bg-indigo-500' },
  { x: 55, y: -120, rot: -55, color: 'bg-rose-400' },
  { x: 98, y: -100, rot: 45, color: 'bg-emerald-500' },
  { x: -95, y: 40, rot: 65, color: 'bg-sky-500' },
  { x: 105, y: 35, rot: -40, color: 'bg-amber-500' },
  { x: -60, y: 80, rot: -30, color: 'bg-teal-400' },
  { x: 65, y: 78, rot: 50, color: 'bg-rose-500' },
];

export function MatchConfetti() {
  const prefersReduced = useReducedMotion();
  if (prefersReduced) return null;
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden" aria-hidden="true">
      {CONFETTI_PIECES.map((piece, idx) => (
        <motion.span
          key={idx}
          className={`absolute w-2.5 h-2.5 rounded-sm ${piece.color}`}
          initial={{ x: 0, y: 0, scale: 0, opacity: 1, rotate: 0 }}
          animate={{
            x: piece.x,
            y: piece.y,
            scale: [0, 1.15, 0.9],
            opacity: [1, 1, 0],
            rotate: piece.rot,
          }}
          transition={{
            duration: 1.1,
            delay: idx * 0.03,
            ease: MOTION_EASE,
          }}
        />
      ))}
    </div>
  );
}
