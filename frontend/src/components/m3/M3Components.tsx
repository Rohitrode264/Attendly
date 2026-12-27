import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

interface M3ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'filled' | 'tonal' | 'outlined' | 'text' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  fullWidth?: boolean;
}

export const M3Button: React.FC<M3ButtonProps> = ({
  variant = 'filled',
  size = 'md',
  fullWidth = false,
  className = '',
  children,
  ...props
}) => {
  const base =
    'inline-flex items-center justify-center gap-2 font-semibold rounded-full whitespace-nowrap shrink-0 transition-all duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] active:scale-[0.96] disabled:opacity-50 disabled:pointer-events-none select-none cursor-pointer';

  const sizes = {
    sm: 'min-h-[40px] px-4.5 text-xs',
    md: 'min-h-[46px] px-6 text-sm',
    lg: 'min-h-[54px] px-7 text-base',
  };

  const variants = {
    filled: 'bg-primary text-on-primary shadow-sm hover:brightness-110',
    tonal: 'bg-secondary-container text-on-secondary-container hover:brightness-95',
    outlined: 'border border-outline text-primary bg-transparent hover:bg-primary/8',
    text: 'text-primary bg-transparent hover:bg-primary/8',
    danger: 'bg-error text-on-error shadow-sm hover:brightness-110',
  };

  return (
    <button
      className={`${base} ${sizes[size]} ${variants[variant]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
};

interface M3CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'elevated' | 'filled' | 'outlined';
}

export const M3Card: React.FC<M3CardProps> = ({
  variant = 'filled',
  className = '',
  children,
  ...props
}) => {
  const variants = {
    elevated:
      'bg-surface-container-low shadow-[0_1px_3px_rgba(0,0,0,0.06),0_6px_16px_rgba(0,0,0,0.03)] border border-outline-variant/30',
    filled: 'bg-surface-container-low',
    outlined: 'bg-surface border border-outline-variant/55',
  };

  return (
    <div className={`rounded-[28px] ${variants[variant]} ${className}`} {...props}>
      {children}
    </div>
  );
};

interface M3ChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
}

export const M3Chip: React.FC<M3ChipProps> = ({ selected = false, className = '', children, ...props }) => {
  return (
    <button
      type="button"
      className={`inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl text-xs font-semibold transition-all duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] active:scale-[0.96] cursor-pointer select-none whitespace-nowrap shrink-0 ${
        selected
          ? 'bg-secondary-container text-on-secondary-container border border-transparent shadow-2xs'
          : 'bg-surface border border-outline-variant text-on-surface-variant hover:bg-surface-container'
      } ${className}`}
      {...props}
    >
      {children}
    </button>
  );
};

interface M3InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
}

export const M3TextField: React.FC<M3InputProps> = ({ label, error, className = '', id, ...props }) => {
  const inputId = id || label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={inputId} className="text-[13px] font-medium text-on-surface-variant px-1">
        {label}
      </label>
      <input
        id={inputId}
        className={`min-h-[52px] px-4 rounded-2xl bg-surface-container-lowest border text-sm text-on-surface placeholder:text-on-surface-variant/60 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all ${
          error ? 'border-error' : 'border-outline-variant/75'
        } ${className}`}
        {...props}
      />
      {error && <span className="text-xs text-error px-1">{error}</span>}
    </div>
  );
};

interface M3BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: 'lg' | 'xl' | '2xl';
  children: React.ReactNode;
}

const MAX_WIDTH_MAP = {
  lg: 'md:max-w-lg',
  xl: 'md:max-w-xl',
  '2xl': 'md:max-w-2xl',
};

export const M3BottomSheet: React.FC<M3BottomSheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 'lg',
  children,
}) => {
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const dragStartY = useRef<number | null>(null);
  const dragStartTime = useRef<number>(0);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
      setDragY(0);
      setIsDragging(false);
      return;
    }
    if (rendered) {
      setClosing(true);
      const timer = window.setTimeout(() => {
        setRendered(false);
        setClosing(false);
        setDragY(0);
      }, 220);
      return () => window.clearTimeout(timer);
    }
  }, [open, rendered]);

  useEffect(() => {
    if (!rendered) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [rendered, onClose]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    dragStartY.current = e.clientY;
    dragStartTime.current = performance.now();
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartY.current === null) return;
    const rawDelta = e.clientY - dragStartY.current;
    if (rawDelta < 0) {
      // Rubber-band stretch resistance when pulling upward
      const resisted = -Math.min(34, Math.pow(-rawDelta, 0.72) * 0.55);
      setDragY(resisted);
    } else {
      setDragY(rawDelta);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartY.current === null) return;
    const delta = e.clientY - dragStartY.current;
    const elapsed = Math.max(1, performance.now() - dragStartTime.current);
    const velocity = delta / elapsed; // px per ms
    dragStartY.current = null;
    setIsDragging(false);

    if (delta > 110 || (delta > 40 && velocity > 0.55)) {
      onClose();
    } else {
      // Spring snap back
      setDragY(0);
    }
  };

  if (!rendered) return null;

  const dragStyle: React.CSSProperties | undefined =
    dragY !== 0 || isDragging
      ? {
          transform: `translate3d(0, ${dragY}px, 0)`,
          transition: isDragging
            ? 'none'
            : 'transform 340ms cubic-bezier(0.34, 1.56, 0.64, 1)',
        }
      : !closing
      ? {
          transition: 'transform 340ms cubic-bezier(0.34, 1.56, 0.64, 1)',
        }
      : undefined;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-end md:items-center justify-center transition-opacity duration-250 ${
        closing ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <div
        className="absolute inset-0 bg-black/45 backdrop-blur-[3px] transition-opacity duration-250"
        onClick={onClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={dragStyle}
        className={`relative z-10 w-full ${MAX_WIDTH_MAP[maxWidth]} max-h-[88vh] flex flex-col bg-surface-container-low rounded-t-[32px] md:rounded-[28px] shadow-2xl border border-outline-variant/35 overflow-hidden will-change-transform ${
          closing ? 'm3-sheet-exit' : dragY === 0 && !isDragging ? 'm3-sheet-enter' : ''
        }`}
      >
        {/* Drag Handle + Header with Touch Rubber-Band Support */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="touch-none select-none cursor-grab active:cursor-grabbing"
        >
          <div className="flex justify-center pt-3.5 pb-1.5 md:hidden">
            <div className="w-10 h-1.5 rounded-full bg-outline-variant/70" />
          </div>
          <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-outline-variant/35">
            <div>
              <h3 className="text-base sm:text-lg font-bold text-on-surface">{title}</h3>
              {subtitle && <p className="text-xs sm:text-[13px] text-on-surface-variant mt-1">{subtitle}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-high cursor-pointer transition-transform active:scale-90 shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto overscroll-contain p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>
  );
};
