'use client';

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import styles from '@/app/admin/admin.module.css';

type AdminTooltipProps = {
  /** Short help sentence shown in the tip. */
  label: string;
  /** Accessible name for the “?” button (defaults to “About …” from about). */
  about?: string;
  /** Optional control to place before the tip trigger. */
  children?: ReactNode;
  className?: string;
};

const VIEW_MARGIN = 8;

function placeBubble(
  root: HTMLElement,
  bubble: HTMLElement,
  aboveClass: string,
  belowClass: string
) {
  const rootRect = root.getBoundingClientRect();
  const height = bubble.offsetHeight;
  const width = bubble.offsetWidth;
  const spaceAbove = rootRect.top - VIEW_MARGIN;
  const spaceBelow = window.innerHeight - rootRect.bottom - VIEW_MARGIN;
  const below = spaceAbove < height + 6 && spaceBelow > spaceAbove;

  bubble.classList.toggle(aboveClass, !below);
  bubble.classList.toggle(belowClass, below);

  const centerX = rootRect.left + rootRect.width / 2;
  let left = centerX - width / 2;
  let shift = 0;
  if (left < VIEW_MARGIN) shift = VIEW_MARGIN - left;
  left += shift;
  if (left + width > window.innerWidth - VIEW_MARGIN) {
    shift -= left + width - (window.innerWidth - VIEW_MARGIN);
  }
  bubble.style.setProperty('--tip-shift', `${shift}px`);
}

/**
 * Compact “?” tip for Admin Studio. Opens on hover and focus; closes on leave,
 * blur, Escape, or outside click. Flips and shifts to stay in the viewport.
 */
export default function AdminTooltip({
  label,
  about,
  children,
  className,
}: AdminTooltipProps) {
  const tipId = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const bubbleRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    function onPointerDown(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const root = rootRef.current;
    const bubble = bubbleRef.current;
    if (!root || !bubble) return;

    function place() {
      if (!rootRef.current || !bubbleRef.current) return;
      placeBubble(
        rootRef.current,
        bubbleRef.current,
        styles.tipBubbleAbove,
        styles.tipBubbleBelow
      );
    }

    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, label]);

  const ariaAbout = about ? `About ${about}` : 'More info';

  return (
    <span
      ref={rootRef}
      className={`${styles.tipRoot}${className ? ` ${className}` : ''}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      {children}
      <button
        type="button"
        className={styles.tipTrigger}
        aria-label={ariaAbout}
        aria-describedby={open ? tipId : undefined}
        aria-expanded={open}
        onFocus={() => setOpen(true)}
        onBlur={(e) => {
          if (!rootRef.current?.contains(e.relatedTarget as Node)) {
            setOpen(false);
          }
        }}
        onClick={() => setOpen(true)}
      >
        ?
      </button>
      {open ? (
        <span
          ref={bubbleRef}
          id={tipId}
          role="tooltip"
          className={`${styles.tipBubble} ${styles.tipBubbleAbove}`}
        >
          {label}
        </span>
      ) : null}
    </span>
  );
}

/** Label row with an optional tip next to the text. */
export function FieldLabel({
  children,
  tip,
  htmlFor,
}: {
  children: ReactNode;
  tip?: string;
  htmlFor?: string;
}) {
  if (!tip) {
    return htmlFor ? <label htmlFor={htmlFor}>{children}</label> : <label>{children}</label>;
  }
  return (
    <span className={styles.tipLabelRow}>
      {htmlFor ? <label htmlFor={htmlFor}>{children}</label> : <label>{children}</label>}
      <AdminTooltip label={tip} about={typeof children === 'string' ? children : undefined} />
    </span>
  );
}
