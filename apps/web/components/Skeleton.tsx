import type { CSSProperties, ReactNode } from 'react';
import styles from './Skeleton.module.css';

type Tone = 'studio' | 'light' | 'onDark';

type SkeletonProps = {
  className?: string;
  style?: CSSProperties;
  tone?: Tone;
  width?: string | number;
  height?: string | number;
  round?: boolean;
};

function toneClass(tone: Tone) {
  if (tone === 'light') return styles.boneLight;
  if (tone === 'onDark') return styles.boneOnDark;
  return '';
}

/** Decorative shimmer block. Parent should expose role="status" / aria-busy. */
export default function Skeleton({
  className,
  style,
  tone = 'studio',
  width,
  height,
  round,
}: SkeletonProps) {
  return (
    <span
      aria-hidden
      className={`${styles.bone} ${toneClass(tone)} ${round ? styles.round : ''} ${className ?? ''}`}
      style={{
        width,
        height,
        ...style,
      }}
    />
  );
}

export function ExperiencesListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div
      className={styles.listRows}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Loading experiences"
    >
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={styles.listRow}>
          <Skeleton className={styles.lineLg} width={`${58 - (i % 3) * 8}%`} />
          <Skeleton className={styles.lineSm} width="7rem" />
          <Skeleton className={styles.lineSm} width={`${42 + (i % 2) * 10}%`} />
        </div>
      ))}
    </div>
  );
}

export function UsersListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div
      className={styles.listRows}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Loading users"
    >
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={styles.userRow}>
          <Skeleton round width="2rem" height="2rem" />
          <div className={styles.userText}>
            <Skeleton className={styles.line} width={`${46 - (i % 3) * 6}%`} />
            <Skeleton className={styles.lineSm} width="9rem" />
          </div>
          <Skeleton className={styles.line} width="6.5rem" height="2.1rem" />
        </div>
      ))}
    </div>
  );
}

export function TestersListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div
      className={styles.listRows}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Loading testers"
    >
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={styles.listRow}>
          <Skeleton className={styles.line} width={`${52 - (i % 3) * 7}%`} />
          <Skeleton className={styles.lineSm} width="8rem" />
          <Skeleton className={styles.lineSm} width={`${36 + (i % 2) * 8}%`} />
        </div>
      ))}
    </div>
  );
}

export function EditorSkeleton() {
  return (
    <div
      className={styles.editor}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Loading experience"
    >
      <Skeleton className={styles.lineSm} width="10rem" />
      <div className={styles.panel}>
        <Skeleton className={styles.lineLg} width="14rem" />
        <Skeleton className={styles.lineSm} width="18rem" />
      </div>
      <div className={styles.tabs}>
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className={styles.line} width="4.5rem" height="1.6rem" />
        ))}
      </div>
      <div className={styles.panel}>
        <Skeleton className={styles.line} width="8rem" />
        <div className={styles.field}>
          <Skeleton className={styles.lineSm} width="4rem" />
          <Skeleton className={styles.block} height="2.4rem" width="100%" />
        </div>
        <div className={styles.field}>
          <Skeleton className={styles.lineSm} width="5.5rem" />
          <Skeleton className={styles.block} height="2.4rem" width="100%" />
        </div>
        <div className={styles.field}>
          <Skeleton className={styles.lineSm} width="6rem" />
          <Skeleton className={styles.block} height="5rem" width="100%" />
        </div>
      </div>
    </div>
  );
}

export function BrandSkeleton() {
  return (
    <div
      className={styles.editor}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Loading brand"
    >
      <div className={styles.panel}>
        <Skeleton className={styles.lineLg} width="8rem" />
        <Skeleton className={styles.lineSm} width="22rem" />
      </div>
      <div className={styles.panel}>
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className={styles.field}>
            <Skeleton className={styles.lineSm} width={`${5 + (i % 3)}rem`} />
            <Skeleton className={styles.block} height="2.4rem" width="100%" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ShopGridSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div
      className={styles.shopGrid}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Loading products"
    >
      {Array.from({ length: cards }, (_, i) => (
        <div key={i} className={styles.shopCard}>
          <Skeleton tone="light" className={`${styles.block} ${styles.shopImage}`} />
          <div className={styles.shopBody}>
            <Skeleton tone="light" className={styles.lineLg} width={`${55 - (i % 2) * 8}%`} />
            <Skeleton tone="light" className={styles.line} width="4.5rem" />
            <Skeleton tone="light" className={styles.lineSm} width="88%" />
            <Skeleton tone="light" className={styles.lineSm} width="72%" />
            <Skeleton
              tone="light"
              className={styles.block}
              height="2.5rem"
              width="8rem"
              style={{ marginTop: '0.5rem', borderRadius: 999 }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

type ArGateSkeletonProps = {
  logo?: ReactNode;
  message?: string | null;
};

export function ArGateSkeleton({ logo, message }: ArGateSkeletonProps) {
  return (
    <div
      className={styles.gate}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={message ?? 'Loading experience'}
    >
      {logo ?? <Skeleton tone="onDark" className={styles.gateLogo} />}
      <Skeleton tone="onDark" className={styles.gateTitle} />
      <Skeleton tone="onDark" className={styles.gateLead} />
      <Skeleton tone="onDark" className={styles.gateLeadShort} />
      <Skeleton tone="onDark" className={styles.gateButton} />
      {message ? <p className={styles.gateCopy}>{message}</p> : null}
    </div>
  );
}
