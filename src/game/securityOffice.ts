import * as THREE from 'three';

/**
 * Dedicated FNAF-inspired 3D Security Office scene rendered when an eliminated
 * player enters Spectator Mode.
 * Displays the REAL live Backrooms WebGLRenderTarget feed directly on the central
 * CRT surveillance monitor with atmospheric horror lighting, spinning desk fan,
 * flickering lamp, side monitors, steel security doors, and subtle VHS props.
 */
export class SecurityOfficeScene {
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;
  public readonly monitorMaterial: THREE.MeshBasicMaterial;

  private readonly fanBlades = new THREE.Group();
  private readonly lampLight: THREE.PointLight;
  private readonly crtGlowLight: THREE.PointLight;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];

  private curYaw = 0;
  private curPitch = -0.06;
  private targetYaw = 0;
  private targetPitch = -0.06;

  constructor(aspect: number, liveFeedTexture: THREE.Texture) {
    this.scene.background = new THREE.Color(0x05070a);
    this.scene.fog = new THREE.FogExp2(0x06080c, 0.085);

    this.camera = new THREE.PerspectiveCamera(68, aspect, 0.08, 40);
    this.camera.position.set(0, 1.38, 1.85);
    this.camera.lookAt(0, 1.12, -1.2);

    // Procedural floor checker linoleum texture
    const floorTex = this.makeLinoleumTexture();
    const wallTex = this.makeGrimeWallTexture();
    const boardTex = this.makeBlueprintPosterTexture();
    const sideScreenTex = this.makeSideScreenTexture();
    this.textures.push(floorTex, wallTex, boardTex, sideScreenTex);

    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.72,
      metalness: 0.06,
    });
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.88,
      metalness: 0.04,
    });
    const ceilMat = new THREE.MeshStandardMaterial({
      color: 0x161a1f,
      roughness: 0.92,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x262c34,
      roughness: 0.44,
      metalness: 0.72,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x14171b,
      roughness: 0.5,
      metalness: 0.68,
    });
    const deskWoodMat = new THREE.MeshStandardMaterial({
      color: 0x2e231c,
      roughness: 0.74,
      metalness: 0.05,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      color: 0xc29021,
      roughness: 0.62,
      metalness: 0.15,
    });
    const lampShadeMat = new THREE.MeshStandardMaterial({
      color: 0x2f3b32,
      roughness: 0.48,
      metalness: 0.42,
    });
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd58f });
    const ledRedMat = new THREE.MeshBasicMaterial({ color: 0xff3b3b });
    const ledGreenMat = new THREE.MeshBasicMaterial({ color: 0x4be06b });
    const sideScreenMat = new THREE.MeshBasicMaterial({ map: sideScreenTex });
    const boardMat = new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.85 });
    const mugMat = new THREE.MeshStandardMaterial({ color: 0xd0d0d4, roughness: 0.3 });
    const vhsMat = new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.65 });
    const paperMat = new THREE.MeshStandardMaterial({ color: 0xd6cfb8, roughness: 0.9 });

    this.monitorMaterial = new THREE.MeshBasicMaterial({ map: liveFeedTexture });

    this.materials.push(
      floorMat,
      wallMat,
      ceilMat,
      steelMat,
      darkMetalMat,
      deskWoodMat,
      hazardMat,
      lampShadeMat,
      bulbMat,
      ledRedMat,
      ledGreenMat,
      sideScreenMat,
      boardMat,
      mugMat,
      vhsMat,
      paperMat,
      this.monitorMaterial,
    );

    const addBox = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      mat: THREE.Material,
      rotY = 0,
      rotX = 0,
    ) => {
      const g = new THREE.BoxGeometry(w, h, d);
      this.geometries.push(g);
      const m = new THREE.Mesh(g, mat);
      m.position.set(x, y, z);
      m.rotation.set(rotX, rotY, 0);
      this.scene.add(m);
      return m;
    };

    // Room shell (5.6m wide x 4.4m deep x 3.1m tall)
    addBox(5.6, 0.2, 4.8, 0, -0.1, 0.2, floorMat);
    addBox(5.6, 0.2, 4.8, 0, 3.2, 0.2, ceilMat);
    addBox(5.6, 3.3, 0.25, 0, 1.55, -2.05, wallMat); // Front wall behind desk
    addBox(5.6, 3.3, 0.25, 0, 1.55, 2.55, wallMat); // Back wall
    addBox(0.25, 3.3, 4.8, -2.85, 1.55, 0.2, wallMat); // Left wall
    addBox(0.25, 3.3, 4.8, 2.85, 1.55, 0.2, wallMat); // Right wall

    // Heavy FNAF-style flanking steel blast doors & frames
    [-2.7, 2.7].forEach((sideX) => {
      addBox(0.14, 2.35, 1.25, sideX, 1.18, -0.1, steelMat);
      addBox(0.18, 0.14, 1.45, sideX, 2.38, -0.1, hazardMat);
      addBox(0.18, 2.4, 0.12, sideX, 1.2, -0.78, darkMetalMat);
      addBox(0.18, 2.4, 0.12, sideX, 1.2, 0.58, darkMetalMat);
      // Small door keypad LEDs
      const led = addBox(0.05, 0.08, 0.05, sideX > 0 ? sideX - 0.1 : sideX + 0.1, 1.38, 0.72, ledRedMat);
      led.position.x = sideX > 0 ? sideX - 0.1 : sideX + 0.1;
    });

    // Ceiling vent duct + hanging cables
    addBox(1.8, 0.28, 0.65, 0, 2.96, -0.95, steelMat);
    addBox(0.14, 0.2, 1.8, -1.6, 2.96, -0.5, darkMetalMat);
    addBox(0.14, 0.2, 1.8, 1.6, 2.96, -0.5, darkMetalMat);

    // Industrial security desk
    addBox(3.4, 0.1, 1.15, 0, 0.78, -0.68, deskWoodMat);
    addBox(0.12, 0.78, 1.05, -1.58, 0.39, -0.68, darkMetalMat);
    addBox(0.12, 0.78, 1.05, 1.58, 0.39, -0.68, darkMetalMat);
    addBox(3.2, 0.62, 0.08, 0, 0.44, -1.16, darkMetalMat);

    // CENTRAL LIVE CRT SURVEILLANCE MONITOR (shows REAL Backrooms camera feed!)
    const crtHousing = addBox(1.24, 0.86, 0.62, 0, 1.32, -0.84, darkMetalMat);
    crtHousing.castShadow = true;
    addBox(0.55, 0.12, 0.42, 0, 0.89, -0.84, steelMat); // stand
    const screenGeo = new THREE.PlaneGeometry(1.06, 0.68);
    this.geometries.push(screenGeo);
    const liveScreen = new THREE.Mesh(screenGeo, this.monitorMaterial);
    liveScreen.position.set(0, 1.32, -0.525);
    this.scene.add(liveScreen);

    // Monitor status LEDs
    addBox(0.035, 0.035, 0.02, 0.48, 0.96, -0.525, ledGreenMat);
    addBox(0.035, 0.035, 0.02, 0.42, 0.96, -0.525, ledRedMat);

    // Flanking smaller angled side CRT monitors
    [-1, 1].forEach((side) => {
      addBox(0.68, 0.52, 0.42, side * 1.05, 1.12, -0.7, darkMetalMat, -side * 0.36);
      const sg = new THREE.PlaneGeometry(0.54, 0.38);
      this.geometries.push(sg);
      const sm = new THREE.Mesh(sg, sideScreenMat);
      sm.position.set(side * 1.05 + (side === -1 ? 0.075 : -0.075), 1.12, -0.49);
      sm.rotation.y = -side * 0.36;
      this.scene.add(sm);
    });

    // Wall blueprint notice board behind desk
    addBox(2.3, 1.05, 0.06, 0, 2.15, -1.9, darkMetalMat);
    const bpGeo = new THREE.PlaneGeometry(2.14, 0.9);
    this.geometries.push(bpGeo);
    const bpMesh = new THREE.Mesh(bpGeo, boardMat);
    bpMesh.position.set(0, 2.15, -1.865);
    this.scene.add(bpMesh);

    // Spinning Metal Desk Fan (iconic FNAF detail!)
    const fanGroup = new THREE.Group();
    fanGroup.position.set(0.62, 0.83, -0.42);
    fanGroup.rotation.y = -0.35;
    this.scene.add(fanGroup);

    const baseGeo = new THREE.CylinderGeometry(0.11, 0.14, 0.06, 14);
    const neckGeo = new THREE.CylinderGeometry(0.022, 0.028, 0.24, 10);
    const motorGeo = new THREE.CylinderGeometry(0.065, 0.055, 0.12, 12);
    motorGeo.rotateX(Math.PI / 2);
    const ringGeo = new THREE.TorusGeometry(0.165, 0.012, 8, 22);
    const bladeGeo = new THREE.BoxGeometry(0.045, 0.135, 0.008);
    this.geometries.push(baseGeo, neckGeo, motorGeo, ringGeo, bladeGeo);

    const fBase = new THREE.Mesh(baseGeo, darkMetalMat);
    fBase.position.y = 0.03;
    const fNeck = new THREE.Mesh(neckGeo, steelMat);
    fNeck.position.y = 0.16;
    const fMotor = new THREE.Mesh(motorGeo, darkMetalMat);
    fMotor.position.set(0, 0.28, -0.02);
    const fRing = new THREE.Mesh(ringGeo, steelMat);
    fRing.position.set(0, 0.28, 0.05);
    fanGroup.add(fBase, fNeck, fMotor, fRing);

    this.fanBlades.position.set(0, 0.28, 0.045);
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(bladeGeo, steelMat);
      const a = (i / 4) * Math.PI * 2;
      b.position.set(Math.sin(a) * 0.072, Math.cos(a) * 0.072, 0);
      b.rotation.z = -a;
      this.fanBlades.add(b);
    }
    fanGroup.add(this.fanBlades);

    // Warm gooseneck desk lamp on left side
    addBox(0.16, 0.04, 0.16, -0.68, 0.85, -0.4, darkMetalMat);
    addBox(0.03, 0.34, 0.03, -0.7, 1.02, -0.44, steelMat, 0, 0.25);
    const shadeGeo = new THREE.ConeGeometry(0.11, 0.14, 14, 1, true);
    this.geometries.push(shadeGeo);
    const shade = new THREE.Mesh(shadeGeo, lampShadeMat);
    shade.position.set(-0.62, 1.2, -0.34);
    shade.rotation.z = -0.38;
    const bulbGeo = new THREE.SphereGeometry(0.045, 10, 8);
    this.geometries.push(bulbGeo);
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(-0.6, 1.15, -0.34);
    this.scene.add(shade, bulb);

    // Stacked VHS tapes, clipboard papers, coffee mug
    addBox(0.24, 0.045, 0.14, -1.28, 0.85, -0.34, vhsMat, 0.2);
    addBox(0.24, 0.045, 0.14, -1.26, 0.895, -0.35, vhsMat, -0.08);
    addBox(0.28, 0.01, 0.34, 1.12, 0.835, -0.32, paperMat, 0.18);
    const mugGeo = new THREE.CylinderGeometry(0.05, 0.046, 0.11, 14);
    this.geometries.push(mugGeo);
    const mug = new THREE.Mesh(mugGeo, mugMat);
    mug.position.set(-0.46, 0.885, -0.3);
    this.scene.add(mug);

    // Atmospheric Horror Lighting Rig
    const hemi = new THREE.HemisphereLight(0x2d3f59, 0x0b0e12, 0.45);
    this.scene.add(hemi);

    this.lampLight = new THREE.PointLight(0xffcb84, 3.2, 6.5, 1.6);
    this.lampLight.position.set(-0.56, 1.12, -0.22);
    this.scene.add(this.lampLight);

    this.crtGlowLight = new THREE.PointLight(0x7cb8ff, 2.2, 5.2, 1.8);
    this.crtGlowLight.position.set(0, 1.32, -0.15);
    this.scene.add(this.crtGlowLight);

    const doorRedL = new THREE.PointLight(0x881a1a, 1.1, 4.2, 1.8);
    doorRedL.position.set(-2.2, 1.5, 0.2);
    const doorRedR = new THREE.PointLight(0x881a1a, 1.1, 4.2, 1.8);
    doorRedR.position.set(2.2, 1.5, 0.2);
    this.scene.add(doorRedL, doorRedR);
  }

  public setAspect(aspect: number) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public setLookOffset(yawDelta: number, pitchDelta: number) {
    this.targetYaw = THREE.MathUtils.clamp(this.targetYaw - yawDelta, -0.58, 0.58);
    this.targetPitch = THREE.MathUtils.clamp(this.targetPitch - pitchDelta, -0.28, 0.34);
  }

  public update(dt: number, elapsed: number) {
    this.fanBlades.rotation.z -= dt * 16.5;

    // Subtle horror desk lamp flicker & CRT phosphor hum
    const flicker =
      Math.sin(elapsed * 23) * Math.sin(elapsed * 7.3) > 0.92 ? 0.45 : 1.0;
    this.lampLight.intensity = 3.0 * flicker + Math.sin(elapsed * 3.8) * 0.18;
    this.crtGlowLight.intensity = 2.0 + Math.sin(elapsed * 14.0) * 0.14;

    this.curYaw = THREE.MathUtils.damp(this.curYaw, this.targetYaw, 8, dt);
    this.curPitch = THREE.MathUtils.damp(this.curPitch, this.targetPitch, 8, dt);
    this.camera.position.set(0, 1.38 + Math.sin(elapsed * 1.4) * 0.012, 1.85);
    const tx = -Math.sin(this.curYaw) * 3.0;
    const ty = 1.18 + Math.sin(this.curPitch) * 2.2;
    const tz = 1.85 - Math.cos(this.curYaw) * 3.0;
    this.camera.lookAt(tx, ty, tz);
  }

  private makeLinoleumTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    const size = 64;
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#181c22' : '#2a2f36';
        ctx.fillRect(x * size, y * size, size, size);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    return tex;
  }

  private makeGrimeWallTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#1b1e23';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#25211d';
    ctx.fillRect(0, 132, 256, 124);
    ctx.fillStyle = '#332e26';
    ctx.fillRect(0, 124, 256, 10);
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.22})`;
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 10 + Math.random() * 24, 16 + Math.random() * 40);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private makeBlueprintPosterTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 220;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#121c28';
    ctx.fillRect(0, 0, 512, 220);
    ctx.strokeStyle = 'rgba(130, 190, 255, 0.22)';
    ctx.lineWidth = 1;
    for (let x = 0; x < 512; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 220);
      ctx.stroke();
    }
    for (let y = 0; y < 220; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(175, 220, 255, 0.72)';
    ctx.lineWidth = 2;
    ctx.strokeRect(120, 48, 120, 80);
    ctx.strokeRect(240, 28, 110, 100);
    ctx.strokeRect(160, 128, 140, 68);
    ctx.fillStyle = '#b9dcff';
    ctx.font = 'bold 20px monospace';
    ctx.fillText('LEVEL 0 · VIGILANCIA CCTV', 110, 26);
    ctx.font = '13px monospace';
    ctx.fillStyle = 'rgba(255,100,100,0.85)';
    ctx.fillText('ALERTA: ENTIDAD ACTIVA', 165, 208);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private makeSideScreenTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 180;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#081210';
    ctx.fillRect(0, 0, 256, 180);
    ctx.strokeStyle = 'rgba(85, 220, 130, 0.45)';
    ctx.lineWidth = 2;
    for (let y = 24; y < 170; y += 28) {
      ctx.beginPath();
      ctx.moveTo(16, y);
      ctx.lineTo(240, y);
      ctx.stroke();
    }
    ctx.fillStyle = '#7bf09b';
    ctx.font = 'bold 18px monospace';
    ctx.fillText('SYS OK · BACKROOMS', 24, 38);
    ctx.fillStyle = '#d9b126';
    ctx.font = '14px monospace';
    ctx.fillText('6 CAMARAS EN LINEA', 24, 86);
    ctx.fillStyle = '#ff6b6b';
    ctx.fillText('SIN AUDIO GRABADO', 24, 138);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public dispose() {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
  }
}
