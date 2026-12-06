import Link from 'next/link';
import styles from '@/app/admin/admin.module.css';
import {
  samplePieceList,
  type SamplePiecePart,
} from '@/lib/sample-piece';

type Props = {
  experienceId: string;
  published: boolean;
  publicPath: string;
  dirty: boolean;
  displayName: string | null;
  brandLoaded: boolean;
  parts: SamplePiecePart[];
  isSeed?: boolean;
  onOpenAssets: () => void;
};

export default function StartChecklist({
  experienceId,
  published,
  publicPath,
  dirty,
  displayName,
  brandLoaded,
  parts,
  isSeed = false,
  onOpenAssets,
}: Props) {
  if (published) {
    return (
      <p className={styles.status}>
        Published. Visitors open it at <Link href={publicPath}>{publicPath}</Link>.
      </p>
    );
  }

  const sample = parts.length > 0;

  return (
    <section className={styles.checklist} aria-labelledby="start-piece">
      <h3 id="start-piece" className={styles.sectionTitle}>
        Start this piece
      </h3>
      <ol>
        <li>
          <span className={styles.stepState}>
            {isSeed ? 'Sample' : sample ? 'To do' : 'Done'}
          </span>
          <div>
            <p>
              {isSeed
                ? 'This is Untitled No. 7, the studio sample.'
                : sample
                  ? `This draft still uses the Untitled No. 7 sample ${samplePieceList(parts)}. Replace those files before you treat it as your work.`
                  : 'The model, marker, and narration are no longer the Untitled No. 7 sample.'}
            </p>
            {sample && !isSeed && (
              <button type="button" className={styles.btn} onClick={onOpenAssets}>
                Open assets
              </button>
            )}
          </div>
        </li>
        <li>
          <span className={styles.stepState}>
            {!brandLoaded ? '…' : displayName ? 'Done' : 'To do'}
          </span>
          <div>
            <p>
              {displayName
                ? `The Begin screen shows ${displayName}.`
                : 'Put your name on the Begin screen.'}
            </p>
            {!displayName && brandLoaded && (
              <Link className={styles.btn} href="/admin/brand">
                Add your name
              </Link>
            )}
          </div>
        </li>
        <li>
          <span className={styles.stepState}>{dirty ? 'To do' : 'Ready'}</span>
          <div>
            <p>
              {dirty
                ? 'Save the draft first. The 3D preview opens the last saved copy.'
                : 'Look at this draft on this computer. Visitors see it on a phone after you publish.'}
            </p>
            {!dirty && (
              <Link className={styles.btn} href={`/admin/preview/${experienceId}`}>
                Look in 3D
              </Link>
            )}
          </div>
        </li>
        <li>
          <span className={styles.stepState}>{sample ? 'Warns' : 'Ready'}</span>
          <div>
            <p>
              Publish copies this draft to the public link.
              {sample
                ? ' If the sample is still attached, you get a warning and can still publish.'
                : ''}
            </p>
          </div>
        </li>
      </ol>
    </section>
  );
}
