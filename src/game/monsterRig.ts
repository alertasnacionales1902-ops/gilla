import * as THREE from 'three';
import type { MonsterCombatState } from './netTypes';

/**
 * Procedural PBR textures faithfully matching the GILLA Monster reference image:
 * - Pale bluish-gray mottled/weathered fur-skin with organic reddish-crimson blood splatters.
 * - Forearm gradient transitioning smoothly from pale bluish-gray into dried blood-crimson.
 * - Torn jagged dark crimson lower torso rim.
 */
export interface MonsterTextureSet {
  bodyMap: THREE.CanvasTexture;
  bodyBump: THREE.CanvasTexture;
  forearmMap: THREE.CanvasTexture;
  headMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeNoiseCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function drawFurMottling(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  ctx.fillStyle = '#758594';
  ctx.fillRect(0, 0, w, h);

  let s = seed;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  // Large mottled slate-blue & pale ash patches
  for (let i = 0; i < 420; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 10 + rand() * 34;
    const light = rand() > 0.45;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    if (light) {
      g.addColorStop(0, `rgba(148, 166, 182, ${0.18 + rand() * 0.16})`);
      g.addColorStop(1, 'rgba(117, 133, 148, 0)');
    } else {
      g.addColorStop(0, `rgba(68, 82, 95, ${0.22 + rand() * 0.18})`);
      g.addColorStop(1, 'rgba(117, 133, 148, 0)');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine matted fur strokes
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 1900; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const len = 5 + rand() * 11;
    const shade = Math.floor(85 + rand() * 75);
    ctx.strokeStyle = `rgba(${shade - 8}, ${shade + 2}, ${shade + 12}, 0.24)`;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 4, y + len);
    ctx.stroke();
  }
}

function drawBloodSplatter(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  seed: number,
  dripCount = 4,
  alpha = 0.86,
) {
  let s = seed;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let i = 0; i < 14; i++) {
    const ox = (rand() - 0.5) * radius * 0.9;
    const oy = (rand() - 0.5) * radius * 0.85;
    const r = radius * (0.28 + rand() * 0.55);
    const g = ctx.createRadialGradient(cx + ox, cy + oy, r * 0.08, cx + ox, cy + oy, r);
    g.addColorStop(0, `rgba(98, 22, 24, ${alpha})`);
    g.addColorStop(0.65, `rgba(122, 34, 34, ${alpha * 0.72})`);
    g.addColorStop(1, 'rgba(110, 30, 32, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx + ox, cy + oy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < dripCount; i++) {
    const dx = cx + (rand() - 0.5) * radius * 0.95;
    const dy = cy + rand() * radius * 0.35;
    const len = radius * (0.5 + rand() * 1.15);
    const w = 3 + rand() * 6;
    const g = ctx.createLinearGradient(dx, dy, dx, dy + len);
    g.addColorStop(0, `rgba(102, 24, 26, ${alpha * 0.85})`);
    g.addColorStop(1, 'rgba(92, 20, 22, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(dx - w * 0.5, dy, w, len, w * 0.5);
    ctx.fill();
  }
}

export function createMonsterTextures(renderer: THREE.WebGLRenderer): MonsterTextureSet {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  // 1. Torso/body albedo (bluish-gray mottled + chest & shoulder blood splatters + dark crimson bottom rim)
  const bodyCanvas = makeNoiseCanvas(512, 512);
  const bCtx = bodyCanvas.getContext('2d')!;
  drawFurMottling(bCtx, 512, 512, 1337);
  // Dark dried blood rim along the severed jagged lower torso edge (UV v=0 -> bottom of canvas y=512)
  const waistGrad = bCtx.createLinearGradient(0, 360, 0, 512);
  waistGrad.addColorStop(0, 'rgba(96, 22, 24, 0)');
  waistGrad.addColorStop(0.55, 'rgba(96, 22, 24, 0.72)');
  waistGrad.addColorStop(1, 'rgba(62, 14, 16, 0.96)');
  bCtx.fillStyle = waistGrad;
  bCtx.fillRect(0, 355, 512, 157);
  // Chest blood smear & shoulder stains matching reference image
  drawBloodSplatter(bCtx, 245, 220, 62, 412, 5, 0.84);
  drawBloodSplatter(bCtx, 135, 165, 34, 709, 3, 0.82);
  drawBloodSplatter(bCtx, 390, 145, 38, 911, 4, 0.86);
  drawBloodSplatter(bCtx, 285, 310, 48, 225, 3, 0.72);
  const bodyMap = new THREE.CanvasTexture(bodyCanvas);
  bodyMap.colorSpace = THREE.SRGBColorSpace;
  bodyMap.anisotropy = maxAniso;

  // 2. Bump map for matted fur/skin texture
  const bumpCanvas = makeNoiseCanvas(256, 256);
  const bmCtx = bumpCanvas.getContext('2d')!;
  bmCtx.fillStyle = '#808080';
  bmCtx.fillRect(0, 0, 256, 256);
  let bs = 8821;
  const brand = () => {
    bs = (bs * 16807) % 2147483647;
    return (bs - 1) / 2147483646;
  };
  for (let i = 0; i < 2400; i++) {
    const x = brand() * 256;
    const y = brand() * 256;
    const v = Math.floor(70 + brand() * 115);
    bmCtx.strokeStyle = `rgb(${v},${v},${v})`;
    bmCtx.lineWidth = 1.3;
    bmCtx.beginPath();
    bmCtx.moveTo(x, y);
    bmCtx.lineTo(x + (brand() - 0.5) * 3, y + 4 + brand() * 8);
    bmCtx.stroke();
  }
  const bodyBump = new THREE.CanvasTexture(bumpCanvas);
  bodyBump.wrapS = THREE.RepeatWrapping;
  bodyBump.wrapT = THREE.RepeatWrapping;
  bodyBump.anisotropy = maxAniso;

  // 3. Forearm texture: pale bluish-gray fur at elbow transitioning to dark dried blood-crimson at wrist!
  const foreCanvas = makeNoiseCanvas(256, 512);
  const fCtx = foreCanvas.getContext('2d')!;
  drawFurMottling(fCtx, 256, 512, 4242);
  // Note: CylinderGeometry UV v=0 is at bottom (elbow=y:512? No, in CylinderGeometry y=0 bottom is elbow after translate, so v=0 -> canvas y=512, v=1 -> canvas y=0!)
  // We want elbow (v=0, bottom of canvas) = pale gray, wrist (v=1, top of canvas) = deep dried crimson!
  const armGrad = fCtx.createLinearGradient(0, 0, 0, 340);
  armGrad.addColorStop(0.0, 'rgba(84, 24, 26, 0.96)');
  armGrad.addColorStop(0.45, 'rgba(104, 30, 32, 0.88)');
  armGrad.addColorStop(0.75, 'rgba(116, 40, 42, 0.42)');
  armGrad.addColorStop(1.0, 'rgba(116, 40, 42, 0)');
  fCtx.fillStyle = armGrad;
  fCtx.fillRect(0, 0, 256, 360);
  drawBloodSplatter(fCtx, 64, 250, 36, 311, 5, 0.72);
  drawBloodSplatter(fCtx, 185, 235, 38, 519, 6, 0.74);
  const forearmMap = new THREE.CanvasTexture(foreCanvas);
  forearmMap.colorSpace = THREE.SRGBColorSpace;
  forearmMap.anisotropy = maxAniso;

  // 4. Head texture: pale bluish-gray with crimson streaks on side/cheek & dripping down beneath eye hollow
  const headCanvas = makeNoiseCanvas(512, 256);
  const hCtx = headCanvas.getContext('2d')!;
  drawFurMottling(hCtx, 512, 256, 7777);
  drawBloodSplatter(hCtx, 200, 108, 42, 601, 5, 0.85);
  drawBloodSplatter(hCtx, 315, 118, 34, 809, 4, 0.78);
  const headMap = new THREE.CanvasTexture(headCanvas);
  headMap.colorSpace = THREE.SRGBColorSpace;
  headMap.anisotropy = maxAniso;

  return {
    bodyMap,
    bodyBump,
    forearmMap,
    headMap,
    dispose: () => {
      bodyMap.dispose();
      bodyBump.dispose();
      forearmMap.dispose();
      headMap.dispose();
    },
  };
}

interface MonsterArmRig {
  upper: THREE.Mesh;
  elbow: THREE.Mesh;
  fore: THREE.Mesh;
  hand: THREE.Group;
  fingerPivots: THREE.Group[];
}

function buildMonsterHand(
  bloodMat: THREE.MeshStandardMaterial,
  clawMat: THREE.MeshStandardMaterial,
  side: -1 | 1,
  scale: number,
  layer: number,
  geometries: THREE.BufferGeometry[],
): { hand: THREE.Group; fingerPivots: THREE.Group[] } {
  const hand = new THREE.Group();
  hand.scale.setScalar(scale);
  hand.layers.set(layer);

  // Broad dark-crimson clawed palm
  const palmGeo = new THREE.SphereGeometry(0.18, 14, 12);
  palmGeo.scale(1.16, 0.92, 0.58);
  geometries.push(palmGeo);
  const palm = new THREE.Mesh(palmGeo, bloodMat);
  palm.castShadow = layer === 0;
  palm.layers.set(layer);
  hand.add(palm);

  // Tapered claw-digit geometry matching reference image's thick splayed 3-prong claws
  const baseSegGeo = new THREE.CylinderGeometry(0.036, 0.056, 0.16, 9);
  baseSegGeo.translate(0, 0.08, 0);
  const clawTipGeo = new THREE.ConeGeometry(0.038, 0.165, 9);
  clawTipGeo.translate(0, 0.082, 0);
  geometries.push(baseSegGeo, clawTipGeo);

  const fingerPivots: THREE.Group[] = [];
  // 3 heavy splayed clawed fingers (outermost digit tipped dark charcoal-black!)
  const configs: Array<{ x: number; rotZ: number; rotX: number; darkClaw: boolean; len: number }> = [
    { x: -0.115, rotZ: 0.42, rotX: 0.18, darkClaw: side === 1, len: 1.02 },
    { x: 0.0, rotZ: 0.0, rotX: 0.24, darkClaw: false, len: 1.15 },
    { x: 0.115, rotZ: -0.42, rotX: 0.18, darkClaw: side === -1, len: 1.02 },
  ];
  for (const cfg of configs) {
    const pivot = new THREE.Group();
    pivot.position.set(cfg.x, 0.125, 0.02);
    pivot.rotation.set(cfg.rotX, 0, cfg.rotZ);
    pivot.scale.setScalar(cfg.len);
    pivot.layers.set(layer);

    const seg = new THREE.Mesh(baseSegGeo, bloodMat);
    seg.castShadow = layer === 0;
    seg.layers.set(layer);
    const tip = new THREE.Mesh(clawTipGeo, cfg.darkClaw ? clawMat : bloodMat);
    tip.position.set(0, 0.15, 0.015);
    tip.rotation.x = 0.22;
    tip.castShadow = layer === 0;
    tip.layers.set(layer);
    pivot.add(seg, tip);
    hand.add(pivot);
    fingerPivots.push(pivot);
  }

  // Opposing heavy dark-tipped inner thumb claw
  const thumbPivot = new THREE.Group();
  thumbPivot.position.set(-side * 0.16, 0.015, 0.045);
  thumbPivot.rotation.set(0.32, 0, side * 0.85);
  thumbPivot.layers.set(layer);
  const tSeg = new THREE.Mesh(baseSegGeo, bloodMat);
  tSeg.scale.set(0.95, 0.82, 0.95);
  tSeg.layers.set(layer);
  const tTip = new THREE.Mesh(clawTipGeo, clawMat);
  tTip.position.set(0, 0.125, 0.012);
  tTip.rotation.x = 0.28;
  tTip.layers.set(layer);
  thumbPivot.add(tSeg, tTip);
  hand.add(thumbPivot);
  fingerPivots.push(thumbPivot);

  return { hand, fingerPivots };
}

/**
 * Full 3D Monster Avatar matching the exact GILLA Backrooms monster reference image.
 * Features legless torn crimson waist, pale blue-gray mottled torso & blood splatters,
 * extremely long arms fading to blood-stained forearms, 3-claw splayed hands,
 * recessed dark eye hollow with eerie moving glinting eyes, and a wide grinning
 * jaw with irregular yellowed teeth that opens & closes dynamically with microphone level!
 */
export class MonsterAvatar {
  public readonly id: string;
  public readonly root = new THREE.Group();
  public readonly bodyPivot = new THREE.Group();
  public readonly headGroup = new THREE.Group();
  public readonly headWorldPos = new THREE.Vector3();

  private readonly leftArm: MonsterArmRig;
  private readonly rightArm: MonsterArmRig;
  private readonly lowerJawPivot = new THREE.Group();
  private readonly mouthCavity: THREE.Mesh;
  private readonly leftPupil: THREE.Mesh;
  private readonly rightPupil: THREE.Mesh;
  private readonly leftEyeGlow: THREE.Mesh;
  private readonly rightEyeGlow: THREE.Mesh;
  private readonly shadowMesh: THREE.Mesh;

  // Interpolated transform state
  private readonly curPos = new THREE.Vector3();
  private readonly targetPos = new THREE.Vector3();
  private curYaw = 0;
  private targetYaw = 0;
  private curPitch = 0;
  private targetPitch = 0;
  private curMouth = 0;
  private targetMouth = 0;
  private curSpeed = 0;
  private stridePhase = 0;
  private attackTimer = 0;
  private readonly attackDuration = 0.62;
  private combatState: MonsterCombatState = 'IDLE';
  private holdProgress = 0;
  private eyeTargetX = 0;
  private eyeTargetY = 0;
  private eyeSaccadeTimer = 0.8;
  private elapsed = 0;

  private readonly upperLen = 0.94;
  private readonly foreLen = 0.98;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  // Reusable math (zero GC)
  private readonly _toTarget = new THREE.Vector3();
  private readonly _dir = new THREE.Vector3();
  private readonly _pole = new THREE.Vector3();
  private readonly _bend = new THREE.Vector3();
  private readonly _elbow = new THREE.Vector3();
  private readonly _seg = new THREE.Vector3();
  private readonly _up = new THREE.Vector3(0, 1, 0);
  private readonly _right = new THREE.Vector3();
  private readonly _shoulder = new THREE.Vector3();
  private readonly _handTarget = new THREE.Vector3();
  private readonly _quat = new THREE.Quaternion();
  private readonly _mat = new THREE.Matrix4();
  private readonly _nrm = new THREE.Vector3();
  private readonly _side = new THREE.Vector3();
  private readonly _wUp = new THREE.Vector3();

  constructor(
    id: string,
    tex: MonsterTextureSet,
    contactShadowTex: THREE.Texture,
    initialPos: THREE.Vector3,
    initialYaw: number,
  ) {
    this.id = id;
    this.curPos.copy(initialPos);
    this.targetPos.copy(initialPos);
    this.curYaw = initialYaw;
    this.targetYaw = initialYaw;

    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xd0d8e0,
      map: tex.bodyMap,
      bumpMap: tex.bodyBump,
      bumpScale: 0.045,
      roughness: 0.86,
      metalness: 0.02,
    });
    const armUpperMat = new THREE.MeshStandardMaterial({
      color: 0xc2ccd6,
      map: tex.bodyMap,
      bumpMap: tex.bodyBump,
      bumpScale: 0.04,
      roughness: 0.86,
    });
    const forearmMat = new THREE.MeshStandardMaterial({
      color: 0xd8c8c8,
      map: tex.forearmMap,
      bumpMap: tex.bodyBump,
      bumpScale: 0.042,
      roughness: 0.68, // Slightly wetter crimson forearm sheen
      metalness: 0.04,
    });
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xd0d8e0,
      map: tex.headMap,
      bumpMap: tex.bodyBump,
      bumpScale: 0.04,
      roughness: 0.85,
    });
    const bloodHandMat = new THREE.MeshStandardMaterial({
      color: 0x621c1d,
      bumpMap: tex.bodyBump,
      bumpScale: 0.032,
      roughness: 0.56,
      metalness: 0.06,
    });
    const clawMat = new THREE.MeshStandardMaterial({
      color: 0x1d1d21,
      roughness: 0.36,
      metalness: 0.14,
    });
    const socketMat = new THREE.MeshStandardMaterial({
      color: 0x1d232b,
      roughness: 0.94,
    });
    const eyeOrbMat = new THREE.MeshStandardMaterial({
      color: 0x0b0c10,
      roughness: 0.12,
    });
    const eyeGlintMat = new THREE.MeshBasicMaterial({
      color: 0xe8d9c5,
    });
    const gumMat = new THREE.MeshStandardMaterial({
      color: 0x451215,
      roughness: 0.65,
    });
    const toothMat = new THREE.MeshStandardMaterial({
      color: 0xcbbba0,
      roughness: 0.42,
    });
    const earBloodMat = new THREE.MeshStandardMaterial({
      color: 0x5d1d1f,
      roughness: 0.72,
    });

    this.materials.push(
      skinMat,
      armUpperMat,
      forearmMat,
      headMat,
      bloodHandMat,
      clawMat,
      socketMat,
      eyeOrbMat,
      eyeGlintMat,
      gumMat,
      toothMat,
      earBloodMat,
    );

    this.root.add(this.bodyPivot);

    // 1. LEGLESS HUNCHED BROAD TORSO (cut cleanly above waist with jagged crimson stump!)
    const torsoPts: THREE.Vector2[] = [
      new THREE.Vector2(0.001, -0.34),
      new THREE.Vector2(0.28, -0.32),
      new THREE.Vector2(0.36, -0.22),
      new THREE.Vector2(0.41, 0.02),
      new THREE.Vector2(0.52, 0.28),
      new THREE.Vector2(0.56, 0.46),
      new THREE.Vector2(0.42, 0.59),
      new THREE.Vector2(0.18, 0.64),
      new THREE.Vector2(0.001, 0.65),
    ];
    const torsoGeo = new THREE.LatheGeometry(torsoPts, 20);
    torsoGeo.scale(1.12, 1.0, 0.78);
    this.geometries.push(torsoGeo);
    const torso = new THREE.Mesh(torsoGeo, skinMat);
    torso.castShadow = true;
    torso.receiveShadow = true;
    this.bodyPivot.add(torso);

    // Hunched trapezius shoulder ridges
    const humpGeo = new THREE.SphereGeometry(0.34, 14, 10);
    humpGeo.scale(1.22, 0.68, 0.85);
    this.geometries.push(humpGeo);
    const hump = new THREE.Mesh(humpGeo, skinMat);
    hump.position.set(0, 0.52, -0.06);
    hump.castShadow = true;
    this.bodyPivot.add(hump);

    // Jagged torn lower waist edge chunks matching the exact reference silhouette
    const shredGeo = new THREE.ConeGeometry(0.095, 0.22, 7);
    shredGeo.rotateX(Math.PI);
    this.geometries.push(shredGeo);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const shred = new THREE.Mesh(shredGeo, bloodHandMat);
      shred.position.set(Math.cos(ang) * 0.26, -0.34, Math.sin(ang) * 0.18);
      shred.scale.set(0.75 + (i % 3) * 0.25, 0.65 + ((i * 7) % 5) * 0.16, 0.7);
      this.bodyPivot.add(shred);
    }

    // Broad muscular deltoid caps
    const deltGeo = new THREE.SphereGeometry(0.21, 14, 12);
    deltGeo.scale(1.0, 1.08, 0.92);
    this.geometries.push(deltGeo);
    [-1, 1].forEach((side) => {
      const delt = new THREE.Mesh(deltGeo, skinMat);
      delt.position.set(side * 0.56, 0.44, 0.04);
      delt.castShadow = true;
      this.bodyPivot.add(delt);
    });

    // 2. HEAD — Slightly hunched forward, rounded primate skull, dark recessed eye hollow, huge grinning mouth!
    this.headGroup.position.set(0, 0.78, 0.22);
    this.bodyPivot.add(this.headGroup);

    const skullGeo = new THREE.SphereGeometry(0.36, 22, 18);
    skullGeo.scale(1.0, 1.06, 1.02);
    this.geometries.push(skullGeo);
    const skull = new THREE.Mesh(skullGeo, headMat);
    skull.castShadow = true;
    this.headGroup.add(skull);

    // Rounded side ears with dark crimson-bloody interior
    const earOuterGeo = new THREE.SphereGeometry(0.115, 12, 10);
    earOuterGeo.scale(0.45, 1.12, 0.72);
    const earInnerGeo = new THREE.SphereGeometry(0.085, 10, 8);
    earInnerGeo.scale(0.38, 0.92, 0.58);
    this.geometries.push(earOuterGeo, earInnerGeo);
    [-1, 1].forEach((side) => {
      const eOut = new THREE.Mesh(earOuterGeo, headMat);
      eOut.position.set(side * 0.35, 0.04, -0.04);
      const eIn = new THREE.Mesh(earInnerGeo, earBloodMat);
      eIn.position.set(side * 0.365, 0.04, 0.0);
      this.headGroup.add(eOut, eIn);
    });

    // Dark recessed shadow brow/eye cavity matching the iconic reference face!
    const hollowGeo = new THREE.SphereGeometry(0.24, 16, 12);
    hollowGeo.scale(1.06, 0.76, 0.34);
    this.geometries.push(hollowGeo);
    const eyeHollow = new THREE.Mesh(hollowGeo, socketMat);
    eyeHollow.position.set(0, 0.055, 0.305);
    this.headGroup.add(eyeHollow);

    // Eerie recessed moving eyes inside the dark brow shadow
    const pupilGeo = new THREE.SphereGeometry(0.048, 12, 10);
    const glintGeo = new THREE.SphereGeometry(0.02, 8, 8);
    this.geometries.push(pupilGeo, glintGeo);

    const makeEye = (x: number) => {
      const orb = new THREE.Mesh(pupilGeo, eyeOrbMat);
      orb.position.set(x, 0.06, 0.35);
      const glint = new THREE.Mesh(glintGeo, eyeGlintMat);
      glint.position.set(0, 0.008, 0.036);
      orb.add(glint);
      this.headGroup.add(orb);
      return { orb, glint };
    };
    const lEye = makeEye(-0.1);
    const rEye = makeEye(0.1);
    this.leftPupil = lEye.orb;
    this.rightPupil = rEye.orb;
    this.leftEyeGlow = lEye.glint;
    this.rightEyeGlow = rEye.glint;

    // Wide crimson grinning upper mouth cavity
    const cavityGeo = new THREE.SphereGeometry(0.255, 16, 12);
    cavityGeo.scale(1.12, 0.56, 0.42);
    this.geometries.push(cavityGeo);
    this.mouthCavity = new THREE.Mesh(cavityGeo, gumMat);
    this.mouthCavity.position.set(0, -0.145, 0.285);
    this.headGroup.add(this.mouthCavity);

    // Upper jagged irregular teeth arch
    const toothGeo = new THREE.ConeGeometry(0.022, 0.055, 6);
    toothGeo.rotateX(Math.PI);
    this.geometries.push(toothGeo);
    const upperTeethOffsets = [-0.18, -0.13, -0.075, -0.02, 0.035, 0.09, 0.145, 0.19];
    upperTeethOffsets.forEach((tx, idx) => {
      const t = new THREE.Mesh(toothGeo, toothMat);
      const zCurve = Math.cos(tx * 4.8) * 0.075;
      t.position.set(tx, -0.115 + Math.abs(tx) * 0.22, 0.31 + zCurve);
      t.scale.set(0.85 + (idx % 3) * 0.18, 0.72 + ((idx * 3) % 4) * 0.18, 0.9);
      this.headGroup.add(t);
    });

    // Articulated LOWER JAW (opens dynamically when monster player speaks!)
    this.lowerJawPivot.position.set(0, -0.14, 0.18);
    this.headGroup.add(this.lowerJawPivot);

    const jawRimGeo = new THREE.TorusGeometry(0.21, 0.038, 8, 18, Math.PI);
    jawRimGeo.rotateZ(Math.PI);
    jawRimGeo.scale(1.18, 0.72, 0.9);
    this.geometries.push(jawRimGeo);
    const jawRim = new THREE.Mesh(jawRimGeo, bloodHandMat);
    jawRim.position.set(0, -0.055, 0.115);
    this.lowerJawPivot.add(jawRim);

    const lToothGeo = new THREE.ConeGeometry(0.02, 0.05, 6);
    this.geometries.push(lToothGeo);
    const lowerTeethOffsets = [-0.155, -0.1, -0.045, 0.012, 0.068, 0.12, 0.165];
    lowerTeethOffsets.forEach((tx, idx) => {
      const t = new THREE.Mesh(lToothGeo, toothMat);
      const zCurve = Math.cos(tx * 5.0) * 0.07;
      t.position.set(tx, -0.09 + Math.abs(tx) * 0.22, 0.12 + zCurve);
      t.scale.set(0.85 + (idx % 2) * 0.2, 0.7 + ((idx * 5) % 4) * 0.18, 0.85);
      this.lowerJawPivot.add(t);
    });

    // 3. LONG POWERFUL ARMS (gray-blue upper -> dried blood-crimson forearms -> huge 3-claw hands!)
    const buildArm = (side: -1 | 1): MonsterArmRig => {
      const uGeo = new THREE.CylinderGeometry(0.135, 0.165, this.upperLen, 14);
      uGeo.translate(0, this.upperLen * 0.5, 0);
      const eGeo = new THREE.SphereGeometry(0.138, 12, 10);
      const fGeo = new THREE.CylinderGeometry(0.105, 0.136, this.foreLen, 14);
      fGeo.translate(0, this.foreLen * 0.5, 0);
      this.geometries.push(uGeo, eGeo, fGeo);

      const upper = new THREE.Mesh(uGeo, armUpperMat);
      upper.castShadow = true;
      const elbow = new THREE.Mesh(eGeo, armUpperMat);
      const fore = new THREE.Mesh(fGeo, forearmMat);
      fore.castShadow = true;
      const { hand, fingerPivots } = buildMonsterHand(bloodHandMat, clawMat, side, 1.38, 0, this.geometries);

      this.root.add(upper, elbow, fore, hand);
      return { upper, elbow, fore, hand, fingerPivots };
    };
    this.leftArm = buildArm(-1);
    this.rightArm = buildArm(1);

    // Contact shadow
    const shadowGeo = new THREE.PlaneGeometry(2.7, 2.7).rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    });
    this.geometries.push(shadowGeo);
    this.materials.push(shadowMat);
    this.shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    this.root.add(this.shadowMesh);
  }

  public setTargetTransform(x: number, y: number, z: number, yaw: number, pitch: number, mouthLevel: number) {
    this.targetPos.set(x, y, z);
    this.targetYaw = yaw;
    this.targetPitch = pitch;
    this.targetMouth = THREE.MathUtils.clamp(mouthLevel, 0, 1);
  }

  public setCombatState(state: MonsterCombatState, holdProgress = 0) {
    this.combatState = state;
    this.holdProgress = THREE.MathUtils.clamp(holdProgress, 0, 1);
  }

  public triggerAttack() {
    this.attackTimer = this.attackDuration;
  }

  public getHeadWorldPos(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.headWorldPos);
  }

  public getCurrentPos(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.curPos);
  }

  private solveArm(arm: MonsterArmRig, shoulder: THREE.Vector3, target: THREE.Vector3, sideSign: -1 | 1, yaw: number) {
    this._toTarget.copy(target).sub(shoulder);
    const rawDist = this._toTarget.length();
    const dist = THREE.MathUtils.clamp(rawDist, 0.3, this.upperLen + this.foreLen - 0.02);
    this._dir.copy(this._toTarget).divideScalar(Math.max(0.0001, rawDist));

    const cosA = THREE.MathUtils.clamp(
      (this.upperLen * this.upperLen + dist * dist - this.foreLen * this.foreLen) /
        (2 * this.upperLen * dist),
      -1,
      1,
    );
    const proj = this.upperLen * cosA;
    const perp = Math.sqrt(Math.max(0, this.upperLen * this.upperLen - proj * proj));

    this._right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    this._pole.copy(this._right).multiplyScalar(sideSign * 0.94);
    this._pole.y -= 0.45;
    this._pole.normalize();
    this._bend.copy(this._pole).addScaledVector(this._dir, -this._pole.dot(this._dir));
    if (this._bend.lengthSq() < 0.001) this._bend.set(sideSign, -0.4, 0);
    this._bend.normalize();

    this._elbow.copy(shoulder).addScaledVector(this._dir, proj).addScaledVector(this._bend, perp);
    arm.upper.position.copy(shoulder);
    this._seg.copy(this._elbow).sub(shoulder).normalize();
    this._quat.setFromUnitVectors(this._up, this._seg);
    arm.upper.quaternion.copy(this._quat);

    arm.elbow.position.copy(this._elbow);

    const wrist = this._toTarget.copy(shoulder).addScaledVector(this._dir, dist);
    arm.fore.position.copy(this._elbow);
    this._seg.copy(wrist).sub(this._elbow).normalize();
    this._quat.setFromUnitVectors(this._up, this._seg);
    arm.fore.quaternion.copy(this._quat);

    arm.hand.position.copy(wrist);
    this._nrm.set(0, -0.75, 0.6).normalize();
    this._wUp.copy(this._seg);
    this._side.crossVectors(this._wUp, this._nrm).normalize();
    this._nrm.crossVectors(this._side, this._wUp).normalize();
    this._mat.makeBasis(this._side, this._wUp, this._nrm);
    arm.hand.quaternion.setFromRotationMatrix(this._mat);
  }

  public update(dt: number) {
    this.elapsed += dt;
    const prevX = this.curPos.x;
    const prevZ = this.curPos.z;
    const smooth = 1 - Math.exp(-15 * dt);
    this.curPos.lerp(this.targetPos, smooth);
    let dyaw = this.targetYaw - this.curYaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    this.curYaw += dyaw * smooth;
    this.curPitch = THREE.MathUtils.lerp(this.curPitch, this.targetPitch, smooth);

    const instSpd = Math.hypot(this.curPos.x - prevX, this.curPos.z - prevZ) / Math.max(0.001, dt);
    this.curSpeed = THREE.MathUtils.damp(this.curSpeed, Math.min(14, instSpd), 10, dt);
    this.stridePhase += dt * (2.2 + this.curSpeed * 1.15);

    // Combat state-driven motion (IDLE / GRABBING / HOLDING / READY_TO_ATTACK / ATTACKING / COOLDOWN)
    const isGrabbing = this.combatState === 'GRABBING';
    const isHolding = this.combatState === 'HOLDING';
    const isReady = this.combatState === 'READY_TO_ATTACK';
    const isAttacking = this.combatState === 'ATTACKING' || this.attackTimer > 0;
    const isCooldown = this.combatState === 'COOLDOWN';

    let attackSwing = 0;
    let lunge = 0;
    if (this.attackTimer > 0) {
      this.attackTimer = Math.max(0, this.attackTimer - dt);
      const t = 1 - this.attackTimer / this.attackDuration;
      if (t < 0.28) {
        attackSwing = -(t / 0.28) * 0.58;
      } else if (t < 0.62) {
        const p = (t - 0.28) / 0.34;
        attackSwing = -0.58 + Math.sin(p * Math.PI * 0.5) * 1.72;
        lunge = Math.sin(p * Math.PI) * 0.58;
      } else {
        const p = (t - 0.62) / 0.38;
        attackSwing = (1 - p) * 1.14;
        lunge = (1 - p) * 0.14;
      }
    } else if (isGrabbing) {
      lunge = 0.28;
    } else if (isHolding) {
      lunge = 0.14 + this.holdProgress * 0.08;
    } else if (isReady) {
      lunge = 0.06;
    }

    // Eerie heavy hunch breathing & asymmetrical swaying
    const breathFreq = isHolding || isReady ? 5.2 : isCooldown ? 3.8 : 2.4;
    const breath = Math.sin(this.elapsed * breathFreq) * (isReady ? 0.075 : 0.055);
    const creepTilt = Math.sin(this.stridePhase) * Math.min(0.11, 0.03 + this.curSpeed * 0.012);
    const bodyBaseY =
      this.curPos.y +
      1.48 +
      breath +
      (isReady ? 0.08 : isCooldown ? -0.09 : 0) +
      Math.abs(Math.sin(this.stridePhase)) * Math.min(0.14, this.curSpeed * 0.016);

    const fwdX = -Math.sin(this.curYaw);
    const fwdZ = -Math.cos(this.curYaw);
    const rightX = Math.cos(this.curYaw);
    const rightZ = -Math.sin(this.curYaw);

    this.bodyPivot.position.set(this.curPos.x + fwdX * lunge, bodyBaseY, this.curPos.z + fwdZ * lunge);
    this.bodyPivot.rotation.set(
      THREE.MathUtils.clamp(
        0.24 + this.curPitch * 0.25 + lunge * 0.32 + (isHolding ? 0.12 : isCooldown ? 0.16 : 0),
        0.08,
        0.72,
      ),
      this.curYaw + Math.PI,
      creepTilt,
    );

    // Unsettling head twitch (intensifies when HOLDING or READY_TO_ATTACK)
    const twitchAmp = isReady ? 0.18 : isHolding ? 0.12 : 0.08;
    const twitch = Math.sin(this.elapsed * 5.7) * Math.sin(this.elapsed * 1.3) > 0.8 ? twitchAmp : 0;
    this.headGroup.rotation.set(
      THREE.MathUtils.clamp(this.curPitch * 0.55 - 0.14 + (isReady ? -0.1 : 0), -0.5, 0.45),
      Math.sin(this.elapsed * (isReady ? 3.2 : 1.7)) * 0.08 + twitch,
      creepTilt * 0.65 + (isHolding ? Math.sin(this.elapsed * 9) * 0.05 : 0),
    );

    this.headWorldPos.set(
      this.curPos.x + fwdX * (0.28 + lunge),
      bodyBaseY + 0.78,
      this.curPos.z + fwdZ * (0.28 + lunge),
    );
    this.shadowMesh.position.set(this.curPos.x, Math.max(0.03, this.curPos.y + 0.03), this.curPos.z);

    // Dynamic microphone-driven jaw + combat expression overrides!
    const stateGrowl = isAttacking
      ? 0.98
      : isReady
        ? 0.85
        : isHolding
          ? 0.28 + this.holdProgress * 0.5
          : isGrabbing
            ? 0.55
            : isCooldown
              ? 0.12
              : 0.04 + Math.sin(this.elapsed * 1.8) * 0.03;
    const goalMouth = Math.max(this.targetMouth, stateGrowl);
    this.curMouth = THREE.MathUtils.damp(this.curMouth, goalMouth, 18, dt);

    // Jaw drops & mouth cavity stretches menacingly when speaking, holding, or attacking!
    this.lowerJawPivot.rotation.x = 0.08 + this.curMouth * 0.72;
    this.mouthCavity.scale.set(1.12 + this.curMouth * 0.08, 0.52 + this.curMouth * 0.85, 0.45);
    this.mouthCavity.position.y = -0.145 - this.curMouth * 0.045;

    // Eye saccades (darting unnaturally & widening when talking/holding/attacking)
    this.eyeSaccadeTimer -= dt;
    if (this.eyeSaccadeTimer <= 0) {
      this.eyeSaccadeTimer = this.curMouth > 0.25 ? 0.18 + Math.random() * 0.35 : 0.6 + Math.random() * 1.1;
      this.eyeTargetX = (Math.random() - 0.5) * 0.042;
      this.eyeTargetY = (Math.random() - 0.5) * 0.028;
    }
    this.leftPupil.position.x = THREE.MathUtils.damp(this.leftPupil.position.x, -0.1 + this.eyeTargetX, 16, dt);
    this.leftPupil.position.y = THREE.MathUtils.damp(this.leftPupil.position.y, 0.06 + this.eyeTargetY, 16, dt);
    this.rightPupil.position.x = THREE.MathUtils.damp(this.rightPupil.position.x, 0.1 + this.eyeTargetX, 16, dt);
    this.rightPupil.position.y = THREE.MathUtils.damp(this.rightPupil.position.y, 0.06 + this.eyeTargetY, 16, dt);
    const glintScale = 0.85 + this.curMouth * 0.75 + (isAttacking || isReady ? 0.6 : 0);
    this.leftEyeGlow.scale.setScalar(glintScale);
    this.rightEyeGlow.scale.setScalar(glintScale);

    // Compute swinging knuckle-walk OR GRABBING / HOLDING / READY_TO_ATTACK / ATTACKING arm targets!
    const shoulderY = bodyBaseY + 0.44;
    const lSwing = Math.sin(this.stridePhase) * Math.min(0.65, this.curSpeed * 0.12);
    const rSwing = -Math.sin(this.stridePhase) * Math.min(0.65, this.curSpeed * 0.12);

    const buildHandTarget = (side: -1 | 1, swingZ: number) => {
      if (this.attackTimer > 0) {
        // Brutal final dual-hand strike
        const lift = attackSwing < 0 ? 0.92 : 0.44;
        const reach = Math.max(0.28, 0.65 + attackSwing * 1.18);
        const spread = side * (0.76 - Math.max(0, attackSwing) * 0.5);
        this._handTarget.set(
          this.curPos.x + rightX * spread + fwdX * (reach + lunge),
          this.curPos.y + 0.9 + lift + (attackSwing < 0 ? -attackSwing * 0.85 : 0),
          this.curPos.z + rightZ * spread + fwdZ * (reach + lunge),
        );
      } else if (isGrabbing) {
        // Both hands shoot forward and clamp tightly around the survivor
        this._handTarget.set(
          this.curPos.x + rightX * (side * 0.48) + fwdX * 1.62,
          this.curPos.y + 1.28,
          this.curPos.z + rightZ * (side * 0.48) + fwdZ * 1.62,
        );
      } else if (isHolding) {
        // Hold survivor pinned right in front, subtly trembling as preparation builds
        const jitter = Math.sin(this.elapsed * 22 + side) * (0.02 + this.holdProgress * 0.035);
        this._handTarget.set(
          this.curPos.x + rightX * (side * (0.42 - this.holdProgress * 0.06)) + fwdX * (1.36 + jitter),
          this.curPos.y + 1.22 + this.holdProgress * 0.18 + jitter,
          this.curPos.z + rightZ * (side * (0.42 - this.holdProgress * 0.06)) + fwdZ * (1.36 + jitter),
        );
      } else if (isReady) {
        // Poised to strike: lifted claws shaking tautly around the held victim
        const shake = Math.sin(this.elapsed * 26 + side * 2) * 0.035;
        this._handTarget.set(
          this.curPos.x + rightX * (side * 0.62) + fwdX * (1.2 + shake),
          this.curPos.y + 1.62 + shake,
          this.curPos.z + rightZ * (side * 0.62) + fwdZ * (1.2 + shake),
        );
      } else if (isCooldown) {
        // Heavy hunched exhale with hands slightly lower/wider
        this._handTarget.set(
          this.curPos.x + rightX * (side * 0.74) + fwdX * 0.38,
          this.curPos.y + 0.25,
          this.curPos.z + rightZ * (side * 0.74) + fwdZ * 0.38,
        );
      } else {
        this._handTarget.set(
          this.curPos.x + rightX * (side * 0.68) + fwdX * (0.45 + swingZ),
          this.curPos.y + 0.12 + Math.max(0, swingZ * 0.35),
          this.curPos.z + rightZ * (side * 0.68) + fwdZ * (0.45 + swingZ),
        );
      }
      return this._handTarget;
    };

    // Left arm
    this._shoulder.set(
      this.curPos.x - rightX * 0.56 + fwdX * (0.06 + lunge),
      shoulderY,
      this.curPos.z - rightZ * 0.56 + fwdZ * (0.06 + lunge),
    );
    const lTarget = buildHandTarget(-1, lSwing).clone();
    this.solveArm(this.leftArm, this._shoulder, lTarget, -1, this.curYaw);

    // Right arm
    this._shoulder.set(
      this.curPos.x + rightX * 0.56 + fwdX * (0.06 + lunge),
      shoulderY,
      this.curPos.z + rightZ * 0.56 + fwdZ * (0.06 + lunge),
    );
    const rTarget = buildHandTarget(1, rSwing);
    this.solveArm(this.rightArm, this._shoulder, rTarget, 1, this.curYaw);

    // Claw curl tension matching combat state
    const curl = isAttacking ? 0.68 : isReady ? 0.62 : isHolding ? 0.52 : isGrabbing ? 0.44 : 0.25 + this.curMouth * 0.14;
    for (const f of this.leftArm.fingerPivots) f.rotation.x = THREE.MathUtils.damp(f.rotation.x, curl, 16, dt);
    for (const f of this.rightArm.fingerPivots) f.rotation.x = THREE.MathUtils.damp(f.rotation.x, curl, 16, dt);
  }

  public dispose() {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}

/**
 * First-Person Monster Arms (seen only by the player controlling the Monster).
 * Long pale-bluish-gray forearms transitioning to dark dried crimson blood with
 * thick splayed 3-claw digits and dual-hand lunge swipe animation!
 */
export class MonsterFirstPersonArms {
  public readonly group = new THREE.Group();
  private readonly leftRig: { fore: THREE.Mesh; hand: THREE.Group; fingerPivots: THREE.Group[] };
  private readonly rightRig: { fore: THREE.Mesh; hand: THREE.Group; fingerPivots: THREE.Group[] };
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private attackTimer = 0;
  private readonly attackDuration = 0.52;
  private elapsed = 0;

  constructor(tex: MonsterTextureSet) {
    const foreMat = new THREE.MeshStandardMaterial({
      color: 0xd8c8c8,
      map: tex.forearmMap,
      bumpMap: tex.bodyBump,
      bumpScale: 0.04,
      roughness: 0.65,
    });
    const bloodHandMat = new THREE.MeshStandardMaterial({
      color: 0x621c1d,
      bumpMap: tex.bodyBump,
      bumpScale: 0.03,
      roughness: 0.54,
    });
    const clawMat = new THREE.MeshStandardMaterial({
      color: 0x1d1d21,
      roughness: 0.34,
      metalness: 0.14,
    });
    this.materials.push(foreMat, bloodHandMat, clawMat);

    const makeSide = (side: -1 | 1) => {
      const fGeo = new THREE.CylinderGeometry(0.088, 0.118, 0.78, 12);
      fGeo.rotateX(Math.PI / 2);
      fGeo.translate(0, 0, -0.39);
      this.geometries.push(fGeo);
      const fore = new THREE.Mesh(fGeo, foreMat);
      const { hand, fingerPivots } = buildMonsterHand(bloodHandMat, clawMat, side, 1.05, 0, this.geometries);
      hand.position.set(0, 0, -0.82);
      hand.rotation.set(Math.PI * 0.5, 0, side * 0.15);
      fore.add(hand);
      this.group.add(fore);
      return { fore, hand, fingerPivots };
    };

    this.leftRig = makeSide(-1);
    this.rightRig = makeSide(1);
    this.group.visible = false;
  }

  public triggerAttack() {
    this.attackTimer = this.attackDuration;
  }

  public update(
    dt: number,
    camera: THREE.Camera,
    speed: number,
    active: boolean,
    combatState: MonsterCombatState = 'IDLE',
    holdProgress = 0,
  ) {
    this.group.visible = active;
    if (!active) return;

    this.elapsed += dt;
    this.group.position.copy(camera.position);
    this.group.quaternion.copy(camera.quaternion);

    const isGrabbing = combatState === 'GRABBING';
    const isHolding = combatState === 'HOLDING';
    const isReady = combatState === 'READY_TO_ATTACK';
    const isCooldown = combatState === 'COOLDOWN';

    let lungeZ = 0;
    let swipeX = 0;
    let swipeY = 0;
    let pitch = -0.18;
    let yawIn = 0.18;
    let curl = 0.16;

    if (this.attackTimer > 0) {
      this.attackTimer = Math.max(0, this.attackTimer - dt);
      const t = 1 - this.attackTimer / this.attackDuration;
      curl = 0.62;
      if (t < 0.25) {
        const p = t / 0.25;
        lungeZ = p * 0.2;
        swipeX = p * 0.26;
        swipeY = p * 0.22;
        pitch = -0.18 + p * 0.36;
      } else if (t < 0.62) {
        const p = (t - 0.25) / 0.37;
        const swing = Math.sin(p * Math.PI);
        lungeZ = -swing * 0.46;
        swipeX = 0.26 - p * 0.42;
        swipeY = 0.22 - swing * 0.32;
        pitch = 0.18 - swing * 0.5;
      } else {
        const p = (t - 0.62) / 0.38;
        lungeZ = (1 - p) * -0.06;
        swipeX = (1 - p) * -0.16;
      }
    } else if (isGrabbing) {
      // Extend both clawed arms forward to seize the survivor
      lungeZ = -0.28;
      swipeX = -0.12;
      swipeY = 0.08;
      pitch = -0.04;
      yawIn = 0.32;
      curl = 0.48;
    } else if (isHolding) {
      // Hold arms tightly inward around the survivor with rising preparation tremor
      const vib = Math.sin(this.elapsed * 26) * (0.008 + holdProgress * 0.018);
      lungeZ = -0.18 + vib;
      swipeX = -0.14 - holdProgress * 0.04;
      swipeY = 0.05 + holdProgress * 0.1 + vib;
      pitch = -0.08 + holdProgress * 0.12;
      yawIn = 0.38 + holdProgress * 0.06;
      curl = 0.54 + holdProgress * 0.08;
    } else if (isReady) {
      // Poised high and wide: ready to unleash final strike on left click!
      const shake = Math.sin(this.elapsed * 28) * 0.018;
      lungeZ = 0.06 + shake;
      swipeX = 0.1 + shake;
      swipeY = 0.2 + shake;
      pitch = 0.2;
      yawIn = 0.24;
      curl = 0.64;
    } else if (isCooldown) {
      lungeZ = 0.06;
      swipeY = -0.14;
      pitch = -0.32;
      curl = 0.12;
    }

    const walkBob =
      isHolding || isReady
        ? 0
        : Math.sin(this.elapsed * (3.2 + speed * 0.7)) * Math.min(0.06, 0.015 + speed * 0.008);
    this.leftRig.fore.position.set(-0.48 - swipeX, -0.34 + walkBob + swipeY, -0.1 + lungeZ);
    this.leftRig.fore.rotation.set(pitch, -yawIn + swipeX * 0.7, 0.16);

    this.rightRig.fore.position.set(0.48 + swipeX, -0.34 - walkBob + swipeY, -0.1 + lungeZ);
    this.rightRig.fore.rotation.set(pitch, yawIn - swipeX * 0.7, -0.16);

    for (const f of this.leftRig.fingerPivots) f.rotation.x = THREE.MathUtils.damp(f.rotation.x, curl, 18, dt);
    for (const f of this.rightRig.fingerPivots) f.rotation.x = THREE.MathUtils.damp(f.rotation.x, curl, 18, dt);
  }

  public dispose() {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
