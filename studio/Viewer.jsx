import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { DecalGeometry } from 'three/examples/jsm/geometries/DecalGeometry.js';
import { getBumpTexture, makeTextTexture } from './textures.js';

/* ───────────────────────── model loading ───────────────────────── */
const TARGET_SIZE = 2.4;
const gltfCache = new Map();

function loadGLTF(url) {
  if (!gltfCache.has(url)) {
    const loader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
    loader.setDRACOLoader(draco);
    loader.setMeshoptDecoder(MeshoptDecoder);
    const p = new Promise((res, rej) => loader.load(url, res, undefined, (e) => rej(e instanceof Error ? e : new Error('Could not load 3D model'))));
    p.catch(() => gltfCache.delete(url));
    gltfCache.set(url, p);
  }
  return gltfCache.get(url);
}

/**
 * Bake every mesh of the GLB into one shared, centred, normalised coordinate space.
 * Meshes keep their names (= editable sections). Decals/raycasts then work in plain world space.
 */
function bakeScene(gltf) {
  gltf.scene.updateMatrixWorld(true);
  const list = [];
  gltf.scene.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && o.geometry?.attributes?.position) list.push(o); });
  if (!list.length) throw new Error('This GLB contains no static meshes.');
  const box = new THREE.Box3();
  list.forEach((m) => { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld)); });
  const c = box.getCenter(new THREE.Vector3());
  const s = box.getSize(new THREE.Vector3());
  const k = TARGET_SIZE / Math.max(s.x, s.y, s.z, 1e-6);
  const norm = new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
  const meshes = {};
  list.forEach((m, i) => {
    const geo = m.geometry.clone();
    geo.applyMatrix4(norm.clone().multiply(m.matrixWorld));
    if (!geo.attributes.normal) geo.computeVertexNormals();
    geo.clearGroups();
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    const name = m.name || `mesh_${i}`;
    const baseMat = Array.isArray(m.material) ? m.material[0] : m.material;
    const mat = new THREE.MeshPhysicalMaterial({ color: baseMat?.color ? baseMat.color.clone() : new THREE.Color('#888'), side: baseMat?.side === THREE.DoubleSide ? THREE.DoubleSide : THREE.FrontSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    meshes[name] = mesh;
  });
  const sz = new THREE.Box3();
  Object.values(meshes).forEach((m) => { m.geometry.computeBoundingBox(); sz.union(m.geometry.boundingBox); });
  return { meshes, bounds: sz };
}

/* ───────────────────────── orientation helpers ───────────────────────── */
export function basisQuat(normal, rotDeg = 0) {
  const z = new THREE.Vector3(...normal).normalize();
  const x = new THREE.Vector3(0, 1, 0).cross(z);
  if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
  x.normalize();
  const y = new THREE.Vector3().crossVectors(z, x);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (rotDeg * Math.PI) / 180));
  return q;
}

function hitNormal(hit) {
  try {
    const g = hit.object.geometry, n = g.attributes.normal, p = g.attributes.position, f = hit.face;
    const A = new THREE.Vector3().fromBufferAttribute(p, f.a), B = new THREE.Vector3().fromBufferAttribute(p, f.b), C = new THREE.Vector3().fromBufferAttribute(p, f.c);
    const bary = new THREE.Vector3();
    THREE.Triangle.getBarycoord(hit.point, A, B, C, bary);
    const out = new THREE.Vector3()
      .addScaledVector(new THREE.Vector3().fromBufferAttribute(n, f.a), bary.x)
      .addScaledVector(new THREE.Vector3().fromBufferAttribute(n, f.b), bary.y)
      .addScaledVector(new THREE.Vector3().fromBufferAttribute(n, f.c), bary.z);
    if (out.lengthSq() > 1e-8 && Number.isFinite(out.x)) return out.normalize().toArray();
  } catch { /* fall through */ }
  return hit.face.normal.clone().normalize().toArray();
}

function buildDecalGeometry(target, layer, aspect) {
  const q = basisQuat(layer.normal, layer.rot);
  const w = layer.width, h = layer.width / aspect;
  const depth = Math.max(0.16, Math.max(w, h) * 0.55);
  const dg = new DecalGeometry(target, new THREE.Vector3(...layer.pos), new THREE.Euler().setFromQuaternion(q), new THREE.Vector3(w, h, depth));
  const zAxis = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
  const p = dg.attributes.position, n = dg.attributes.normal, uv = dg.attributes.uv;
  const pos = [], nor = [], uvs = [];
  for (let i = 0; i + 2 < p.count; i += 3) {
    const nx = n.getX(i) + n.getX(i + 1) + n.getX(i + 2), ny = n.getY(i) + n.getY(i + 1) + n.getY(i + 2), nz = n.getZ(i) + n.getZ(i + 1) + n.getZ(i + 2);
    if ((nx * zAxis.x + ny * zAxis.y + nz * zAxis.z) / 3 < 0.25) continue;
    for (let k = 0; k < 3; k++) {
      pos.push(p.getX(i + k), p.getY(i + k), p.getZ(i + k));
      nor.push(n.getX(i + k), n.getY(i + k), n.getZ(i + k));
      uvs.push(uv.getX(i + k), uv.getY(i + k));
    }
  }
  dg.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return out;
}

/* ───────────────────────── layer textures ───────────────────────── */
function useLayerTex(layer, invalidate) {
  const [tex, setTex] = useState(null);
  const key = layer.kind === 'logo' ? layer.src : [layer.text, layer.font, layer.weight, layer.color, layer.outline, layer.outlineColor].join('|');
  useEffect(() => {
    let dead = false, made = null;
    if (layer.kind === 'logo') {
      new THREE.TextureLoader().load(layer.src, (t) => {
        if (dead) { t.dispose(); return; }
        t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; made = t;
        setTex({ texture: t, aspect: layer.aspect || t.image.width / t.image.height });
        invalidate();
      });
    } else {
      const render = () => {
        if (dead) return;
        const r = makeTextTexture(layer); made = r.texture; setTex(r); invalidate();
      };
      (document.fonts?.load ? document.fonts.load(`700 40px "${layer.font || 'Inter'}"`) : Promise.resolve()).then(render, render);
    }
    return () => { dead = true; if (made) made.dispose(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return tex;
}

function DecalMesh({ layer, targets, selected, onDown }) {
  const { invalidate } = useThree();
  const tex = useLayerTex(layer, invalidate);
  const target = targets[layer.mesh];
  const aspect = tex?.aspect || layer.aspect || 1;
  const geometry = useMemo(
    () => (target && tex ? buildDecalGeometry(target, layer, aspect) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [target, tex, aspect, layer.pos[0], layer.pos[1], layer.pos[2], layer.normal[0], layer.normal[1], layer.normal[2], layer.rot, layer.width]
  );
  useEffect(() => () => geometry?.dispose(), [geometry]);

  const frame = useMemo(() => {
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.5, -0.5, 0), new THREE.Vector3(0.5, -0.5, 0), new THREE.Vector3(0.5, 0.5, 0), new THREE.Vector3(-0.5, 0.5, 0)]);
    const l = new THREE.LineLoop(g, new THREE.LineBasicMaterial({ color: '#ff5a1f', depthTest: false, transparent: true }));
    l.renderOrder = 10; l.userData.isFrame = true;
    return l;
  }, []);
  useEffect(() => {
    const q = basisQuat(layer.normal, layer.rot);
    frame.quaternion.copy(q);
    frame.position.set(...layer.pos).addScaledVector(new THREE.Vector3(0, 0, 1).applyQuaternion(q), 0.02);
    frame.scale.set(layer.width, layer.width / aspect, 1);
    frame.visible = !!selected;
    invalidate();
  }, [layer.pos, layer.normal, layer.rot, layer.width, aspect, selected, frame, invalidate]);
  useEffect(() => () => { frame.geometry.dispose(); frame.material.dispose(); }, [frame]);

  return (
    <>
      <primitive object={frame} />
      {geometry && (
        <mesh geometry={geometry} renderOrder={2} onPointerDown={(e) => onDown(layer.id, e)}>
          <meshStandardMaterial map={tex.texture} transparent roughness={0.6} metalness={0} polygonOffset polygonOffsetFactor={-4} polygonOffsetUnits={-4} depthWrite={false} />
        </mesh>
      )}
    </>
  );
}

/* ───────────────────────── scene ───────────────────────── */
const VIEWS = {
  front: [0, 0.08, -1],
  back: [0, 0.08, 1],
  left: [1, 0.08, 0],
  right: [-1, 0.08, 0],
  top: [0, 1, -0.001],
  heroBack: [0.40, 0.14, 0.90],
  heroFront: [-0.34, 0.14, -0.92],
};

function Scene({ product, design, highlight, autoRotate, apiRef, onStatus, onPickSection, selectedLayerId, onSelectLayer, onMoveLayer }) {
  const { gl, scene, camera, invalidate, size } = useThree();
  const [model, setModel] = useState(null);
  const controlsRef = useRef(null);
  const homeRef = useRef({ dist: 5, target: new THREE.Vector3() });
  const cb = useRef({});
  cb.current = { onMoveLayer, onSelectLayer, onPickSection };

  /* controls */
  const controls = useMemo(() => {
    const c = new OrbitControls(camera, gl.domElement);
    c.enableDamping = true; c.dampingFactor = 0.08; c.rotateSpeed = 0.9; c.zoomSpeed = 0.9;
    c.screenSpacePanning = true; c.autoRotateSpeed = 2.4;
    return c;
  }, [camera, gl]);
  useEffect(() => { controlsRef.current = controls; controls.addEventListener('change', invalidate); return () => { controls.removeEventListener('change', invalidate); controls.dispose(); }; }, [controls, invalidate]);
  useEffect(() => { controls.autoRotate = !!autoRotate; invalidate(); }, [autoRotate, controls, invalidate]);
  useFrame(() => { controls.update(); });

  /* image-based lighting (offline, no HDR download) */
  useEffect(() => {
    const pm = new THREE.PMREMGenerator(gl);
    const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env; scene.environmentIntensity = 0.52;
    invalidate();
    return () => { scene.environment = null; env.dispose(); pm.dispose(); };
  }, [gl, scene, invalidate]);

  /* load model */
  useEffect(() => {
    let dead = false;
    setModel(null);
    if (!product.model_url) { onStatus({ state: 'error', error: 'This product has no 3D model yet. An administrator can upload one in the Studio Admin.' }); return; }
    onStatus({ state: 'loading' });
    loadGLTF(product.model_url).then((gltf) => {
      if (dead) return;
      const baked = bakeScene(gltf);
      setModel(baked);
      onStatus({ state: 'ready', meshNames: Object.keys(baked.meshes) });
    }).catch((e) => { if (!dead) onStatus({ state: 'error', error: e.message || 'Could not load the 3D model.' }); });
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.model_url]);

  const targets = model?.meshes || {};

  /* frame the model */
  const fit = useCallback((viewName) => {
    if (!model) return;
    const s = model.bounds.getSize(new THREE.Vector3());
    const fov = (camera.fov * Math.PI) / 180;
    const aspect = size.width / Math.max(1, size.height);
    const halfV = (s.y / 2) * 1.18, halfH = (Math.max(s.x, s.z) / 2) * 1.18;
    const dist = Math.max(halfV / Math.tan(fov / 2), halfH / (Math.tan(fov / 2) * Math.min(aspect, 1.6)));
    homeRef.current = { dist, target: new THREE.Vector3(0, 0, 0) };
    const fallbackView = product.defaultView === 'back' ? 'heroBack' : 'heroFront';
    const d = new THREE.Vector3(...(VIEWS[viewName] || VIEWS[fallbackView])).normalize();
    camera.position.copy(d.multiplyScalar(dist));
    controls.target.set(0, 0, 0);
    controls.minDistance = dist * 0.35; controls.maxDistance = dist * 2.2;
    camera.near = 0.05; camera.far = dist * 6; camera.updateProjectionMatrix();
    controls.update(); invalidate();
  }, [model, camera, controls, size.width, size.height, product.defaultView, invalidate]);
  useEffect(() => { fit(); /* only when a new model is ready */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model]);

  /* apply colours + materials */
  useEffect(() => {
    if (!model) return;
    const matDef = product.materials.find((m) => m.id === design.material) || product.materials[0];
    const bySection = Object.fromEntries(product.sections.map((s) => [s.mesh, s]));
    for (const [name, mesh] of Object.entries(model.meshes)) {
      const m = mesh.material;
      const sec = bySection[name];
      m.color.set(design.colors[name] || sec?.color || '#888888');
      const affected = sec ? sec.useMaterial !== false : true;
      if (affected && matDef) {
        m.roughness = matDef.roughness ?? 0.5;
        m.clearcoat = matDef.clearcoat ?? 0; m.clearcoatRoughness = 0.35;
        m.sheen = matDef.sheen ?? 0; m.sheenRoughness = 0.6; m.sheenColor.set('#ffffff');
        const bump = getBumpTexture(matDef.bump, matDef.bumpRepeat || 6);
        if (m.bumpMap !== bump) { m.bumpMap = bump; m.needsUpdate = true; }
        m.bumpScale = matDef.bumpScale ?? 0.5;
      } else {
        m.roughness = 0.65; m.clearcoat = 0; m.sheen = 0;
        if (m.bumpMap) { m.bumpMap = null; m.needsUpdate = true; }
      }
      m.metalness = sec && /chain|ring/i.test(name) ? 0.9 : 0;
      if (highlight && highlight === name) { m.emissive.set('#ff5a1f'); m.emissiveIntensity = 0.28; } else { m.emissive.set('#000000'); m.emissiveIntensity = 0; }
    }
    invalidate();
  }, [model, product, design.colors, design.material, highlight, invalidate]);

  /* ground shadow blob */
  const shadowTex = useMemo(() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(0,0,0,0.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }, []);
  const minY = model ? model.bounds.min.y : -1.2;

  /* dragging a logo / text across the surface */
  const dragRef = useRef(null);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const hitAt = useCallback((ndcX, ndcY) => {
    raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
    const hits = raycaster.intersectObjects(Object.values(targets), false);
    return hits[0] || null;
  }, [camera, raycaster, targets]);

  const startDrag = useCallback((id, e) => {
    e.stopPropagation();
    cb.current.onSelectLayer(id);
    controls.enabled = false;
    dragRef.current = id;
    const el = gl.domElement;
    const move = (ev) => {
      const r = el.getBoundingClientRect();
      const hit = hitAt(((ev.clientX - r.left) / r.width) * 2 - 1, -(((ev.clientY - r.top) / r.height) * 2 - 1));
      if (hit) cb.current.onMoveLayer(id, { pos: hit.point.toArray(), normal: hitNormal(hit), mesh: hit.object.name });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      controls.enabled = true; dragRef.current = null;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }, [controls, gl, hitAt]);

  /* imperative API for the page (capture, views, placing new layers) */
  useEffect(() => {
    apiRef.current = {
      setView: (name) => fit(name),
      resetView: () => fit(),
      placeAtCenter: () => {
        const tries = [[0, 0], [0, 0.12], [0, -0.12], [0.12, 0], [-0.12, 0], [0.2, 0.2], [-0.2, -0.2]];
        for (const [x, y] of tries) {
          const h = hitAt(x, y);
          if (h) return { pos: h.point.toArray(), normal: hitNormal(h), mesh: h.object.name };
        }
        return null;
      },
      capture: (width = 2048) => {
        const prev = gl.getSize(new THREE.Vector2());
        const pr = gl.getPixelRatio();
        const aspect = prev.x / Math.max(1, prev.y);
        const w = width, h = Math.round(width / aspect);
        const frames = [], emissives = [];
        scene.traverse((o) => { if (o.userData?.isFrame) { frames.push([o, o.visible]); o.visible = false; } });
        Object.values(targets).forEach((m) => { emissives.push([m, m.material.emissiveIntensity]); m.material.emissiveIntensity = 0; });
        const oldBg = scene.background;
        scene.background = new THREE.Color('#f1f1f2');
        gl.setPixelRatio(1); gl.setSize(w, h, false);
        camera.aspect = w / h; camera.updateProjectionMatrix();
        gl.render(scene, camera);
        const url = gl.domElement.toDataURL('image/png');
        scene.background = oldBg;
        frames.forEach(([o, v]) => { o.visible = v; });
        emissives.forEach(([m, v]) => { m.material.emissiveIntensity = v; });
        gl.setPixelRatio(pr); gl.setSize(prev.x, prev.y, false);
        camera.aspect = prev.x / prev.y; camera.updateProjectionMatrix();
        invalidate();
        return url;
      },
    };
  });

  useEffect(() => { invalidate(); });

  if (!model) return null;
  return (
    <>
      <directionalLight position={[3.2, 4.8, -4.2]} intensity={1.65} />
      <directionalLight position={[-3.5, 3.2, 4.5]} intensity={1.35} />
      <directionalLight position={[0, -2.5, 2]} intensity={0.35} />
      <hemisphereLight args={['#ffffff', '#222228', 0.35]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, minY - 0.02, 0]} renderOrder={-1}>
        <planeGeometry args={[3.6, 3.6]} />
        <meshBasicMaterial map={shadowTex} transparent depthWrite={false} />
      </mesh>
      {Object.values(model.meshes).map((mesh) => (
        <primitive key={mesh.uuid} object={mesh} onClick={(e) => { e.stopPropagation(); cb.current.onPickSection(mesh.name); }} />
      ))}
      {design.layers.map((layer) => (
        <DecalMesh key={layer.id} layer={layer} targets={targets} selected={layer.id === selectedLayerId} onDown={startDrag} />
      ))}
    </>
  );
}

export default function Viewer(props) {
  const { onSelectLayer } = props;
  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 2]}
      camera={{ fov: 34, position: [0, 0.3, 6], near: 0.05, far: 60 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.08 }}
      onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
      onPointerMissed={() => onSelectLayer(null)}
      style={{ touchAction: 'none' }}
    >
      <Scene {...props} />
    </Canvas>
  );
}
