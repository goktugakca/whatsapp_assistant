// Gece kapanmış pasajın 3D sahnesi. Yalnız masaüstünde ve hareket azaltma kapalıyken yüklenir
// (pasaj.tsx içinden dinamik import); kaydırma ilerlemesine göre kamera dükkânların önünde durur.
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { GammaCorrectionShader } from "three/examples/jsm/shaders/GammaCorrectionShader.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildChat } from "./chat";
import { fillers, shops, type Fonts } from "./content";
import {
  drawEmptyBack,
  drawFillerSign,
  drawNeon,
  drawNote,
  drawOpen,
  drawShutter,
  drawSign,
  drawSite,
  drawTerrazzo,
} from "./drawings";

export interface PasajElements {
  canvas: HTMLCanvasElement;
  track: HTMLElement;
  hero: HTMLElement;
  stage: HTMLElement;
  label: HTMLElement;
  labelSector: HTMLElement;
  labelName: HTMLElement;
  labelPlace: HTMLElement;
  labelClock: HTMLElement;
  chat: HTMLElement;
  finale: HTMLElement;
  rail: HTMLElement;
  progressBar: HTMLElement;
}

// lite: telefon sürümü. Zemin yansıması, parlama ve çoğu ışık kapalı; kamera dik ekrana göre.
export interface PasajOptions {
  lite: boolean;
}

// Kaydırma çizelgesi: girişte kepenk açılır, sonra her dükkâna SEG kadar yer düşer.
const HERO = 0.13;
const SEG = 0.19;

export function startPasaj(el: PasajElements, F: Fonts, { lite }: PasajOptions): () => void {
  const renderer = new THREE.WebGLRenderer({ canvas: el.canvas, antialias: !lite, powerPreference: lite ? "default" : "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, lite ? 1.6 : 1.5));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#07080C");
  scene.fog = new THREE.FogExp2("#07080C", 0.045);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 120);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const textures: THREE.Texture[] = [];
  const tex = (c: HTMLCanvasElement, rep?: [number, number]) => {
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = Math.min(lite ? 4 : 16, renderer.capabilities.getMaxAnisotropy());
    if (rep) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rep[0], rep[1]);
    }
    textures.push(t);
    return t;
  };
  const glow = (map: THREE.Texture, k = 1) => {
    const m = new THREE.MeshBasicMaterial({ map, toneMapped: false });
    m.color.setScalar(k);
    return m;
  };
  const emissive = (color: string, k: number) => {
    const m = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    m.color.multiplyScalar(k);
    return m;
  };

  scene.add(new THREE.HemisphereLight("#9AA3C0", "#120E0A", 0.28));

  const W = 3.6;
  const FLOOR = -1.6;
  const CEIL = 2.7;
  const ZEND = -34;
  const metal = new THREE.MeshStandardMaterial({ color: "#1C1F25", metalness: 0.85, roughness: 0.32, envMap: env, envMapIntensity: 0.6 });
  const brass = new THREE.MeshStandardMaterial({ color: "#8A6A3A", metalness: 1, roughness: 0.3, envMap: env, envMapIntensity: 0.8 });
  const plaster = new THREE.MeshStandardMaterial({ color: "#1A1A1E", roughness: 0.92 });
  const beamMat = new THREE.MeshStandardMaterial({ color: "#101216", metalness: 0.5, roughness: 0.65, envMap: env, envMapIntensity: 0.12 });
  const glassMat = (opacity: number) =>
    new THREE.MeshStandardMaterial({ color: "#FFFFFF", metalness: 1, roughness: 0.04, transparent: true, opacity, envMap: env, envMapIntensity: 1.2, depthWrite: false });

  /* Zemin: masaüstünde gerçek yansıma üstünde yarı saydam mozaik; telefonda yalnız parlak mozaik. */
  let reflector: Reflector | null = null;
  if (!lite) {
    reflector = new Reflector(new THREE.PlaneGeometry(2 * W, 50), {
      textureWidth: window.innerWidth * 0.6,
      textureHeight: window.innerHeight * 0.6,
      color: 0x8a8a8a,
      clipBias: 0.003,
    });
    reflector.rotation.x = -Math.PI / 2;
    reflector.position.set(0, FLOOR - 0.004, -14);
    scene.add(reflector);
  }
  const terr = new THREE.Mesh(
    new THREE.PlaneGeometry(2 * W, 50),
    lite
      ? new THREE.MeshStandardMaterial({ map: tex(drawTerrazzo(), [7, 48]), roughness: 0.28, metalness: 0.2, envMap: env, envMapIntensity: 0.35, color: "#6E6962" })
      : new THREE.MeshStandardMaterial({ map: tex(drawTerrazzo(), [7, 48]), roughness: 0.4, metalness: 0.1, transparent: true, opacity: 0.86, envMap: env, envMapIntensity: 0.2, color: "#8C857C" }),
  );
  terr.rotation.x = -Math.PI / 2;
  terr.position.set(0, FLOOR, -14);
  scene.add(terr);
  const street = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 14),
    new THREE.MeshStandardMaterial({ color: "#141519", roughness: 0.55, metalness: 0.2, envMap: env, envMapIntensity: 0.2 }),
  );
  street.rotation.x = -Math.PI / 2;
  street.position.set(0, FLOOR - 0.01, 8.2);
  scene.add(street);

  /* Tavan: kirişler, gece göğü, sarkıt lambalar. */
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2 * W, 36), new THREE.MeshBasicMaterial({ color: "#070A12" }));
  sky.rotation.x = Math.PI / 2;
  sky.position.set(0, CEIL + 0.3, -16.8);
  scene.add(sky);
  for (let z = 0.6; z > ZEND; z -= 2.4) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(2 * W, 0.22, 0.16), beamMat);
    beam.position.set(0, CEIL, z);
    scene.add(beam);
  }
  for (const k of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 36), beamMat);
    rail.position.set(k * 1.4, CEIL, -16);
    scene.add(rail);
  }
  const bulbMat = emissive("#FFD9A8", 1.6);
  for (let z = -4; z > ZEND + 2; z -= 7.2) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.7), metal);
    cord.position.set(0, CEIL - 0.35, z);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.18, 24, 1, true), brass);
    shade.position.set(0, CEIL - 0.74, z);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), bulbMat);
    bulb.position.set(0, CEIL - 0.82, z);
    scene.add(cord, shade, bulb);
    if (!lite) {
      const pl = new THREE.PointLight("#FFC98A", 1.4, 7, 2);
      pl.position.set(0, CEIL - 0.9, z);
      scene.add(pl);
    }
  }

  /* Dükkân yuvası: yerel koordinatta önü +z, iç kısım -z. */
  const OW = 4.4;
  const OB = FLOOR + 0.25;
  const OT = 1.45;
  const OH = OT - OB;
  const OC = (OT + OB) / 2;
  function slotShell(grp: THREE.Group) {
    const pierL = new THREE.Mesh(new THREE.BoxGeometry(0.8, CEIL - FLOOR, 0.4), plaster);
    pierL.position.set(-2.6, (CEIL + FLOOR) / 2, -0.2);
    const pierR = pierL.clone();
    pierR.position.x = 2.6;
    const header = new THREE.Mesh(new THREE.BoxGeometry(6, CEIL - OT, 0.4), plaster);
    header.position.set(0, (CEIL + OT) / 2, -0.2);
    const kick = new THREE.Mesh(new THREE.BoxGeometry(OW, 0.25, 0.4), metal);
    kick.position.set(0, FLOOR + 0.125, -0.15);
    grp.add(pierL, pierR, header, kick);
    const bar = (w: number, h: number, x: number, y: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.1), metal);
      m.position.set(x, y, 0.03);
      grp.add(m);
    };
    bar(OW + 0.12, 0.08, 0, OT);
    bar(OW + 0.12, 0.06, 0, OB);
    bar(0.08, OH, -OW / 2, OC);
    bar(0.08, OH, OW / 2, OC);
    bar(0.06, OH, OW / 2 - 1.05, OC);
    const pil = new THREE.Mesh(new THREE.BoxGeometry(0.06, CEIL - FLOOR, 0.06), brass);
    pil.position.set(-3, (CEIL + FLOOR) / 2, 0.02);
    grp.add(pil);
  }
  function signBox(grp: THREE.Group, face: THREE.Material) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.56, 0.14), [metal, metal, metal, metal, face, metal]);
    box.position.set(0, OT + 0.42, 0.12);
    grp.add(box);
  }
  function placeSlot(grp: THREE.Group, side: number, z: number) {
    grp.position.set(side * W, 0, z);
    grp.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    scene.add(grp);
  }

  /* Karşıla kullanan dükkânlar: ışıkları yanık, ekranda siteleri. */
  const strips: { mat: THREE.MeshBasicMaterial; color: THREE.Color }[] = [];
  const shopZ = shops.map((s, i) => {
    const z = -7 - i * 6;
    const grp = new THREE.Group();
    slotShell(grp);
    signBox(grp, glow(tex(drawSign(s.sign, F)), s.sign.brightness));
    const inMat = new THREE.MeshStandardMaterial({ color: s.interior, roughness: 0.8 });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(OW, OH), inMat);
    back.position.set(0, OC, -1.9);
    const sideL = new THREE.Mesh(new THREE.PlaneGeometry(1.9, OH), inMat);
    sideL.rotation.y = Math.PI / 2;
    sideL.position.set(-OW / 2, OC, -0.95);
    const sideR = sideL.clone();
    sideR.rotation.y = -Math.PI / 2;
    sideR.position.x = OW / 2;
    const flo = new THREE.Mesh(new THREE.PlaneGeometry(OW, 1.9), new THREE.MeshStandardMaterial({ color: "#141210", roughness: 0.4, envMap: env, envMapIntensity: 0.3 }));
    flo.rotation.x = -Math.PI / 2;
    flo.position.set(0, OB, -0.95);
    const ceilIn = new THREE.Mesh(new THREE.PlaneGeometry(OW, 1.9), inMat);
    ceilIn.rotation.x = Math.PI / 2;
    ceilIn.position.set(0, OT, -0.95);
    grp.add(back, sideL, sideR, flo, ceilIn);
    const bezel = new THREE.Mesh(
      new THREE.BoxGeometry(3.12, 1.98, 0.06),
      new THREE.MeshStandardMaterial({ color: "#0A0A0B", metalness: 0.6, roughness: 0.25, envMap: env, envMapIntensity: 0.5 }),
    );
    bezel.position.set(-0.55, OC + 0.08, -1.8);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.875), glow(tex(drawSite(s, i, F)), 1.0));
    screen.position.set(-0.55, OC + 0.08, -1.765);
    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.9, 0.6),
      new THREE.MeshStandardMaterial({ color: s.interior, roughness: 0.45, metalness: 0.2, envMap: env, envMapIntensity: 0.4 }),
    );
    counter.position.set(1.35, OB + 0.45, -1.3);
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.04, 0.66), brass);
    top.position.set(1.35, OB + 0.92, -1.3);
    const stripMat = emissive(s.glow, 2.2);
    strips.push({ mat: stripMat, color: new THREE.Color(s.glow) });
    const strip = new THREE.Mesh(new THREE.BoxGeometry(OW - 0.3, 0.03, 0.06), stripMat);
    strip.position.set(0, OT - 0.05, -0.3);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(OW, OH), glassMat(0.1));
    glass.position.set(0, OC, 0.01);
    const open = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.235), glow(tex(drawOpen(F)), 1.6));
    open.position.set(OW / 2 - 0.52, OC + 0.45, -0.04);
    // Telefonda tek ışık: iç mekânı da önündeki zemini de aydınlatsın diye camın hemen önünde.
    const inner = new THREE.PointLight(s.glow, lite ? 3.2 : 2.6, lite ? 8 : 5, 2);
    inner.position.set(0, lite ? OC : OT - 0.3, lite ? 0.4 : -0.9);
    grp.add(bezel, screen, counter, top, strip, glass, open, inner);
    if (!lite) {
      const spill = new THREE.PointLight(s.glow, 2.2, 7, 2);
      spill.position.set(0, FLOOR + 0.5, 1.2);
      grp.add(spill);
    }
    placeSlot(grp, s.side, z);
    return z;
  });

  /* Kepengi inik komşular. */
  const shutterCanvas = drawShutter();
  const slots: [number, number][] = [[1, -7], [-1, -13], [1, -19], [-1, -25], [-1, -31], [1, -31]];
  slots.forEach(([side, z], k) => {
    const grp = new THREE.Group();
    slotShell(grp);
    signBox(grp, new THREE.MeshStandardMaterial({ map: tex(drawFillerSign(fillers[k], F)), roughness: 0.6 }));
    const sh = new THREE.Mesh(
      new THREE.PlaneGeometry(OW, OH),
      new THREE.MeshStandardMaterial({ map: tex(shutterCanvas, [1, 2.2]), bumpMap: tex(shutterCanvas, [1, 2.2]), bumpScale: 0.02, metalness: 0.55, roughness: 0.55, envMap: env, envMapIntensity: 0.25 }),
    );
    sh.position.set(0, OC, 0);
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.05), brass);
    lock.position.set(0, OB + 0.12, 0.05);
    grp.add(sh, lock);
    placeSlot(grp, side, z);
  });

  /* Sondaki boş dükkân. */
  const endGrp = new THREE.Group();
  slotShell(endGrp);
  signBox(endGrp, glow(tex(drawSign({ bg: "#FF6B3D", fg: "#07080C", font: "display", style: "800", size: 96, text: "Sizin dükkânınız" }, F)), 1.15));
  const endBack = new THREE.Mesh(new THREE.PlaneGeometry(OW, OH), glow(tex(drawEmptyBack()), 1.0));
  endBack.position.set(0, OC, -1.2);
  const endGlass = new THREE.Mesh(new THREE.PlaneGeometry(OW, OH), glassMat(0.08));
  endGlass.position.set(0, OC, 0.01);
  const endLight = new THREE.PointLight("#FF6B3D", 2.6, 8, 2);
  endLight.position.set(0, FLOOR + 0.6, 1.4);
  endGrp.add(endBack, endGlass, endLight);
  endGrp.position.set(0, 0, ZEND);
  scene.add(endGrp);
  for (const k of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(1.2, CEIL - FLOOR, 0.4), plaster);
    w.position.set(k * 3.0, (CEIL + FLOOR) / 2, ZEND - 0.2);
    scene.add(w);
  }

  /* Giriş: cephe, neon, kepenk ve üstündeki not. */
  const facade = new THREE.MeshStandardMaterial({ color: "#15161B", roughness: 0.85 });
  const fl = new THREE.Mesh(new THREE.BoxGeometry(8, 6.5, 0.5), facade);
  fl.position.set(-W - 4, 0.9, 1.45);
  const fr = fl.clone();
  fr.position.x = W + 4;
  const ft = new THREE.Mesh(new THREE.BoxGeometry(2 * W + 0.2, 1.6, 0.5), facade);
  ft.position.set(0, CEIL + 0.8, 1.45);
  scene.add(fl, fr, ft);
  for (const k of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(5.2, CEIL - FLOOR), plaster);
    w.rotation.y = (-k * Math.PI) / 2;
    w.position.set(k * W, (CEIL + FLOOR) / 2, -1.4);
    scene.add(w);
  }
  const neonMat = new THREE.MeshBasicMaterial({ map: tex(drawNeon("karşıla", F)), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  neonMat.color.setScalar(2.2);
  const neon = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.05), neonMat);
  neon.position.set(0, CEIL + 0.85, 1.72);
  const neonLight = new THREE.PointLight("#FF6B3D", 2.4, 6, 2);
  neonLight.position.set(0, CEIL + 0.6, 2.4);
  scene.add(neon, neonLight);
  const gate = new THREE.Group();
  const gateSh = new THREE.Mesh(
    new THREE.PlaneGeometry(2 * W, CEIL - FLOOR + 0.2),
    new THREE.MeshStandardMaterial({ map: tex(shutterCanvas, [1.6, 3.2]), bumpMap: tex(shutterCanvas, [1.6, 3.2]), bumpScale: 0.03, metalness: 0.6, roughness: 0.5, envMap: env, envMapIntensity: 0.35 }),
  );
  gateSh.position.y = (CEIL + FLOOR) / 2;
  const gateBar = new THREE.Mesh(new THREE.BoxGeometry(2 * W, 0.08, 0.08), brass);
  gateBar.position.y = FLOOR + 0.06;
  const note = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.455), new THREE.MeshStandardMaterial({ map: tex(drawNote(F)), roughness: 0.95, color: "#B9B2A2" }));
  note.position.set(1.5, 0.5, 0.02);
  note.rotation.z = -0.05;
  gate.add(gateSh, gateBar, note);
  gate.position.z = 1.25;
  scene.add(gate);
  const lamp = new THREE.SpotLight("#FFE2B8", 3.2, 20, 0.6, 0.7, 2);
  lamp.position.set(3.2, 5.5, 7);
  lamp.target = gate;
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 7.5), metal);
  post.position.set(5.6, 2.1, 7.4);
  scene.add(lamp, post);

  /* Havada süzülen toz. */
  const dustN = lite ? 220 : 700;
  const dpos = new Float32Array(dustN * 3);
  const rnd = (() => {
    let s = 3;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  })();
  for (let k = 0; k < dustN; k++) {
    dpos[k * 3] = (rnd() - 0.5) * 2 * W;
    dpos[k * 3 + 1] = FLOOR + rnd() * (CEIL - FLOOR);
    dpos[k * 3 + 2] = 2 - rnd() * 38;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dpos, 3));
  scene.add(new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: "#FFE6C4", size: 0.018, transparent: true, opacity: 0.55, depthWrite: false })));

  /* Son işlem: parlama, vinyet, ince gren. */
  // Telefonda son işlem yok: doğrudan çizilir, vinyet CSS ile verilir.
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.6, 0.5, 0.86);
  if (!lite) composer.addPass(bloom);
  const finish = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, time: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader:
      "uniform sampler2D tDiffuse; uniform float time; varying vec2 vUv; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); } void main(){ vec4 c = texture2D(tDiffuse, vUv); float d = distance(vUv, vec2(0.5)); c.rgb *= smoothstep(0.85, 0.32, d) * 0.9 + 0.1; c.rgb += (h(vUv * 917.0 + time) - 0.5) * 0.016; gl_FragColor = c; }",
  });
  composer.addPass(finish);
  composer.addPass(new ShaderPass(GammaCorrectionShader));

  /* Kamera durakları. */
  type V3 = [number, number, number];
  // Dik ekranda kamera karşı duvara yaslanıp vitrine daha yakından bakar; vitrin ekranın
  // üst yarısında kalsın diye bakış noktası aşağıda (alt yarıda sohbet kartı var).
  const portrait = () => window.innerWidth < window.innerHeight;
  let stops: { p: number; pos: V3; look: V3 }[] = [];
  function buildStops() {
    const tall = portrait();
    stops = [
      { p: 0, pos: [0, 0.2, 12.5], look: [0, 1.55, 0] },
      { p: 0.05, pos: [0, 0.2, 9.0], look: [0, 1.0, 0] },
      { p: HERO, pos: [0, 0.15, 3.0], look: [0, 0.2, -10] },
    ];
    shopZ.forEach((z, i) => {
      const a = HERO + i * SEG;
      const sd = shops[i].side;
      const stop = tall
        ? { pos: [-sd * 1.9, 0.35, z + 2.2] as V3, look: [sd * W, -0.75, z - 0.35] as V3 }
        : { pos: [-sd * 0.9, 0.1, z + 3.3] as V3, look: [sd * W, 0.05, z - 0.15] as V3 };
      stops.push({ p: a + 0.07, ...stop }, { p: a + SEG - 0.015, ...stop });
    });
    stops.push({ p: 1, pos: [0, 0.2, tall ? ZEND + 7.5 : ZEND + 6.2], look: [0, tall ? 0.6 : 0.15, ZEND] });
  }
  buildStops();
  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const lerp3 = (a: V3, b: V3, t: number) => a.map((v, k) => v + (b[k] - v) * t) as V3;
  function target(p: number) {
    for (let k = 0; k < stops.length - 1; k++) {
      const A = stops[k];
      const B = stops[k + 1];
      if (p <= B.p) {
        const t = ease(Math.min(1, Math.max(0, (p - A.p) / (B.p - A.p))));
        return { pos: lerp3(A.pos, B.pos, t), look: lerp3(A.look, B.look, t) };
      }
    }
    const L = stops[stops.length - 1];
    return { pos: L.pos, look: L.look };
  }

  /* Ekran katmanları: dükkân adı, sohbet, yan menü, final. */
  const trackEnd = () => Math.max(1, el.track.offsetTop + el.track.offsetHeight - window.innerHeight);
  const progress = () => Math.min(1, Math.max(0, window.scrollY / trackEnd()));
  let current = -1;
  let parts: HTMLElement[] = [];
  function setShop(i: number) {
    if (i === current) return;
    current = i;
    const s = shops[i];
    el.labelSector.textContent = s.sector;
    el.labelName.textContent = s.name;
    el.labelPlace.textContent = s.place;
    el.labelClock.textContent = s.clock;
    parts = buildChat(el.chat, s, false);
    // Yan yana ekranda yazılar dükkânın karşı tarafında durur; dik ekranda CSS altta ortalar.
    const onLeft = s.side > 0;
    el.stage.style.left = portrait() ? "" : onLeft ? "max(24px, env(safe-area-inset-left, 0px))" : "auto";
    el.stage.style.right = portrait() ? "" : onLeft ? "auto" : "max(150px, env(safe-area-inset-right, 0px))";
  }
  const marks = [{ t: "Giriş", p: 0 }, ...shops.map((s, i) => ({ t: s.sector, p: HERO + i * SEG + 0.12 })), { t: "Siz", p: 0.99 }];
  const buttons = marks.map((m) => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("aria-label", m.t);
    const sp = document.createElement("span");
    sp.textContent = m.t;
    b.appendChild(sp);
    b.addEventListener("click", () => window.scrollTo({ top: m.p * trackEnd(), behavior: "smooth" }));
    el.rail.appendChild(b);
    return b;
  });
  function overlays(p: number) {
    el.hero.classList.toggle("is-hidden", p > 0.035);
    el.finale.classList.toggle("is-hidden", p < 0.94);
    let idx = -1;
    let local = 0;
    shops.forEach((_, i) => {
      const a = HERO + i * SEG + 0.05;
      const b = HERO + (i + 1) * SEG - 0.01;
      if (p >= a && p <= b) {
        idx = i;
        local = (p - a) / (b - a);
      }
    });
    if (idx >= 0) setShop(idx);
    el.label.classList.toggle("is-hidden", idx < 0);
    el.chat.classList.toggle("is-hidden", idx < 0);
    if (idx >= 0 && parts.length === 5) {
      const [m0, ty, m1, m2, bk] = parts;
      m0.classList.toggle("off", local < 0.08);
      ty.hidden = !(local >= 0.22 && local < 0.42);
      m1.classList.toggle("off", local < 0.42);
      m2.classList.toggle("off", local < 0.62);
      bk.style.opacity = local >= 0.78 ? "1" : "0";
    }
    el.progressBar.style.transform = `scaleX(${p})`;
    let active = 0;
    marks.forEach((m, k) => {
      if (p >= m.p - 0.06) active = k;
    });
    buttons.forEach((b, k) => b.setAttribute("aria-current", k === active ? "true" : "false"));
  }

  let wasPortrait = portrait();
  function size() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    if (!lite) composer.setSize(w, h);
    camera.aspect = w / h;
    camera.fov = w < h ? 68 : 50;
    camera.updateProjectionMatrix();
    const pr = renderer.getPixelRatio();
    reflector?.getRenderTarget().setSize(w * 0.6 * pr, h * 0.6 * pr);
    if (portrait() !== wasPortrait) {
      wasPortrait = portrait();
      buildStops();
    }
  }
  window.addEventListener("resize", size);
  size();

  const t0 = target(progress());
  const camPos = new THREE.Vector3(...t0.pos);
  const camLook = new THREE.Vector3(...t0.look);
  const tp = new THREE.Vector3();
  const tl = new THREE.Vector3();
  let mx = 0;
  let my = 0;
  const onPointer = (e: PointerEvent) => {
    mx = e.clientX / window.innerWidth - 0.5;
    my = e.clientY / window.innerHeight - 0.5;
  };
  window.addEventListener("pointermove", onPointer);

  const start = performance.now();
  let raf = 0;
  const posAttr = dustGeo.attributes.position as THREE.BufferAttribute;
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    // Pasajın altındaki başvuru bölümü ekranı kapattığında çizmeye gerek yok.
    if (window.scrollY > trackEnd() + window.innerHeight) return;
    const time = (now - start) / 1000;
    const p = progress();
    const t = target(p);
    tp.set(t.pos[0] + mx * 0.3, t.pos[1] - my * 0.18, t.pos[2]);
    tl.set(t.look[0] + mx * 0.4, t.look[1], t.look[2]);
    camPos.lerp(tp, 0.07);
    camLook.lerp(tl, 0.07);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    const lift = Math.pow(Math.min(1, Math.max(0, (p - 0.035) / 0.085)), 1.5);
    gate.position.y = lift * (CEIL - FLOOR + 0.4);
    const flick = time < 1.6 ? (Math.sin(time * 40) > 0.2 || time > 1.2 ? 1 : 0.08) : 0.94 + Math.sin(time * 3) * 0.03 + (Math.random() < 0.006 ? -0.5 : 0);
    neonMat.opacity = flick;
    neonLight.intensity = 2.4 * flick;
    strips.forEach((s, i) => s.mat.color.copy(s.color).multiplyScalar(2.1 + Math.sin(time * 1.3 + i) * 0.15));
    const pa = posAttr.array as Float32Array;
    for (let k = 0; k < dustN; k++) {
      pa[k * 3 + 1] += Math.sin(time * 0.3 + k) * 0.0006 + 0.0004;
      if (pa[k * 3 + 1] > CEIL) pa[k * 3 + 1] = FLOOR;
    }
    posAttr.needsUpdate = true;
    finish.uniforms.time.value = time % 10;
    overlays(p);
    if (lite) renderer.render(scene, camera);
    else composer.render();
  }
  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener("resize", size);
    window.removeEventListener("pointermove", onPointer);
    el.rail.replaceChildren();
    textures.forEach((t) => t.dispose());
    env.dispose();
    pmrem.dispose();
    reflector?.dispose();
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
    });
    composer.dispose?.();
    renderer.dispose();
  };
}
