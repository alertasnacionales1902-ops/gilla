import * as THREE from 'three';
import type { NetPlayerState } from './netTypes';
import type { ProceduralTextureSet } from './textures';

interface RemoteArm {
  upper: THREE.Mesh;
  elbow: THREE.Mesh;
  fore: THREE.Mesh;
  hand: THREE.Group;
}

/**
 * Full 3D Remote Gorilla Character synced smoothly from WebSocket state updates.
 * Features custom fur color, blinking expressive eyes, speaking mouth movement,
 * 2-bone IK arms + chunky grey-palmed hands, and a crisp floating username + mic badge.
 */
export class RemoteGorilla {
  public readonly id: string;
  public readonly root = new THREE.Group();
  public readonly bodyPivot = new THREE.Group();
  public readonly headGroup = new THREE.Group();
  public readonly headWorldPos = new THREE.Vector3();

  private readonly furMat: THREE.MeshStandardMaterial;
  private readonly leftArm: RemoteArm;
  private readonly rightArm: RemoteArm;
  private readonly mouthMesh: THREE.Mesh;
  private readonly nameplateSprite: THREE.Sprite;
  private readonly nameplateCanvas: HTMLCanvasElement;
  private readonly nameplateTex: THREE.CanvasTexture;
  private readonly shadowMesh: THREE.Mesh;

  // Interpolated transform state
  private readonly curPos = new THREE.Vector3();
  private readonly targetPos = new THREE.Vector3();
  private readonly curLH = new THREE.Vector3();
  private readonly targetLH = new THREE.Vector3();
  private readonly curRH = new THREE.Vector3();
  private readonly targetRH = new THREE.Vector3();
  private curYaw = 0;
  private targetYaw = 0;
  private curPitch = 0;
  private targetPitch = 0;
  private curEyeHeight = 1.44;
  private targetEyeHeight = 1.44;
  private username: string;
  private colorHex: string;
  private isSpeaking = false;
  private isTransmitting = false;
  private isMicEnabled = false;
  private isMicMuted = false;
  private lastMouthLevel = 0;
  private lastLabelKey = '';

  // Scratch vectors (zero GC)
  private readonly _toTarget = new THREE.Vector3();
  private readonly _dir = new THREE.Vector3();
  private readonly _pole = new THREE.Vector3();
  private readonly _bend = new THREE.Vector3();
  private readonly _elbow = new THREE.Vector3();
  private readonly _seg = new THREE.Vector3();
  private readonly _up = new THREE.Vector3(0, 1, 0);
  private readonly _right = new THREE.Vector3();
  private readonly _shoulder = new THREE.Vector3();
  private readonly _quat = new THREE.Quaternion();
  private readonly _mat = new THREE.Matrix4();
  private readonly _nrm = new THREE.Vector3();
  private readonly _side = new THREE.Vector3();
  private readonly _wUp = new THREE.Vector3();

  private readonly upperLen = 0.72;
  private readonly foreLen = 0.74;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor(initial: NetPlayerState, textures: ProceduralTextureSet) {
    this.id = initial.id;
    this.username = initial.username;
    this.colorHex = initial.color;

    this.curPos.set(initial.pos.x, initial.pos.y, initial.pos.z);
    this.targetPos.copy(this.curPos);
    this.curLH.set(initial.leftHand.pos.x, initial.leftHand.pos.y, initial.leftHand.pos.z);
    this.targetLH.copy(this.curLH);
    this.curRH.set(initial.rightHand.pos.x, initial.rightHand.pos.y, initial.rightHand.pos.z);
    this.targetRH.copy(this.curRH);
    this.curYaw = initial.yaw;
    this.targetYaw = initial.yaw;
    this.curPitch = initial.pitch;
    this.targetPitch = initial.pitch;
    this.curEyeHeight = initial.eyeHeight;
    this.targetEyeHeight = initial.eyeHeight;

    // Custom tinted fur preserving fuzzy Gilla texture!
    this.furMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(initial.color),
      map: textures.gillaGreyFur, // Neutral base lets any chosen gorilla color stay crisp & vibrant!
      bumpMap: textures.gillaGreenBump,
      bumpScale: 0.036,
      roughness: 0.88,
    });
    const greyFurMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.gillaGreyFur,
      bumpMap: textures.gillaGreyBump,
      bumpScale: 0.028,
      roughness: 0.86,
    });
    const darkSkinMat = new THREE.MeshStandardMaterial({ color: 0x3b3d3e, roughness: 0.72 });
    const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xfbfbfa, roughness: 0.25 });
    const eyePupilMat = new THREE.MeshPhysicalMaterial({
      color: 0x101314,
      roughness: 0.08,
      clearcoat: 1.0,
    });
    this.materials.push(this.furMat, greyFurMat, darkSkinMat, eyeWhiteMat, eyePupilMat);

    this.root.add(this.bodyPivot);

    // Legless rounded Gorilla Tag torso
    const torsoPts: THREE.Vector2[] = [
      new THREE.Vector2(0.001, -0.39),
      new THREE.Vector2(0.18, -0.38),
      new THREE.Vector2(0.28, -0.33),
      new THREE.Vector2(0.32, -0.18),
      new THREE.Vector2(0.34, 0.04),
      new THREE.Vector2(0.38, 0.26),
      new THREE.Vector2(0.36, 0.42),
      new THREE.Vector2(0.24, 0.5),
      new THREE.Vector2(0.001, 0.52),
    ];
    const torsoGeo = new THREE.LatheGeometry(torsoPts, 20);
    torsoGeo.scale(1.04, 1.0, 0.82);
    this.geometries.push(torsoGeo);
    const torso = new THREE.Mesh(torsoGeo, this.furMat);
    torso.castShadow = true;
    this.bodyPivot.add(torso);

    const bellyGeo = new THREE.SphereGeometry(0.24, 16, 12);
    bellyGeo.scale(0.84, 1.18, 0.38);
    this.geometries.push(bellyGeo);
    const belly = new THREE.Mesh(bellyGeo, greyFurMat);
    belly.position.set(0, 0.02, 0.215);
    this.bodyPivot.add(belly);

    // Head
    this.headGroup.position.set(0, 0.64, 0.08);
    this.bodyPivot.add(this.headGroup);

    const craniumGeo = new THREE.SphereGeometry(0.32, 18, 14);
    craniumGeo.scale(1.02, 1.0, 0.96);
    this.geometries.push(craniumGeo);
    const cranium = new THREE.Mesh(craniumGeo, this.furMat);
    cranium.castShadow = true;
    this.headGroup.add(cranium);

    const earGeo = new THREE.SphereGeometry(0.115, 12, 10);
    earGeo.scale(0.45, 1.02, 0.72);
    this.geometries.push(earGeo);
    const lEar = new THREE.Mesh(earGeo, greyFurMat);
    lEar.position.set(0.315, 0.015, -0.02);
    const rEar = new THREE.Mesh(earGeo, greyFurMat);
    rEar.position.set(-0.315, 0.015, -0.02);
    this.headGroup.add(lEar, rEar);

    const faceGeo = new THREE.SphereGeometry(0.245, 16, 12);
    faceGeo.scale(1.04, 0.86, 0.54);
    const muzzleGeo = new THREE.SphereGeometry(0.215, 16, 12);
    muzzleGeo.scale(1.08, 0.66, 0.64);
    this.geometries.push(faceGeo, muzzleGeo);
    const face = new THREE.Mesh(faceGeo, greyFurMat);
    face.position.set(0, 0.01, 0.21);
    const muzzle = new THREE.Mesh(muzzleGeo, greyFurMat);
    muzzle.position.set(0, -0.1, 0.22);
    this.headGroup.add(face, muzzle);

    const scleraGeo = new THREE.SphereGeometry(0.082, 12, 10);
    scleraGeo.scale(1.0, 1.04, 0.45);
    const pupilGeo = new THREE.SphereGeometry(0.054, 10, 8);
    pupilGeo.scale(1.0, 1.02, 0.5);
    this.geometries.push(scleraGeo, pupilGeo);
    [-1, 1].forEach((side) => {
      const eg = new THREE.Group();
      eg.position.set(side * 0.105, 0.045, 0.305);
      eg.add(new THREE.Mesh(scleraGeo, eyeWhiteMat));
      const pu = new THREE.Mesh(pupilGeo, eyePupilMat);
      pu.position.set(-side * 0.012, -0.01, 0.024);
      eg.add(pu);
      this.headGroup.add(eg);
    });

    const mouthGeo = new THREE.CapsuleGeometry(0.014, 0.24, 5, 8);
    mouthGeo.rotateZ(Math.PI / 2);
    this.geometries.push(mouthGeo);
    this.mouthMesh = new THREE.Mesh(mouthGeo, darkSkinMat);
    this.mouthMesh.position.set(0, -0.145, 0.335);
    this.headGroup.add(this.mouthMesh);

    // Arms
    const buildArm = (side: -1 | 1): RemoteArm => {
      const uGeo = new THREE.CylinderGeometry(0.115, 0.145, this.upperLen, 12);
      uGeo.translate(0, this.upperLen * 0.5, 0);
      const eGeo = new THREE.SphereGeometry(0.118, 10, 8);
      const fGeo = new THREE.CylinderGeometry(0.105, 0.118, this.foreLen, 12);
      fGeo.translate(0, this.foreLen * 0.5, 0);
      const pGeo = new THREE.SphereGeometry(0.165, 12, 10);
      pGeo.scale(1.08, 1.05, 0.62);
      const padGeo = new THREE.SphereGeometry(0.12, 10, 8);
      padGeo.scale(1.0, 0.96, 0.35);
      const finGeo = new THREE.CapsuleGeometry(0.044, 0.12, 5, 8);
      this.geometries.push(uGeo, eGeo, fGeo, pGeo, padGeo, finGeo);

      const upper = new THREE.Mesh(uGeo, this.furMat);
      upper.castShadow = true;
      const elbow = new THREE.Mesh(eGeo, this.furMat);
      const fore = new THREE.Mesh(fGeo, this.furMat);
      fore.castShadow = true;

      const hand = new THREE.Group();
      hand.add(new THREE.Mesh(pGeo, this.furMat));
      const pad = new THREE.Mesh(padGeo, greyFurMat);
      pad.position.set(0, -0.01, 0.088);
      hand.add(pad);
      [-0.09, 0, 0.09].forEach((xo) => {
        const f = new THREE.Mesh(finGeo, this.furMat);
        f.position.set(xo, 0.18, 0.01);
        f.rotation.z = -xo * 1.8;
        hand.add(f);
      });
      const thumb = new THREE.Mesh(finGeo, this.furMat);
      thumb.position.set(-side * 0.16, 0.06, 0.04);
      thumb.rotation.z = side * 0.72;
      hand.add(thumb);

      this.root.add(upper, elbow, fore, hand);
      return { upper, elbow, fore, hand };
    };
    this.leftArm = buildArm(-1);
    this.rightArm = buildArm(1);

    // Floating Nameplate + Microphone Speaking Indicator Sprite
    this.nameplateCanvas = document.createElement('canvas');
    this.nameplateCanvas.width = 256;
    this.nameplateCanvas.height = 72;
    this.nameplateTex = new THREE.CanvasTexture(this.nameplateCanvas);
    this.nameplateTex.colorSpace = THREE.SRGBColorSpace;
    const spriteMat = new THREE.SpriteMaterial({
      map: this.nameplateTex,
      transparent: true,
      depthWrite: false,
    });
    this.materials.push(spriteMat);
    this.nameplateSprite = new THREE.Sprite(spriteMat);
    this.nameplateSprite.scale.set(1.8, 0.5, 1);
    this.root.add(this.nameplateSprite);

    // Contact shadow
    const shadowGeo = new THREE.PlaneGeometry(1.9, 1.9).rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.42,
    });
    this.geometries.push(shadowGeo);
    this.materials.push(shadowMat);
    this.shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    this.root.add(this.shadowMesh);

    this.redrawNameplate();
  }

  public applyNetworkState(st: NetPlayerState) {
    this.targetPos.set(st.pos.x, st.pos.y, st.pos.z);
    this.targetLH.set(st.leftHand.pos.x, st.leftHand.pos.y, st.leftHand.pos.z);
    this.targetRH.set(st.rightHand.pos.x, st.rightHand.pos.y, st.rightHand.pos.z);
    this.targetYaw = st.yaw;
    this.targetPitch = st.pitch;
    this.targetEyeHeight = st.eyeHeight;
    if (st.username !== this.username) this.username = st.username;
    if (st.color !== this.colorHex) {
      this.colorHex = st.color;
      this.furMat.color.set(st.color);
    }
    if (st.voice) {
      this.isMicEnabled = st.voice.micEnabled;
      this.isTransmitting = st.voice.transmitting;
      this.isMicMuted = st.voice.muted;
      this.isSpeaking = st.voice.speaking;
    } else {
      this.isMicMuted = st.micMuted;
      this.isSpeaking = st.speaking;
    }
    if (typeof st.mouthLevel === 'number') {
      this.lastMouthLevel = st.mouthLevel;
    }
  }

  public getTransform() {
    return {
      x: this.targetPos.x,
      y: this.targetPos.y,
      z: this.targetPos.z,
      yaw: this.targetYaw,
      pitch: this.targetPitch,
      mouthLevel: this.lastMouthLevel > 0.02 ? this.lastMouthLevel : this.isSpeaking ? 0.55 : 0,
    };
  }

  public updateIdentity(username: string, color: string) {
    this.username = username;
    if (color !== this.colorHex) {
      this.colorHex = color;
      this.furMat.color.set(color);
    }
    this.redrawNameplate();
  }

  public setVoiceState(speaking: boolean, transmitting: boolean, micEnabled: boolean, muted: boolean) {
    this.isSpeaking = speaking;
    this.isTransmitting = transmitting;
    this.isMicEnabled = micEnabled;
    this.isMicMuted = muted;
  }

  public getHandWorldPos(hand: 'left' | 'right', out: THREE.Vector3): THREE.Vector3 {
    const src = hand === 'left' ? this.leftArm.hand.position : this.rightArm.hand.position;
    return out.copy(src);
  }

  private redrawNameplate(speakingDisplay = this.isSpeaking) {
    const iconMode = speakingDisplay
      ? 'speaking'
      : this.isTransmitting
        ? 'live'
        : this.isMicMuted
          ? 'muted'
          : this.isMicEnabled
            ? 'ptt'
            : 'off';
    const key = `${this.username}|${iconMode}`;
    if (key === this.lastLabelKey) return;
    this.lastLabelKey = key;

    const ctx = this.nameplateCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 72);

    ctx.fillStyle = 'rgba(12, 20, 15, 0.78)';
    ctx.beginPath();
    ctx.roundRect(12, 16, 232, 42, 12);
    ctx.fill();

    if (iconMode === 'speaking') {
      ctx.strokeStyle = '#7bf06b';
      ctx.lineWidth = 3;
      ctx.stroke();
    } else if (iconMode === 'live') {
      ctx.strokeStyle = '#3db129';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Mic icon matching authoritative voice state
    const mx = 36;
    const my = 37;
    if (iconMode === 'speaking' || iconMode === 'live') {
      ctx.fillStyle = iconMode === 'speaking' ? '#7bf06b' : '#52cc41';
      ctx.beginPath();
      ctx.roundRect(mx - 5, my - 10, 10, 14, 5);
      ctx.fill();
      ctx.strokeStyle = iconMode === 'speaking' ? '#7bf06b' : '#52cc41';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(mx, my, 8, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
    } else if (iconMode === 'ptt') {
      ctx.fillStyle = 'rgba(123, 240, 107, 0.55)';
      ctx.beginPath();
      ctx.roundRect(mx - 4, my - 8, 8, 12, 4);
      ctx.fill();
    } else if (iconMode === 'muted') {
      ctx.fillStyle = 'rgba(255,255,255,0.38)';
      ctx.beginPath();
      ctx.roundRect(mx - 4, my - 8, 8, 12, 4);
      ctx.fill();
      ctx.strokeStyle = '#ef6a5b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(mx - 8, my + 8);
      ctx.lineTo(mx + 8, my - 8);
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.beginPath();
      ctx.roundRect(mx - 4, my - 8, 8, 12, 4);
      ctx.fill();
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 21px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.username.slice(0, 14), 56, 38);

    this.nameplateTex.needsUpdate = true;
  }

  private solveArm(arm: RemoteArm, shoulder: THREE.Vector3, target: THREE.Vector3, sideSign: -1 | 1, yaw: number) {
    this._toTarget.copy(target).sub(shoulder);
    const rawDist = this._toTarget.length();
    const dist = THREE.MathUtils.clamp(rawDist, 0.22, this.upperLen + this.foreLen - 0.02);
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
    this._pole.copy(this._right).multiplyScalar(sideSign * 0.92);
    this._pole.y -= 0.58;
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
    this._nrm.set(0, -0.8, 0.5).normalize();
    this._wUp.copy(this._seg);
    this._side.crossVectors(this._wUp, this._nrm).normalize();
    this._nrm.crossVectors(this._side, this._wUp).normalize();
    this._mat.makeBasis(this._side, this._wUp, this._nrm);
    arm.hand.quaternion.setFromRotationMatrix(this._mat);
  }

  public update(dt: number, remoteVoiceSpeaking: boolean) {
    const smooth = 1 - Math.exp(-15 * dt);
    this.curPos.lerp(this.targetPos, smooth);
    this.curLH.lerp(this.targetLH, smooth);
    this.curRH.lerp(this.targetRH, smooth);
    let dyaw = this.targetYaw - this.curYaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    this.curYaw += dyaw * smooth;
    this.curPitch = THREE.MathUtils.lerp(this.curPitch, this.targetPitch, smooth);
    this.curEyeHeight = THREE.MathUtils.lerp(this.curEyeHeight, this.targetEyeHeight, smooth);

    const bodyY = this.curPos.y + this.curEyeHeight - 0.62;
    this.bodyPivot.position.set(this.curPos.x, bodyY, this.curPos.z);
    this.bodyPivot.rotation.set(THREE.MathUtils.clamp(this.curPitch * 0.22, -0.25, 0.25), this.curYaw + Math.PI, 0);
    this.headGroup.rotation.set(THREE.MathUtils.clamp(this.curPitch * 0.65, -0.65, 0.65), 0, 0);

    this.headWorldPos.set(this.curPos.x, this.curPos.y + this.curEyeHeight, this.curPos.z);
    this.nameplateSprite.position.set(this.curPos.x, this.curPos.y + this.curEyeHeight + 0.68, this.curPos.z);
    this.shadowMesh.position.set(this.curPos.x, Math.max(0.03, this.curPos.y + 0.03), this.curPos.z);

    // Solve both IK arms
    const rightX = Math.cos(this.curYaw);
    const rightZ = -Math.sin(this.curYaw);
    const fwdX = -Math.sin(this.curYaw);
    const fwdZ = -Math.cos(this.curYaw);
    const sy = this.curPos.y + this.curEyeHeight - 0.34;

    this._shoulder.set(this.curPos.x - rightX * 0.34 + fwdX * 0.14, sy, this.curPos.z - rightZ * 0.34 + fwdZ * 0.14);
    this.solveArm(this.leftArm, this._shoulder, this.curLH, -1, this.curYaw);

    this._shoulder.set(this.curPos.x + rightX * 0.34 + fwdX * 0.14, sy, this.curPos.z + rightZ * 0.34 + fwdZ * 0.14);
    this.solveArm(this.rightArm, this._shoulder, this.curRH, 1, this.curYaw);

    // Animate mouth when speaking!
    const speakingNow = this.isSpeaking || remoteVoiceSpeaking;
    const mScale = speakingNow ? 1.85 + Math.sin(performance.now() * 0.025) * 0.65 : 0.9;
    this.mouthMesh.scale.y = THREE.MathUtils.damp(this.mouthMesh.scale.y, mScale, 16, dt);

    this.redrawNameplate(speakingNow);
  }

  public dispose() {
    this.nameplateTex.dispose();
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
