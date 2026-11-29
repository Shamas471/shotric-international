import { useCallback, useEffect, useMemo, useState } from 'react';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { supabase, explainError } from '../api.js';
import { DEFAULT_PRODUCTS, normalizeRow, PALETTE, deriveSections } from '../catalog.js';
import { downloadBlob, formatDate, safeName } from '../util.js';

/* ───────────────────────── root ───────────────────────── */
export default function AdminApp() {
  const [session, setSession] = useState(undefined);
  const [isAdmin, setIsAdmin] = useState(null);
  const [tab, setTab] = useState('products');
  const [toast, setToast] = useState(null);
  const notify = useCallback((msg, kind = 'ok') => { setToast({ msg, kind }); setTimeout(() => setToast(null), kind === 'error' ? 6000 : 3000); }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session || null));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setIsAdmin(null); return; }
    supabase.from('studio_admins').select('user_id').eq('user_id', session.user.id).maybeSingle().then(({ data, error }) => {
      if (error) { setIsAdmin(false); notify(explainError(error), 'error'); } else setIsAdmin(!!data);
    });
  }, [session, notify]);

  if (session === undefined) return <div className="st-overlay" style={{ position: 'static', minHeight: '60vh' }}><div className="st-spinner" /></div>;
  if (!session) return <Login notify={notify} toast={toast} />;
  if (isAdmin === null) return <div className="st-overlay" style={{ position: 'static', minHeight: '60vh' }}><div className="st-spinner" /></div>;
  if (!isAdmin) {
    return (
      <div className="ad-center">
        <div className="st-modal__box st-modal__box--center">
          <h2>Not authorised</h2>
          <p className="st-note">You are signed in as <strong>{session.user.email}</strong>, but this account is not in the studio administrators list.</p>
          <p className="st-note">Run the STEP 2 query at the bottom of <code>supabase-studio-setup.sql</code> for this email, then reload.</p>
          <button className="st-btn st-btn--ghost" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </div>
        {toast && <div className={'st-toast st-toast--' + toast.kind}>{toast.msg}</div>}
      </div>
    );
  }

  return (
    <div className="ad">
      <header className="st-top">
        <a className="st-brand" href="/"><img src="/shotric-logo-official.jpg" alt="" height="34" /><span><b>SHOTRIC</b> Studio Admin</span></a>
        <nav className="st-products">
          {[['products', 'Products & 3D models'], ['designs', 'Customer designs'], ['quotes', 'Quotation requests']].map(([id, l]) => (
            <button key={id} className={'st-chip' + (tab === id ? ' is-active' : '')} onClick={() => setTab(id)}>{l}</button>
          ))}
        </nav>
        <div className="st-top__actions">
          <a className="st-btn st-btn--ghost st-btn--sm" href="/studio">Open studio</a>
          <button className="st-btn st-btn--ghost st-btn--sm" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </div>
      </header>
      <main className="ad-main">
        {tab === 'products' && <ProductsTab notify={notify} />}
        {tab === 'designs' && <DesignsTab notify={notify} />}
        {tab === 'quotes' && <QuotesTab notify={notify} />}
      </main>
      {toast && <div className={'st-toast st-toast--' + toast.kind} role="status">{toast.msg}</div>}
    </div>
  );
}

function Login({ notify, toast }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) setErr(error.message);
    setBusy(false);
  };
  return (
    <div className="ad-center">
      <form className="st-modal__box" style={{ width: 'min(420px,100%)' }} onSubmit={submit}>
        <h2>Studio Admin</h2>
        <p className="st-note">Authorised administrators only.</p>
        <label className="st-field">Email<input className="st-input" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="st-field">Password<input className="st-input" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {err && <div className="st-alert" role="alert">{err}</div>}
        <button className="st-btn st-btn--primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      {toast && <div className={'st-toast st-toast--' + toast.kind}>{toast.msg}</div>}
    </div>
  );
}

/* ───────────────────────── products ───────────────────────── */
function inspectGLB(file) {
  return new Promise(async (resolve, reject) => {
    try {
      const buf = await file.arrayBuffer();
      const loader = new GLTFLoader();
      const draco = new DRACOLoader(); draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
      loader.setDRACOLoader(draco); loader.setMeshoptDecoder(MeshoptDecoder);
      loader.parse(buf, '', (gltf) => {
        const meshes = []; let tris = 0; let skinned = 0; let noUv = 0; let multi = 0;
        gltf.scene.traverse((o) => {
          if (!o.isMesh) return;
          if (o.isSkinnedMesh) skinned++;
          if (!o.geometry.attributes.uv) noUv++;
          if (Array.isArray(o.material)) multi++;
          const t = (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
          tris += t; meshes.push({ name: o.name, tris: Math.round(t) });
        });
        resolve({ meshes, tris: Math.round(tris), skinned, noUv, multi });
      }, (e) => reject(new Error(e?.message || 'Invalid GLB file')));
    } catch (e) { reject(e); }
  });
}

function ProductsTab({ notify }) {
  const [rows, setRows] = useState(null);
  const [selId, setSelId] = useState(null);
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState('');
  const [inspect, setInspect] = useState(null);
  const [newId, setNewId] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('studio_products').select('*').order('sort_order');
    if (error) { notify(explainError(error), 'error'); setRows([]); return; }
    setRows(data);
  }, [notify]);
  useEffect(() => { load(); }, [load]);

  const list = useMemo(() => {
    if (!rows) return [];
    const byId = new Map(rows.map((r) => [r.id, r]));
    const out = DEFAULT_PRODUCTS.map((d) => ({ ...normalizeRow(byId.get(d.id) || {}, d), id: d.id, inDb: byId.has(d.id), name: byId.get(d.id)?.name || d.name }));
    rows.filter((r) => !DEFAULT_PRODUCTS.some((d) => d.id === r.id)).forEach((r) => out.push({ ...normalizeRow(r, null), inDb: true }));
    return out;
  }, [rows]);

  const select = (p) => { setSelId(p.id); setEdit(JSON.parse(JSON.stringify(p))); setInspect(null); };

  const toRow = (p) => ({
    id: p.id, name: p.name, category: p.category || null, description: p.description || null, model_url: p.model_url || null, model_path: p.model_path || null,
    sections: p.sections, colors: p.colors, materials: p.materials, sizes: p.sizes, is_active: p.is_active !== false, sort_order: Number(p.sort_order) || 0,
  });

  const save = async () => {
    if (!edit.name?.trim()) return notify('Product name is required.', 'error');
    setBusy('save');
    const { error } = await supabase.from('studio_products').upsert(toRow(edit));
    setBusy('');
    if (error) return notify(explainError(error), 'error');
    notify('Product saved.', 'ok'); load();
  };

  const seedDefaults = async () => {
    if (!window.confirm('Write the 7 built-in products into the database? Existing rows with the same id are overwritten.')) return;
    setBusy('seed');
    const { error } = await supabase.from('studio_products').upsert(DEFAULT_PRODUCTS.map((d) => toRow({ ...d, model_url: null })));
    setBusy('');
    if (error) return notify(explainError(error), 'error');
    notify('Default products stored.', 'ok'); load();
  };

  const createNew = () => {
    const id = newId.trim().toLowerCase();
    if (!/^[a-z0-9-]{2,60}$/.test(id)) return notify('Use 2–60 lowercase letters, numbers or dashes for the product id.', 'error');
    if (list.some((p) => p.id === id)) return notify('That id already exists.', 'error');
    const p = { id, name: id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()), category: '', description: '', model_url: null, sections: [], colors: PALETTE, materials: DEFAULT_PRODUCTS[0].materials, sizes: ['S', 'M', 'L', 'XL'], is_active: true, sort_order: list.length + 1, inDb: false };
    setNewId(''); setSelId(id); setEdit(p); setInspect(null);
  };

  const onModel = async (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file || !edit) return;
    if (!/\.glb$/i.test(file.name)) return notify('Please choose a binary .glb file (export "glTF Binary" from Blender).', 'error');
    if (file.size > 25 * 1024 * 1024) return notify('Model is larger than 25 MB. Compress textures / use Draco or Meshopt.', 'error');
    setBusy('model');
    try {
      const info = await inspectGLB(file);
      setInspect({ ...info, file: file.name, size: file.size });
      const path = `${edit.id}/${Date.now()}-${safeName(file.name)}`;
      const { error } = await supabase.storage.from('studio-models').upload(path, file, { contentType: 'model/gltf-binary', upsert: false });
      if (error) throw error;
      const { data } = supabase.storage.from('studio-models').getPublicUrl(path);
      const names = info.meshes.map((m) => m.name);
      setEdit((p) => {
        const match = p.sections.length && p.sections.every((s) => names.includes(s.mesh));
        return { ...p, model_url: data.publicUrl, model_path: path, placeholder: false, sections: match ? p.sections : deriveSections(names) };
      });
      notify('Model uploaded. Review the sections below, then press Save.', 'ok');
    } catch (err) { notify(explainError(err), 'error'); } finally { setBusy(''); }
  };

  const upd = (k, v) => setEdit((p) => ({ ...p, [k]: v }));
  const updArr = (k, i, patch) => setEdit((p) => ({ ...p, [k]: p[k].map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const delArr = (k, i) => setEdit((p) => ({ ...p, [k]: p[k].filter((_, j) => j !== i) }));

  if (!rows) return <div className="st-spinner" style={{ margin: '3rem auto' }} />;

  return (
    <div className="ad-split">
      <aside className="ad-list">
        <div className="st-row st-row--wrap">
          <input className="st-input" placeholder="new-product-id" value={newId} onChange={(e) => setNewId(e.target.value)} aria-label="New product id" />
          <button className="st-btn st-btn--primary st-btn--sm" onClick={createNew}>Add product</button>
        </div>
        <button className="st-btn st-btn--ghost st-btn--sm" onClick={seedDefaults} disabled={busy === 'seed'}>Store default products in database</button>
        <ul className="st-list">
          {list.map((p) => (
            <li key={p.id} className={p.id === selId ? 'ad-sel' : ''}>
              <div><strong>{p.name}</strong><span>{p.id}{p.inDb ? '' : ' · not in database yet'}{p.is_active === false ? ' · hidden' : ''}{!p.model_url ? ' · no model' : /^\/models\//.test(p.model_url) ? ' · placeholder model' : ' · custom model'}</span></div>
              <button className="st-btn st-btn--ghost st-btn--sm" onClick={() => select(p)}>Edit</button>
            </li>
          ))}
          {edit && !list.some((p) => p.id === edit.id) && <li className="ad-sel"><div><strong>{edit.name}</strong><span>{edit.id} · new (unsaved)</span></div></li>}
        </ul>
      </aside>

      <section className="ad-edit">
        {!edit ? <p className="st-note">Select a product to edit its 3D model, sections, colours, materials and sizes.</p> : (
          <>
            <div className="st-modal__head"><h2>{edit.name || edit.id}</h2><a className="st-btn st-btn--ghost st-btn--sm" href={`/studio?product=${edit.id}`} target="_blank" rel="noopener">Preview in studio ↗</a></div>
            <div className="st-grid2">
              <label className="st-field">Name<input className="st-input" value={edit.name || ''} onChange={(e) => upd('name', e.target.value)} /></label>
              <label className="st-field">Category<input className="st-input" value={edit.category || ''} onChange={(e) => upd('category', e.target.value)} /></label>
              <label className="st-field">Sort order<input className="st-input" type="number" value={edit.sort_order ?? 0} onChange={(e) => upd('sort_order', e.target.value)} /></label>
              <label className="st-check"><input type="checkbox" checked={edit.is_active !== false} onChange={(e) => upd('is_active', e.target.checked)} /> Visible to customers</label>
            </div>
            <label className="st-field">Description<textarea className="st-input" rows={2} value={edit.description || ''} onChange={(e) => upd('description', e.target.value)} /></label>
            <label className="st-field">Sizes (comma separated)<input className="st-input" value={(edit.sizes || []).join(', ')} onChange={(e) => upd('sizes', e.target.value.split(',').map((s) => s.trim()).filter(Boolean))} /></label>

            <h3 className="st-h">3D model (GLB)</h3>
            <div className="ad-box">
              <p className="st-note">Current: {edit.model_url ? <code>{edit.model_url}</code> : 'none'} {edit.model_url && /^\/models\//.test(edit.model_url) && <b style={{ color: '#ffb08f' }}>— PLACEHOLDER</b>}</p>
              <div className="st-row st-row--wrap">
                <label className="st-btn st-btn--primary st-btn--sm" style={{ cursor: 'pointer' }}>{busy === 'model' ? 'Uploading…' : 'Upload .glb model'}<input type="file" accept=".glb,model/gltf-binary" hidden onChange={onModel} disabled={busy === 'model'} /></label>
                {edit.model_url && !/^\/models\//.test(edit.model_url) && <button className="st-btn st-btn--ghost st-btn--sm" onClick={() => setEdit((p) => ({ ...p, model_url: null, model_path: null }))}>Revert to built-in model</button>}
              </div>
              <p className="st-note">Each editable section must be a <b>separate mesh</b> with its own name and UVs. Keep under ~100k triangles for mobile. See public/models/README.md.</p>
              {inspect && (
                <div className="ad-inspect">
                  <strong>{inspect.file}</strong> — {(inspect.size / 1024).toFixed(0)} KB, {inspect.tris.toLocaleString()} triangles, {inspect.meshes.length} meshes
                  {inspect.tris > 100000 && <div className="st-alert">Heavy model: over 100k triangles may be slow on phones.</div>}
                  {inspect.skinned > 0 && <div className="st-alert">{inspect.skinned} skinned mesh(es) are not supported.</div>}
                  {inspect.noUv > 0 && <div className="st-alert">{inspect.noUv} mesh(es) have no UV map — logo placement will still work but textures will not tile.</div>}
                  {inspect.multi > 0 && <div className="st-alert">{inspect.multi} mesh(es) use multiple materials; only the first is used.</div>}
                  <small>Meshes: {inspect.meshes.map((m) => `${m.name} (${m.tris})`).join(', ')}</small>
                </div>
              )}
            </div>

            <h3 className="st-h">Sections (one per mesh)</h3>
            <div className="ad-table">
              {(edit.sections || []).map((s, i) => (
                <div className="ad-trow" key={i}>
                  <input className="st-input" value={s.mesh} onChange={(e) => updArr('sections', i, { mesh: e.target.value })} aria-label="Mesh name" placeholder="mesh name" />
                  <input className="st-input" value={s.label} onChange={(e) => updArr('sections', i, { label: e.target.value })} aria-label="Label" placeholder="label" />
                  <input type="color" className="st-input st-input--color" value={s.color || '#888888'} onChange={(e) => updArr('sections', i, { color: e.target.value })} aria-label="Default colour" />
                  <label className="st-check" title="Apply PU / leather / fabric material to this section"><input type="checkbox" checked={s.useMaterial !== false} onChange={(e) => updArr('sections', i, { useMaterial: e.target.checked })} /> Material</label>
                  <button className="st-icon" onClick={() => delArr('sections', i)} aria-label="Remove section">✕</button>
                </div>
              ))}
              <button className="st-btn st-btn--ghost st-btn--sm" onClick={() => upd('sections', [...(edit.sections || []), { mesh: '', label: '', color: '#E11D48', useMaterial: true }])}>＋ Add section</button>
            </div>

            <h3 className="st-h">Available colours</h3>
            <div className="ad-table">
              {(edit.colors || []).map((c, i) => (
                <div className="ad-trow ad-trow--color" key={i}>
                  <input type="color" className="st-input st-input--color" value={c.hex} onChange={(e) => updArr('colors', i, { hex: e.target.value })} aria-label="Colour" />
                  <input className="st-input" value={c.name} onChange={(e) => updArr('colors', i, { name: e.target.value })} aria-label="Colour name" />
                  <button className="st-icon" onClick={() => delArr('colors', i)} aria-label="Remove colour">✕</button>
                </div>
              ))}
              <button className="st-btn st-btn--ghost st-btn--sm" onClick={() => upd('colors', [...(edit.colors || []), { name: 'New colour', hex: '#ff5a1f' }])}>＋ Add colour</button>
            </div>

            <h3 className="st-h">Available materials</h3>
            <div className="ad-table">
              {(edit.materials || []).map((m, i) => (
                <div className="ad-box" key={i}>
                  <div className="st-grid2">
                    <label className="st-field">Id<input className="st-input" value={m.id} onChange={(e) => updArr('materials', i, { id: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} /></label>
                    <label className="st-field">Label<input className="st-input" value={m.label} onChange={(e) => updArr('materials', i, { label: e.target.value })} /></label>
                  </div>
                  <label className="st-field">Description<input className="st-input" value={m.description || ''} onChange={(e) => updArr('materials', i, { description: e.target.value })} /></label>
                  <div className="st-grid2">
                    <label className="st-field">Roughness {m.roughness}<input type="range" min="0.1" max="1" step="0.01" value={m.roughness ?? 0.5} onChange={(e) => updArr('materials', i, { roughness: +e.target.value })} /></label>
                    <label className="st-field">Surface texture
                      <select className="st-input" value={m.bump || 'none'} onChange={(e) => updArr('materials', i, { bump: e.target.value })}>
                        <option value="none">Smooth</option><option value="micro">Fine PU grain</option><option value="grain">Cowhide grain</option><option value="weave">Fabric weave</option>
                      </select>
                    </label>
                  </div>
                  <button className="st-btn st-btn--danger st-btn--sm" onClick={() => delArr('materials', i)}>Remove material</button>
                </div>
              ))}
              <button className="st-btn st-btn--ghost st-btn--sm" onClick={() => upd('materials', [...(edit.materials || []), { id: 'new-material', label: 'New material', description: '', roughness: 0.5, clearcoat: 0, bump: 'none', bumpScale: 0.5, bumpRepeat: 8 }])}>＋ Add material</button>
            </div>

            <div className="st-row st-row--end" style={{ position: 'sticky', bottom: 0, padding: '0.8rem 0', background: 'var(--st-bg)' }}>
              <button className="st-btn st-btn--primary" onClick={save} disabled={busy === 'save'}>{busy === 'save' ? 'Saving…' : 'Save product'}</button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

/* ───────────────────────── customer designs ───────────────────────── */
function DesignsTab({ notify }) {
  const [rows, setRows] = useState(null);
  const [urls, setUrls] = useState({});
  const [detail, setDetail] = useState(null);
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('studio_designs').select('id,ref_code,product_id,product_name,material,config,preview_path,artwork,created_at').order('created_at', { ascending: false }).limit(150);
    if (error) { notify(explainError(error), 'error'); setRows([]); return; }
    setRows(data);
    const paths = data.map((d) => d.preview_path).filter(Boolean);
    if (paths.length) {
      const { data: signed } = await supabase.storage.from('studio-previews').createSignedUrls(paths, 3600);
      setUrls(Object.fromEntries((signed || []).filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl])));
    }
  }, [notify]);
  useEffect(() => { load(); }, [load]);

  const signedDownload = async (bucket, path, name) => {
    const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 120, { download: name || true });
    if (error) return notify(explainError(error), 'error');
    const a = document.createElement('a'); a.href = data.signedUrl; a.download = name || ''; document.body.appendChild(a); a.click(); a.remove();
  };

  const remove = async (d) => {
    if (!window.confirm(`Permanently delete design ${d.ref_code} and its files?`)) return;
    const files = [d.preview_path, ...(d.artwork || []).map((a) => a.path)].filter(Boolean);
    await supabase.storage.from('studio-previews').remove([d.preview_path].filter(Boolean));
    await supabase.storage.from('studio-artwork').remove((d.artwork || []).map((a) => a.path).filter(Boolean));
    const { error } = await supabase.from('studio_designs').delete().eq('id', d.id);
    if (error) return notify(explainError(error), 'error');
    notify(`Deleted ${d.ref_code} (${files.length} file(s)).`, 'ok'); setDetail(null); load();
  };

  if (!rows) return <div className="st-spinner" style={{ margin: '3rem auto' }} />;
  const shown = rows.filter((d) => !q || (d.ref_code + ' ' + (d.product_name || '')).toLowerCase().includes(q.toLowerCase()));

  return (
    <div>
      <div className="st-row st-row--wrap" style={{ marginBottom: '1rem' }}>
        <input className="st-input" style={{ maxWidth: 320 }} placeholder="Search reference or product…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="st-btn st-btn--ghost st-btn--sm" onClick={load}>Refresh</button>
        <span className="st-note">{shown.length} design(s)</span>
      </div>
      {shown.length === 0 && <p className="st-note">No customer designs yet.</p>}
      <div className="ad-cards">
        {shown.map((d) => (
          <article className="ad-card" key={d.id}>
            <div className="ad-card__img">{urls[d.preview_path] ? <img src={urls[d.preview_path]} alt={`Preview of ${d.ref_code}`} loading="lazy" /> : <span>No preview</span>}</div>
            <div className="ad-card__body">
              <strong>{d.ref_code}</strong>
              <span>{d.product_name} · {d.material}</span>
              <span>{formatDate(d.created_at)} · {(d.artwork || []).length} artwork file(s)</span>
              <div className="st-row st-row--wrap">
                <button className="st-btn st-btn--ghost st-btn--sm" onClick={() => setDetail(d)}>Details</button>
                {d.preview_path && <button className="st-btn st-btn--ghost st-btn--sm" onClick={() => signedDownload('studio-previews', d.preview_path, `${d.ref_code}-preview.png`)}>Preview ⬇</button>}
                <a className="st-btn st-btn--ghost st-btn--sm" href={`/studio?ref=${d.ref_code}`} target="_blank" rel="noopener">Open in 3D ↗</a>
              </div>
            </div>
          </article>
        ))}
      </div>
      {detail && (
        <div className="st-modal" role="dialog" aria-modal="true">
          <div className="st-modal__box">
            <div className="st-modal__head"><h2>{detail.ref_code}</h2><button className="st-icon" onClick={() => setDetail(null)} aria-label="Close">✕</button></div>
            {urls[detail.preview_path] && <img src={urls[detail.preview_path]} alt="" style={{ width: '100%', borderRadius: 12, background: '#eee' }} />}
            <p className="st-note">{detail.product_name} · {detail.material} · {formatDate(detail.created_at)}</p>
            <h4 className="st-sub">Panel colours</h4>
            <div className="st-row st-row--wrap">{Object.entries(detail.config?.colors || {}).map(([k, v]) => <span key={k} className="ad-pill"><i style={{ background: v }} />{k} {v}</span>)}</div>
            <h4 className="st-sub">Logos & text ({(detail.config?.layers || []).length})</h4>
            <ul className="st-list">
              {(detail.config?.layers || []).map((l) => (
                <li key={l.id}><div><strong>{l.kind === 'text' ? `“${l.text}” — ${l.font}, ${l.color}` : l.name}</strong><span>on {l.mesh} · size {Math.round(l.width * 100)} · rotation {Math.round(l.rot)}°</span></div></li>
              ))}
            </ul>
            <h4 className="st-sub">Original artwork files</h4>
            {(detail.artwork || []).length === 0 ? <p className="st-note">None uploaded.</p> : (
              <ul className="st-list">
                {detail.artwork.map((a) => (
                  <li key={a.path}><div><strong>{a.name || a.path}</strong><span>{a.size ? (a.size / 1024).toFixed(0) + ' KB' : ''} {a.type || ''}</span></div>
                    <button className="st-btn st-btn--primary st-btn--sm" onClick={() => signedDownload('studio-artwork', a.path, a.name)}>Download</button></li>
                ))}
              </ul>
            )}
            <div className="st-row st-row--end"><button className="st-btn st-btn--danger st-btn--sm" onClick={() => remove(detail)}>Delete design</button></div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────────────────────── quotations ───────────────────────── */
const STATUSES = ['new', 'contacted', 'quoted', 'won', 'lost'];

function QuotesTab({ notify }) {
  const [rows, setRows] = useState(null);
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('studio_quotes').select('*').order('created_at', { ascending: false }).limit(500);
    if (error) { notify(explainError(error), 'error'); setRows([]); return; }
    setRows(data);
  }, [notify]);
  useEffect(() => { load(); }, [load]);

  const patch = async (id, p) => {
    const { error } = await supabase.from('studio_quotes').update(p).eq('id', id);
    if (error) return notify(explainError(error), 'error');
    setRows((r) => r.map((x) => (x.id === id ? { ...x, ...p } : x)));
  };
  const remove = async (x) => {
    if (!window.confirm(`Delete the quotation request from ${x.name}?`)) return;
    const { error } = await supabase.from('studio_quotes').delete().eq('id', x.id);
    if (error) return notify(explainError(error), 'error');
    setRows((r) => r.filter((y) => y.id !== x.id));
  };

  const exportCsv = () => {
    const cols = ['created_at', 'status', 'ref_code', 'name', 'company', 'email', 'whatsapp', 'country', 'product', 'material', 'quantity', 'sizes', 'notes', 'admin_notes'];
    const esc = (v) => `"${String(typeof v === 'object' && v ? JSON.stringify(v) : v ?? '').replace(/"/g, '""')}"`;
    const csv = [cols.join(','), ...shown.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\r\n');
    downloadBlob(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }), `shotric-quotes-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  if (!rows) return <div className="st-spinner" style={{ margin: '3rem auto' }} />;
  const shown = rows.filter((r) => (filter === 'all' || r.status === filter) && (!q || JSON.stringify(r).toLowerCase().includes(q.toLowerCase())));

  return (
    <div>
      <div className="st-row st-row--wrap" style={{ marginBottom: '1rem' }}>
        <input className="st-input" style={{ maxWidth: 300 }} placeholder="Search name, company, country, ref…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="st-input" style={{ maxWidth: 170 }} value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">All statuses</option>{STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <button className="st-btn st-btn--ghost st-btn--sm" onClick={load}>Refresh</button>
        <button className="st-btn st-btn--ghost st-btn--sm" onClick={exportCsv} disabled={!shown.length}>Export CSV</button>
        <span className="st-note">{shown.length} request(s)</span>
      </div>
      {shown.length === 0 && <p className="st-note">No quotation requests.</p>}
      <div className="ad-quotes">
        {shown.map((x) => (
          <article className="ad-quote" key={x.id}>
            <div className="ad-quote__head">
              <div><strong>{x.name}</strong> <span className="st-note">· {x.company} · {x.country}</span><div className="st-note">{formatDate(x.created_at)}</div></div>
              <select className={'st-input ad-status ad-status--' + x.status} value={x.status} onChange={(e) => patch(x.id, { status: e.target.value })} aria-label="Status">
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="ad-quote__grid">
              <span>Product<b>{x.product}</b></span><span>Material<b>{x.material || '—'}</b></span><span>Quantity<b>{x.quantity.toLocaleString()}</b></span>
              <span>Sizes<b>{Object.keys(x.sizes || {}).length ? Object.entries(x.sizes).map(([k, v]) => `${k}:${v}`).join('  ') : '—'}</b></span>
              <span>Design ref<b>{x.ref_code ? <a href={`/studio?ref=${x.ref_code}`} target="_blank" rel="noopener" style={{ color: 'var(--st-accent)' }}>{x.ref_code} ↗</a> : '—'}</b></span>
            </div>
            {x.notes && <p className="ad-notes">“{x.notes}”</p>}
            <div className="st-row st-row--wrap">
              <a className="st-btn st-btn--wa st-btn--sm" target="_blank" rel="noopener" href={`https://wa.me/${x.whatsapp.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(`Hello ${x.name}, this is Shotric International regarding your quotation request${x.ref_code ? ' (design ' + x.ref_code + ')' : ''}.`)}`}>WhatsApp {x.whatsapp}</a>
              <a className="st-btn st-btn--ghost st-btn--sm" href={`mailto:${x.email}?subject=${encodeURIComponent('Your Shotric quotation request' + (x.ref_code ? ' ' + x.ref_code : ''))}`}>{x.email}</a>
              <button className="st-btn st-btn--danger st-btn--sm" onClick={() => remove(x)}>Delete</button>
            </div>
            <label className="st-field">Internal notes<textarea className="st-input" rows={2} defaultValue={x.admin_notes || ''} onBlur={(e) => e.target.value !== (x.admin_notes || '') && patch(x.id, { admin_notes: e.target.value })} /></label>
          </article>
        ))}
      </div>
    </div>
  );
}
