import { supabase } from '../src/lib/supabase.js';
import { artworkFiles, dataUrlToBlob, safeName, uid } from './util.js';
import { mergeProducts } from './catalog.js';

export { supabase };

/** Translate Supabase errors into messages a customer / admin can act on. */
export function explainError(err) {
  const msg = err?.message || String(err || 'Unknown error');
  const code = err?.code || '';
  if (code === 'PGRST202' || code === '42P01' || code === 'PGRST205' || /does not exist|Could not find the (function|table)/i.test(msg)) {
    return 'The Studio database is not set up yet. Run supabase-studio-setup.sql in your Supabase SQL editor, then try again.';
  }
  if (/Bucket not found/i.test(msg)) return 'Storage buckets are missing. Run supabase-studio-setup.sql in your Supabase SQL editor.';
  if (/row-level security|violates row-level|not authorized|permission denied|jwt/i.test(msg)) return 'Permission denied by database security rules (' + msg + ').';
  if (/Failed to fetch|NetworkError|network/i.test(msg)) return 'Could not reach Supabase — check your internet connection, or restore/unpause your project in the Supabase Dashboard.';
  return msg;
}

/** Products: DB rows override the built-in defaults. Falls back to defaults if the table is not set up. */
export async function fetchProducts() {
  try {
    const { data, error } = await supabase.from('studio_products').select('*').order('sort_order');
    if (error) throw error;
    return { products: mergeProducts(data), fromDb: true };
  } catch (e) {
    return { products: mergeProducts([]), fromDb: false, error: explainError(e) };
  }
}

async function upload(bucket, path, blob, contentType) {
  const { error } = await supabase.storage.from(bucket).upload(path, blob, { contentType, upsert: false, cacheControl: '3600' });
  if (error) throw error;
  return path;
}

/**
 * Save a design: uploads the mockup + original artwork files, then creates the DB row through a
 * SECURITY DEFINER function that returns the unique reference number.
 */
export async function saveDesign({ product, design, previewDataUrl }) {
  const id = uid();
  const previewPath = `${id}/preview.png`;
  await upload('studio-previews', previewPath, dataUrlToBlob(previewDataUrl), 'image/png');

  const artwork = [];
  const layers = [];
  for (const l of design.layers) {
    const copy = { ...l };
    if (l.kind === 'logo') {
      const file = artworkFiles.get(l.id);
      if (file) {
        const path = `${id}/${l.id}-${safeName(file.name)}`;
        await upload('studio-artwork', path, file, file.type || 'application/octet-stream');
        artwork.push({ layerId: l.id, path, name: file.name, size: file.size, type: file.type });
        copy.artPath = path;
      } else if (l.artPath) {
        artwork.push({ layerId: l.id, path: l.artPath, name: l.name, reused: true });
      }
    }
    layers.push(copy);
  }
  const config = { version: 1, productId: product.id, productName: product.name, material: design.material, materialLabel: product.materials.find((m) => m.id === design.material)?.label || null, colors: design.colors, layers };
  const { data, error } = await supabase.rpc('studio_create_design', {
    p_id: id, p_product_id: product.id, p_config: config, p_preview_path: previewPath, p_artwork: artwork,
  });
  if (error) throw error;
  return { id, ref: data };
}

export async function loadDesignByRef(ref) {
  const { data, error } = await supabase.rpc('studio_get_design', { p_ref: ref.trim() });
  if (error) throw error;
  if (!data) throw new Error('No design found with that reference number.');
  return data; // { ref_code, product_id, config }
}

export async function submitQuote(q) {
  const { data, error } = await supabase.rpc('studio_submit_quote', {
    p_ref: q.ref || null, p_name: q.name, p_company: q.company, p_email: q.email, p_whatsapp: q.whatsapp,
    p_country: q.country, p_product: q.product, p_material: q.material, p_quantity: q.quantity,
    p_sizes: q.sizes, p_notes: q.notes || '',
  });
  if (error) throw error;
  return data;
}
