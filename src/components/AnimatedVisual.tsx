import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { AppSettings, Question, VisualVersion } from '../types/gat';
import { hasAiKey } from '../utils/ai';
import { getQuestionVisuals } from '../utils/storage';
import {
  buildVisualDoc,
  generateAnimatedVisual,
  loadVisualLibrary,
  saveNewVisual,
} from '../utils/visuals';
import { MaterialIcon } from './common/MaterialIcon';

interface AnimatedVisualProps {
  question: Question;
  settings: AppSettings;
  studentName?: string;
}

function versionLabel(v: VisualVersion, index: number, total: number): string {
  const n = total - index;
  return index === 0 ? `Latest · v${n}` : `v${n}`;
}

function shortDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' +
    d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

/**
 * Colourful, interactive AI animation for a question.
 * Every generated version is saved locally, published for every user when
 * signed in, and older versions can be replayed or regenerated.
 */
export function AnimatedVisual({ question, settings, studentName }: AnimatedVisualProps) {
  const [versions, setVersions] = useState<VisualVersion[]>(() => getQuestionVisuals(question.id));
  const [selectedId, setSelectedId] = useState<string | null>(() => getQuestionVisuals(question.id)[0]?.id ?? null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [embedOpen, setEmbedOpen] = useState(true);
  const [replayKey, setReplayKey] = useState(0);

  const canUseAi = hasAiKey(settings);

  useEffect(() => {
    let alive = true;
    const local = getQuestionVisuals(question.id);
    setVersions(local);
    setSelectedId(local[0]?.id ?? null);
    setError(null);
    setNote(null);
    setEmbedOpen(true);
    void loadVisualLibrary(question.id).then((list) => {
      if (!alive) return;
      setVersions(list);
      setSelectedId((cur) => (cur && list.some((v) => v.id === cur) ? cur : list[0]?.id ?? null));
    });
    return () => {
      alive = false;
    };
  }, [question.id]);

  const selected = useMemo(
    () => versions.find((v) => v.id === selectedId) ?? versions[0] ?? null,
    [versions, selectedId]
  );
  const doc = useMemo(() => (selected ? buildVisualDoc(selected.html) : ''), [selected]);

  // Blob URL for the "Open in new tab" link (real anchor = no popup blocker).
  const newTabUrl = useMemo(() => {
    if (!doc) return '';
    try {
      return URL.createObjectURL(new Blob([doc], { type: 'text/html' }));
    } catch {
      return '';
    }
  }, [doc]);
  useEffect(() => {
    if (!newTabUrl) return;
    const t = window.setTimeout(() => URL.revokeObjectURL(newTabUrl), 120_000);
    return () => window.clearTimeout(t);
  }, [newTabUrl]);

  function newTabLinkProps() {
    return {
      href: newTabUrl || undefined,
      target: '_blank',
      rel: 'noopener noreferrer',
      onClick: (e: React.MouseEvent<HTMLAnchorElement>) => {
        if (!newTabUrl) {
          e.preventDefault();
          setError('Could not prepare the new tab. Regenerate the animation and try again.');
        }
      },
    };
  }

  async function handleGenerate() {
    if (loading) return;
    if (!canUseAi) {
      setError('Add an AI API key in Settings to generate animations.');
      return;
    }
    setOpen(true);
    setLoading(true);
    setError(null);
    setNote(null);
    try {
      const html = await generateAnimatedVisual(settings, question);
      const res = await saveNewVisual(question.id, html, studentName);
      setVersions(res.versions);
      setSelectedId(res.versions[0]?.id ?? null);
      setReplayKey((k) => k + 1);
      setNote(
        res.shared
          ? 'Published — every user can now use this version.'
          : res.signedIn
            ? 'Saved on this device. Could not publish — check your connection or Firestore rules.'
            : 'Saved on this device. Sign in (Backup & Sync) to publish it for everyone.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate the animation.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ display: 'contents' }}>
      <motion.button
        type="button"
        className="visual-launch-btn"
        onClick={() => setOpen((v) => !v)}
        whileHover={{ scale: 1.04 }}
        whileTap={{ scale: 0.96 }}
        data-tip="Colourful animated explanation with moving objects and formulas"
      >
        <span className="visual-launch-orb">
          <MaterialIcon name="auto_awesome" size={16} filled />
        </span>
        <span>{open ? 'Hide Animation' : 'Animated Visual'}</span>
        {versions.length > 0 && <span className="visual-count">{versions.length}</span>}
        <MaterialIcon name={open ? 'keyboard_arrow_up' : 'keyboard_arrow_down'} size={16} />
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, height: 0, y: -6 }}
            animate={{ opacity: 1, height: 'auto', y: 0 }}
            exit={{ opacity: 0, height: 0, y: -6 }}
            transition={{ duration: 0.25 }}
            style={{ overflow: 'hidden', width: '100%' }}
          >
            <div className="visual-panel">
              <div className="visual-panel-head">
                <span className="visual-panel-title">
                  <MaterialIcon name="auto_awesome" size={18} filled />
                  Animated Visual
                </span>
                <span className="visual-panel-sub">
                  {selected
                    ? `${selected.authorName ?? 'Student'} · ${shortDate(selected.createdAt)}`
                    : 'Learn it by seeing it move'}
                </span>
                <span style={{ flex: 1 }} />
                {selected && (
                  <>
                    <button
                      type="button"
                      className={`btn visual-small-btn${embedOpen ? ' btn-tonal' : ''}`}
                      onClick={() => setEmbedOpen((v) => !v)}
                      data-tip="Show or hide the embedded animation"
                    >
                      <MaterialIcon name={embedOpen ? 'visibility' : 'visibility_off'} size={15} />
                      {embedOpen ? 'Embed' : 'Show embed'}
                    </button>
                    <a
                      className="btn visual-small-btn"
                      {...newTabLinkProps()}
                      data-tip="Open the animation as a full page in a new tab"
                      style={{ textDecoration: 'none' }}
                    >
                      <MaterialIcon name="open_in_new" size={15} /> New tab
                    </a>
                  </>
                )}
                <motion.button
                  type="button"
                  className="visual-generate-btn"
                  onClick={handleGenerate}
                  disabled={loading || !canUseAi}
                  whileHover={loading ? undefined : { scale: 1.04 }}
                  whileTap={loading ? undefined : { scale: 0.96 }}
                >
                  {loading ? (
                    <motion.span
                      animate={{ rotate: 360 }}
                      transition={{ repeat: Infinity, duration: 1.1, ease: 'linear' }}
                      style={{ display: 'inline-flex' }}
                    >
                      <MaterialIcon name="auto_awesome" size={15} filled />
                    </motion.span>
                  ) : (
                    <MaterialIcon name="add" size={16} />
                  )}
                  {loading ? 'Animating…' : versions.length > 0 ? 'Generate new version' : 'Generate animation'}
                </motion.button>
              </div>

              {versions.length > 1 && (
                <div className="visual-versions">
                  <span className="visual-versions-label">Versions</span>
                  {versions.map((v, i) => (
                    <button
                      key={v.id}
                      type="button"
                      className={`visual-version-chip${v.id === (selected?.id ?? '') ? ' active' : ''}`}
                      onClick={() => {
                        setSelectedId(v.id);
                        setReplayKey((k) => k + 1);
                      }}
                      title={`${shortDate(v.createdAt)} · ${v.authorName ?? 'Student'}`}
                    >
                      {versionLabel(v, i, versions.length)}
                      <small>{shortDate(v.createdAt)}</small>
                    </button>
                  ))}
                </div>
              )}

              {error && (
                <div className="visual-error">
                  <MaterialIcon name="error" size={16} /> {error}
                </div>
              )}

              {note && !error && (
                <div className="visual-note">
                  <MaterialIcon name="verified" size={16} /> {note}
                </div>
              )}

              {!canUseAi && !selected && !loading && (
                <div className="visual-note visual-note-warn">
                  <MaterialIcon name="vpn_key" size={16} /> Add an AI key in Settings to generate animations. Visuals made by other users still appear here.
                </div>
              )}

              {loading && (
                <div className="visual-loading">
                  <div className="visual-loading-shapes" aria-hidden="true">
                    <motion.span
                      className="visual-blob visual-blob-a"
                      animate={{ y: [0, -10, 0], rotate: [0, 8, 0] }}
                      transition={{ repeat: Infinity, duration: 2.2, ease: 'easeInOut' }}
                    />
                    <motion.span
                      className="visual-blob visual-blob-b"
                      animate={{ y: [0, 10, 0], rotate: [0, -10, 0] }}
                      transition={{ repeat: Infinity, duration: 1.8, ease: 'easeInOut' }}
                    />
                    <motion.span
                      className="visual-blob visual-blob-c"
                      animate={{ x: [0, 12, 0], y: [0, -6, 0] }}
                      transition={{ repeat: Infinity, duration: 2.6, ease: 'easeInOut' }}
                    />
                  </div>
                  <div>
                    <strong>Drawing your animation…</strong>
                    <div className="visual-loading-bar"><span /></div>
                    <small>Building scenes, moving objects and KaTeX formulas. Takes about 10–25 seconds.</small>
                  </div>
                </div>
              )}

              {!loading && !selected && (
                <div className="visual-empty">
                  <div className="visual-empty-art" aria-hidden="true">
                    <span className="visual-card visual-card-1">A♠</span>
                    <span className="visual-card visual-card-2">K♥</span>
                    <span className="visual-card visual-card-3">Q♦</span>
                  </div>
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <strong>See the problem move.</strong>
                    <p>
                      The AI builds a colourful, interactive lesson for this question: animated cards, cars, bars or shapes,
                      step-by-step formulas rendered with KaTeX, and Play / Replay / Step controls.
                    </p>
                    <span className="visual-empty-hint">
                      Every version you generate is saved and shared with everyone. You can regenerate or pick older versions anytime.
                    </span>
                  </div>
                </div>
              )}

              {!loading && selected && embedOpen && (
                <div>
                  <div className="visual-frame-bar">
                    <span className="visual-frame-label">Embedded view</span>
                    <span style={{ flex: 1 }} />
                    <button
                      type="button"
                      className="btn visual-small-btn"
                      onClick={() => setReplayKey((k) => k + 1)}
                      data-tip="Restart the animation"
                    >
                      <MaterialIcon name="refresh" size={15} /> Replay
                    </button>
                    <a
                      className="btn visual-small-btn"
                      {...newTabLinkProps()}
                      data-tip="Open the animation as a full page in a new tab"
                      style={{ textDecoration: 'none' }}
                    >
                      <MaterialIcon name="open_in_new" size={15} /> Open full page
                    </a>
                  </div>
                  <div className="visual-frame-wrap">
                    <iframe
                      key={`${selected.id}-${replayKey}`}
                      title={`Animated visual for question ${question.id}`}
                      sandbox="allow-scripts"
                      srcDoc={doc}
                      className="visual-frame"
                    />
                  </div>
                </div>
              )}

              {!loading && selected && !embedOpen && (
                <div className="visual-embed-off">
                  <MaterialIcon name="visibility_off" size={18} />
                  Embedded view is hidden.
                  <button type="button" className="btn visual-small-btn btn-tonal" onClick={() => setEmbedOpen(true)}>
                    Show embed
                  </button>
                  <a
                    className="btn visual-small-btn"
                    {...newTabLinkProps()}
                    style={{ textDecoration: 'none' }}
                  >
                    <MaterialIcon name="open_in_new" size={15} /> Open in new tab
                  </a>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
