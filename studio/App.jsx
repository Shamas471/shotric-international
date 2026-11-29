import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Viewer from './Viewer.jsx';
import { ColorsPanel, MaterialPanel, ArtworkPanel } from './Panels.jsx';
import QuoteModal from './QuoteModal.jsx';
import { useDesign } from './store.js';
import { DEFAULT_PRODUCTS, mergeProducts, emptyDesign, deriveSections } from './catalog.js';
import { fetchProducts, saveDesign, loadDesignByRef, explainError } from './api.js';
import { artworkFiles, downloadBlob, dataUrlToBlob, local, formatDate } from './util.js';

const DEFAULTS = mergeProducts([]);
const params = new URLSearchParams(location.search);

function withDefaultView(p) {
  return { ...p, defaultView: p.defaultView || (/glove/.test(p.id) ? 'back' : 'front') };
}

/** Add a footer with the product name and (if saved) the reference number to a mockup PNG. */
function composeMockup(dataUrl, product, ref) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const bar = Math.round(img.height * 0.07);
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height + bar;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      g.fillStyle = '#0b0b0c'; g.fillRect(0, img.height, c.width, bar);
      g.fillStyle = '#ffffff'; g.font = `700 ${Math.round(bar * 0.4)}px Inter, sans-serif`; g.textBaseline = 'middle';
      g.fillText('SHOTRIC INTERNATIONAL', bar * 0.4, img.height + bar / 2);
      g.textAlign = 'right'; g.fillStyle = '#ff5a1f';
      g.fillText(`${product.name}${ref ? '  ·  Ref ' + ref : '  ·  Draft'}`, c.width - bar * 0.4, img.height + bar / 2);
      resolve(c.toDataURL('image/png'));
    };
    img.src = dataUrl;
  });
}

export default function App() {
  const [products, setProducts] = useState(DEFAULTS);
  const [dbNote, setDbNote] = useState('');
  const first = useMemo(() => withDefaultView(DEFAULTS.find((p) => p.id === params.get('product')) || DEFAULTS[0]), []);
  const [productId, setProductId] = useState(first.id);
  const product = useMemo(() => {
    const p = products.find((x) => x.id === productId) || products[0] || DEFAULT_PRODUCTS[0];
    return withDefaultView(p);
  }, [products, productId]);

  const { design, set, undo, redo, load, reset, canUndo, canRedo } = useDesign(emptyDesign(first));
  const designsByProduct = useRef(new Map());
  const [tab, setTab] = useState('colors');
  const [activeSection, setActiveSectionRaw] = useState(null);
  const [flash, setFlash] = useState(null);
  const flashTimer = useRef(null);
  const setActiveSection = useCallback((name) => {
    setActiveSectionRaw(name);
    setFlash(name);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(null), 900);
  }, []);
  const [selectedId, setSelectedId] = useState(null);
  const [status, setStatus] = useState({ state: 'loading' });
  const [autoRotate, setAutoRotate] = useState(false);
  const [fs, setFs] = useState(false);
  const [toast, setToast] = useState(null);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [designsOpen, setDesignsOpen] = useState(false);
  const [saved, setSaved] = useState(null); // { ref, hash }
  const [saveInfo, setSaveInfo] = useState(null);
  const [busy, setBusy] = useState('');
  const viewerApi = useRef(null);
  const stageRef = useRef(null);
  const toastTimer = useRef(null);

  const notify = useCallback((msg, kind = 'ok') => {
    setToast({ msg, kind });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), kind === 'error' ? 6000 : 3500);
  }, []);

  /* products from Supabase (falls back to built-in defaults) */
  useEffect(() => {
    fetchProducts().then((r) => {
      setProducts(r.products);
      if (!r.fromDb) setDbNote(r.error || '');
    });
  }, []);

  /* sections: use catalog sections, or derive from mesh names of an uploaded model */
  const effectiveProduct = useMemo(() => {
    if (product.sections?.length || !status.meshNames) return product;
    return { ...product, sections: deriveSections(status.meshNames) };
  }, [product, status.meshNames]);

  useEffect(() => {
    if (!activeSection || !effectiveProduct.sections.some((s) => s.mesh === activeSection)) setActiveSectionRaw(effectiveProduct.sections[0]?.mesh || null);
  }, [effectiveProduct, activeSection]);

  /* open a design from ?ref= */
  useEffect(() => {
    const ref = params.get('ref');
    if (ref) openByRef(ref, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hash = useMemo(() => JSON.stringify({ p: design.productId, m: design.material, c: design.colors, l: design.layers }), [design]);
  const dirty = !saved || saved.hash !== hash;

  /* draft autosave per product */
  useEffect(() => {
    const t = setTimeout(() => local.set('draft:' + design.productId, design), 800);
    return () => clearTimeout(t);
  }, [design]);

  const switchProduct = (id) => {
    if (id === productId) return;
    designsByProduct.current.set(productId, design);
    const target = products.find((p) => p.id === id);
    const remembered = designsByProduct.current.get(id) || local.get('draft:' + id, null);
    load(remembered && remembered.productId === id ? remembered : emptyDesign(target));
    setProductId(id); setSelectedId(null); setSaved(null); setStatus({ state: 'loading' }); setActiveSectionRaw(null);
    const u = new URL(location.href); u.searchParams.set('product', id); u.searchParams.delete('ref'); history.replaceState(null, '', u);
  };

  /* actions */
  const openByRef = async (ref, silent) => {
    try {
      const row = await loadDesignByRef(ref);
      const cfg = row.config || {};
      const pid = row.product_id || cfg.productId;
      const p = (products.find((x) => x.id === pid) || DEFAULTS.find((x) => x.id === pid));
      if (!p) throw new Error('This design belongs to a product that is not available anymore.');
      artworkFiles.clear();
      load({ productId: pid, material: cfg.material || p.materials[0]?.id, colors: { ...emptyDesign(p).colors, ...(cfg.colors || {}) }, layers: Array.isArray(cfg.layers) ? cfg.layers : [] });
      setProductId(pid); setSelectedId(null); setStatus({ state: 'loading' });
      const nd = { productId: pid, material: cfg.material, colors: cfg.colors, layers: cfg.layers || [] };
      setSaved({ ref: row.ref_code, hash: JSON.stringify({ p: pid, m: cfg.material || p.materials[0]?.id, c: { ...emptyDesign(p).colors, ...(cfg.colors || {}) }, l: nd.layers }) });
      if (!silent) notify(`Opened design ${row.ref_code}`, 'ok');
      setDesignsOpen(false);
      return true;
    } catch (e) { notify(explainError(e), 'error'); return false; }
  };

  const doSave = useCallback(async () => {
    if (!viewerApi.current) throw new Error('The 3D view is not ready yet.');
    const preview = viewerApi.current.capture(1600);
    const { ref } = await saveDesign({ product: effectiveProduct, design, previewDataUrl: preview });
    setSaved({ ref, hash });
    const list = local.get('designs', []).filter((d) => d.ref !== ref);
    list.unshift({ ref, productId: product.id, productName: product.name, savedAt: new Date().toISOString() });
    local.set('designs', list.slice(0, 30));
    return ref;
  }, [effectiveProduct, design, hash, product]);

  const ensureSaved = useCallback(async () => (saved && saved.hash === hash ? saved.ref : doSave()), [saved, hash, doSave]);

  const onSave = async () => {
    setBusy('save');
    try {
      const ref = await ensureSaved();
      setSaveInfo({ ref });
    } catch (e) { notify(explainError(e), 'error'); } finally { setBusy(''); }
  };

  const onDownload = async () => {
    if (!viewerApi.current) return;
    setBusy('dl');
    try {
      const raw = viewerApi.current.capture(2400);
      const url = await composeMockup(raw, product, saved && !dirty ? saved.ref : null);
      downloadBlob(dataUrlToBlob(url), `Shotric-${product.id}-${saved && !dirty ? saved.ref : 'mockup'}.png`);
      notify('High-resolution mockup downloaded.', 'ok');
    } catch (e) { notify('Could not create the mockup image: ' + e.message, 'error'); } finally { setBusy(''); }
  };

  const onReset = () => {
    if (!window.confirm('Reset this design to the default colours and remove all logos and text?')) return;
    artworkFiles.clear();
    reset(emptyDesign(effectiveProduct)); setSelectedId(null);
    local.set('draft:' + product.id, null);
  };

  /* full screen */
  const toggleFs = () => {
    if (fs) {
      if (document.fullscreenElement) document.exitFullscreen?.(); else setFs(false);
      return;
    }
    setFs(true);
    stageRef.current?.requestFullscreen?.().catch(() => {});
  };
  useEffect(() => {
    const h = () => { if (!document.fullscreenElement) setFs(false); };
    document.addEventListener('fullscreenchange', h);
    return () => document.removeEventListener('fullscreenchange', h);
  }, []);

  /* keyboard shortcuts */
  useEffect(() => {
    const h = (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        set((d) => ({ ...d, layers: d.layers.filter((l) => l.id !== selectedId) })); setSelectedId(null);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [undo, redo, set, selectedId]);

  const onMoveLayer = useCallback((id, p) => set((d) => ({ ...d, layers: d.layers.map((l) => (l.id === id ? { ...l, ...p } : l)) }), 'move-' + id), [set]);
  const onPickSection = useCallback((name) => { setTab('colors'); setActiveSection(name); }, []);

  const myDesigns = local.get('designs', []);

  return (
    <div className="st-app">
      <header className="st-top">
        <a className="st-brand" href="/" aria-label="Shotric International home">
          <img src="/shotric-logo-official.jpg" alt="" height="34" />
          <span><b>SHOTRIC</b> Design Studio</span>
        </a>
        <nav className="st-products" aria-label="Product categories">
          {products.map((p) => (
            <button key={p.id} className={'st-chip' + (p.id === product.id ? ' is-active' : '')} onClick={() => switchProduct(p.id)} aria-pressed={p.id === product.id}>{p.name}</button>
          ))}
        </nav>
        <div className="st-top__actions">
          <button className="st-btn st-btn--ghost st-btn--sm" onClick={() => setDesignsOpen(true)}>My designs</button>
          <a className="st-btn st-btn--ghost st-btn--sm" href="/">← Website</a>
        </div>
      </header>

      {dbNote && <div className="st-banner" role="status">Backend not connected — saving and quotes are unavailable until the database is set up. <small>{dbNote}</small></div>}

      <main className="st-main">
        <section className={'st-stage' + (fs ? ' is-fs' : '')} ref={stageRef} aria-label="3D designer">
          <div className="st-canvas">
            <Viewer
              product={effectiveProduct} design={design}
              highlight={tab === 'colors' ? flash : null}
              autoRotate={autoRotate} apiRef={viewerApi} onStatus={setStatus}
              onPickSection={onPickSection} selectedLayerId={selectedId} onSelectLayer={setSelectedId} onMoveLayer={onMoveLayer}
            />
          </div>

          {status.state === 'loading' && <div className="st-overlay"><div className="st-spinner" /><p>Loading 3D model…</p></div>}
          {status.state === 'error' && <div className="st-overlay"><p className="st-alert">{status.error}</p></div>}

          <div className="st-tools st-tools--tl" role="toolbar" aria-label="History">
            <button className="st-tool" onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)">↶</button>
            <button className="st-tool" onClick={redo} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Y)">↷</button>
            <button className="st-tool" onClick={onReset} aria-label="Reset design" title="Reset design">⟲</button>
          </div>
          <div className="st-tools st-tools--tr">
            <button className={'st-tool' + (autoRotate ? ' is-on' : '')} onClick={() => setAutoRotate((v) => !v)} aria-pressed={autoRotate} title="Auto-rotate 360°">360°</button>
            <button className="st-tool" onClick={toggleFs} aria-label={fs ? 'Exit full screen' : 'Full-screen preview'} title="Full-screen preview">{fs ? '✕' : '⛶'}</button>
          </div>
          <div className="st-views" role="toolbar" aria-label="Camera views">
            {['front', 'back', 'left', 'right', 'top'].map((v) => <button key={v} onClick={() => viewerApi.current?.setView(v)}>{v}</button>)}
            <button onClick={() => viewerApi.current?.resetView()}>reset view</button>
          </div>
          {product.placeholder && <div className="st-badge" title="Replace with a production model from the Studio Admin">Placeholder 3D model</div>}
          {fs && <div className="st-fs-hint">Drag to rotate · scroll / pinch to zoom</div>}
        </section>

        <aside className="st-side">
          <div className="st-tabs" role="tablist">
            {[['colors', 'Colours'], ['material', 'Material'], ['artwork', 'Logo & Text']].map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'is-active' : ''} onClick={() => setTab(id)}>{label}</button>
            ))}
          </div>
          <div className="st-scroll">
            {tab === 'colors' && <ColorsPanel product={effectiveProduct} design={design} set={set} activeSection={activeSection} setActiveSection={setActiveSection} />}
            {tab === 'material' && <MaterialPanel product={effectiveProduct} design={design} set={set} />}
            {tab === 'artwork' && <ArtworkPanel design={design} set={set} viewerApi={viewerApi} selectedId={selectedId} setSelectedId={setSelectedId} notify={notify} />}
          </div>
          <div className="st-footer">
            {saved && !dirty && <div className="st-ref st-ref--small">Saved · <strong>{saved.ref}</strong></div>}
            <div className="st-footer__btns">
              <button className="st-btn st-btn--ghost" onClick={onSave} disabled={busy === 'save' || status.state !== 'ready'}>{busy === 'save' ? 'Saving…' : saved && !dirty ? 'Saved ✓' : 'Save design'}</button>
              <button className="st-btn st-btn--ghost" onClick={onDownload} disabled={busy === 'dl' || status.state !== 'ready'}>{busy === 'dl' ? 'Rendering…' : 'Download mockup'}</button>
            </div>
            <button className="st-btn st-btn--primary st-btn--block" onClick={() => setQuoteOpen(true)} disabled={status.state !== 'ready'}>Request wholesale quotation</button>
          </div>
        </aside>
      </main>

      {quoteOpen && <QuoteModal product={effectiveProduct} design={design} ensureSaved={ensureSaved} onClose={() => setQuoteOpen(false)} />}

      {saveInfo && (
        <div className="st-modal" role="dialog" aria-modal="true" aria-label="Design saved">
          <div className="st-modal__box st-modal__box--center">
            <div className="st-check-big">✓</div>
            <h2>Design saved</h2>
            <div className="st-ref">Reference number <strong>{saveInfo.ref}</strong></div>
            <p className="st-note">Use this number to re-open the design on any device: <code>{location.origin}/studio?ref={saveInfo.ref}</code></p>
            <div className="st-row st-row--center st-row--wrap">
              <button className="st-btn st-btn--ghost" onClick={() => { navigator.clipboard?.writeText(`${location.origin}/studio?ref=${saveInfo.ref}`).then(() => notify('Link copied', 'ok'), () => notify('Copy failed — select the link manually.', 'error')); }}>Copy link</button>
              <button className="st-btn st-btn--primary" onClick={() => { setSaveInfo(null); setQuoteOpen(true); }}>Request quotation</button>
              <button className="st-btn st-btn--ghost" onClick={() => setSaveInfo(null)}>Continue designing</button>
            </div>
          </div>
        </div>
      )}

      {designsOpen && <MyDesigns list={myDesigns} onOpen={openByRef} onClose={() => setDesignsOpen(false)} />}

      {toast && <div className={'st-toast st-toast--' + toast.kind} role="status">{toast.msg}</div>}
    </div>
  );
}

function MyDesigns({ list, onOpen, onClose }) {
  const [ref, setRef] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (e) => { e.preventDefault(); if (!ref.trim()) return; setBusy(true); await onOpen(ref); setBusy(false); };
  return (
    <div className="st-modal" role="dialog" aria-modal="true" aria-label="My designs">
      <div className="st-modal__box">
        <div className="st-modal__head"><h2>My designs</h2><button className="st-icon" onClick={onClose} aria-label="Close">✕</button></div>
        <form className="st-row" onSubmit={go}>
          <input className="st-input" placeholder="Enter reference number e.g. SHO-2611-AB12CD" value={ref} onChange={(e) => setRef(e.target.value)} aria-label="Design reference number" />
          <button className="st-btn st-btn--primary" disabled={busy}>{busy ? 'Opening…' : 'Open'}</button>
        </form>
        <h4 className="st-sub">Saved on this device</h4>
        {list.length === 0 ? <p className="st-note">No saved designs yet. Press “Save design” to get a reference number.</p> : (
          <ul className="st-list">
            {list.map((d) => (
              <li key={d.ref}><div><strong>{d.ref}</strong><span>{d.productName} · {formatDate(d.savedAt)}</span></div><button className="st-btn st-btn--ghost st-btn--sm" onClick={() => onOpen(d.ref)}>Open</button></li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
