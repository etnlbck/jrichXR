'use client';

import { upload } from '@vercel/blob/client';
import type {
  ArtistBrand,
  GalleryExperience,
  MuralNode,
  MuralNodeTrigger,
  MuralNodeType,
  PinForm,
  PinAction,
  PinStyle,
  SpatialPin,
} from '@jrichforms/experience';
import {
  assetWebPath,
  mergeBrand,
  pinColor,
  pinForm,
  supportsMorph,
} from '@jrichforms/experience';
import AdminTooltip, { FieldLabel } from '@/components/AdminTooltip';
import BrandFields from '@/components/BrandFields';
import StartChecklist from '@/components/StartChecklist';
import { EditorSkeleton } from '@/components/Skeleton';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PhoneHandoff from '@/components/PhoneHandoff';
import PinPlacer from '@/components/PinPlacer';
import PinPreview from '@/components/PinPreview';
import { assetPathname } from '@/lib/experience-store-client';
import {
  DEFAULT_EXPERIENCE_ID,
  visitorArPath,
  visitorMarkerPath,
} from '@/lib/experience-id';
import { formatPublishedAt } from '@/lib/format';
import styles from '@/app/admin/admin.module.css';
import {
  EDITOR_TABS as ALL_TABS,
  type EditorTab as Tab,
} from '@/lib/editor-tabs';
import { colorLuminance, PIN_COLOR_PRESETS } from '@/lib/pin-color';
import { newPinId, PIN_FORM_LABEL } from '@/lib/pins';
import { getPublishReadiness } from '@/lib/publish-readiness';
import { samplePieceParts } from '@/lib/sample-piece';

/** Matches the `.pinLayout` two-column breakpoint in admin.module.css. */
const SINGLE_COLUMN_QUERY = '(max-width: 899px)';

type StoreStatus = {
  blobConfigured: boolean;
  hasDraft: boolean;
  hasPublished: boolean;
  draftVersion: string | null;
  publishedVersion: string | null;
  publishedAt: string | null;
  archived: boolean;
  archivedAt: string | null;
};

const ASSET_SLOTS: Array<{
  id: string;
  label: string;
  accept: string;
  tip: string;
}> = [
  {
    id: 'finished-glb',
    label: 'Finished GLB',
    accept: '.glb,model/gltf-binary',
    tip: 'The polished form visitors see first when the marker locks.',
  },
  {
    id: 'raw-glb',
    label: 'Raw GLB',
    accept: '.glb,model/gltf-binary',
    tip: 'The guide-marked stone shown after morph. Skip for experience-kind pieces.',
  },
  {
    id: 'guide-marks',
    label: 'Guide marks PNG',
    accept: 'image/png,.png',
    tip: 'Overlay image that fades in on the raw form during morph.',
  },
  {
    id: 'narration',
    label: 'Narration MP3',
    accept: 'audio/mpeg,.mp3',
    tip: 'Audio played when the visitor first enters the raw form (if enabled).',
  },
  {
    id: 'marker-display',
    label: 'Marker / print PNG',
    accept: 'image/png,.png',
    tip: 'Printable image target visitors aim at — also used to build tracking JSON.',
  },
];

const TAB_TIPS: Record<Tab, string> = {
  overview: 'Package id, version, and how publish reaches visitors.',
  provenance: 'Title, materials, and shop links shown in the About sheet.',
  placement: 'Marker size, morph timing, and arrive animation knobs.',
  assets: 'Upload GLBs, audio, overlay, and the printable marker image.',
  nodes: 'Extra media nodes and transforms in model-local space.',
  pins: 'Hotspots on the sculpture — notes, links, and AR placement.',
  brand: 'Per-experience brand overrides and share targets.',
};

/** Core morph/marker nodes — editable transforms only, not removable. */
const LOCKED_NODE_IDS = new Set(['finished', 'raw', 'overlay']);

const WEB_AR_TRIGGERS: MuralNodeTrigger[] = [
  'onDetect',
  'tap',
  'loop',
  'proximity',
];

const ADDABLE_NODE_TYPES: Array<{
  type: MuralNodeType;
  prefix: string;
  accept: string;
  role: string;
}> = [
  {
    type: 'image',
    prefix: 'image',
    accept: 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp',
    role: 'media-image',
  },
  {
    type: 'video',
    prefix: 'video',
    accept: 'video/mp4,.mp4',
    role: 'media-video',
  },
  {
    type: 'audio',
    prefix: 'audio',
    accept: 'audio/mpeg,.mp3',
    role: 'media-audio',
  },
  {
    type: 'model',
    prefix: 'prop',
    accept: '.glb,model/gltf-binary',
    role: 'media-model',
  },
];

function newTypedNodeId(nodes: MuralNode[], prefix: string): string {
  let n = 1;
  const ids = new Set(nodes.map((node) => node.id));
  while (ids.has(`${prefix}-${n}`)) n += 1;
  return `${prefix}-${n}`;
}

export type AdminEditorInitialData = {
  experience: GalleryExperience;
  revision: string | null;
  status: StoreStatus;
  warning: string | null;
};

function initialPinView(
  experience: GalleryExperience | undefined,
  pinId: string | null
): 'finished' | 'raw' {
  if (!experience || !pinId) return 'finished';
  const pin = (experience.gallery.pins ?? []).find((p) => p.id === pinId);
  if (pin && pinForm(pin) !== 'both') return pinForm(pin) as 'finished' | 'raw';
  return 'finished';
}

export default function AdminEditor({
  experienceId,
  initialTab = 'overview',
  initialPinId = null,
  initialData,
}: {
  experienceId: string;
  initialTab?: Tab;
  initialPinId?: string | null;
  initialData?: AdminEditorInitialData;
}) {
  const router = useRouter();
  const [tab, setTabState] = useState<Tab>(initialTab);
  const [experience, setExperienceState] = useState<GalleryExperience | null>(
    initialData?.experience ?? null
  );
  const [publishOverride, setPublishOverride] = useState(false);
  /** JSON of the last loaded or saved draft; drives the unsaved indicator. */
  const [savedJson, setSavedJson] = useState<string | null>(
    initialData ? JSON.stringify(initialData.experience) : null
  );
  const [status, setStatus] = useState<StoreStatus | null>(
    initialData?.status ?? null
  );
  const [warning, setWarning] = useState<string | null>(
    initialData?.warning ?? null
  );
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(initialPinId);
  const [pinView, setPinView] = useState<'finished' | 'raw'>(() =>
    initialPinView(initialData?.experience, initialPinId)
  );
  const [modelLuminance, setModelLuminance] = useState<number | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const isSeedExperience = experienceId === DEFAULT_EXPERIENCE_ID;
  const qs = `?id=${encodeURIComponent(experienceId)}`;
  const setExperience = setExperienceState;

  /** Blob ETag of the draft this editor is based on; sent as baseRevision. */
  const revisionRef = useRef<string | null>(initialData?.revision ?? null);
  /** Another device saved the draft while this tab had unsaved edits. */
  const [conflict, setConflict] = useState(false);
  const [owner, setOwner] = useState<{
    ownerUserId: string | null;
    brand: ArtistBrand;
    viewerUserId: string;
    isAdmin: boolean;
  } | null>(null);
  const [artists, setArtists] = useState<{ id: string; label: string }[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/admin/experiences/${experienceId}/owner`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setOwner(data);
        if (!data.isAdmin) return;
        return fetch('/api/admin/users')
          .then((res) => (res.ok ? res.json() : { users: [] }))
          .then((list: { users: { id: string; name: string | null; email: string | null }[] }) => {
            if (cancelled) return;
            setArtists(list.users.map((u) => ({ id: u.id, label: u.name || u.email || u.id })));
          });
      })
      .catch(() => {
        /* brand tab falls back to platform defaults */
      });
    return () => {
      cancelled = true;
    };
  }, [experienceId]);

  async function changeOwner(ownerUserId: string) {
    if (!confirm('Change the owner? The new owner’s brand applies on the next publish.')) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/experiences/${experienceId}/owner`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownerUserId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Owner change failed');
      setOwner((prev) => (prev ? { ...prev, ownerUserId: data.ownerUserId, brand: data.brand } : prev));
      setMessage('Owner changed — publish to apply their brand');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Owner change failed');
    } finally {
      setBusy(false);
    }
  }

  const applyServerExperience = useCallback(
    (next: GalleryExperience, revision: string | null | undefined) => {
      setExperienceState(next);
      setSavedJson(JSON.stringify(next));
      if (revision !== undefined) revisionRef.current = revision;
      setConflict(false);
    },
    []
  );

  const dirty = useMemo(
    () =>
      experience !== null &&
      savedJson !== null &&
      JSON.stringify(experience) !== savedJson,
    [experience, savedJson]
  );
  const dirtyRef = useRef(dirty);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  function setTab(next: Tab) {
    setTabState(next);
    const url = `/admin/${experienceId}${next === 'overview' ? '' : `?tab=${next}`}`;
    window.history.replaceState(null, '', url);
  }

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const load = useCallback(async () => {
    const res = await fetch(`/api/admin/experience${qs}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load');
    applyServerExperience(data.experience, data.revision ?? null);
    setStatus(data.status);
    setWarning(data.warning ?? null);
  }, [qs, applyServerExperience]);

  useEffect(() => {
    if (initialData) return;
    let cancelled = false;
    fetch(`/api/admin/experience${qs}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load');
        return data;
      })
      .then((data) => {
        if (cancelled) return;
        const loaded = data.experience as GalleryExperience;
        applyServerExperience(loaded, data.revision ?? null);
        setStatus(data.status);
        setWarning(data.warning ?? null);
        const pin = (loaded.gallery.pins ?? []).find((p) => p.id === initialPinId);
        if (pin && pinForm(pin) !== 'both') setPinView(pinForm(pin) as 'finished' | 'raw');
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Load failed');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [qs, applyServerExperience, initialPinId, initialData]);

  // Pick up pins placed on a phone when the artist comes back to this tab.
  useEffect(() => {
    let inFlight = false;
    async function refresh() {
      if (document.visibilityState !== 'visible' || inFlight) return;
      if (revisionRef.current === null) return;
      inFlight = true;
      try {
        const res = await fetch(`/api/admin/experience${qs}`);
        if (!res.ok) return;
        const data = await res.json();
        if (!data.revision || data.revision === revisionRef.current) return;
        if (dirtyRef.current) {
          setConflict(true);
          return;
        }
        applyServerExperience(data.experience, data.revision);
        setStatus(data.status);
        setMessage('Updated with changes from another device');
      } catch {
        /* offline; try again on next focus */
      } finally {
        inFlight = false;
      }
    }
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [qs, applyServerExperience]);

  async function reloadLatest() {
    if (dirty && !confirm('Discard your unsaved changes and load the latest draft?')) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await load();
      setMessage('Loaded the latest draft');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Load failed');
    } finally {
      setBusy(false);
    }
  }

  /** Returns false when the save failed or hit a conflict. */
  async function save(nextExperience?: GalleryExperience): Promise<boolean> {
    const payload = nextExperience ?? experience;
    if (!payload) return false;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/experience${qs}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          experience: payload,
          baseRevision: revisionRef.current,
        }),
      });
      const data = await res.json();
      if (res.status === 409) {
        setConflict(true);
        return false;
      }
      if (!res.ok) throw new Error(data.message || data.error || 'Save failed');
      applyServerExperience(data.experience, data.revision);
      setStatus(data.status);
      setMessage('Draft saved');
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    if (!experience) return;
    if (dirty && !(await save())) return;
    const readiness = getPublishReadiness(experience);
    if (readiness.level === 'block' && !publishOverride) {
      setError(
        'Fix blocking readiness issues or check “Publish interim anyway” below.'
      );
      return;
    }
    if (readiness.level === 'warn' || (readiness.level === 'block' && publishOverride)) {
      const ok = confirm(
        `Publishing with: ${readiness.items.map((i) => i.message).join('; ')}. Continue?`
      );
      if (!ok) return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/publish${qs}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseRevision: revisionRef.current,
          readinessOverride: publishOverride,
        }),
      });
      const data = await res.json();
      if (res.status === 409) {
        if (data.error === 'readiness') {
          setError(data.message || 'Draft is not ready to publish');
          return;
        }
        setConflict(true);
        return;
      }
      if (!res.ok) throw new Error(data.message || data.error || 'Publish failed');
      applyServerExperience(data.experience, data.revision);
      setStatus(data.status);
      setPublishOverride(false);
      const when = formatPublishedAt(data.status?.publishedAt);
      setMessage(
        when
          ? `Published v${data.experience.version} on ${when}`
          : `Published v${data.experience.version}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publish failed');
    } finally {
      setBusy(false);
    }
  }

  async function seed(force = false) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/seed${qs}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Seed failed');
      applyServerExperience(data.experience, data.revision ?? null);
      setStatus(data.status);
      setMessage(
        force
          ? isSeedExperience
            ? 'Draft reset from seed'
            : 'Draft reset from template'
          : data.seeded
            ? 'Seeded draft'
            : 'Draft already present'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Seed failed');
    } finally {
      setBusy(false);
    }
  }

  async function onUpload(assetId: string, file: File) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const pathname = assetPathname(assetId, file.name, experienceId);
      await upload(pathname, file, {
        access: 'public',
        handleUploadUrl: '/api/admin/upload',
        clientPayload: JSON.stringify({ assetId, experienceId }),
      });
      await load();
      setMessage(`Uploaded ${assetId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  }

  async function archive() {
    if (
      !confirm(
        'Archive this experience? Visitors will get a 404 until you restore it.'
      )
    ) {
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
      router.push('/admin');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Archive failed');
      setBusy(false);
    }
  }

  async function restore() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/experiences/${experienceId}/restore`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Restore failed');
      setStatus(data.status);
      setMessage('Restored — visitors can see a published package again');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restore failed');
    } finally {
      setBusy(false);
    }
  }

  function updateGallery(patch: Partial<GalleryExperience['gallery']>) {
    if (!experience) return;
    setExperience({
      ...experience,
      gallery: { ...experience.gallery, ...patch },
    });
  }

  function updateNode(id: string, patch: Partial<MuralNode>) {
    if (!experience) return;
    setExperience({
      ...experience,
      nodes: experience.nodes.map((n) =>
        n.id === id ? { ...n, ...patch } : n
      ),
    });
  }

  async function addTypedNode(type: MuralNodeType) {
    if (!experience) return;
    const meta = ADDABLE_NODE_TYPES.find((t) => t.type === type);
    if (!meta) return;
    const id = newTypedNodeId(experience.nodes, meta.prefix);
    const assetId = id;
    const node: MuralNode = {
      id,
      type,
      assetId,
      position: { x: 0, y: 0.2, z: 0.05 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: type === 'model' ? 0.5 : 0.35,
      trigger: 'onDetect',
    };
    const next: GalleryExperience = {
      ...experience,
      nodes: [...experience.nodes, node],
      assets: {
        ...experience.assets,
        [assetId]: {
          role: meta.role,
          status: 'pending',
        },
      },
    };
    setExperience(next);
    const ok = await save(next);
    if (ok) setMessage(`Added ${type} node ${id} — upload its asset next`);
  }

  async function removeNode(id: string) {
    if (!experience || LOCKED_NODE_IDS.has(id)) return;
    if (!confirm(`Remove node ${id}?`)) return;
    const node = experience.nodes.find((n) => n.id === id);
    const nextAssets = { ...experience.assets };
    if (node && !ASSET_SLOTS.some((s) => s.id === node.assetId)) {
      delete nextAssets[node.assetId];
    }
    const next: GalleryExperience = {
      ...experience,
      nodes: experience.nodes.filter((n) => n.id !== id),
      assets: nextAssets,
    };
    setExperience(next);
    await save(next);
  }

  function setPins(next: SpatialPin[]) {
    updateGallery({ pins: next });
  }

  function updatePin(id: string, patch: Partial<SpatialPin>) {
    if (!experience) return;
    const pins = experience.gallery.pins ?? [];
    setPins(pins.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }

  function addPinAt(position: SpatialPin['position'], form: 'finished' | 'raw') {
    if (!experience) return;
    const pins = experience.gallery.pins ?? [];
    const id = newPinId();
    const pin: SpatialPin = {
      id,
      title: `Pin ${pins.length + 1}`,
      body: '',
      position,
      form,
    };
    setPins([...pins, pin]);
    setSelectedPinId(id);
  }

  function selectPin(id: string | null) {
    setSelectedPinId(id);
    const pin = (experience?.gallery.pins ?? []).find((p) => p.id === id);
    if (pin && pinForm(pin) !== 'both') setPinView(pinForm(pin) as 'finished' | 'raw');
  }

  /** Below the two-column breakpoint the preview sits under the 3D view. */
  function selectPinFromViewport(id: string | null) {
    selectPin(id);
    if (!id || !window.matchMedia(SINGLE_COLUMN_QUERY).matches) return;
    requestAnimationFrame(() =>
      previewRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    );
  }

  async function uploadPinAudio(pin: SpatialPin, file: File) {
    if (!experience) return;
    const audioAssetId = `pin-${pin.id}`;
    const next: GalleryExperience = {
      ...experience,
      gallery: {
        ...experience.gallery,
        pins: (experience.gallery.pins ?? []).map((p) =>
          p.id === pin.id ? { ...p, audioAssetId } : p
        ),
      },
    };
    setExperience(next);
    if (!(await save(next))) return;
    await onUpload(audioAssetId, file);
  }

  async function uploadPinImage(pin: SpatialPin, file: File) {
    if (!experience) return;
    const assetId = `pin-img-${pin.id}`;
    const next: GalleryExperience = {
      ...experience,
      assets: {
        ...experience.assets,
        [assetId]: { role: 'pin-image', status: 'pending' },
      },
    };
    setExperience(next);
    if (!(await save(next))) return;
    await onUpload(assetId, file);
  }

  if (!experience) {
    return (
      <div className={styles.shell}>
        {error ? (
          <p className={styles.status}>{error}</p>
        ) : (
          <EditorSkeleton />
        )}
      </div>
    );
  }

  const title = experience.gallery.provenance.title;
  const pins = experience.gallery.pins ?? [];
  const selectedPin = pins.find((p) => p.id === selectedPinId);
  const ownerBrand = owner?.brand ?? {};
  const pendingBrand = mergeBrand(ownerBrand, experience.gallery.brandOverrides);
  const currentPinColor = pinColor({ ...experience, brand: pendingBrand });
  const pinColorLowContrast =
    modelLuminance !== null &&
    Math.abs(colorLuminance(currentPinColor) - modelLuminance) < 0.2;
  const finishedModelUrl =
    assetWebPath(experience, 'finished-glb') ??
    (isSeedExperience ? '/assets/models/finished.glb' : null);
  const rawModelUrl =
    assetWebPath(experience, 'raw-glb') ??
    (isSeedExperience ? '/assets/models/raw.glb' : null);
  const statusText = busy
    ? 'Working…'
    : dirty
      ? 'Unsaved changes'
      : (message ?? 'All changes saved');
  const readiness = getPublishReadiness(experience);
  const sampleParts = samplePieceParts(experience);
  const published = status?.hasPublished === true;
  const TABS = ALL_TABS.filter(([id]) => {
    if (experience.kind === 'experience' && id === 'provenance') return false;
    return true;
  });
  const activeTab =
    experience.kind === 'experience' && tab === 'provenance' ? 'overview' : tab;

  return (
    <div className={styles.shell}>
      <nav className={styles.breadcrumb} aria-label="Breadcrumb">
        <Link href="/admin">Experiences</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{title}</span>
      </nav>
      <div className={styles.headerRow}>
        <div>
          <h1 className={styles.brand}>{title}</h1>
          <p className={styles.sub}>
            {experience.id} ·{' '}
            <AdminTooltip
              about="Draft"
              label="Working copy on Blob. Visitors still see the last publish until you Publish."
            >
              <span>
                Draft{' '}
                {status?.hasDraft
                  ? `v${status.draftVersion}`
                  : `v${experience.version}`}
              </span>
            </AdminTooltip>{' '}
            ·{' '}
            <AdminTooltip
              about="Published"
              label="Live visitor package at the public AR URL. Empty until the first successful Publish."
            >
              <span>
                Published{' '}
                {status?.hasPublished ? (
                  <>
                    v{status.publishedVersion}
                    {status.publishedAt && formatPublishedAt(status.publishedAt) ? (
                      <>
                        {' '}
                        ·{' '}
                        <time dateTime={status.publishedAt}>
                          {formatPublishedAt(status.publishedAt)}
                        </time>
                      </>
                    ) : null}
                  </>
                ) : (
                  '—'
                )}
              </span>
            </AdminTooltip>
            {status && !status.blobConfigured ? (
              <>
                {' '}
                ·{' '}
                <AdminTooltip
                  about="Blob missing"
                  label="BLOB_READ_WRITE_TOKEN is not set. Draft and publish need a Vercel Blob store."
                >
                  <span>Blob missing</span>
                </AdminTooltip>
              </>
            ) : null}
          </p>
        </div>
        <div className={styles.actions}>
          <AdminTooltip
            about="Look in 3D"
            label="Opens the last saved draft on this computer. Visitors see the piece on a phone after you publish."
          >
            <a className={styles.btn} href={`/admin/preview/${experienceId}`}>
              Look in 3D
            </a>
          </AdminTooltip>
          {published && (
            <AdminTooltip
              about="Open published"
              label="The live public URL. Visitors see this package, not unsaved draft edits."
            >
              <a
                className={styles.btn}
                href={visitorArPath(experienceId)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open published
              </a>
            </AdminTooltip>
          )}
          <AdminTooltip
            about="Print marker"
            label={
              sampleParts.includes('marker')
                ? 'Prints the marker image. This draft still uses the sample marker.'
                : 'Printable image target for this piece. Place it beside the work, then aim the phone at it.'
            }
          >
            <a
              className={styles.btn}
              href={visitorMarkerPath(experienceId)}
              target="_blank"
              rel="noopener noreferrer"
            >
              Print marker
            </a>
          </AdminTooltip>
        </div>
      </div>

      <div className={styles.tabs} role="tablist" aria-label="Experience sections">
        {TABS.map(([id, label]) => (
          <AdminTooltip key={id} about={label} label={TAB_TIPS[id]}>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          </AdminTooltip>
        ))}
      </div>

      {warning && <p className={styles.error}>{warning}</p>}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {status?.archived && (
        <p className={styles.error} role="status">
          This experience is archived. Visitors see a 404 until you restore it.
        </p>
      )}
      {conflict && (
        <div className={styles.notice} role="alert">
          <span>
            This draft was changed on another device, for example pins placed
            on your phone. Saving now would overwrite those changes.
          </span>
          <AdminTooltip
            about="Load latest"
            label="Reloads the draft from Blob and discards your unsaved local edits."
          >
            <button
              type="button"
              className={styles.btn}
              disabled={busy}
              onClick={() => void reloadLatest()}
            >
              Load latest
            </button>
          </AdminTooltip>
        </div>
      )}

      {activeTab === 'overview' && (
        <section className={styles.panel}>
          <h2 className={styles.sectionTitle}>Overview</h2>
          <StartChecklist
            experienceId={experience.id}
            published={published}
            publicPath={visitorArPath(experience.id)}
            dirty={dirty}
            displayName={owner?.brand.displayName ?? null}
            brandLoaded={owner !== null}
            parts={sampleParts}
            isSeed={experience.id === DEFAULT_EXPERIENCE_ID}
            onOpenAssets={() => setTab('assets')}
          />
          <p className={styles.status}>
            Publish copies the draft to the visitor WebAR package (Blob). Aura
            Lenses still uses prepare-lenses / external API.
          </p>
          {experience.placement ? (
            <p className={styles.status} role="note">
              placement: <code>{experience.placement}</code> — WebAR: not
              supported yet (marker image target only).
            </p>
          ) : null}
          {experience.personOcclusion ? (
            <p className={styles.status} role="note">
              personOcclusion — WebAR: not supported yet.
            </p>
          ) : null}
          {experience.marker.trackingAssetId || experience.marker.mindAssetId ? (
            <p className={styles.status} role="note">
              marker trackingAssetId / mindAssetId — WebAR: not used (8th Wall
              image target JSON drives tracking).
            </p>
          ) : null}
          {experience.nodes.some(
            (n) => n.platforms != null || n.androidAssetId != null
          ) ? (
            <p className={styles.status} role="note">
              Node platforms / androidAssetId — WebAR: ignored (web paths
              only).
            </p>
          ) : null}
          <div className={styles.actions}>
            {isSeedExperience && (
              <button
                type="button"
                className={styles.btn}
                disabled={busy}
                onClick={() => void seed(false)}
              >
                Seed if empty
              </button>
            )}
            <a
              className={styles.btn}
              href={`data:application/json,${encodeURIComponent(JSON.stringify(experience, null, 2))}`}
              download={`${experience.id}-draft.json`}
            >
              Export JSON
            </a>
          </div>

          <div className={styles.dangerZone}>
            <h3 className={styles.sectionTitle}>Danger zone</h3>
            <p className={styles.status}>
              {isSeedExperience
                ? 'Reset replaces the draft with the repo seed.'
                : 'Reset replaces the draft with a fresh template clone. Archive hides the piece from visitors.'}
            </p>
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.btnDanger}
                disabled={busy}
                onClick={() => {
                  const ok = confirm(
                    isSeedExperience
                      ? 'Replace draft with repo seed?'
                      : 'Replace draft with a fresh template clone?'
                  );
                  if (ok) void seed(true);
                }}
              >
                {isSeedExperience ? 'Reset from seed' : 'Reset from template'}
              </button>
              {!isSeedExperience && status?.archived !== true && (
                <button
                  type="button"
                  className={styles.btnDanger}
                  disabled={busy}
                  onClick={() => void archive()}
                >
                  Archive
                </button>
              )}
              {!isSeedExperience && status?.archived === true && (
                <button
                  type="button"
                  className={styles.btnPrimary}
                  disabled={busy}
                  onClick={() => void restore()}
                >
                  Restore
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {activeTab === 'provenance' && (
        <section className={styles.panel}>
          <h2 className={styles.sectionTitle}>Provenance & shop</h2>
          <div className={styles.field}>
            <label>Gate title</label>
            <input
              value={experience.gallery.title}
              onChange={(e) => updateGallery({ title: e.target.value })}
            />
          </div>
          <div className={styles.field}>
            <label>Piece title</label>
            <input
              value={experience.gallery.provenance.title}
              onChange={(e) =>
                updateGallery({
                  provenance: {
                    ...experience.gallery.provenance,
                    title: e.target.value,
                  },
                })
              }
            />
          </div>
          <div className={styles.field}>
            <label>Material</label>
            <input
              value={experience.gallery.provenance.material}
              onChange={(e) =>
                updateGallery({
                  provenance: {
                    ...experience.gallery.provenance,
                    material: e.target.value,
                  },
                })
              }
            />
          </div>
          <div className={styles.row}>
            <div className={styles.field}>
              <label>Dimensions</label>
              <input
                value={experience.gallery.provenance.dimensions}
                onChange={(e) =>
                  updateGallery({
                    provenance: {
                      ...experience.gallery.provenance,
                      dimensions: e.target.value,
                    },
                  })
                }
              />
            </div>
            <div className={styles.field}>
              <label>Year</label>
              <input
                value={experience.gallery.provenance.year}
                onChange={(e) =>
                  updateGallery({
                    provenance: {
                      ...experience.gallery.provenance,
                      year: e.target.value,
                    },
                  })
                }
              />
            </div>
          </div>
          <div className={styles.field}>
            <label>Exhibition</label>
            <input
              value={experience.gallery.provenance.exhibition}
              onChange={(e) =>
                updateGallery({
                  provenance: {
                    ...experience.gallery.provenance,
                    exhibition: e.target.value,
                  },
                })
              }
            />
          </div>
          <div className={styles.field}>
            <label>Shopify experience slug</label>
            <input
              value={experience.gallery.shop.experienceSlug}
              onChange={(e) =>
                updateGallery({
                  shop: {
                    ...experience.gallery.shop,
                    experienceSlug: e.target.value,
                  },
                })
              }
            />
          </div>
          <div className={styles.field}>
            <label>Shop path</label>
            <input
              value={experience.gallery.shop.shopPath}
              onChange={(e) =>
                updateGallery({
                  shop: {
                    ...experience.gallery.shop,
                    shopPath: e.target.value,
                  },
                })
              }
            />
          </div>
          <div className={styles.field}>
            <label>Acquire / inquire URL</label>
            <input
              value={experience.gallery.shop.acquireUrl}
              onChange={(e) =>
                updateGallery({
                  shop: {
                    ...experience.gallery.shop,
                    acquireUrl: e.target.value,
                  },
                })
              }
            />
          </div>
        </section>
      )}

      {activeTab === 'placement' && (
        <section className={styles.panel}>
          <h2 className={styles.sectionTitle}>
            {supportsMorph(experience) ? 'Placement & morph' : 'Placement'}
          </h2>
          {experience.placement ? (
            <p className={styles.status} role="note">
              Package placement <code>{experience.placement}</code> is stored
              for Lenses — WebAR always uses the image marker.
            </p>
          ) : null}
          <div className={styles.field}>
            <FieldLabel tip="Real-world width of the printed marker edge-to-edge. Measure after printing and update if it differs.">
              physicalWidthM (meters)
            </FieldLabel>
            <input
              type="number"
              step="0.01"
              min="0.01"
              max="2"
              value={experience.marker.physicalWidthM}
              onChange={(e) =>
                setExperience({
                  ...experience,
                  marker: {
                    ...experience.marker,
                    physicalWidthM: Number(e.target.value),
                  },
                })
              }
            />
          </div>
          {supportsMorph(experience) ? (
            <div className={styles.row}>
              <div className={styles.field}>
                <label>Morph duration (ms)</label>
                <input
                  type="number"
                  value={experience.gallery.morph.durationMs}
                  onChange={(e) =>
                    updateGallery({
                      morph: {
                        ...experience.gallery.morph,
                        durationMs: Number(e.target.value),
                      },
                    })
                  }
                />
              </div>
              <div className={styles.field}>
                <label>Overlay fade (ms)</label>
                <input
                  type="number"
                  value={experience.gallery.morph.overlayFadeMs}
                  onChange={(e) =>
                    updateGallery({
                      morph: {
                        ...experience.gallery.morph,
                        overlayFadeMs: Number(e.target.value),
                      },
                    })
                  }
                />
              </div>
            </div>
          ) : null}
          <div className={styles.row}>
            <div className={styles.field}>
              <label htmlFor="reveal-densify">Arrive densify (ms)</label>
              <input
                id="reveal-densify"
                type="number"
                min={400}
                max={3000}
                step={50}
                value={experience.gallery.reveal?.densifyMs ?? 1000}
                onChange={(e) =>
                  updateGallery({
                    reveal: {
                      ...experience.gallery.reveal,
                      densifyMs: Number(e.target.value),
                    },
                  })
                }
              />
            </div>
            <div className={styles.field}>
              <label htmlFor="reveal-scatter">Arrive scatter (0.15–1.2)</label>
              <input
                id="reveal-scatter"
                type="number"
                min={0.15}
                max={1.2}
                step={0.05}
                value={experience.gallery.reveal?.scatterFactor ?? 0.55}
                onChange={(e) =>
                  updateGallery({
                    reveal: {
                      ...experience.gallery.reveal,
                      scatterFactor: Number(e.target.value),
                    },
                  })
                }
              />
            </div>
          </div>
          <p className={styles.status}>
            Longer densify / higher scatter can feel richer but may jank on
            mid-range phones.
          </p>
          <div className={styles.field}>
            <label>
              <input
                type="checkbox"
                checked={experience.gallery.reveal?.haptics === true}
                onChange={(e) =>
                  updateGallery({
                    reveal: {
                      ...experience.gallery.reveal,
                      haptics: e.target.checked,
                    },
                  })
                }
              />{' '}
              Arrive haptics (vibration when supported)
            </label>
          </div>
          <div className={styles.field}>
            <label htmlFor="reveal-sting">Arrive sting URL (optional)</label>
            <input
              id="reveal-sting"
              type="url"
              placeholder="https://…blob…/sting.mp3"
              value={experience.gallery.reveal?.stingUrl ?? ''}
              onChange={(e) =>
                updateGallery({
                  reveal: {
                    ...experience.gallery.reveal,
                    stingUrl: e.target.value || undefined,
                  },
                })
              }
            />
          </div>
          <div className={styles.assetRow}>
            <strong>Arrive sting audio</strong>
            <label className={styles.btn}>
              Upload MP3
              <input
                type="file"
                accept="audio/mpeg,.mp3"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file || !experience) return;
                  void (async () => {
                    const assetId = 'arrive-sting';
                    const next = {
                      ...experience,
                      assets: {
                        ...experience.assets,
                        [assetId]: { role: 'arrive-sting', status: 'pending' },
                      },
                    };
                    setExperience(next);
                    if (!(await save(next))) return;
                    await onUpload(assetId, file);
                  })();
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          <div className={styles.field}>
            <label>
              <input
                type="checkbox"
                checked={experience.gallery.usePlaceholderCube}
                onChange={(e) =>
                  updateGallery({ usePlaceholderCube: e.target.checked })
                }
              />{' '}
              Use placeholder cube
            </label>{' '}
            <AdminTooltip
              about="Use placeholder cube"
              label="Shows a stand-in cube instead of GLBs. Blocks normal publish until turned off."
            />
            {experience.gallery.usePlaceholderCube && (
              <p className={styles.status}>
                Draft not publish-ready — visitors will see a cube stand-in.
              </p>
            )}
          </div>
          {experience.personOcclusion ? (
            <p className={styles.status} role="note">
              personOcclusion is set on this experience — WebAR: not supported
              yet.
            </p>
          ) : null}
          <div className={styles.field}>
            <label>
              <input
                type="checkbox"
                checked={experience.gallery.audio.unlockOnBegin}
                onChange={(e) =>
                  updateGallery({
                    audio: {
                      ...experience.gallery.audio,
                      unlockOnBegin: e.target.checked,
                    },
                  })
                }
              />{' '}
              Unlock audio on Begin
            </label>
          </div>
          <div className={styles.field}>
            <label>
              <input
                type="checkbox"
                checked={experience.gallery.audio.playOnFirstEnterRaw}
                onChange={(e) =>
                  updateGallery({
                    audio: {
                      ...experience.gallery.audio,
                      playOnFirstEnterRaw: e.target.checked,
                    },
                  })
                }
              />{' '}
              Play narration on first enter raw
            </label>
          </div>
        </section>
      )}

      {activeTab === 'assets' && (
        <section className={styles.panel}>
          <h2 className={styles.sectionTitle}>Assets</h2>
          <p className={styles.status}>
            Max GLB {(experience.gallery.maxGlbBytes / (1024 * 1024)).toFixed(0)}{' '}
            MB. Uploads go to public Vercel Blob and update draft webPath.
          </p>
          {pins.length > 0 && (
            <p className={styles.notice}>
              This experience has {pins.length} pin{pins.length === 1 ? '' : 's'}.
              Pins are stored relative to the model, so a replacement GLB should
              keep the same origin and scale or the pins will float off the
              surface. Check them on the Pins tab after uploading.
            </p>
          )}
          {ASSET_SLOTS.filter((slot) => {
            if (
              experience.kind === 'experience' &&
              (slot.id === 'raw-glb' || slot.id === 'guide-marks')
            ) {
              return false;
            }
            return true;
          }).map((slot) => {
            const meta = experience.assets[slot.id];
            return (
              <div key={slot.id} className={styles.assetRow}>
                <AdminTooltip about={slot.label} label={slot.tip}>
                  <strong>{slot.label}</strong>
                </AdminTooltip>
                <label className={styles.btn}>
                  Upload
                  <input
                    type="file"
                    accept={slot.accept}
                    hidden
                    disabled={busy}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void onUpload(slot.id, file);
                      e.target.value = '';
                    }}
                  />
                </label>
                <code>{meta?.webPath || meta?.contentPath || '—'}</code>
                {meta?.interim ? (
                  <AdminTooltip
                    about="interim"
                    label="Stand-in file. Publish readiness treats this as incomplete until you replace it."
                  >
                    <span>interim</span>
                  </AdminTooltip>
                ) : null}
                {meta?.status === 'pending' ? (
                  <AdminTooltip
                    about="pending"
                    label="Asset is marked pending (for example a USDZ twin not ready yet)."
                  >
                    <span>pending</span>
                  </AdminTooltip>
                ) : null}
              </div>
            );
          })}
        </section>
      )}

      {activeTab === 'nodes' && (
        <section className={styles.panel}>
          <h2 className={styles.sectionTitle}>Nodes</h2>
          <p className={styles.status}>
            WebAR drives finished/raw GLB
            {supportsMorph(experience) ? ' (morph)' : ''}, overlay, pins, and
            extra image / video / audio / model nodes. Proximity uses coarse
            camera distance (approximate).
          </p>
          <p className={styles.status}>
            Kind: <code>{experience.kind}</code>
            {supportsMorph(experience)
              ? ' — sculpture morph enabled'
              : ' — generic experience (no morph chrome)'}
          </p>
          {experience.personOcclusion ? (
            <p className={styles.status} role="note">
              personOcclusion — WebAR: not supported yet.
            </p>
          ) : null}
          <div className={styles.actions}>
            {ADDABLE_NODE_TYPES.map((t) => (
              <button
                key={t.type}
                type="button"
                className={styles.btn}
                disabled={busy}
                onClick={() => void addTypedNode(t.type)}
              >
                Add {t.type}
              </button>
            ))}
          </div>
          {experience.nodes.map((node) => {
            const locked = LOCKED_NODE_IDS.has(node.id);
            const addable = ADDABLE_NODE_TYPES.find((t) => t.type === node.type);
            const modelMorph =
              (node.type === 'model' || node.type === 'gltf') && locked;
            const runtimeSupported = Boolean(addable) || modelMorph;
            const assetUrl = assetWebPath(experience, node.assetId);
            return (
              <div key={node.id} className={styles.panel}>
                <strong>
                  {node.id} · {node.type}
                  {node.trigger ? ` · ${node.trigger}` : ''}
                </strong>
                {!runtimeSupported ? (
                  <p className={styles.status} role="note">
                    {node.type} — WebAR: not supported yet (inspect only).
                  </p>
                ) : null}
                {addable && !assetUrl ? (
                  <p className={styles.status} role="note">
                    Upload an asset for <code>{node.assetId}</code> before
                    publishing.
                  </p>
                ) : null}
                {!locked && addable ? (
                  <div className={styles.field}>
                    <FieldLabel
                      htmlFor={`node-trigger-${node.id}`}
                      tip="onDetect: when the marker locks. tap: visitor tap. loop: continuous. proximity: coarse camera distance."
                    >
                      Trigger
                    </FieldLabel>
                    <select
                      id={`node-trigger-${node.id}`}
                      value={node.trigger ?? 'onDetect'}
                      onChange={(e) =>
                        updateNode(node.id, {
                          trigger: e.target.value as MuralNodeTrigger,
                        })
                      }
                    >
                      {WEB_AR_TRIGGERS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
                {addable ? (
                  <div className={styles.field}>
                    <label htmlFor={`node-upload-${node.id}`}>
                      Asset ({node.assetId})
                    </label>
                    <input
                      id={`node-upload-${node.id}`}
                      type="file"
                      accept={addable.accept}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void onUpload(node.assetId, file);
                      }}
                    />
                    {assetUrl ? (
                      <p className={styles.status}>
                        Current:{' '}
                        <a href={assetUrl} target="_blank" rel="noreferrer">
                          view
                        </a>
                      </p>
                    ) : null}
                  </div>
                ) : null}
                <div className={styles.row}>
                  {(['x', 'y', 'z'] as const).map((axis) => (
                    <div key={axis} className={styles.field}>
                      <FieldLabel tip="Offset in model-local meters relative to the GLB root (before marker placement).">
                        pos.{axis}
                      </FieldLabel>
                      <input
                        type="number"
                        step="0.01"
                        value={node.position[axis]}
                        onChange={(e) =>
                          updateNode(node.id, {
                            position: {
                              ...node.position,
                              [axis]: Number(e.target.value),
                            },
                          })
                        }
                      />
                    </div>
                  ))}
                </div>
                <div className={styles.field}>
                  <FieldLabel tip="Uniform scale multiplier on the node’s asset.">
                    scale (number)
                  </FieldLabel>
                  <input
                    type="number"
                    step="0.01"
                    value={
                      typeof node.scale === 'number'
                        ? node.scale
                        : (node.scale?.x ?? 1)
                    }
                    onChange={(e) =>
                      updateNode(node.id, { scale: Number(e.target.value) })
                    }
                  />
                </div>
                {!locked ? (
                  <div className={styles.actions}>
                    <button
                      type="button"
                      className={styles.btn}
                      disabled={busy}
                      onClick={() => void removeNode(node.id)}
                    >
                      Remove
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </section>
      )}

      {activeTab === 'pins' && (
        <section className={styles.panel}>
          <h2 className={styles.sectionTitle}>Spatial pins</h2>
          <p className={styles.status}>
            Pins stick to the model in WebAR. Tap a pin to open its note.
            Save the draft from the bar below when you are done placing.
          </p>
          <div className={styles.actions}>
            <AdminTooltip
              about="Form shown"
              label="Which morph form the placer preview shows. Raw needs a Raw GLB uploaded."
            >
              <div className={styles.segmented} role="group" aria-label="Form shown">
                {(['finished', 'raw'] as const).map((form) => (
                  <button
                    key={form}
                    type="button"
                    aria-pressed={pinView === form}
                    disabled={form === 'raw' && !rawModelUrl}
                    onClick={() => setPinView(form)}
                  >
                    {form === 'finished' ? 'Finished' : 'Raw'}
                  </button>
                ))}
              </div>
            </AdminTooltip>
            <AdminTooltip
              about="Place in AR"
              label="Opens the phone placer so you can put pins on the live tracked model."
            >
              <a className={styles.btn} href={`/admin/place/${experienceId}`}>
                Place in AR
              </a>
            </AdminTooltip>
          </div>
          <div className={styles.field}>
            <label id="pin-color-label" htmlFor="pin-color-custom">
              Pin color
            </label>
            <div
              className={styles.swatches}
              role="group"
              aria-labelledby="pin-color-label"
            >
              {PIN_COLOR_PRESETS.map((preset) => (
                <button
                  key={preset.hex}
                  type="button"
                  className={styles.swatch}
                  style={{ background: preset.hex }}
                  aria-label={preset.label}
                  title={preset.label}
                  aria-pressed={currentPinColor === preset.hex}
                  onClick={() => updateGallery({ pinColor: preset.hex })}
                />
              ))}
              <input
                id="pin-color-custom"
                type="color"
                className={styles.swatchCustom}
                value={currentPinColor}
                aria-label="Custom pin color"
                onChange={(e) =>
                  updateGallery({ pinColor: e.target.value.toLowerCase() })
                }
              />
              <AdminTooltip
                about="Default pin color"
                label="Clears the custom color so pins use the automatic contrast color for the model."
              >
                <button
                  type="button"
                  className={styles.btn}
                  disabled={experience.gallery.pinColor === undefined}
                  onClick={() => updateGallery({ pinColor: undefined })}
                >
                  Default
                </button>
              </AdminTooltip>
            </div>
            {pinColorLowContrast && (
              <p className={styles.status}>
                This color may be hard to see on the model. The outline
                helps, but a lighter or darker color will stand out more.
              </p>
            )}
          </div>
          <PhoneHandoff experienceId={experienceId} />
          <div className={styles.pinLayout}>
            <PinPlacer
              pinColor={currentPinColor}
              onModelLuminance={setModelLuminance}
              modelUrl={finishedModelUrl}
              rawModelUrl={rawModelUrl}
              dracoDecoderPath={experience.gallery.dracoDecoderPath}
              pins={pins}
              selectedId={selectedPinId}
              showing={pinView}
              onSelect={selectPinFromViewport}
              onAddPin={addPinAt}
              onMovePin={(id, position) => updatePin(id, { position })}
            />
            <div className={styles.panel}>
              {pins.length > 0 && (
                <div className={styles.pinList}>
                  {pins.map((pin) => (
                    <button
                      key={pin.id}
                      type="button"
                      className={styles.pinListButton}
                      data-active={selectedPinId === pin.id}
                      onClick={() => selectPin(pin.id)}
                    >
                      {pin.title || pin.id}
                      <span className={styles.pinFormTag}>
                        {PIN_FORM_LABEL[pinForm(pin)]}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {!selectedPin && (
                <p className={styles.status}>
                  Click or tap the model to add a pin, or pick one from the list.
                </p>
              )}
              {selectedPin && (
                <>
                  <PinPreview
                    ref={previewRef}
                    pinId={selectedPin.id}
                    title={selectedPin.title}
                    body={selectedPin.body}
                    audioUrl={
                      selectedPin.audioAssetId
                        ? assetWebPath(experience, selectedPin.audioAssetId) || null
                        : null
                    }
                  />
                  <div className={styles.field}>
                    <label>Title</label>
                    <input
                      value={selectedPin.title}
                      onChange={(e) =>
                        updatePin(selectedPin.id, { title: e.target.value })
                      }
                    />
                  </div>
                  <div className={styles.field}>
                    <FieldLabel
                      htmlFor="pin-form"
                      tip="Which morph form shows this pin: finished, raw, or both."
                    >
                      Shows on
                    </FieldLabel>
                    <select
                      id="pin-form"
                      value={pinForm(selectedPin)}
                      onChange={(e) =>
                        updatePin(selectedPin.id, {
                          form: e.target.value as PinForm,
                        })
                      }
                    >
                      <option value="finished">Finished</option>
                      <option value="raw">Raw</option>
                      <option value="both">Both</option>
                    </select>
                  </div>
                  <div className={styles.field}>
                    <FieldLabel
                      htmlFor="pin-style"
                      tip="Dot opens a note sheet. CTA is a labeled overlay button with a tap action."
                    >
                      Style
                    </FieldLabel>
                    <select
                      id="pin-style"
                      value={selectedPin.style === 'cta' ? 'cta' : 'dot'}
                      onChange={(e) =>
                        updatePin(selectedPin.id, {
                          style: e.target.value as PinStyle,
                        })
                      }
                    >
                      <option value="dot">Dot (note)</option>
                      <option value="cta">CTA overlay button</option>
                    </select>
                  </div>
                  {selectedPin.style === 'cta' ? (
                    <div className={styles.field}>
                      <FieldLabel
                        htmlFor="pin-action"
                        tip="What happens when the visitor taps this CTA pin."
                      >
                        When tapped
                      </FieldLabel>
                      <select
                        id="pin-action"
                        value={selectedPin.action ?? 'link'}
                        onChange={(e) =>
                          updatePin(selectedPin.id, {
                            action: e.target.value as PinAction,
                          })
                        }
                      >
                        <option value="link">Open link in a new tab</option>
                        <option value="video">Play video in a popover</option>
                        <option value="form">Contact form popover</option>
                      </select>
                    </div>
                  ) : null}
                  <div className={styles.field}>
                    <label>Body</label>
                    <textarea
                      value={selectedPin.body}
                      onChange={(e) =>
                        updatePin(selectedPin.id, { body: e.target.value })
                      }
                    />
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="pin-href">
                      {selectedPin.action === 'video'
                        ? 'Video URL (YouTube)'
                        : selectedPin.action === 'form'
                          ? 'Send form to (mailto:you@example.com)'
                          : 'Link URL (optional)'}
                    </label>
                    <input
                      id="pin-href"
                      type="url"
                      placeholder="https://"
                      value={selectedPin.href ?? ''}
                      onChange={(e) =>
                        updatePin(selectedPin.id, {
                          href: e.target.value || undefined,
                        })
                      }
                    />
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="pin-cta">Link button label</label>
                    <input
                      id="pin-cta"
                      value={selectedPin.ctaLabel ?? ''}
                      placeholder="Learn more"
                      onChange={(e) =>
                        updatePin(selectedPin.id, {
                          ctaLabel: e.target.value || undefined,
                        })
                      }
                    />
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="pin-image">Image URL (optional)</label>
                    <input
                      id="pin-image"
                      type="url"
                      placeholder="https://…blob.vercel-storage.com/…"
                      value={selectedPin.imageUrl ?? ''}
                      onChange={(e) =>
                        updatePin(selectedPin.id, {
                          imageUrl: e.target.value || undefined,
                        })
                      }
                    />
                  </div>
                  <div className={styles.assetRow}>
                    <strong>Pin image</strong>
                    <label className={styles.btn}>
                      Upload image
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                        hidden
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void uploadPinImage(selectedPin, file);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {selectedPin.imageUrl ? (
                      <button
                        type="button"
                        className={styles.btn}
                        onClick={() =>
                          updatePin(selectedPin.id, { imageUrl: undefined })
                        }
                      >
                        Clear
                      </button>
                    ) : null}
                  </div>
                  <div className={styles.row}>
                    {(['x', 'y', 'z'] as const).map((axis) => (
                      <div key={axis} className={styles.field}>
                        <label>pos.{axis}</label>
                        <input
                          type="number"
                          step="0.001"
                          value={selectedPin.position[axis]}
                          onChange={(e) =>
                            updatePin(selectedPin.id, {
                              position: {
                                ...selectedPin.position,
                                [axis]: Number(e.target.value),
                              },
                            })
                          }
                        />
                      </div>
                    ))}
                  </div>
                  <div className={styles.assetRow}>
                    <strong>Pin audio</strong>
                    <label className={styles.btn}>
                      Upload MP3
                      <input
                        type="file"
                        accept="audio/mpeg,.mp3"
                        hidden
                        disabled={busy}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void uploadPinAudio(selectedPin, file);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <code>
                      {selectedPin.audioAssetId
                        ? assetWebPath(experience, selectedPin.audioAssetId) ||
                          '—'
                        : '—'}
                    </code>
                  </div>
                  <div className={styles.actions}>
                    <button
                      type="button"
                      className={styles.btnDanger}
                      disabled={busy}
                      onClick={() => {
                        setPins(pins.filter((p) => p.id !== selectedPin.id));
                        setSelectedPinId(null);
                      }}
                    >
                      Delete pin
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </section>
      )}

      {activeTab === 'brand' && (
        <section className={styles.panel}>
          <h2 className={styles.sectionTitle}>Brand overrides</h2>
          <p className={styles.status}>
            This experience uses the owner’s{' '}
            <Link href="/admin/brand">brand profile</Link>. Anything set here
            replaces the profile for this experience only. Changes reach visitors
            when you publish.
          </p>
          {owner?.isAdmin && !isSeedExperience && artists.length > 0 && (
            <div className={styles.field} style={{ maxWidth: '22rem' }}>
              <FieldLabel
                htmlFor="owner-artist"
                tip="Whose brand profile this experience inherits. Publish after changing so visitors get their brand."
              >
                Owner
              </FieldLabel>
              <select
                id="owner-artist"
                value={owner.ownerUserId ?? ''}
                disabled={busy}
                onChange={(e) => e.target.value && void changeOwner(e.target.value)}
              >
                {owner.ownerUserId === null && <option value="">No owner</option>}
                {artists.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          {owner && (
            <BrandFields
              value={experience.gallery.brandOverrides ?? {}}
              onChange={(next) =>
                updateGallery({
                  brandOverrides: Object.keys(next).length > 0 ? next : undefined,
                })
              }
              inherited={ownerBrand}
              uploadUserId={owner.ownerUserId ?? owner.viewerUserId}
              disabled={busy}
              previewTitle={experience.gallery.title}
              densifyMs={experience.gallery.reveal?.densifyMs ?? 1000}
              scatterFactor={experience.gallery.reveal?.scatterFactor ?? 0.55}
            />
          )}
          <h3 className={styles.sectionTitle}>Share targets</h3>
          <p className={styles.status}>
            Extra intents under the visitor Share control. Uncheck all for
            system share / copy only.
          </p>
          {(
            [
              ['whatsapp', 'WhatsApp'],
              ['x', 'X'],
              ['email', 'Email'],
            ] as const
          ).map(([id, label]) => {
            const current = experience.gallery.shareTargets;
            const enabled =
              current === undefined
                ? true
                : current.includes(id);
            return (
              <label key={id} className={styles.field}>
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => {
                    const base =
                      current === undefined
                        ? (['whatsapp', 'x', 'email'] as const)
                        : current;
                    const next = e.target.checked
                      ? Array.from(new Set([...base, id]))
                      : base.filter((t) => t !== id);
                    updateGallery({
                      shareTargets: next.length === 3 ? undefined : [...next],
                    });
                  }}
                />{' '}
                {label}
              </label>
            );
          })}
        </section>
      )}

      {readiness.level !== 'ok' ? (
        <div
          className={styles.notice}
          role="status"
          style={{ marginTop: '1.5rem' }}
        >
          <div>
            <strong>
              {readiness.level === 'block'
                ? 'Not ready to publish'
                : 'Publish warnings'}
            </strong>
            <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.25rem' }}>
              {readiness.items.map((item) => (
                <li key={item.code}>
                  {item.level === 'block' ? '[block] ' : ''}
                  {item.message}
                </li>
              ))}
            </ul>
            {readiness.level === 'block' ? (
              <label style={{ display: 'block', marginTop: '0.75rem' }}>
                <input
                  type="checkbox"
                  checked={publishOverride}
                  onChange={(e) => setPublishOverride(e.target.checked)}
                />{' '}
                Publish interim anyway{' '}
                <AdminTooltip
                  about="Publish interim anyway"
                  label="Allows publish even with blocking readiness issues (for example interim assets)."
                />
              </label>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className={styles.actionBar}>
        <span
          className={styles.actionBarStatus}
          data-dirty={dirty}
          role="status"
          aria-live="polite"
        >
          {statusText}
        </span>
        <AdminTooltip
          about="Save draft"
          label="Writes the draft to Blob only. Visitors still see the last publish."
        >
          <button
            type="button"
            className={styles.btn}
            disabled={busy || !dirty}
            onClick={() => void save()}
          >
            Save draft
          </button>
        </AdminTooltip>
        <AdminTooltip
          about="Publish"
          label="Copies the draft to the live visitor package at the public AR URL."
        >
          <button
            type="button"
            className={styles.btnPrimary}
            disabled={
              busy || (readiness.level === 'block' && !publishOverride)
            }
            onClick={() => void publish()}
          >
            Publish
          </button>
        </AdminTooltip>
      </div>
    </div>
  );
}
