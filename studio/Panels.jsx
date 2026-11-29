import { useRef, useState } from 'react';
import { FONTS } from './catalog.js';
import { artworkFiles, prepareArtwork, uid, clamp } from './util.js';

const MAX_LAYERS = 8;

/* ───────────────────────── Colours ───────────────────────── */
export function ColorsPanel({ product, design, set, activeSection, setActiveSection }) {
  const sec = product.sections.find((s) => s.mesh === activeSection) || product.sections[0];
  const cur = design.colors[sec?.mesh] || '#888888';
  const apply = (hex) => sec && set((d) => ({ ...d, colors: { ...d.colors, [sec.mesh]: hex } }), 'color-' + sec.mesh);
  const applyAll = () => set((d) => ({ ...d, colors: Object.fromEntries(product.sections.map((s) => [s.mesh, cur])) }));
  return (
    <div className="st-panel">
      <h3 className="st-h">Panels <span className="st-hint">Tap a panel here or on the product</span></h3>
      <div className="st-sections">
        {product.sections.map((s) => (
          <button key={s.mesh} className={'st-sec' + (s.mesh === sec?.mesh ? ' is-active' : '')} onClick={() => setActiveSection(s.mesh)} aria-pressed={s.mesh === sec?.mesh}>
            <i style={{ background: design.colors[s.mesh] }} />
            <span>{s.label}</span>
          </button>
        ))}
      </div>
      {sec && (
        <>
          <h3 className="st-h">Colour — {sec.label}</h3>
          <div className="st-palette">
            {product.colors.map((c) => (
              <button key={c.hex} title={c.name} aria-label={c.name} className={'st-swatch' + (c.hex.toLowerCase() === cur.toLowerCase() ? ' is-active' : '')} style={{ background: c.hex }} onClick={() => apply(c.hex)} />
            ))}
          </div>
          <div className="st-row">
            <label className="st-color-input">
              <input type="color" value={/^#[0-9a-f]{6}$/i.test(cur) ? cur : '#888888'} onChange={(e) => apply(e.target.value)} />
              <span>Custom colour</span>
              <code>{cur.toUpperCase()}</code>
            </label>
            <button className="st-btn st-btn--ghost st-btn--sm" onClick={applyAll}>Apply to all panels</button>
          </div>
        </>
      )}
    </div>
  );
}

/* ───────────────────────── Material ───────────────────────── */
export function MaterialPanel({ product, design, set }) {
  const affected = product.sections.filter((s) => s.useMaterial !== false).map((s) => s.label);
  return (
    <div className="st-panel">
      <h3 className="st-h">Material</h3>
      <div className="st-materials">
        {product.materials.map((m) => (
          <button key={m.id} className={'st-material' + (design.material === m.id ? ' is-active' : '')} onClick={() => set((d) => ({ ...d, material: m.id }))} aria-pressed={design.material === m.id}>
            <strong>{m.label}</strong>
            <span>{m.description}</span>
          </button>
        ))}
      </div>
      <p className="st-note">Applies to: {affected.join(', ') || '—'}. Other parts (e.g. straps, piping) use a fixed finish.</p>
    </div>
  );
}

/* ───────────────────────── Artwork (logos + text) ───────────────────────── */
export function ArtworkPanel({ design, set, viewerApi, selectedId, setSelectedId, notify }) {
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const layers = design.layers;
  const sel = layers.find((l) => l.id === selectedId) || null;

  const placeNew = (extra, file) => {
    if (layers.length >= MAX_LAYERS) { notify(`You can add up to ${MAX_LAYERS} logos/text layers.`, 'error'); return; }
    const spot = viewerApi.current?.placeAtCenter();
    if (!spot) { notify('Rotate the product so a surface faces you, then add again.', 'error'); return; }
    const id = uid();
    if (file) artworkFiles.set(id, file);
    set((d) => ({ ...d, layers: [...d.layers, { id, rot: 0, ...spot, ...extra }] }));
    setSelectedId(id);
    notify('Added. Drag it on the product, or use the sliders to resize and rotate.', 'ok');
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const art = await prepareArtwork(file);
      placeNew({ kind: 'logo', name: file.name, src: art.src, aspect: art.aspect, width: 0.6 }, file);
    } catch (err) { notify(err.message, 'error'); } finally { setBusy(false); }
  };

  const addText = () => placeNew({ kind: 'text', name: 'Text', text: 'YOUR NAME', font: 'Anton', weight: 700, color: '#ffffff', outline: false, outlineColor: '#000000', width: 0.9 });

  const patch = (p, key) => sel && set((d) => ({ ...d, layers: d.layers.map((l) => (l.id === sel.id ? { ...l, ...p } : l)) }), key ? key + sel.id : undefined);
  const remove = (id) => { set((d) => ({ ...d, layers: d.layers.filter((l) => l.id !== id) })); artworkFiles.delete(id); if (selectedId === id) setSelectedId(null); };
  const duplicate = () => {
    if (!sel || layers.length >= MAX_LAYERS) return;
    const id = uid();
    const f = artworkFiles.get(sel.id); if (f) artworkFiles.set(id, f);
    set((d) => ({ ...d, layers: [...d.layers, { ...sel, id, pos: [sel.pos[0] + 0.08, sel.pos[1] - 0.08, sel.pos[2]] }] }));
    setSelectedId(id);
  };
  const recenter = () => {
    const spot = viewerApi.current?.placeAtCenter();
    if (!spot) { notify('Rotate the product so a surface faces you first.', 'error'); return; }
    patch(spot);
  };

  return (
    <div className="st-panel">
      <h3 className="st-h">Logos &amp; Text</h3>
      <div className="st-row st-row--wrap">
        <button className="st-btn st-btn--primary" onClick={() => fileRef.current?.click()} disabled={busy}>{busy ? 'Reading…' : '＋ Upload logo / artwork'}</button>
        <button className="st-btn st-btn--ghost" onClick={addText}>＋ Add text</button>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onChange={onFile} />
      </div>
      <p className="st-note">PNG, JPG, WebP or SVG up to 10&nbsp;MB. A transparent PNG gives the cleanest result. New items appear on the surface at the centre of the view.</p>

      {layers.length > 0 && (
        <ul className="st-layers">
          {layers.map((l) => (
            <li key={l.id} className={l.id === selectedId ? 'is-active' : ''}>
              <button className="st-layer" onClick={() => setSelectedId(l.id)}>
                {l.kind === 'logo' ? <img src={l.src} alt="" /> : <b>T</b>}
                <span>{l.kind === 'text' ? l.text.split('\n')[0] || 'Text' : l.name}</span>
                <em>{l.mesh}</em>
              </button>
              <button className="st-icon" aria-label="Delete layer" title="Delete" onClick={() => remove(l.id)}>✕</button>
            </li>
          ))}
        </ul>
      )}

      {sel && (
        <div className="st-editor">
          <h4>{sel.kind === 'text' ? 'Edit text' : 'Edit logo'} <span className="st-hint">on {sel.mesh}</span></h4>
          {sel.kind === 'text' && (
            <>
              <textarea className="st-input" rows={2} maxLength={80} value={sel.text} onChange={(e) => patch({ text: e.target.value }, 'text-')} aria-label="Text" />
              <div className="st-grid2">
                <label className="st-field">Font
                  <select className="st-input" value={sel.font} onChange={(e) => patch({ font: e.target.value })} style={{ fontFamily: sel.font }}>
                    {FONTS.map((f) => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
                  </select>
                </label>
                <label className="st-field">Colour
                  <input type="color" className="st-input st-input--color" value={sel.color} onChange={(e) => patch({ color: e.target.value }, 'tcolor-')} />
                </label>
              </div>
              <div className="st-grid2">
                <label className="st-check"><input type="checkbox" checked={!!sel.outline} onChange={(e) => patch({ outline: e.target.checked })} /> Outline</label>
                {sel.outline && <label className="st-field">Outline colour
                  <input type="color" className="st-input st-input--color" value={sel.outlineColor || '#000000'} onChange={(e) => patch({ outlineColor: e.target.value }, 'ocolor-')} />
                </label>}
              </div>
            </>
          )}
          <label className="st-field">Size <output>{Math.round(sel.width * 100)}</output>
            <input type="range" min="0.1" max="2" step="0.01" value={sel.width} onChange={(e) => patch({ width: clamp(+e.target.value, 0.1, 2) }, 'size-')} />
          </label>
          <label className="st-field">Rotation <output>{Math.round(sel.rot)}°</output>
            <input type="range" min="-180" max="180" step="1" value={sel.rot} onChange={(e) => patch({ rot: +e.target.value }, 'rot-')} />
          </label>
          <div className="st-row st-row--wrap">
            <button className="st-btn st-btn--ghost st-btn--sm" onClick={recenter}>Move to centre of view</button>
            <button className="st-btn st-btn--ghost st-btn--sm" onClick={duplicate}>Duplicate</button>
            <button className="st-btn st-btn--danger st-btn--sm" onClick={() => remove(sel.id)}>Delete</button>
          </div>
          <p className="st-note">Tip: drag the selected item directly on the product to reposition it. Drag empty space to rotate.</p>
        </div>
      )}
    </div>
  );
}
