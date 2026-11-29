/**
 * Default product catalogue for the Design Studio.
 * Rows in the Supabase `studio_products` table override these by `id`
 * (colours, materials, sections, sizes, model_url, active flag), so admins can
 * change everything from the Studio Admin dashboard.
 *
 * NOTE: the /models/*.glb files shipped with the site are PLACEHOLDER models
 * (see public/models/README.md). Mesh names must match `sections[].mesh`.
 */

export const PALETTE = [
  { name: 'Black', hex: '#111111' }, { name: 'White', hex: '#F5F5F5' },
  { name: 'Shotric Red', hex: '#E11D48' }, { name: 'Orange', hex: '#F97316' },
  { name: 'Gold', hex: '#D4A017' }, { name: 'Yellow', hex: '#FACC15' },
  { name: 'Green', hex: '#16A34A' }, { name: 'Sky Blue', hex: '#38BDF8' },
  { name: 'Royal Blue', hex: '#1D4ED8' }, { name: 'Navy', hex: '#0B1F4B' },
  { name: 'Purple', hex: '#7C3AED' }, { name: 'Pink', hex: '#EC4899' },
  { name: 'Maroon', hex: '#7F1D1D' }, { name: 'Grey', hex: '#6B7280' },
  { name: 'Silver', hex: '#C0C4CC' }, { name: 'Tan', hex: '#C8A27A' },
];

export const LEATHER_MATERIALS = [
  { id: 'pu', label: 'PU Leather', description: 'Smooth synthetic leather with an even, easy-to-clean finish.', roughness: 0.38, clearcoat: 0.3, bump: 'micro', bumpScale: 0.12, bumpRepeat: 10 },
  { id: 'cowhide', label: 'Genuine Cowhide Leather', description: 'Natural leather with a visible grain and a richer feel.', roughness: 0.52, clearcoat: 0.12, bump: 'grain', bumpScale: 0.9, bumpRepeat: 5 },
];

const FABRIC = (id, label, description, extra = {}) => ({ id, label, description, roughness: 0.85, clearcoat: 0, bump: 'weave', bumpScale: 0.5, bumpRepeat: 36, sheen: 0.6, ...extra });

export const DEFAULT_PRODUCTS = [
  {
    id: 'boxing-gloves', name: 'Boxing Gloves', category: 'Combat Sports', sort_order: 1, is_active: true,
    description: 'Training and sparring boxing gloves with fully customisable panels.',
    model_url: '/models/boxing-gloves.glb', placeholder: true,
    sections: [
      { mesh: 'Back', label: 'Back of Hand', useMaterial: true, color: '#141414' },
      { mesh: 'Palm', label: 'Palm', useMaterial: true, color: '#1d1d1d' },
      { mesh: 'Knuckle', label: 'Knuckle Panel', useMaterial: true, color: '#E11D48' },
      { mesh: 'Thumb', label: 'Thumb', useMaterial: true, color: '#141414' },
      { mesh: 'Wrist', label: 'Wrist Padding', useMaterial: true, color: '#141414' },
      { mesh: 'Cuff', label: 'Cuff', useMaterial: true, color: '#E11D48' },
      { mesh: 'Strap', label: 'Velcro Strap', useMaterial: false, color: '#0a0a0a' },
      { mesh: 'Piping', label: 'Piping', useMaterial: false, color: '#f5f5f5' },
    ],
    materials: LEATHER_MATERIALS, sizes: ['8oz', '10oz', '12oz', '14oz', '16oz'], colors: PALETTE,
  },
  {
    id: 'mma-gloves', name: 'MMA Gloves', category: 'Combat Sports', sort_order: 2, is_active: true,
    description: 'Open-finger MMA and sparring gloves.',
    model_url: '/models/mma-gloves.glb', placeholder: true,
    sections: [
      { mesh: 'Back', label: 'Back of Hand', useMaterial: true, color: '#141414' },
      { mesh: 'Palm', label: 'Palm', useMaterial: true, color: '#1d1d1d' },
      { mesh: 'Knuckle', label: 'Knuckle Panel', useMaterial: true, color: '#E11D48' },
      { mesh: 'Fingers', label: 'Finger Section', useMaterial: true, color: '#1d1d1d' },
      { mesh: 'Thumb', label: 'Thumb', useMaterial: true, color: '#141414' },
      { mesh: 'Wrist', label: 'Wrist Padding', useMaterial: true, color: '#141414' },
      { mesh: 'Cuff', label: 'Cuff', useMaterial: true, color: '#E11D48' },
      { mesh: 'Strap', label: 'Velcro Strap', useMaterial: false, color: '#0a0a0a' },
      { mesh: 'Piping', label: 'Piping', useMaterial: false, color: '#f5f5f5' },
    ],
    materials: LEATHER_MATERIALS, sizes: ['S', 'M', 'L', 'XL'], colors: PALETTE,
  },
  {
    id: 'head-guard', name: 'Head Guards', category: 'Protective Gear', sort_order: 3, is_active: true,
    description: 'Sparring head guards with customisable shell panels.',
    model_url: '/models/head-guard.glb', placeholder: true,
    sections: [
      { mesh: 'Crown', label: 'Crown', useMaterial: true, color: '#141414' },
      { mesh: 'Forehead', label: 'Forehead Band', useMaterial: true, color: '#E11D48' },
      { mesh: 'Cheeks', label: 'Cheek / Side Panels', useMaterial: true, color: '#1d1d1d' },
      { mesh: 'Back', label: 'Back Panel', useMaterial: true, color: '#141414' },
      { mesh: 'Chin', label: 'Chin Bar', useMaterial: true, color: '#E11D48' },
      { mesh: 'Trim', label: 'Trim', useMaterial: false, color: '#f5f5f5' },
    ],
    materials: LEATHER_MATERIALS, sizes: ['S', 'M', 'L', 'XL'], colors: PALETTE,
  },
  {
    id: 'rash-guard', name: 'Rash Guards', category: 'Sportswear', sort_order: 4, is_active: true,
    description: 'Long-sleeve compression rash guards with sublimation-style customisation.',
    model_url: '/models/rash-guard.glb', placeholder: true,
    sections: [
      { mesh: 'Front', label: 'Front Panel', useMaterial: true, color: '#E11D48' },
      { mesh: 'Back', label: 'Back Panel', useMaterial: true, color: '#E11D48' },
      { mesh: 'Sleeves', label: 'Sleeves', useMaterial: true, color: '#111111' },
      { mesh: 'Hem', label: 'Hem Band', useMaterial: true, color: '#111111' },
      { mesh: 'Collar', label: 'Collar', useMaterial: true, color: '#111111' },
    ],
    materials: [
      FABRIC('poly-spandex', 'Polyester / Spandex Blend', 'Stretch performance fabric.'),
      FABRIC('polyester', 'Polyester', 'Lightweight performance fabric.'),
    ],
    sizes: ['XS', 'S', 'M', 'L', 'XL', '2XL'], colors: PALETTE,
  },
  {
    id: 'boxing-shorts', name: 'Boxing Shorts', category: 'Sportswear', sort_order: 5, is_active: true,
    description: 'Boxing and MMA fight shorts with custom panels and side stripes.',
    model_url: '/models/boxing-shorts.glb', placeholder: true,
    sections: [
      { mesh: 'Waistband', label: 'Waistband', useMaterial: true, color: '#111111' },
      { mesh: 'Front', label: 'Front Panel', useMaterial: true, color: '#E11D48' },
      { mesh: 'Back', label: 'Back Panel', useMaterial: true, color: '#E11D48' },
      { mesh: 'Legs', label: 'Leg Panels', useMaterial: true, color: '#E11D48' },
      { mesh: 'Hems', label: 'Leg Hems', useMaterial: true, color: '#111111' },
      { mesh: 'SideStripes', label: 'Side Stripes', useMaterial: true, color: '#f5f5f5' },
    ],
    materials: [
      FABRIC('satin', 'Satin', 'Glossy fight-short fabric.', { roughness: 0.32, bump: 'none', sheen: 0.2 }),
      FABRIC('polyester', 'Polyester', 'Lightweight woven fabric.', { roughness: 0.6 }),
    ],
    sizes: ['S', 'M', 'L', 'XL', '2XL'], colors: PALETTE,
  },
  {
    id: 't-shirt', name: 'T-Shirts', category: 'Sportswear', sort_order: 6, is_active: true,
    description: 'Custom T-shirts with printable front, back and sleeves.',
    model_url: '/models/t-shirt.glb', placeholder: true,
    sections: [
      { mesh: 'Front', label: 'Front Panel', useMaterial: true, color: '#E11D48' },
      { mesh: 'Back', label: 'Back Panel', useMaterial: true, color: '#E11D48' },
      { mesh: 'Sleeves', label: 'Sleeves', useMaterial: true, color: '#E11D48' },
      { mesh: 'Hem', label: 'Hem Band', useMaterial: true, color: '#111111' },
      { mesh: 'Collar', label: 'Collar', useMaterial: true, color: '#111111' },
    ],
    materials: [
      FABRIC('cotton', 'Cotton', 'Soft cotton jersey.', { bumpRepeat: 44, sheen: 0.3 }),
      FABRIC('polyester', 'Polyester', 'Quick-dry performance fabric.'),
    ],
    sizes: ['XS', 'S', 'M', 'L', 'XL', '2XL'], colors: PALETTE,
  },
  {
    id: 'punching-bag', name: 'Punching Bags', category: 'Gym Equipment', sort_order: 7, is_active: true,
    description: 'Heavy punching bags with branded panels and colour bands.',
    model_url: '/models/punching-bag.glb', placeholder: true,
    sections: [
      { mesh: 'Front', label: 'Front Panel', useMaterial: true, color: '#141414' },
      { mesh: 'Back', label: 'Back Panel', useMaterial: true, color: '#141414' },
      { mesh: 'TopCap', label: 'Top Cap', useMaterial: true, color: '#E11D48' },
      { mesh: 'BottomCap', label: 'Bottom Cap', useMaterial: true, color: '#E11D48' },
      { mesh: 'Bands', label: 'Bands', useMaterial: true, color: '#E11D48' },
      { mesh: 'Chains', label: 'Chains', useMaterial: false, color: '#9a9a9a' },
      { mesh: 'Ring', label: 'Hanging Ring', useMaterial: false, color: '#9a9a9a' },
    ],
    materials: [
      ...LEATHER_MATERIALS,
      FABRIC('canvas', 'Canvas', 'Heavy-duty canvas finish.', { roughness: 0.9, bumpRepeat: 20 }),
    ],
    sizes: ['3ft', '4ft', '5ft', '6ft'], colors: PALETTE,
  },
];

/** Merge DB rows over the defaults. Unknown ids (admin-created products) are appended. */
export function mergeProducts(rows) {
  const byId = new Map((rows || []).map((r) => [r.id, r]));
  const out = [];
  for (const d of DEFAULT_PRODUCTS) {
    const r = byId.get(d.id);
    if (!r) { out.push(d); continue; }
    out.push(normalizeRow(r, d));
    byId.delete(d.id);
  }
  for (const r of byId.values()) out.push(normalizeRow(r, null));
  return out.filter((p) => p.is_active !== false).sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99));
}

export function normalizeRow(r, d) {
  const arr = (v, fb) => (Array.isArray(v) && v.length ? v : fb);
  return {
    ...(d || {}),
    ...r,
    model_url: r.model_url || d?.model_url || null,
    placeholder: r.model_url ? false : !!d?.placeholder,
    sections: arr(r.sections, d?.sections || []),
    colors: arr(r.colors, d?.colors || PALETTE),
    materials: arr(r.materials, d?.materials || LEATHER_MATERIALS),
    sizes: arr(r.sizes, d?.sizes || ['S', 'M', 'L', 'XL']),
  };
}

export function deriveSections(meshNames) {
  return meshNames.map((m) => ({ mesh: m, label: m.replace(/[_-]+/g, ' '), useMaterial: true, color: '#E11D48' }));
}

export function emptyDesign(product) {
  const colors = {};
  for (const s of product.sections) colors[s.mesh] = s.color || '#E11D48';
  return {
    productId: product.id,
    material: product.materials[0]?.id || null,
    colors,
    layers: [],
  };
}

export const FONTS = ['Inter', 'Anton', 'Bebas Neue', 'Oswald', 'Playfair Display', 'Permanent Marker'];
export const WHATSAPP = '923266849167';
