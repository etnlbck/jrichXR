'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import AdminTooltip, { FieldLabel } from '@/components/AdminTooltip';
import { ExperiencesListSkeleton } from '@/components/Skeleton';
import styles from '@/app/admin/admin.module.css';
import {
  DEFAULT_EXPERIENCE_ID,
  isValidExperienceId,
  slugFromTitle,
  visitorArPath,
} from '@/lib/experience-id';
import { formatPublishedAt } from '@/lib/format';

type ExperienceIndexItem = {
  id: string;
  title: string;
  blobConfigured: boolean;
  hasDraft: boolean;
  hasPublished: boolean;
  draftVersion: string | null;
  publishedVersion: string | null;
  publishedAt: string | null;
  archived: boolean;
  archivedAt: string | null;
  brandChanged: boolean;
};

export type AdminListInitialData = {
  experiences: ExperienceIndexItem[];
  blobConfigured: boolean;
  isAdmin: boolean;
};

export default function AdminList({
  initialData,
}: {
  initialData?: AdminListInitialData;
}) {
  const router = useRouter();
  const [items, setItems] = useState<ExperienceIndexItem[]>(
    initialData?.experiences ?? []
  );
  const [blobConfigured, setBlobConfigured] = useState<boolean | null>(
    initialData ? initialData.blobConfigured : null
  );
  const [loaded, setLoaded] = useState(!!initialData);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [isAdmin, setIsAdmin] = useState(initialData?.isAdmin ?? false);
  const [title, setTitle] = useState('');
  const [id, setId] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [showSlug, setShowSlug] = useState(false);
  const [kind, setKind] = useState<'mural' | 'experience'>('mural');

  const refresh = useCallback(async () => {
    const res = await fetch('/api/admin/experiences');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to list experiences');
    setBlobConfigured(data.blobConfigured === true);
    setIsAdmin(data.isAdmin === true);
    setItems(data.experiences ?? []);
  }, []);

  useEffect(() => {
    if (initialData) return;
    let cancelled = false;
    fetch('/api/admin/experiences')
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to list experiences');
        return data;
      })
      .then((data) => {
        if (cancelled) return;
        setBlobConfigured(data.blobConfigured === true);
        setIsAdmin(data.isAdmin === true);
        setItems(data.experiences ?? []);
        setLoaded(true);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Load failed');
          setLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [initialData]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/experiences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, title, kind }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error === 'experience_exists'
            ? 'That slug already exists'
            : data.error === 'experience_archived'
              ? 'That slug is archived — restore it instead'
              : data.error === 'invalid_experience_id'
                ? 'Slug must be lowercase letters, numbers, and hyphens'
                : data.error || 'Create failed'
        );
      }
      router.push(`/admin/${data.experience.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create failed');
    } finally {
      setBusy(false);
    }
  }

  async function onArchive(experienceId: string) {
    if (!confirm(`Archive ${experienceId}? Visitors will get a 404 until you restore it.`)) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/experiences/${experienceId}/archive`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Archive failed');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Archive failed');
    } finally {
      setBusy(false);
    }
  }

  async function onRestore(experienceId: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/experiences/${experienceId}/restore`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Restore failed');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restore failed');
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(experienceId: string) {
    const typed = prompt(
      `Permanently delete ${experienceId}? This cannot be undone.\nType the slug to confirm:`
    );
    if (typed !== experienceId) {
      if (typed !== null) setError('Slug did not match — not deleted');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/experiences/${experienceId}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setBusy(false);
    }
  }

  const active = items.filter((item) => item.archived !== true);
  const archived = items.filter((item) => item.archived === true);
  const isEmpty = loaded && error === null && active.length === 0;
  const slugFieldVisible =
    showSlug || (title.trim().length > 0 && !isValidExperienceId(id));

  function onTitleChange(value: string) {
    setTitle(value);
    if (!slugEdited) setId(slugFromTitle(value));
  }

  return (
    <div className={styles.shell}>
      <div className={styles.headerRow}>
        <div>
          <h1 className={styles.brand}>Experiences</h1>
          <p className={styles.sub}>
            {isEmpty
              ? 'Name a piece, look at it in 3D, then publish to open it on a phone.'
              : isAdmin
                ? 'Studio admin — all experiences'
                : 'Your experiences — draft, publish, and create XR packages'}
          </p>
        </div>
        {!isEmpty && (
          <button
            type="button"
            className={styles.btnPrimary}
            onClick={() => {
              document
                .getElementById('new-experience')
                ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              document
                .getElementById('exp-title')
                ?.focus({ preventScroll: true });
            }}
          >
            New experience
          </button>
        )}
      </div>

      {blobConfigured === false && (
        <p className={styles.error}>
          BLOB_READ_WRITE_TOKEN unset — you can edit Untitled No. 7 in memory;
          creating, archiving, and deleting require Blob.
        </p>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      {!isEmpty && (
      <section className={styles.panel}>
        {!loaded ? (
          <ExperiencesListSkeleton />
        ) : (
          active.map((item) => (
            <div key={item.id} className={styles.listRow}>
              <Link href={`/admin/${item.id}`}>
                <strong>{item.title}</strong>
                <code>{item.id}</code>
                <span>
                  Draft {item.hasDraft ? item.draftVersion : '—'} · Published{' '}
                  {item.hasPublished ? (
                    <>
                      {item.publishedVersion}
                      {item.publishedAt && formatPublishedAt(item.publishedAt) ? (
                        <>
                          {' '}
                          ·{' '}
                          <time dateTime={item.publishedAt}>
                            {formatPublishedAt(item.publishedAt)}
                          </time>
                        </>
                      ) : null}
                    </>
                  ) : (
                    '—'
                  )}
                </span>
                {item.brandChanged && (
                  <AdminTooltip
                    about="Brand changed"
                    label="The owner’s brand profile changed since the last publish. Republish to update what visitors see."
                  >
                    <span className={styles.badge}>Brand changed — republish to apply</span>
                  </AdminTooltip>
                )}
              </Link>
              <div className={styles.listRowActions}>
                {item.hasPublished && (
                  <a
                    className={styles.btn}
                    href={visitorArPath(item.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    View live
                  </a>
                )}
                {item.id !== DEFAULT_EXPERIENCE_ID && (
                  <AdminTooltip
                    about="Archive"
                    label="Hides the piece from visitors (404) but keeps Blob files. You can restore later."
                  >
                    <button
                      type="button"
                      className={styles.btn}
                      disabled={busy || blobConfigured === false}
                      onClick={() => void onArchive(item.id)}
                    >
                      Archive
                    </button>
                  </AdminTooltip>
                )}
              </div>
            </div>
          ))
        )}
      </section>
      )}

      <section
        id="new-experience"
        className={styles.panel}
        style={{ marginTop: isEmpty ? 0 : '2rem', scrollMarginTop: '4rem' }}
      >
        <h2 className={styles.sectionTitle}>
          {isEmpty ? 'Start a piece' : 'New experience'}
        </h2>
        <p className={styles.status}>
          Starts with sample files you can replace. Swap in your model and
          marker before you publish. Visitors open it at{' '}
          <code>/e/{id || 'your-link'}</code> after you publish.
        </p>
        <form onSubmit={(e) => void onCreate(e)}>
          <fieldset className={styles.kindList}>
            <legend>What are you showing?</legend>
            <label className={styles.kindOption}>
              <input
                type="radio"
                name="exp-kind"
                value="mural"
                checked={kind === 'mural'}
                onChange={() => setKind('mural')}
              />
              <span className={styles.kindName}>Sculpture that morphs</span>
              <span className={styles.kindHint}>
                A finished form and a raw form. Tap to morph between them.
              </span>
            </label>
            <label className={styles.kindOption}>
              <input
                type="radio"
                name="exp-kind"
                value="experience"
                checked={kind === 'experience'}
                onChange={() => setKind('experience')}
              />
              <span className={styles.kindName}>Scene on a marker</span>
              <span className={styles.kindHint}>
                A marker scene without the morph.
              </span>
            </label>
          </fieldset>
          <div className={styles.field}>
            <label htmlFor="exp-title">Title</label>
            <input
              id="exp-title"
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              required
            />
          </div>
          <p className={styles.status}>
            Public link <code>/e/{id || '…'}</code>
            {!slugFieldVisible && (
              <>
                {' '}
                <button
                  type="button"
                  className={styles.textBtn}
                  onClick={() => setShowSlug(true)}
                >
                  Edit link
                </button>
              </>
            )}
          </p>
          {slugFieldVisible && (
            <div className={styles.field}>
              <FieldLabel
                htmlFor="exp-id"
                tip="URL id for /e/{slug}. Lowercase letters, numbers, and hyphens only."
              >
                Link
              </FieldLabel>
              <input
                id="exp-id"
                value={id}
                onChange={(e) => {
                  setSlugEdited(true);
                  setId(e.target.value.toLowerCase().trim());
                }}
                pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                placeholder="obsidian-altar"
                required
              />
            </div>
          )}
          <div className={styles.actions}>
            <button
              className={styles.btnPrimary}
              type="submit"
              disabled={busy || blobConfigured === false || !isValidExperienceId(id)}
            >
              {busy ? 'Creating…' : isEmpty ? 'Start this piece' : 'Create'}
            </button>
          </div>
        </form>
      </section>

      {archived.length > 0 && (
        <section className={styles.panel} style={{ marginTop: '2rem' }}>
          <h2 className={styles.sectionTitle}>Archived</h2>
          <p className={styles.status}>
            Hidden from visitors. Restore to publish again, or delete
            permanently (assets cannot be recovered).
          </p>
          {archived.map((item) => (
            <div key={item.id} className={styles.listRow}>
              <Link href={`/admin/${item.id}`}>
                <strong>{item.title}</strong>
                <code>{item.id}</code>
                <span>
                  Archived {item.archivedAt ? item.archivedAt.slice(0, 10) : ''}
                </span>
              </Link>
              <div className={styles.listRowActions}>
                <button
                  type="button"
                  className={styles.btn}
                  disabled={busy}
                  onClick={() => void onRestore(item.id)}
                >
                  Restore
                </button>
                <AdminTooltip
                  about="Delete permanently"
                  label="Removes the package and assets from Blob. This cannot be undone."
                >
                  <button
                    type="button"
                    className={styles.btnDanger}
                    disabled={busy}
                    onClick={() => void onDelete(item.id)}
                  >
                    Delete permanently
                  </button>
                </AdminTooltip>
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
