import { useMemo, useState } from 'react';
import { submitQuote, explainError } from './api.js';
import { WHATSAPP } from './catalog.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function QuoteModal({ product, design, ensureSaved, onClose }) {
  const materials = product.materials;
  const [f, setF] = useState({ name: '', company: '', email: '', whatsapp: '', country: '', material: design.material || materials[0]?.id, quantity: '', notes: '', website: '' });
  const [sizes, setSizes] = useState({});
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState('');
  const [done, setDone] = useState(null);

  const sizeTotal = useMemo(() => Object.values(sizes).reduce((s, v) => s + (parseInt(v, 10) || 0), 0), [sizes]);
  const upd = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const setSize = (s, v) => {
    const next = { ...sizes, [s]: v.replace(/[^0-9]/g, '') };
    setSizes(next);
    const total = Object.values(next).reduce((a, b) => a + (parseInt(b, 10) || 0), 0);
    if (total > 0) setF((p) => ({ ...p, quantity: String(total) }));
  };

  const validate = () => {
    const e = {};
    if (f.name.trim().length < 2) e.name = 'Enter your full name.';
    if (f.company.trim().length < 2) e.company = 'Enter your company / brand name.';
    if (!EMAIL.test(f.email.trim())) e.email = 'Enter a valid email address.';
    if (f.whatsapp.replace(/[^0-9]/g, '').length < 7) e.whatsapp = 'Enter a WhatsApp number with country code.';
    if (f.country.trim().length < 2) e.country = 'Enter your country.';
    const q = parseInt(f.quantity, 10);
    if (!q || q < 1) e.quantity = 'Enter the total quantity.';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async (ev) => {
    ev.preventDefault();
    setFail('');
    if (f.website) return; // honeypot
    if (!validate()) return;
    setBusy(true);
    try {
      const ref = await ensureSaved();
      const matLabel = materials.find((m) => m.id === f.material)?.label || f.material || '';
      const cleanSizes = Object.fromEntries(Object.entries(sizes).filter(([, v]) => parseInt(v, 10) > 0).map(([k, v]) => [k, parseInt(v, 10)]));
      await submitQuote({
        ref, name: f.name.trim(), company: f.company.trim(), email: f.email.trim(), whatsapp: f.whatsapp.trim(),
        country: f.country.trim(), product: product.name, material: matLabel, quantity: parseInt(f.quantity, 10),
        sizes: cleanSizes, notes: f.notes.trim(),
      });
      setDone({ ref, name: f.name.trim() });
    } catch (err) {
      setFail(explainError(err));
    } finally { setBusy(false); }
  };

  if (done) {
    const msg = encodeURIComponent(`Hello Shotric International, I just submitted a quotation request for custom ${product.name}. Design reference: ${done.ref}.`);
    return (
      <div className="st-modal" role="dialog" aria-modal="true" aria-label="Quotation submitted">
        <div className="st-modal__box st-modal__box--center">
          <div className="st-check-big">✓</div>
          <h2>Quotation request sent</h2>
          <p>Thank you, {done.name}. Our team will review your design and reply with a wholesale quotation.</p>
          <div className="st-ref">Design reference <strong>{done.ref}</strong></div>
          <p className="st-note">Keep this number — you can re-open your design with it at any time.</p>
          <div className="st-row st-row--center st-row--wrap">
            <a className="st-btn st-btn--wa" target="_blank" rel="noopener" href={`https://wa.me/${WHATSAPP}?text=${msg}`}>Chat on WhatsApp</a>
            <button className="st-btn st-btn--ghost" onClick={onClose}>Back to designer</button>
          </div>
        </div>
      </div>
    );
  }

  const field = (k, label, props = {}) => (
    <label className={'st-field' + (errors[k] ? ' has-error' : '')}>{label}
      <input className="st-input" value={f[k]} onChange={upd(k)} {...props} />
      {errors[k] && <small className="st-err">{errors[k]}</small>}
    </label>
  );

  return (
    <div className="st-modal" role="dialog" aria-modal="true" aria-label="Request a wholesale quotation">
      <form className="st-modal__box" onSubmit={submit} noValidate>
        <div className="st-modal__head">
          <h2>Request wholesale quotation</h2>
          <button type="button" className="st-icon" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <p className="st-note">Your current design is saved automatically and attached to this request.</p>
        <div className="st-grid2">
          {field('name', 'Full name *', { autoComplete: 'name' })}
          {field('company', 'Company / brand *', { autoComplete: 'organization' })}
          {field('email', 'Email *', { type: 'email', autoComplete: 'email' })}
          {field('whatsapp', 'WhatsApp (with country code) *', { type: 'tel', autoComplete: 'tel', placeholder: '+1 555 123 4567' })}
          {field('country', 'Country *', { autoComplete: 'country-name' })}
          <label className="st-field">Product
            <input className="st-input" value={product.name} readOnly />
          </label>
          <label className="st-field">Material
            <select className="st-input" value={f.material} onChange={upd('material')}>
              {materials.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </label>
          {field('quantity', 'Total quantity *', { inputMode: 'numeric', placeholder: 'e.g. 500' })}
        </div>
        <fieldset className="st-sizes">
          <legend>Size breakdown <span className="st-hint">(optional — total updates automatically)</span></legend>
          <div className="st-sizes__grid">
            {product.sizes.map((s) => (
              <label key={s} className="st-size"><span>{s}</span>
                <input className="st-input" inputMode="numeric" value={sizes[s] || ''} onChange={(e) => setSize(s, e.target.value)} placeholder="0" />
              </label>
            ))}
          </div>
          {sizeTotal > 0 && <small className="st-hint">Sizes total: {sizeTotal}</small>}
        </fieldset>
        <label className="st-field">Additional requirements
          <textarea className="st-input" rows={3} maxLength={2000} value={f.notes} onChange={upd('notes')} placeholder="Packaging, labels, delivery timeline, special finishes…" />
        </label>
        <input type="text" name="website" value={f.website} onChange={upd('website')} tabIndex={-1} autoComplete="off" aria-hidden="true" className="st-hp" />
        {fail && <div className="st-alert" role="alert">{fail}</div>}
        <div className="st-row st-row--end">
          <button type="button" className="st-btn st-btn--ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="st-btn st-btn--primary" disabled={busy}>{busy ? 'Saving design & sending…' : 'Submit quotation request'}</button>
        </div>
      </form>
    </div>
  );
}
