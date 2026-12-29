import * as THREE from 'three';
import type { VRGorillaPhysics } from './physics';
import type { ProceduralTextureSet } from './textures';
import type { HandState } from './types';

interface IKArmRig {
  upperArm: THREE.Mesh;
  elbowCap: THREE.Mesh;
  foreArm: THREE.Mesh;
  handGroup: THREE.Group;
  fingerPivots: THREE.Group[];
  shoulderPos: THREE.Vector3;
}

/**
 * Dual-Layer Gilla Gorilla Character Rig:
 * 1. First-Person VR Arms (Layer 0): Large, chunky, fuzzy green Gorilla Tag arms with
 *    grey-palmed rounded hands & splayed fingers always occupying the foreground.
 *    Uses analytical 2-bone Inverse Kinematics so elbows bend realistically against walls/floors!
 * 2. Complete Mirror Avatar (Layer 1): Full Gilla gorilla body (head, grey face mask, blinking
 *    eyes, grey ears, legless torso, grey belly patch + matching IK arms!) rendered inside
 *    the working test-map mirror!
 */
export class GillaVRRig {
  public readonly fpGroup = new THREE.Group();
  public readonly mirrorGroup = new THREE.Group();
  public readonly shadowMesh: THREE.Mesh;

  private readonly fpLeftArm: IKArmRig;
  private readonly fpRightArm: IKArmRig;

  private readonly mirrorBodyPivot = new THREE.Group();
  private readonly mirrorHead = new THREE.Group();
  private readonly mirrorLeftArm: IKArmRig;
  private readonly mirrorRightArm: IKArmRig;
  private readonly leftEyeLid: THREE.Mesh;
  private readonly rightEyeLid: THREE.Mesh;
  private readonly mouthMesh: THREE.Mesh;

  private blinkTimer = 2.6;
  private blinkAmount = 0;

  // Reusable IK scratch vectors (zero GC per frame)
  private readonly _toTarget = new THREE.Vector3();
  private readonly _dir = new THREE.Vector3();
  private readonly _pole = new THREE.Vector3();
  private readonly _bendDir = new THREE.Vector3();
  private readonly _elbowPos = new THREE.Vector3();
  private readonly _upVec = new THREE.Vector3(0, 1, 0);
  private readonly _segDir = new THREE.Vector3();
  private readonly _quat = new THREE.Quaternion();
  private readonly _handQuat = new THREE.Quaternion();
  private readonly _mat = new THREE.Matrix4();
  private readonly _fwd = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _palmNormal = new THREE.Vector3();
  private readonly _wristUp = new THREE.Vector3();
  private readonly _wristSide = new THREE.Vector3();

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly furMat: THREE.MeshStandardMaterial;

  private readonly upperLen = 0.72;
  private readonly foreLen = 0.74;

  constructor(textures: ProceduralTextureSet) {
    const greenFurMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.gillaGreenFur,
      bumpMap: textures.gillaGreenBump,
      bumpScale: 0.036,
      roughness: 0.88,
      metalness: 0.0,
    });
    this.furMat = greenFurMat;
    this.furMat.userData = { defaultMap: textures.gillaGreenFur, neutralMap: textures.gillaGreyFur };
    const greyFurMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.gillaGreyFur,
      bumpMap: textures.gillaGreyBump,
      bumpScale: 0.028,
      roughness: 0.85,
      metalness: 0.0,
    });
    const darkSkinMat = new THREE.MeshStandardMaterial({
      color: 0x3b3d3e,
      roughness: 0.72,
      metalness: 0.02,
    });
    const eyeWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xfbfbfa,
      roughness: 0.25,
    });
    const eyePupilMat = new THREE.MeshPhysicalMaterial({
      color: 0x101314,
      roughness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    });
    const eyelidMat = new THREE.MeshStandardMaterial({
      color: 0x9aa0a3,
      roughness: 0.84,
    });

    this.materials.push(greenFurMat, greyFurMat, darkSkinMat, eyeWhiteMat, eyePupilMat, eyelidMat);

    // Shared arm & chunky rounded Gorilla Tag hand builder
    const buildIKArm = (side: -1 | 1, layer: number, handScale: number): IKArmRig => {
      const upperGeo = new THREE.CylinderGeometry(0.115, 0.145, this.upperLen, 14);
      upperGeo.translate(0, this.upperLen * 0.5, 0);
      this.geometries.push(upperGeo);
      const upperArm = new THREE.Mesh(upperGeo, greenFurMat);
      upperArm.castShadow = layer === 1;
      upperArm.receiveShadow = true;
      upperArm.layers.set(layer);

      const elbowGeo = new THREE.SphereGeometry(0.118, 12, 10);
      this.geometries.push(elbowGeo);
      const elbowCap = new THREE.Mesh(elbowGeo, greenFurMat);
      elbowCap.castShadow = layer === 1;
      elbowCap.layers.set(layer);

      const foreGeo = new THREE.CylinderGeometry(0.105, 0.118, this.foreLen, 14);
      foreGeo.translate(0, this.foreLen * 0.5, 0);
      this.geometries.push(foreGeo);
      const foreArm = new THREE.Mesh(foreGeo, greenFurMat);
      foreArm.castShadow = layer === 1;
      foreArm.receiveShadow = true;
      foreArm.layers.set(layer);

      // BIG, chunky, unmistakably Gorilla Tag rounded hand!
      const handGroup = new THREE.Group();
      handGroup.scale.setScalar(handScale);
      handGroup.layers.set(layer);

      const palmGeo = new THREE.SphereGeometry(0.165, 16, 14);
      palmGeo.scale(1.08, 1.05, 0.62);
      this.geometries.push(palmGeo);
      const palm = new THREE.Mesh(palmGeo, greenFurMat);
      palm.castShadow = layer === 1;
      palm.layers.set(layer);
      handGroup.add(palm);

      // Soft grey inner palm pad (facing +Z in hand local space)
      const padGeo = new THREE.SphereGeometry(0.125, 14, 12);
      padGeo.scale(1.0, 0.96, 0.35);
      this.geometries.push(padGeo);
      const pad = new THREE.Mesh(padGeo, greyFurMat);
      pad.position.set(0, -0.01, 0.088);
      pad.layers.set(layer);
      handGroup.add(pad);

      // 3 chunky splayed rounded fingers with grey tips
      const fingerGeo = new THREE.CapsuleGeometry(0.046, 0.135, 6, 10);
      fingerGeo.translate(0, 0.085, 0);
      const tipGeo = new THREE.SphereGeometry(0.044, 10, 8);
      this.geometries.push(fingerGeo, tipGeo);

      const fingerPivots: THREE.Group[] = [];
      const xSpread = [-0.095, 0.0, 0.095];
      xSpread.forEach((xo, idx) => {
        const pivot = new THREE.Group();
        pivot.position.set(xo, 0.115, 0.01);
        pivot.rotation.z = -xo * 1.9;
        pivot.layers.set(layer);

        const f = new THREE.Mesh(fingerGeo, greenFurMat);
        f.castShadow = layer === 1;
        f.layers.set(layer);
        pivot.add(f);

        const tip = new THREE.Mesh(tipGeo, greyFurMat);
        tip.position.set(0, 0.165, 0.01);
        tip.layers.set(layer);
        pivot.add(tip);

        if (idx === 1) f.scale.set(1.06, 1.08, 1.06);
        handGroup.add(pivot);
        fingerPivots.push(pivot);
      });

      // Big opposing splayed Gorilla thumb
      const thumbPivot = new THREE.Group();
      thumbPivot.position.set(-side * 0.145, 0.01, 0.045);
      thumbPivot.rotation.z = side * 0.72;
      thumbPivot.rotation.x = 0.25;
      thumbPivot.layers.set(layer);
      const thumb = new THREE.Mesh(fingerGeo, greenFurMat);
      thumb.scale.set(1.12, 0.85, 1.12);
      thumb.layers.set(layer);
      thumbPivot.add(thumb);
      const thumbTip = new THREE.Mesh(tipGeo, greyFurMat);
      thumbTip.position.set(0, 0.14, 0.01);
      thumbTip.layers.set(layer);
      thumbPivot.add(thumbTip);
      handGroup.add(thumbPivot);
      fingerPivots.push(thumbPivot);

      return {
        upperArm,
        elbowCap,
        foreArm,
        handGroup,
        fingerPivots,
        shoulderPos: new THREE.Vector3(),
      };
    };

    const addRigToGroup = (rig: IKArmRig, target: THREE.Group) => {
      target.add(rig.upperArm, rig.elbowCap, rig.foreArm, rig.handGroup);
    };

    // 1. FIRST-PERSON ARMS (Layer 0 -> seen directly by VR head camera!)
    this.fpLeftArm = buildIKArm(-1, 0, 1.12);
    this.fpRightArm = buildIKArm(1, 0, 1.12);
    addRigToGroup(this.fpLeftArm, this.fpGroup);
    addRigToGroup(this.fpRightArm, this.fpGroup);

    // 2. COMPLETE MIRROR AVATAR (Layer 1 -> seen ONLY inside the test-map Mirror!)
    this.mirrorGroup.add(this.mirrorBodyPivot);
    const setLayer1 = (obj: THREE.Object3D) => {
      obj.layers.set(1);
    };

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
    const torsoGeo = new THREE.LatheGeometry(torsoPts, 24);
    torsoGeo.scale(1.04, 1.0, 0.82);
    this.geometries.push(torsoGeo);
    const torso = new THREE.Mesh(torsoGeo, greenFurMat);
    setLayer1(torso);
    this.mirrorBodyPivot.add(torso);

    const bellyGeo = new THREE.SphereGeometry(0.24, 18, 14);
    bellyGeo.scale(0.84, 1.18, 0.38);
    this.geometries.push(bellyGeo);
    const belly = new THREE.Mesh(bellyGeo, greyFurMat);
    belly.position.set(0, 0.02, 0.215);
    setLayer1(belly);
    this.mirrorBodyPivot.add(belly);

    // Mirror avatar head
    this.mirrorHead.position.set(0, 0.64, 0.08);
    this.mirrorBodyPivot.add(this.mirrorHead);

    const craniumGeo = new THREE.SphereGeometry(0.32, 22, 18);
    craniumGeo.scale(1.02, 1.0, 0.96);
    this.geometries.push(craniumGeo);
    const cranium = new THREE.Mesh(craniumGeo, greenFurMat);
    setLayer1(cranium);
    this.mirrorHead.add(cranium);

    const earGeo = new THREE.SphereGeometry(0.115, 14, 12);
    earGeo.scale(0.45, 1.02, 0.72);
    this.geometries.push(earGeo);
    const lEar = new THREE.Mesh(earGeo, greyFurMat);
    lEar.position.set(0.315, 0.015, -0.02);
    setLayer1(lEar);
    const rEar = new THREE.Mesh(earGeo, greyFurMat);
    rEar.position.set(-0.315, 0.015, -0.02);
    setLayer1(rEar);
    this.mirrorHead.add(lEar, rEar);

    const faceUpperGeo = new THREE.SphereGeometry(0.245, 20, 16);
    faceUpperGeo.scale(1.04, 0.86, 0.54);
    const muzzleGeo = new THREE.SphereGeometry(0.215, 20, 14);
    muzzleGeo.scale(1.08, 0.66, 0.64);
    this.geometries.push(faceUpperGeo, muzzleGeo);
    const faceUpper = new THREE.Mesh(faceUpperGeo, greyFurMat);
    faceUpper.position.set(0, 0.01, 0.21);
    setLayer1(faceUpper);
    const muzzle = new THREE.Mesh(muzzleGeo, greyFurMat);
    muzzle.position.set(0, -0.1, 0.22);
    setLayer1(muzzle);
    this.mirrorHead.add(faceUpper, muzzle);

    const scleraGeo = new THREE.SphereGeometry(0.082, 14, 12);
    scleraGeo.scale(1.0, 1.04, 0.45);
    const pupilGeo = new THREE.SphereGeometry(0.056, 12, 10);
    pupilGeo.scale(1.0, 1.02, 0.5);
    const lidGeo = new THREE.SphereGeometry(0.088, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
    lidGeo.scale(1.02, 1.04, 0.54);
    this.geometries.push(scleraGeo, pupilGeo, lidGeo);

    const buildEye = (side: number) => {
      const eg = new THREE.Group();
      eg.position.set(side * 0.105, 0.045, 0.305);
      eg.rotation.y = side * 0.16;
      const sc = new THREE.Mesh(scleraGeo, eyeWhiteMat);
      setLayer1(sc);
      const pu = new THREE.Mesh(pupilGeo, eyePupilMat);
      pu.position.set(-side * 0.014, -0.012, 0.025);
      setLayer1(pu);
      const lid = new THREE.Mesh(lidGeo, eyelidMat);
      lid.position.set(0, 0.004, 0.005);
      lid.rotation.x = -0.78;
      setLayer1(lid);
      eg.add(sc, pu, lid);
      this.mirrorHead.add(eg);
      return lid;
    };
    this.leftEyeLid = buildEye(1);
    this.rightEyeLid = buildEye(-1);

    const nostrilGeo = new THREE.SphereGeometry(0.016, 8, 8);
    this.geometries.push(nostrilGeo);
    const lNos = new THREE.Mesh(nostrilGeo, darkSkinMat);
    lNos.position.set(0.032, -0.052, 0.355);
    setLayer1(lNos);
    const rNos = new THREE.Mesh(nostrilGeo, darkSkinMat);
    rNos.position.set(-0.032, -0.052, 0.355);
    setLayer1(rNos);
    this.mirrorHead.add(lNos, rNos);

    const mouthGeo = new THREE.CapsuleGeometry(0.014, 0.25, 6, 10);
    mouthGeo.rotateZ(Math.PI / 2);
    this.geometries.push(mouthGeo);
    this.mouthMesh = new THREE.Mesh(mouthGeo, darkSkinMat);
    this.mouthMesh.position.set(0, -0.145, 0.335);
    setLayer1(this.mouthMesh);
    this.mirrorHead.add(this.mouthMesh);

    // Mirror avatar full arms (Layer 1)
    this.mirrorLeftArm = buildIKArm(-1, 1, 1.05);
    this.mirrorRightArm = buildIKArm(1, 1, 1.05);
    addRigToGroup(this.mirrorLeftArm, this.mirrorGroup);
    addRigToGroup(this.mirrorRightArm, this.mirrorGroup);

    // Soft contact shadow directly underneath player
    const shadowGeo = new THREE.PlaneGeometry(2.0, 2.0);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.45,
    });
    this.geometries.push(shadowGeo);
    this.materials.push(shadowMat);
    this.shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  }

  private solveArmIK(
    rig: IKArmRig,
    shoulder: THREE.Vector3,
    target: THREE.Vector3,
    sideSign: -1 | 1,
    yaw: number,
    handState: HandState,
  ) {
    this._toTarget.copy(target).sub(shoulder);
    const rawDist = this._toTarget.length();
    const maxReach = this.upperLen + this.foreLen - 0.02;
    const minReach = 0.22;
    const dist = THREE.MathUtils.clamp(rawDist, minReach, maxReach);
    this._dir.copy(this._toTarget).divideScalar(Math.max(0.0001, rawDist));

    // Law of cosines for elbow angle
    const cosA = THREE.MathUtils.clamp(
      (this.upperLen * this.upperLen + dist * dist - this.foreLen * this.foreLen) /
        (2 * this.upperLen * dist),
      -1,
      1,
    );
    const projLen = this.upperLen * cosA;
    const perpLen = Math.sqrt(Math.max(0, this.upperLen * this.upperLen - projLen * projLen));

    // Elbow pole pushes outward & slightly downward for chunky natural Gorilla silhouette
    this._right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    this._pole
      .copy(this._right)
      .multiplyScalar(sideSign * 0.92)
      .add(new THREE.Vector3(0, -0.58, 0))
      .normalize();

    // Orthogonalize pole against arm direction
    const dDot = this._pole.dot(this._dir);
    this._bendDir.copy(this._pole).addScaledVector(this._dir, -dDot);
    if (this._bendDir.lengthSq() < 0.001) {
      this._bendDir.set(sideSign, -0.4, 0);
    }
    this._bendDir.normalize();

    // World elbow position
    this._elbowPos
      .copy(shoulder)
      .addScaledVector(this._dir, projLen)
      .addScaledVector(this._bendDir, perpLen);

    // Upper arm segment
    rig.upperArm.position.copy(shoulder);
    this._segDir.copy(this._elbowPos).sub(shoulder).normalize();
    this._quat.setFromUnitVectors(this._upVec, this._segDir);
    rig.upperArm.quaternion.copy(this._quat);

    // Elbow cap
    rig.elbowCap.position.copy(this._elbowPos);

    // Forearm segment
    const wristTarget = this._toTarget.copy(shoulder).addScaledVector(this._dir, dist);
    rig.foreArm.position.copy(this._elbowPos);
    this._segDir.copy(wristTarget).sub(this._elbowPos).normalize();
    this._quat.setFromUnitVectors(this._upVec, this._segDir);
    rig.foreArm.quaternion.copy(this._quat);

    // Hand placement & palm alignment
    rig.handGroup.position.copy(wristTarget);
    if (handState.touching) {
      // Rotate grey inner palm flush against exact surface normal!
      this._palmNormal.copy(handState.contactNormal).negate().normalize();
      this._wristSide.crossVectors(this._upVec, this._palmNormal);
      if (this._wristSide.lengthSq() < 0.001) this._wristSide.copy(this._right);
      else this._wristSide.normalize();
      this._wristUp.crossVectors(this._palmNormal, this._wristSide).normalize();
      this._mat.makeBasis(this._wristSide, this._wristUp, this._palmNormal);
      rig.handGroup.quaternion.setFromRotationMatrix(this._mat);
    } else {
      // Natural open Gorilla palm slightly angled forward/down!
      this._fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      this._palmNormal.copy(this._fwd).multiplyScalar(0.55).add(new THREE.Vector3(0, -0.78, 0)).normalize();
      this._wristUp.copy(this._segDir).normalize();
      this._wristSide.crossVectors(this._wristUp, this._palmNormal).normalize();
      this._palmNormal.crossVectors(this._wristSide, this._wristUp).normalize();
      this._mat.makeBasis(this._wristSide, this._wristUp, this._palmNormal);
      this._handQuat.setFromRotationMatrix(this._mat);
      rig.handGroup.quaternion.slerp(this._handQuat, 0.45);
    }

    // Expressive finger splay/curl when holding or slapping!
    const curl = handState.touching ? -0.35 : handState.active ? 0.25 : 0.42;
    for (let i = 0; i < rig.fingerPivots.length; i++) {
      rig.fingerPivots[i].rotation.x = THREE.MathUtils.lerp(
        rig.fingerPivots[i].rotation.x,
        i === 3 ? 0.25 : curl,
        0.35,
      );
    }
  }

  public update(dt: number, physics: VRGorillaPhysics, yaw: number, pitch: number) {
    // Update both left & right first-person IK arms anchored at VR gorilla shoulders!
    const lShoulder = physics.getShoulderWorld('left', yaw, this.fpLeftArm.shoulderPos);
    const rShoulder = physics.getShoulderWorld('right', yaw, this.fpRightArm.shoulderPos);

    this.solveArmIK(this.fpLeftArm, lShoulder, physics.leftHand.worldPos, -1, yaw, physics.leftHand);
    this.solveArmIK(this.fpRightArm, rShoulder, physics.rightHand.worldPos, 1, yaw, physics.rightHand);

    // Update complete mirror avatar (visible only to mirror camera on Layer 1)
    const bodyY = physics.bodyPos.y + physics.eyeHeight - 0.62;
    this.mirrorBodyPivot.position.set(physics.bodyPos.x, bodyY, physics.bodyPos.z);
    this.mirrorBodyPivot.rotation.set(
      THREE.MathUtils.clamp(pitch * 0.22, -0.25, 0.25),
      yaw + Math.PI,
      0,
    );
    this.mirrorHead.rotation.set(THREE.MathUtils.clamp(pitch * 0.65, -0.65, 0.65), 0, 0);

    this.solveArmIK(this.mirrorLeftArm, lShoulder, physics.leftHand.worldPos, -1, yaw, physics.leftHand);
    this.solveArmIK(this.mirrorRightArm, rShoulder, physics.rightHand.worldPos, 1, yaw, physics.rightHand);

    // Expressive blink cycle on mirror avatar
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) this.blinkTimer = 2.4 + Math.random() * 2.8;
    const targetBlink = this.blinkTimer < 0.14 ? 1 : 0;
    this.blinkAmount = THREE.MathUtils.damp(this.blinkAmount, targetBlink, 26, dt);
    const lidRot = -0.78 + this.blinkAmount * 0.92;
    this.leftEyeLid.rotation.x = lidRot;
    this.rightEyeLid.rotation.x = lidRot;

    const hSpd = Math.hypot(physics.velocity.x, physics.velocity.z);
    const mTarget = !physics.grounded ? 1.8 : hSpd > 8 ? 1.45 : 0.85;
    this.mouthMesh.scale.y = THREE.MathUtils.damp(this.mouthMesh.scale.y, mTarget, 14, dt);

    // Subtle ground contact shadow
    this.shadowMesh.position.set(physics.bodyPos.x, Math.max(0.03, physics.bodyPos.y + 0.03), physics.bodyPos.z);
  }

  public setFurColor(hex: string) {
    const norm = hex.toLowerCase();
    if (norm === '#3da828') {
      // Exact vibrant reference green fur texture
      this.furMat.map = this.furMat.userData.defaultMap as THREE.Texture;
      this.furMat.color.set(0xffffff);
    } else {
      // Tint neutral fuzzy base for crisp cobalt, sunset orange, berry pink, cyan, gold, plum, slate
      this.furMat.map = this.furMat.userData.neutralMap as THREE.Texture;
      this.furMat.color.set(norm);
    }
    this.furMat.needsUpdate = true;
  }

  public dispose() {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
