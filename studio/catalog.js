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
    description: 'Pro sparring and training boxing gloves with sculpted ergonomic thumb, split palm, grip bar and wraparound cuff.',
    model_url: '/models/boxing-gloves.glb', placeholder: false,
    sections: [
      { mesh: 'Back', label: 'Back of Hand', useMaterial: true, color: '#141417' },
      { mesh: 'Knuckle', label: 'Knuckle & Finger Roll', useMaterial: true, color: '#141417' },
      { mesh: 'Palm', label: 'Palm & Inner Thumb', useMaterial: true, color: '#D91B38' },
      { mesh: 'Thumb', label: 'Outer Thumb', useMaterial: true, color: '#141417' },
      { mesh: 'Wrist', label: 'Quilted Wrist', useMaterial: true, color: '#1A1A1F' },
      { mesh: 'Cuff', label: 'Cuff', useMaterial: true, color: '#141417' },
      { mesh: 'Strap', label: 'Velcro Strap', useMaterial: true, color: '#16161B' },
      { mesh: 'Piping', label: 'Stitched Piping', useMaterial: false, color: '#D91B38' },
    ],
    materials: LEATHER_MATERIALS, sizes: ['8oz', '10oz', '12oz', '14oz', '16oz'], colors: PALETTE,
  },
  {
    id: 'mma-gloves', name: 'MMA Gloves', category: 'Combat Sports', sort_order: 2, is_active: true,
    description: 'Open-palm MMA sparring and grappling gloves with articulated knuckle & dorsal padding.',
    model_url: '/models/mma-gloves.glb', placeholder: false,
    sections: [
      { mesh: 'Knuckle', label: 'Main Knuckle Pad', useMaterial: true, color: '#141417' },
      { mesh: 'Back', label: 'Dorsal Flex Pad', useMaterial: true, color: '#1A1A1F' },
      { mesh: 'Fingers', label: 'Open Finger Stalls', useMaterial: true, color: '#141417' },
      { mesh: 'Palm', label: 'Open-Palm Straps', useMaterial: true, color: '#D91B38' },
      { mesh: 'Thumb', label: 'Articulated Thumb', useMaterial: true, color: '#141417' },
      { mesh: 'Wrist', label: 'Wrist Collar', useMaterial: true, color: '#1A1A1F' },
      { mesh: 'Cuff', label: 'Cuff', useMaterial: true, color: '#141417' },
      { mesh: 'Strap', label: 'Velcro Strap', useMaterial: true, color: '#16161B' },
      { mesh: 'Piping', label: 'Stitched Piping', useMaterial: false, color: '#D91B38' },
    ],
    materials: LEATHER_MATERIALS, sizes: ['S', 'M', 'L', 'XL'], colors: PALETTE,
  },
  {
    id: 'head-guard', name: 'Head Guards', category: 'Protective Gear', sort_order: 3, is_active: true,
    description: 'Mexican-style cheek-protector sparring head guard with padded brow shield and ear guards.',
    model_url: '/models/head-guard.glb', placeholder: false,
    sections: [
      { mesh: 'Forehead', label: 'Brow / Forehead Shield', useMaterial: true, color: '#141417' },
      { mesh: 'Cheeks', label: 'Cheek & Side Guards', useMaterial: true, color: '#141417' },
      { mesh: 'Crown', label: 'Top Crown Straps', useMaterial: true, color: '#1A1A1F' },
      { mesh: 'Back', label: 'Rear Closure Pad', useMaterial: true, color: '#141417' },
      { mesh: 'Trim', label: 'Padded Ear Guards', useMaterial: true, color: '#D91B38' },
      { mesh: 'Chin', label: 'Chin Strap', useMaterial: true, color: '#D91B38' },
    ],
    materials: LEATHER_MATERIALS, sizes: ['S', 'M', 'L', 'XL'], colors: PALETTE,
  },
  {
    id: 'rash-guard', name: 'Rash Guards', category: 'Sportswear', sort_order: 4, is_active: true,
    description: 'Long-sleeve raglan compression rash guard with contoured side panels.',
    model_url: '/models/rash-guard.glb', placeholder: false,
    sections: [
      { mesh: 'Front', label: 'Front Chest Panel', useMaterial: true, color: '#141417' },
      { mesh: 'Back', label: 'Back Panel', useMaterial: true, color: '#141417' },
      { mesh: 'SidePanels', label: 'Compression Side Panels', useMaterial: true, color: '#D91B38' },
      { mesh: 'Sleeves', label: 'Raglan Sleeves', useMaterial: true, color: '#141417' },
      { mesh: 'Hem', label: 'Waist & Wrist Hems', useMaterial: true, color: '#D91B38' },
      { mesh: 'Collar', label: 'Crew Collar', useMaterial: true, color: '#D91B38' },
    ],
    materials: [
      FABRIC('poly-spandex', 'Polyester / Spandex Blend', '4-way stretch compression fabric.'),
      FABRIC('polyester', 'Polyester', 'Lightweight breathable performance fabric.'),
    ],
    sizes: ['XS', 'S', 'M', 'L', 'XL', '2XL'], colors: PALETTE,
  },
  {
    id: 'boxing-shorts', name: 'Boxing Shorts', category: 'Sportswear', sort_order: 5, is_active: true,
    description: 'Tailored boxing and fight shorts with gathered elastic waistband, side panels and V-slit hems.',
    model_url: '/models/boxing-shorts.glb', placeholder: false,
    sections: [
      { mesh: 'Waistband', label: 'Gathered Waistband', useMaterial: true, color: '#D91B38' },
      { mesh: 'Front', label: 'Front Yoke', useMaterial: true, color: '#141417' },
      { mesh: 'Back', label: 'Back Yoke', useMaterial: true, color: '#141417' },
      { mesh: 'Legs', label: 'Main Leg Panels', useMaterial: true, color: '#141417' },
      { mesh: 'SideStripes', label: 'Side Panels', useMaterial: true, color: '#D91B38' },
      { mesh: 'Hems', label: 'V-Slit Leg Hems', useMaterial: true, color: '#D91B38' },
    ],
    materials: [
      FABRIC('satin', 'Pro Satin', 'Glossy heavyweight fight-short satin.', { roughness: 0.30, bump: 'none', sheen: 0.35 }),
      FABRIC('polyester', 'Microfibre Polyester', 'Matte lightweight fight-short weave.', { roughness: 0.58 }),
    ],
    sizes: ['S', 'M', 'L', 'XL', '2XL'], colors: PALETTE,
  },
  {
    id: 't-shirt', name: 'T-Shirts', category: 'Sportswear', sort_order: 6, is_active: true,
    description: 'Athletic tailored crew-neck T-shirt with printable chest, back and sleeves.',
    model_url: '/models/t-shirt.glb', placeholder: false,
    sections: [
      { mesh: 'Front', label: 'Front Panel', useMaterial: true, color: '#141417' },
      { mesh: 'Back', label: 'Back Panel', useMaterial: true, color: '#141417' },
      { mesh: 'Sleeves', label: 'Short Sleeves', useMaterial: true, color: '#18181D' },
      { mesh: 'Hem', label: 'Hem & Sleeve Trim', useMaterial: true, color: '#D91B38' },
      { mesh: 'Collar', label: 'Ribbed Collar', useMaterial: true, color: '#D91B38' },
    ],
    materials: [
      FABRIC('cotton', 'Combed Cotton', 'Soft breathable cotton jersey.', { bumpRepeat: 44, sheen: 0.3 }),
      FABRIC('polyester', 'Performance Dry-Fit', 'Quick-dry athletic knit.'),
    ],
    sizes: ['XS', 'S', 'M', 'L', 'XL', '2XL'], colors: PALETTE,
  },
  {
    id: 'punching-bag', name: 'Punching Bags', category: 'Gym Equipment', sort_order: 7, is_active: true,
    description: 'Stuffed leather heavy bag with stitched accent bands, D-ring tabs, steel chains and swivel.',
    model_url: '/models/punching-bag.glb', placeholder: false,
    sections: [
      { mesh: 'Front', label: 'Front Leather Body', useMaterial: true, color: '#141417' },
      { mesh: 'Back', label: 'Back Leather Body', useMaterial: true, color: '#141417' },
      { mesh: 'TopCap', label: 'Top Cap & Hanger Tabs', useMaterial: true, color: '#18181D' },
      { mesh: 'BottomCap', label: 'Bottom Cap', useMaterial: true, color: '#18181D' },
      { mesh: 'Bands', label: 'Stitched Accent Bands', useMaterial: true, color: '#D91B38' },
      { mesh: 'Chains', label: 'Steel Chains & D-Rings', useMaterial: false, color: '#B8BDC4' },
      { mesh: 'Ring', label: 'Top Swivel & Shackle', useMaterial: false, color: '#C8CDD4' },
    ],
    materials: [
      ...LEATHER_MATERIALS,
      FABRIC('canvas', 'Heavy-Duty Canvas', 'Reinforced gym canvas finish.', { roughness: 0.9, bumpRepeat: 20 }),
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

// Transparent-background vector Shotric International crest (editable / removable 3D decal layer)
const CREST_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="680" height="190" viewBox="0 0 680 190">
  <g transform="translate(88,95) rotate(-45)">
    <rect x="-50" y="-16" width="100" height="32" rx="10" fill="#FFFFFF"/>
    <rect x="-14" y="-54" width="46" height="28" rx="4" fill="#E11D48"/>
    <rect x="38" y="-54" width="22" height="28" rx="4" fill="#E11D48"/>
    <rect x="-60" y="26" width="22" height="28" rx="4" fill="#FFFFFF"/>
    <rect x="-32" y="26" width="46" height="28" rx="4" fill="#E11D48"/>
  </g>
  <rect x="176" y="34" width="18" height="122" rx="6" fill="#E11D48"/>
  <text x="212" y="96" fill="#FFFFFF" font-family="Inter,Arial,sans-serif" font-weight="900" font-size="68" letter-spacing="2">SHOTRIC</text>
  <text x="214" y="146" fill="#FFFFFF" font-family="Inter,Arial,sans-serif" font-weight="700" font-size="40" letter-spacing="4.5">INTERNATIONAL</text>
</svg>`;
export const SHOTRIC_CREST_URL = 'data:image/svg+xml;utf8,' + encodeURIComponent(CREST_SVG);

const DEFAULT_CREST_PLACEMENT = {
  'boxing-gloves': { mesh: 'Strap', pos: [0, -0.857, 0.403], normal: [0, 0, 1], width: 0.56 },
  'mma-gloves':    { mesh: 'Knuckle', pos: [0, 0.425, 0.414], normal: [0, 0, 1], width: 0.72 },
  'head-guard':    { mesh: 'Forehead', pos: [0, 0.564, -1.196], normal: [0, 0, -1], width: 0.92 },
  'rash-guard':    { mesh: 'Front', pos: [0, 0.436, -0.418], normal: [0, 0, -1], width: 0.62 },
  'boxing-shorts': { mesh: 'Waistband', pos: [0, 0.982, -0.513], normal: [0, 0, -1], width: 0.54 },
  't-shirt':       { mesh: 'Front', pos: [0, 0.516, -0.477], normal: [0, 0, -1], width: 0.68 },
  'punching-bag':  { mesh: 'Front', pos: [0, -0.255, -0.351], normal: [0, 0, -1], width: 0.58 },
};

export function emptyDesign(product) {
  const colors = {};
  for (const s of product.sections) colors[s.mesh] = s.color || '#E11D48';
  const preset = !product.model_path && DEFAULT_CREST_PLACEMENT[product.id];
  const layers = preset && product.sections.some((s) => s.mesh === preset.mesh)
    ? [{ id: 'shotric-crest', kind: 'logo', name: 'Shotric Brand Crest (removable)', src: SHOTRIC_CREST_URL, aspect: 680 / 190, rot: 0, ...preset }]
    : [];
  return {
    productId: product.id,
    material: product.materials[0]?.id || null,
    colors,
    layers,
  };
}

export const FONTS = ['Inter', 'Anton', 'Bebas Neue', 'Oswald', 'Playfair Display', 'Permanent Marker'];
export const WHATSAPP = '923266849167';
