import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { SPAWN_POINTS } from './netTypes';
import type { NetObjectState, QuatTuple, Vec3Tuple } from './netTypes';
import type {
  BellProp,
  BouncePad,
  DynamicPropDef,
  HandSide,
  HandState,
  MapColliderDef,
  MovementState,
  PhysicsEvents,
  SurfaceType,
} from './types';

export interface ObjectSyncCallbacks {
  isConnected: () => boolean;
  getYouId: () => string | null;
  getRemoteHandWorldPos: (playerId: string, hand: HandSide, out: THREE.Vector3) => boolean;
  onObjectGrab: (objectId: string, hand: HandSide) => void;
  onObjectUpdate: (
    objectId: string,
    seq: number,
    pos: Vec3Tuple,
    rot: QuatTuple,
    linvel: Vec3Tuple,
    angvel: Vec3Tuple,
    sleeping: boolean,
  ) => void;
  onObjectRelease: (
    objectId: string,
    seq: number,
    pos: Vec3Tuple,
    rot: QuatTuple,
    linvel: Vec3Tuple,
    angvel: Vec3Tuple,
  ) => void;
  onObjectImpulse: (
    objectId: string,
    pos: Vec3Tuple,
    rot: QuatTuple,
    linvel: Vec3Tuple,
    angvel: Vec3Tuple,
  ) => void;
}

export interface VRInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  jumpHeld: boolean;
  jumpPressed: boolean;
  crouch: boolean;
  leftHandHeld: boolean;
  rightHandHeld: boolean;
  yaw: number;
  pitch: number;
  yawDelta: number;
  pitchDelta: number;
}

interface DynamicBodyEntry {
  def: DynamicPropDef;
  body: RAPIER.RigidBody;
  heldBy: string | null;
  heldHand: HandSide | null;
  ownerId: string | null;
  ownerUntil: number;
  seq: number;
  sleeping: boolean;
  isLocalOwner: boolean;
  localHeld: boolean;
  holdHand: HandSide;
  targetPos: THREE.Vector3;
  targetRot: THREE.Quaternion;
  targetLinvel: THREE.Vector3;
  targetAngvel: THREE.Vector3;
  lastSentPos: THREE.Vector3;
  lastSentRot: THREE.Quaternion;
  lastSentSleeping: boolean;
  sendTimer: number;
  prevHoldPos: THREE.Vector3;
  holdVel: THREE.Vector3;
  lastRemoteAt: number;
}

/**
 * Real Rapier3D-powered VR Gorilla Tag Hand-Locomotion Controller.
 *
 * Uses Rapier3D for:
 * - Static world raycasts & exact surface normals for BOTH independent gorilla hands
 * - Real dynamic rigid-body physics for bouncy coconuts & foam training cubes
 *
 * Combines Rapier contact queries with Gorilla Tag's signature sticky-hand push impulses,
 * wall-bouncing, pinch/wall-climbing, mouse-drag arm leverage, crouch-running, and momentum.
 */
export class VRGorillaPhysics {
  public readonly world: RAPIER.World;
  public readonly bodyPos = new THREE.Vector3(SPAWN_POINTS[1].x, SPAWN_POINTS[1].y, SPAWN_POINTS[1].z);
  public readonly velocity = new THREE.Vector3(0, 0, 0);

  public readonly bodyRadius = 0.42;
  public readonly standEyeHeight = 1.44;
  public readonly crouchEyeHeight = 0.88;
  public eyeHeight = 1.44;
  public facingYaw = Math.PI; // Facing -Z (north toward doorway & outdoor playground)

  public grounded = false;
  public groundSurface: SurfaceType = 'grass';
  public state: MovementState = 'idle';

  public readonly leftHand: HandState;
  public readonly rightHand: HandState;

  public headDip = 0; // Subtle VR landing/push dip offset
  public lastWallBounceTimer = 0;
  public landTimer = 0;
  public coyoteTimer = 0;
  public jumpBufferTimer = 0;
  public pushComboTimer = 0;
  public lastPushSide: HandSide | null = null;
  public activeBodySwing = 0;

  private wasGrounded = false;
  private readonly colliderSurfaceMap = new Map<number, SurfaceType>();
  private readonly dynamicBodies: DynamicBodyEntry[] = [];
  private readonly dynamicMap = new Map<string, DynamicBodyEntry>();
  private readonly staticDefs: MapColliderDef[] = [];
  private objectSync: ObjectSyncCallbacks | null = null;
  private heldObjectId: string | null = null;
  private nearbyObjectId: string | null = null;

  // Reusable scratch math (zero GC per tick)
  private readonly _fwd = new THREE.Vector3();
  private readonly _lookDir = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _moveDir = new THREE.Vector3();
  private readonly _shoulder = new THREE.Vector3();
  private readonly _restTarget = new THREE.Vector3();
  private readonly _reachDir = new THREE.Vector3();
  private readonly _desiredHand = new THREE.Vector3();
  private readonly _pushVec = new THREE.Vector3();
  private readonly _tmpVec = new THREE.Vector3();
  private readonly _tmpVec2 = new THREE.Vector3();
  private readonly _handQuat = new THREE.Quaternion();
  private readonly _curRot = new THREE.Quaternion();

  private readonly hasBaseGroundPlane: boolean;
  private readonly fallRespawnY: number;
  private readonly maxRadius: number;
  public readonly spawnPoint = new THREE.Vector3(SPAWN_POINTS[1].x, SPAWN_POINTS[1].y, SPAWN_POINTS[1].z);
  public spawnYaw = SPAWN_POINTS[1].yaw;
  public readonly maxArmReach = 1.72;
  public readonly handRadius = 0.17;

  constructor(
    colliders: MapColliderDef[],
    dynamicProps: DynamicPropDef[],
    options?: { hasBaseGroundPlane?: boolean; fallRespawnY?: number; maxRadius?: number },
  ) {
    this.world = new RAPIER.World({ x: 0, y: -22.5, z: 0 });
    this.staticDefs = colliders;
    this.hasBaseGroundPlane = options?.hasBaseGroundPlane ?? true;
    this.fallRespawnY = options?.fallRespawnY ?? -15;
    this.maxRadius = options?.maxRadius ?? 130;

    // Base vast ground plane (disabled for Backrooms so sunken pits & void abyss work physically!)
    if (this.hasBaseGroundPlane) {
      const groundDesc = RAPIER.ColliderDesc.cuboid(140, 0.5, 140).setTranslation(0, -0.5, 0);
      const groundCol = this.world.createCollider(groundDesc);
      this.colliderSurfaceMap.set(groundCol.handle, 'grass');
    }

    // Register all map colliders into Rapier world
    for (const def of colliders) {
      let col: RAPIER.Collider;
      if (def.kind === 'box') {
        const hx = (def.maxX - def.minX) * 0.5;
        const hy = (def.maxY - def.minY) * 0.5;
        const hz = (def.maxZ - def.minZ) * 0.5;
        const desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(
          def.minX + hx,
          def.minY + hy,
          def.minZ + hz,
        );
        col = this.world.createCollider(desc);
      } else if (def.kind === 'cylinder') {
        const hh = (def.maxY - def.minY) * 0.5;
        const desc = RAPIER.ColliderDesc.cylinder(hh, def.radius).setTranslation(
          def.x,
          def.minY + hh,
          def.z,
        );
        col = this.world.createCollider(desc);
      } else {
        // Exact ramp wedge trimesh so hand pushes & ball bounces reflect off real slope normals!
        const verts = new Float32Array([
          def.minX, def.baseY, def.minZ,
          def.maxX, def.baseY, def.minZ,
          def.maxX, def.baseY, def.maxZ,
          def.minX, def.baseY, def.maxZ,
          def.minX, def.topY, def.minZ,
          def.maxX, def.topY, def.minZ,
          def.maxX, def.topY, def.maxZ,
          def.minX, def.topY, def.maxZ,
        ]);
        // Pick raised edge pair matching ramp direction
        let indices: Uint32Array;
        if (def.dir === '+z') {
          // Low at minZ (0,1), high at maxZ (6,7)
          indices = new Uint32Array([
            0, 7, 1,  1, 7, 6, // slope top
            0, 3, 7,  1, 6, 2, // sides
            2, 6, 7,  2, 7, 3, // back wall
          ]);
        } else if (def.dir === '-z') {
          // Low at maxZ (2,3), high at minZ (4,5)
          indices = new Uint32Array([
            3, 2, 4,  2, 5, 4, // slope top
            0, 3, 4,  1, 5, 2, // sides
            0, 4, 5,  0, 5, 1, // back wall
          ]);
        } else if (def.dir === '+x') {
          // Low at minX (0,3), high at maxX (5,6)
          indices = new Uint32Array([
            0, 5, 3,  3, 5, 6, // slope top
            0, 1, 5,  3, 6, 2, // sides
            1, 2, 6,  1, 6, 5, // back wall
          ]);
        } else {
          // Low at maxX (1,2), high at minX (4,7)
          indices = new Uint32Array([
            1, 2, 4,  2, 7, 4, // slope top
            0, 1, 4,  2, 3, 7, // sides
            0, 4, 7,  0, 7, 3, // back wall
          ]);
        }
        const desc = RAPIER.ColliderDesc.trimesh(verts, indices);
        col = this.world.createCollider(desc);
      }
      this.colliderSurfaceMap.set(col.handle, def.surface);
    }

    // Create real dynamic Rapier rigid bodies for interactive balls & foam cubes
    for (const dp of dynamicProps) {
      const rbDesc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(dp.spawnPos.x, dp.spawnPos.y, dp.spawnPos.z)
        .setLinearDamping(0.45)
        .setAngularDamping(0.35);
      const rb = this.world.createRigidBody(rbDesc);

      const cDesc =
        dp.kind === 'ball'
          ? RAPIER.ColliderDesc.ball(dp.radius).setRestitution(0.76).setFriction(0.45).setMass(0.75)
          : RAPIER.ColliderDesc.cuboid(dp.radius, dp.halfHeight ?? dp.radius, dp.radius)
              .setRestitution(0.55)
              .setFriction(0.6)
              .setMass(1.1);

      this.world.createCollider(cDesc, rb);
      const entry: DynamicBodyEntry = {
        def: dp,
        body: rb,
        heldBy: null,
        heldHand: null,
        ownerId: null,
        ownerUntil: 0,
        seq: 0,
        sleeping: true,
        isLocalOwner: true,
        localHeld: false,
        holdHand: 'right',
        targetPos: dp.spawnPos.clone(),
        targetRot: new THREE.Quaternion(),
        targetLinvel: new THREE.Vector3(),
        targetAngvel: new THREE.Vector3(),
        lastSentPos: dp.spawnPos.clone(),
        lastSentRot: new THREE.Quaternion(),
        lastSentSleeping: true,
        sendTimer: 0,
        prevHoldPos: dp.spawnPos.clone(),
        holdVel: new THREE.Vector3(),
        lastRemoteAt: 0,
      };
      this.dynamicBodies.push(entry);
      this.dynamicMap.set(dp.id, entry);
    }

    this.leftHand = this.makeHand('left');
    this.rightHand = this.makeHand('right');
  }

  public setObjectSync(sync: ObjectSyncCallbacks | null) {
    this.objectSync = sync;
  }

  public getHeldObjectId(): string | null {
    return this.heldObjectId;
  }

  public getNearbyObjectId(): string | null {
    return this.nearbyObjectId;
  }

  public setSpawnPoint(pos: Vec3Tuple, yaw: number, teleport = true) {
    this.spawnPoint.set(pos.x, pos.y, pos.z);
    this.spawnYaw = yaw;
    if (teleport) {
      this.reset();
    }
  }

  public pinToWorldPosition(x: number, y: number, z: number, facingYaw: number) {
    if (this.heldObjectId) {
      this.releaseHeldObject(facingYaw, 0, 0.8);
    }
    this.bodyPos.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.leftHand.pinned = false;
    this.leftHand.touching = false;
    this.rightHand.pinned = false;
    this.rightHand.touching = false;
    this.facingYaw = facingYaw + Math.PI;
  }

  private setBodyMode(entry: DynamicBodyEntry, kinematic: boolean) {
    const desired = kinematic
      ? RAPIER.RigidBodyType.KinematicPositionBased
      : RAPIER.RigidBodyType.Dynamic;
    if (entry.body.bodyType() !== desired) {
      entry.body.setBodyType(desired, true);
    }
  }

  public applyObjectsSnapshot(objects: NetObjectState[], youId: string | null) {
    for (const obj of objects) {
      this.applyRemoteObjectUpdate(obj, youId, true);
    }
  }

  public applyRemoteObjectUpdate(obj: NetObjectState, youId: string | null, force = false) {
    const entry = this.dynamicMap.get(obj.id);
    if (!entry) return;
    if (!force && obj.seq < entry.seq) return;

    const heldByMe = youId !== null && obj.heldBy === youId;
    const ownedByMe = youId !== null && obj.ownerId === youId;

    entry.seq = Math.max(entry.seq, obj.seq);
    entry.heldBy = obj.heldBy;
    entry.heldHand = obj.heldHand;
    entry.ownerId = obj.ownerId;
    entry.ownerUntil = obj.ownerUntil;
    entry.sleeping = obj.sleeping;
    entry.targetPos.set(obj.pos.x, obj.pos.y, obj.pos.z);
    entry.targetRot.set(obj.rot.x, obj.rot.y, obj.rot.z, obj.rot.w).normalize();
    entry.targetLinvel.set(obj.linvel.x, obj.linvel.y, obj.linvel.z);
    entry.targetAngvel.set(obj.angvel.x, obj.angvel.y, obj.angvel.z);
    entry.lastRemoteAt = performance.now();

    if (heldByMe && !force) {
      // Server confirmed our grab; keep driving position locally from our hand!
      entry.localHeld = true;
      entry.isLocalOwner = true;
      this.heldObjectId = entry.def.id;
      this.setBodyMode(entry, true);
      return;
    }

    if (ownedByMe && !force && entry.isLocalOwner && obj.heldBy === null) {
      // Echo/ack of our own update/release — don't yank our local simulation backwards
      return;
    }

    // Release local grab if server gave it to someone else or cleared it
    if (entry.localHeld && !heldByMe) {
      entry.localHeld = false;
      if (this.heldObjectId === entry.def.id) this.heldObjectId = null;
    }

    if (obj.heldBy && !heldByMe) {
      entry.isLocalOwner = false;
      this.setBodyMode(entry, true);
      if (force) {
        entry.body.setTranslation(obj.pos, true);
        entry.body.setRotation(obj.rot, true);
        entry.def.mesh.position.copy(entry.targetPos);
        entry.def.mesh.quaternion.copy(entry.targetRot);
      }
      return;
    }

    if (obj.ownerId && !ownedByMe) {
      entry.isLocalOwner = false;
      this.setBodyMode(entry, true);
      if (force) {
        entry.body.setTranslation(obj.pos, true);
        entry.body.setRotation(obj.rot, true);
        entry.def.mesh.position.copy(entry.targetPos);
        entry.def.mesh.quaternion.copy(entry.targetRot);
      }
      return;
    }

    // Unowned or ownedByMe (on force hydrate/reject): sync body cleanly to server pose
    entry.isLocalOwner = ownedByMe || obj.ownerId === null;
    this.setBodyMode(entry, false);
    entry.body.setTranslation(obj.pos, true);
    entry.body.setRotation(obj.rot, true);
    entry.body.setLinvel(obj.linvel, true);
    entry.body.setAngvel(obj.angvel, true);
    entry.def.mesh.position.copy(entry.targetPos);
    entry.def.mesh.quaternion.copy(entry.targetRot);
    entry.lastSentPos.copy(entry.targetPos);
    entry.lastSentRot.copy(entry.targetRot);
    entry.lastSentSleeping = obj.sleeping;
  }

  public releaseHeldObject(yaw: number, pitch: number, throwImpulse = 11.2) {
    if (!this.heldObjectId) return;
    const entry = this.dynamicMap.get(this.heldObjectId);
    this.heldObjectId = null;
    if (!entry) return;

    const wasHeld = entry.localHeld;
    entry.localHeld = false;
    if (!wasHeld) return;

    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const lx = -Math.sin(yaw) * cosP;
    const ly = -sinP;
    const lz = -Math.cos(yaw) * cosP;

    const vx = THREE.MathUtils.clamp(entry.holdVel.x * 0.52 + lx * throwImpulse + this.velocity.x * 0.42, -32, 32);
    const vy = THREE.MathUtils.clamp(entry.holdVel.y * 0.52 + Math.max(0.22, ly + 0.25) * throwImpulse + this.velocity.y * 0.25, -28, 30);
    const vz = THREE.MathUtils.clamp(entry.holdVel.z * 0.52 + lz * throwImpulse + this.velocity.z * 0.42, -32, 32);

    const ax = (Math.random() - 0.5) * 6;
    const ay = (Math.random() - 0.5) * 6;
    const az = (Math.random() - 0.5) * 6;

    const t = entry.body.translation();
    const r = entry.body.rotation();

    this.setBodyMode(entry, false);
    entry.body.setTranslation(t, true);
    entry.body.setRotation(r, true);
    entry.body.setLinvel({ x: vx, y: vy, z: vz }, true);
    entry.body.setAngvel({ x: ax, y: ay, z: az }, true);
    entry.sleeping = false;
    entry.heldBy = null;
    entry.heldHand = null;
    entry.isLocalOwner = true;
    entry.seq += 1;

    if (this.objectSync?.isConnected()) {
      this.objectSync.onObjectRelease(
        entry.def.id,
        entry.seq,
        { x: t.x, y: t.y, z: t.z },
        { x: r.x, y: r.y, z: r.z, w: r.w },
        { x: vx, y: vy, z: vz },
        { x: ax, y: ay, z: az },
      );
    }
  }

  public toggleGrab(yaw: number, pitch: number): string | null {
    if (this.heldObjectId) {
      const id = this.heldObjectId;
      this.releaseHeldObject(yaw, pitch);
      return id;
    }

    const youId = this.objectSync?.getYouId() ?? null;
    let best: DynamicBodyEntry | null = null;
    let bestDist = 3.2;

    const eyeY = this.bodyPos.y + this.eyeHeight;
    for (const entry of this.dynamicBodies) {
      // Cannot steal an object actively held by another player!
      if (entry.heldBy && entry.heldBy !== youId) continue;
      const p = entry.body.translation();
      const d = Math.hypot(p.x - this.bodyPos.x, p.y - eyeY, p.z - this.bodyPos.z);
      if (d < bestDist) {
        bestDist = d;
        best = entry;
      }
    }

    if (!best) return null;

    best.localHeld = true;
    best.holdHand = 'right';
    best.isLocalOwner = true;
    best.heldBy = youId;
    best.heldHand = 'right';
    best.sleeping = false;
    const p = best.body.translation();
    best.prevHoldPos.set(p.x, p.y, p.z);
    best.holdVel.set(0, 0, 0);
    this.setBodyMode(best, true);
    this.heldObjectId = best.def.id;
    best.seq += 1;

    if (this.objectSync?.isConnected()) {
      this.objectSync.onObjectGrab(best.def.id, 'right');
    }
    return best.def.id;
  }

  public clearLocalOwnershipOnDisconnect() {
    for (const entry of this.dynamicBodies) {
      entry.localHeld = false;
      entry.heldBy = null;
      entry.heldHand = null;
      entry.ownerId = null;
      entry.isLocalOwner = true;
      this.setBodyMode(entry, false);
    }
    this.heldObjectId = null;
  }

  private makeHand(side: HandSide): HandState {
    return {
      side,
      active: false,
      touching: false,
      pinned: false,
      worldPos: new THREE.Vector3(),
      pinPos: new THREE.Vector3(),
      contactNormal: new THREE.Vector3(0, 1, 0),
      surface: 'grass',
      extend: 0,
      slapTimer: 0,
      pushCooldown: 0,
      grabbingDynamic: false,
      swingPhase: side === 'left' ? 0 : Math.PI,
    };
  }

  public getShoulderWorld(side: HandSide, yaw: number, out: THREE.Vector3): THREE.Vector3 {
    const sign = side === 'left' ? -1 : 1; // Facing -Z: left is -X, right is +X
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    const shoulderOffsetSide = 0.34 * sign;
    const shoulderY = this.bodyPos.y + this.eyeHeight - 0.34;
    out.set(
      this.bodyPos.x + rightX * shoulderOffsetSide + fwdX * 0.14,
      shoulderY,
      this.bodyPos.z + rightZ * shoulderOffsetSide + fwdZ * 0.14,
    );
    return out;
  }

  public reset() {
    // Drop any held object cleanly before teleporting so it doesn't teleport out of the hall!
    if (this.heldObjectId) {
      this.releaseHeldObject(this.spawnYaw, 0, 1.5);
    }
    this.bodyPos.copy(this.spawnPoint);
    this.velocity.set(0, 0, 0);
    this.eyeHeight = this.standEyeHeight;
    this.grounded = false;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.landTimer = 0;
    this.headDip = 0;
    this.lastWallBounceTimer = 0;
    this.pushComboTimer = 0;
    this.leftHand.pinned = false;
    this.leftHand.touching = false;
    this.leftHand.extend = 0;
    this.rightHand.pinned = false;
    this.rightHand.touching = false;
    this.rightHand.extend = 0;
    this.facingYaw = this.spawnYaw + Math.PI;
    // IMPORTANT: Never reset shared room objects when a player respawns!
  }

  public step(
    dt: number,
    input: VRInput,
    bouncePads: BouncePad[],
    bells: BellProp[],
    events: PhysicsEvents,
  ) {
    const h = Math.min(dt, 0.04);

    // Smooth crouch eye height
    const targetEye = input.crouch ? this.crouchEyeHeight : this.standEyeHeight;
    this.eyeHeight = THREE.MathUtils.damp(this.eyeHeight, targetEye, 16, h);
    this.facingYaw = input.yaw + Math.PI;

    // Timers
    if (this.coyoteTimer > 0) this.coyoteTimer -= h;
    if (this.jumpBufferTimer > 0) this.jumpBufferTimer -= h;
    if (this.landTimer > 0) this.landTimer -= h;
    if (this.lastWallBounceTimer > 0) this.lastWallBounceTimer -= h;
    if (this.pushComboTimer > 0) this.pushComboTimer -= h;
    this.headDip = THREE.MathUtils.damp(this.headDip, 0, 14, h);
    if (input.jumpPressed) this.jumpBufferTimer = 0.14;

    // Orientation basis
    this._fwd.set(-Math.sin(input.yaw), 0, -Math.cos(input.yaw));
    this._right.set(Math.cos(input.yaw), 0, -Math.sin(input.yaw));
    const cosP = Math.cos(input.pitch);
    const sinP = Math.sin(input.pitch);
    this._lookDir.set(-Math.sin(input.yaw) * cosP, -sinP, -Math.cos(input.yaw) * cosP).normalize();

    // Directional intent from WASD
    let inZ = 0;
    let inX = 0;
    if (input.forward) inZ += 1;
    if (input.backward) inZ -= 1;
    if (input.right) inX += 1;
    if (input.left) inX -= 1;

    this._moveDir.set(0, 0, 0);
    if (inX !== 0 || inZ !== 0) {
      this._moveDir.addScaledVector(this._fwd, inZ).addScaledVector(this._right, inX).normalize();
    }
    const hasMove = this._moveDir.lengthSq() > 0.01;

    // Drive held & remote-interpolated kinematic objects BEFORE stepping Rapier
    const youId = this.objectSync?.getYouId() ?? null;
    const isOnline = this.objectSync?.isConnected() ?? false;
    const smoothK = 1 - Math.exp(-16 * h);
    let nearestId: string | null = null;
    let nearestDist = 3.2;
    const eyeY = this.bodyPos.y + this.eyeHeight;

    for (const entry of this.dynamicBodies) {
      if (entry.localHeld) {
        // Carry smoothly in front of player's look direction & right hand!
        this._tmpVec.set(
          this.bodyPos.x + this._lookDir.x * 1.35 + this._right.x * 0.22,
          Math.max(0.25 + entry.def.radius, eyeY - 0.14 + this._lookDir.y * 1.15),
          this.bodyPos.z + this._lookDir.z * 1.35 + this._right.z * 0.22,
        );
        const curT = entry.body.translation();
        this._tmpVec2.set(curT.x, curT.y, curT.z).lerp(this._tmpVec, 1 - Math.exp(-26 * h));
        entry.holdVel.set(
          (this._tmpVec2.x - entry.prevHoldPos.x) / Math.max(0.008, h),
          (this._tmpVec2.y - entry.prevHoldPos.y) / Math.max(0.008, h),
          (this._tmpVec2.z - entry.prevHoldPos.z) / Math.max(0.008, h),
        );
        entry.prevHoldPos.copy(this._tmpVec2);
        this.setBodyMode(entry, true);
        entry.body.setNextKinematicTranslation({
          x: this._tmpVec2.x,
          y: this._tmpVec2.y,
          z: this._tmpVec2.z,
        });
        entry.def.mesh.position.copy(this._tmpVec2);
        const r = entry.body.rotation();
        this._handQuat.set(r.x, r.y, r.z, r.w);
        entry.def.mesh.quaternion.copy(this._handQuat);
        // Pin visual right hand near carried object!
        this.rightHand.worldPos.lerp(this._tmpVec2, 1 - Math.exp(-24 * h));
      } else if (!entry.isLocalOwner) {
        this.setBodyMode(entry, true);
        let hasTarget = false;
        if (entry.heldBy && entry.heldBy !== youId && this.objectSync) {
          hasTarget = this.objectSync.getRemoteHandWorldPos(
            entry.heldBy,
            entry.heldHand ?? 'right',
            this._tmpVec,
          );
          if (hasTarget) {
            this._tmpVec.y -= 0.08;
            entry.targetPos.copy(this._tmpVec);
          }
        } else if (!entry.sleeping && entry.lastRemoteAt > 0) {
          // Gentle velocity dead-reckoning between ~20-25Hz network packets (clamped to avoid drift)
          const ageSec = Math.min(0.12, (performance.now() - entry.lastRemoteAt) * 0.001);
          if (ageSec < 0.1) {
            entry.targetPos.addScaledVector(entry.targetLinvel, h * 0.25);
          }
        }
        const curT = entry.body.translation();
        this._tmpVec2.set(curT.x, curT.y, curT.z).lerp(entry.targetPos, smoothK);
        const curR = entry.body.rotation();
        this._curRot.set(curR.x, curR.y, curR.z, curR.w).slerp(entry.targetRot, smoothK);
        entry.body.setNextKinematicTranslation({ x: this._tmpVec2.x, y: this._tmpVec2.y, z: this._tmpVec2.z });
        entry.body.setNextKinematicRotation({ x: this._curRot.x, y: this._curRot.y, z: this._curRot.z, w: this._curRot.w });
        entry.def.mesh.position.copy(this._tmpVec2);
        entry.def.mesh.quaternion.copy(this._curRot);
      } else {
        // Check if nearby for HUD grab prompt
        if (!entry.heldBy || entry.heldBy === youId) {
          const bp = entry.body.translation();
          const d = Math.hypot(bp.x - this.bodyPos.x, bp.y - eyeY, bp.z - this.bodyPos.z);
          if (d < nearestDist) {
            nearestDist = d;
            nearestId = entry.def.id;
          }
        }
      }
    }
    this.nearbyObjectId = this.heldObjectId ? null : nearestId;

    // Step Rapier dynamic props
    this.world.timestep = h;
    this.world.step();

    // Sync local-owned dynamic meshes + send throttled network updates (0 packets when sleeping!)
    for (const entry of this.dynamicBodies) {
      if (!entry.isLocalOwner) continue;
      if (!entry.localHeld) {
        const t = entry.body.translation();
        const r = entry.body.rotation();
        // Clamp runaway props safely back above ground
        if (t.y < -10) {
          entry.body.setTranslation(
            { x: entry.def.spawnPos.x, y: entry.def.spawnPos.y + 0.5, z: entry.def.spawnPos.z },
            true,
          );
          entry.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
          entry.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        }
        entry.def.mesh.position.set(t.x, t.y, t.z);
        this._handQuat.set(r.x, r.y, r.z, r.w);
        entry.def.mesh.quaternion.copy(this._handQuat);
      }

      if (!isOnline || !this.objectSync) continue;
      const shouldOwnTransmit = entry.localHeld || (youId !== null && entry.ownerId === youId);
      if (!shouldOwnTransmit) continue;

      entry.sendTimer += h;
      if (entry.sendTimer < 0.048) continue; // ~20Hz max per owned object

      const t = entry.body.translation();
      const r = entry.body.rotation();
      const lv = entry.localHeld
        ? { x: entry.holdVel.x, y: entry.holdVel.y, z: entry.holdVel.z }
        : entry.body.linvel();
      const av = entry.localHeld ? { x: 0, y: 0, z: 0 } : entry.body.angvel();

      const linSpeed = Math.hypot(lv.x, lv.y, lv.z);
      const angSpeed = Math.hypot(av.x, av.y, av.z);
      const isSleeping = !entry.localHeld && (entry.body.isSleeping() || (linSpeed < 0.06 && angSpeed < 0.08));

      const posDelta = Math.hypot(
        t.x - entry.lastSentPos.x,
        t.y - entry.lastSentPos.y,
        t.z - entry.lastSentPos.z,
      );
      this._curRot.set(r.x, r.y, r.z, r.w);
      const dot = Math.min(1, Math.abs(this._curRot.dot(entry.lastSentRot)));
      const rotDelta = 2 * Math.acos(dot);

      const changed =
        posDelta > 0.015 ||
        rotDelta > 0.025 ||
        isSleeping !== entry.lastSentSleeping ||
        entry.localHeld;

      if (!changed) continue;
      if (isSleeping && entry.lastSentSleeping) continue; // 0 spam when resting!

      entry.sendTimer = 0;
      entry.seq += 1;
      entry.sleeping = isSleeping;
      entry.lastSentSleeping = isSleeping;
      entry.lastSentPos.set(t.x, t.y, t.z);
      entry.lastSentRot.copy(this._curRot);

      this.objectSync.onObjectUpdate(
        entry.def.id,
        entry.seq,
        { x: t.x, y: t.y, z: t.z },
        { x: r.x, y: r.y, z: r.z, w: r.w },
        { x: lv.x, y: lv.y, z: lv.z },
        { x: av.x, y: av.y, z: av.z },
        isSleeping,
      );
    }

    // --- UPDATE BOTH INDEPENDENT VR GORILLA HANDS (BEFORE BODY INTEGRATION) ---
    this.updateHand(this.leftHand, input.leftHandHeld, input, hasMove, h, bells, events);
    this.updateHand(this.rightHand, input.rightHandHeld, input, hasMove, h, bells, events);

    const anyHandPinned = this.leftHand.pinned || this.rightHand.pinned;
    const anyHandTouching = this.leftHand.touching || this.rightHand.touching;

    // --- VR BODY LOCOMOTION PHYSICS ---
    // Gentle directional body lean & Gorilla ground stride when using WASD,
    // amplifying momentum seamlessly with LMB/RMB hand pushes!
    const wasdMax = input.crouch ? 7.2 : 8.8;
    if (this.grounded) {
      if (hasMove) {
        const curH = Math.hypot(this.velocity.x, this.velocity.z);
        const cap = Math.max(wasdMax, curH * 0.985);
        const accel = curH < wasdMax ? 30 : 12;
        this.velocity.x += this._moveDir.x * accel * h;
        this.velocity.z += this._moveDir.z * accel * h;
        const newH = Math.hypot(this.velocity.x, this.velocity.z);
        if (newH > cap) {
          const s = cap / newH;
          this.velocity.x *= s;
          this.velocity.z *= s;
        }
        // Subtle playful arm swing cadence driven by WASD speed
        this.activeBodySwing += h * Math.min(12, Math.max(5, newH * 1.15));
      } else if (!anyHandPinned) {
        const drag = 1 - Math.exp(-5.4 * h);
        this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, 0, drag);
        this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, 0, drag);
      }
      this.velocity.y -= 23.0 * h;
    } else {
      // Airborne momentum conservation (classic Gorilla Tag floaty glorious arcs!)
      if (hasMove) {
        const airAccel = 13.5;
        const curH = Math.hypot(this.velocity.x, this.velocity.z);
        const cap = Math.max(wasdMax, curH * 0.996);
        this.velocity.x += this._moveDir.x * airAccel * h;
        this.velocity.z += this._moveDir.z * airAccel * h;
        const newH = Math.hypot(this.velocity.x, this.velocity.z);
        if (newH > cap) {
          const s = cap / newH;
          this.velocity.x *= s;
          this.velocity.z *= s;
        }
      } else {
        const airDrag = 1 - Math.exp(-0.4 * h);
        this.velocity.x *= 1 - airDrag;
        this.velocity.z *= 1 - airDrag;
      }

      // Holding a hand pinned on a wall slows gravity significantly for sticky climbing!
      const grav = anyHandPinned ? 7.5 : 23.5;
      this.velocity.y -= grav * h;
      if (anyHandPinned && this.velocity.y < -2.2) {
        this.velocity.y = -2.2;
      }
      if (this.velocity.y < -42) this.velocity.y = -42;
    }

    // --- JUMP / BOOST (SPACE) ---
    if (this.jumpBufferTimer > 0) {
      if (this.coyoteTimer > 0 || this.grounded) {
        this.velocity.y = input.crouch ? 10.6 : 11.4;
        if (hasMove) {
          this.velocity.x += this._moveDir.x * 1.8;
          this.velocity.z += this._moveDir.z * 1.8;
        }
        this.grounded = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.headDip = -0.08;
        events.onJump?.(false);
      } else if (anyHandTouching || anyHandPinned) {
        // Space boost off any touched wall or branch!
        const n = this.leftHand.touching ? this.leftHand.contactNormal : this.rightHand.contactNormal;
        this.velocity.y = Math.max(this.velocity.y * 0.35, 0) + 11.6;
        this.velocity.x += n.x * 6.5 + this._moveDir.x * 2.2;
        this.velocity.z += n.z * 6.5 + this._moveDir.z * 2.2;
        this.leftHand.pinned = false;
        this.rightHand.pinned = false;
        this.jumpBufferTimer = 0;
        this.lastWallBounceTimer = 0.28;
        events.onJump?.(true);
      }
    }

    // --- INTEGRATE & RESOLVE BODY COLLISIONS ---
    const subSteps = 2;
    const sh = h / subSteps;
    let foundGround = false;
    let bestGroundSurf: SurfaceType = 'grass';
    const prevVy = this.velocity.y;

    for (let s = 0; s < subSteps; s++) {
      this.bodyPos.x += this.velocity.x * sh;
      this.bodyPos.z += this.velocity.z * sh;
      this.bodyPos.y += this.velocity.y * sh;

      // Soft cliff perimeter clamp
      const rDist = Math.hypot(this.bodyPos.x, this.bodyPos.z);
      if (rDist > this.maxRadius) {
        const nx = -this.bodyPos.x / rDist;
        const nz = -this.bodyPos.z / rDist;
        this.bodyPos.x = -nx * this.maxRadius;
        this.bodyPos.z = -nz * this.maxRadius;
        const vn = this.velocity.x * nx + this.velocity.z * nz;
        if (vn < 0) {
          this.velocity.x -= nx * vn * 1.1;
          this.velocity.z -= nz * vn * 1.1;
        }
      }

      if (this.hasBaseGroundPlane && this.bodyPos.y <= 0) {
        this.bodyPos.y = 0;
        if (this.velocity.y < 0) this.velocity.y = 0;
        foundGround = true;
        bestGroundSurf = 'grass';
      }

      // Resolve against static definitions for silky step-up & zero wall snagging
      const bodyHeight = this.eyeHeight + 0.22;
      for (let i = 0; i < this.staticDefs.length; i++) {
        const col = this.staticDefs[i];
        if (col.kind === 'box') {
          if (this.bodyPos.y + bodyHeight <= col.minY || this.bodyPos.y >= col.maxY) continue;
          const cx = THREE.MathUtils.clamp(this.bodyPos.x, col.minX, col.maxX);
          const cz = THREE.MathUtils.clamp(this.bodyPos.z, col.minZ, col.maxZ);
          const dx = this.bodyPos.x - cx;
          const dz = this.bodyPos.z - cz;
          const dSq = dx * dx + dz * dz;
          if (dSq > this.bodyRadius * this.bodyRadius) continue;

          const penTop = col.maxY - this.bodyPos.y;
          if (penTop > 0 && penTop <= 0.48 && this.velocity.y <= 1.2) {
            this.bodyPos.y = col.maxY;
            if (this.velocity.y < 0) this.velocity.y = 0;
            foundGround = true;
            bestGroundSurf = col.surface;
            continue;
          }
          const insideXZ =
            this.bodyPos.x > col.minX &&
            this.bodyPos.x < col.maxX &&
            this.bodyPos.z > col.minZ &&
            this.bodyPos.z < col.maxZ;
          const penBot = this.bodyPos.y + bodyHeight - col.minY;
          if (penBot > 0 && penBot <= 0.42 && this.velocity.y > 0 && insideXZ) {
            this.bodyPos.y = col.minY - bodyHeight;
            this.velocity.y = 0;
            continue;
          }

          let nx = 0;
          let nz = 0;
          let overlap = 0;
          if (dSq > 0.00001) {
            const d = Math.sqrt(dSq);
            nx = dx / d;
            nz = dz / d;
            overlap = this.bodyRadius - d;
          } else {
            const dl = Math.abs(this.bodyPos.x - col.minX);
            const dr = Math.abs(col.maxX - this.bodyPos.x);
            const db = Math.abs(this.bodyPos.z - col.minZ);
            const df = Math.abs(col.maxZ - this.bodyPos.z);
            const m = Math.min(dl, dr, db, df);
            if (m === dl) {
              nx = -1;
              overlap = dl + this.bodyRadius;
            } else if (m === dr) {
              nx = 1;
              overlap = dr + this.bodyRadius;
            } else if (m === db) {
              nz = -1;
              overlap = db + this.bodyRadius;
            } else {
              nz = 1;
              overlap = df + this.bodyRadius;
            }
          }
          this.bodyPos.x += nx * overlap;
          this.bodyPos.z += nz * overlap;
          const vn = this.velocity.x * nx + this.velocity.z * nz;
          if (vn < 0) {
            this.velocity.x -= nx * vn;
            this.velocity.z -= nz * vn;
          }
        } else if (col.kind === 'cylinder') {
          if (this.bodyPos.y + bodyHeight <= col.minY || this.bodyPos.y >= col.maxY) continue;
          const dx = this.bodyPos.x - col.x;
          const dz = this.bodyPos.z - col.z;
          const minD = col.radius + this.bodyRadius;
          const dSq = dx * dx + dz * dz;
          if (dSq > minD * minD) continue;
          const penTop = col.maxY - this.bodyPos.y;
          if (penTop > 0 && penTop <= 0.45 && this.velocity.y <= 1.2) {
            this.bodyPos.y = col.maxY;
            if (this.velocity.y < 0) this.velocity.y = 0;
            foundGround = true;
            bestGroundSurf = col.surface;
            continue;
          }
          const d = Math.max(0.0001, Math.sqrt(dSq));
          const nx = dx / d;
          const nz = dz / d;
          this.bodyPos.x += nx * (minD - d);
          this.bodyPos.z += nz * (minD - d);
          const vn = this.velocity.x * nx + this.velocity.z * nz;
          if (vn < 0) {
            this.velocity.x -= nx * vn;
            this.velocity.z -= nz * vn;
          }
        } else {
          if (
            this.bodyPos.x + this.bodyRadius < col.minX ||
            this.bodyPos.x - this.bodyRadius > col.maxX ||
            this.bodyPos.z + this.bodyRadius < col.minZ ||
            this.bodyPos.z - this.bodyRadius > col.maxZ
          ) {
            continue;
          }
          const sx = THREE.MathUtils.clamp(this.bodyPos.x, col.minX, col.maxX);
          const sz = THREE.MathUtils.clamp(this.bodyPos.z, col.minZ, col.maxZ);
          let t = 0;
          if (col.dir === '+x') t = (sx - col.minX) / (col.maxX - col.minX);
          else if (col.dir === '-x') t = (col.maxX - sx) / (col.maxX - col.minX);
          else if (col.dir === '+z') t = (sz - col.minZ) / (col.maxZ - col.minZ);
          else t = (col.maxZ - sz) / (col.maxZ - col.minZ);
          t = THREE.MathUtils.clamp(t, 0, 1);
          const surfY = THREE.MathUtils.lerp(col.baseY, col.topY, t);
          if (this.bodyPos.y <= surfY + 0.14 && this.bodyPos.y >= surfY - 0.85 && this.velocity.y <= 3.0) {
            this.bodyPos.y = surfY;
            if (this.velocity.y < 0) this.velocity.y = 0;
            foundGround = true;
            bestGroundSurf = col.surface;
          }
        }
      }
    }

    // --- BOUNCE PADS ---
    for (let i = 0; i < bouncePads.length; i++) {
      const pad = bouncePads[i];
      if (pad.squash > 0) pad.squash = Math.max(0, pad.squash - h * 5.0);
      const dx = this.bodyPos.x - pad.x;
      const dz = this.bodyPos.z - pad.z;
      const dy = this.bodyPos.y - pad.y;
      if (dx * dx + dz * dz <= (pad.radius + this.bodyRadius * 0.5) ** 2 && dy >= -0.35 && dy <= 0.72) {
        if (this.velocity.y <= 3.0) {
          this.velocity.y = pad.impulseY;
          if (pad.impulseForward) {
            const hl = Math.hypot(this.velocity.x, this.velocity.z);
            if (hl > 0.5) {
              this.velocity.x += (this.velocity.x / hl) * pad.impulseForward;
              this.velocity.z += (this.velocity.z / hl) * pad.impulseForward;
            }
          }
          pad.squash = 1.0;
          foundGround = false;
          this.headDip = -0.14;
          events.onBouncePad?.(pad.id, new THREE.Vector3(pad.x, pad.y, pad.z));
        }
      }
    }

    // Ground transitions & landing reaction
    this.wasGrounded = this.grounded;
    this.grounded = foundGround;
    if (this.grounded) {
      this.coyoteTimer = 0.12;
      this.groundSurface = bestGroundSurf;
      if (!this.wasGrounded && prevVy < -3.0) {
        const impact = Math.abs(prevVy);
        this.landTimer = 0.22;
        this.headDip = Math.min(0.24, impact * 0.015);
        events.onLand?.(this.groundSurface, impact);
      }
    }

    if (this.bodyPos.y < this.fallRespawnY) this.reset();

    // Derive crisp movement state label
    const hSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.lastWallBounceTimer > 0.05) {
      this.state = 'wallBounce';
    } else if (anyHandPinned && !this.grounded) {
      this.state = 'climbing';
    } else if (anyHandTouching && input.leftHandHeld !== input.rightHandHeld) {
      this.state = 'pushing';
    } else if (!this.grounded) {
      this.state = 'airborne';
    } else if (this.landTimer > 0.04) {
      this.state = 'landing';
    } else if (input.crouch) {
      this.state = 'crouching';
    } else if (hSpeed > 4.2) {
      this.state = 'running';
    } else {
      this.state = 'idle';
    }
  }

  private updateHand(
    hand: HandState,
    held: boolean,
    input: VRInput,
    hasMove: boolean,
    dt: number,
    bells: BellProp[],
    events: PhysicsEvents,
  ) {
    const sign = hand.side === 'left' ? -1 : 1;
    if (hand.slapTimer > 0) hand.slapTimer = Math.max(0, hand.slapTimer - dt);
    if (hand.pushCooldown > 0) hand.pushCooldown = Math.max(0, hand.pushCooldown - dt);

    const wasActive = hand.active;
    hand.active = held;

    // Extend / retract spring
    hand.extend = THREE.MathUtils.damp(hand.extend, held ? 1.0 : 0.0, held ? 24 : 13, dt);

    this.getShoulderWorld(hand.side, input.yaw, this._shoulder);

    // Resting foreground position — LARGE visible gorilla hands framing lower-left & lower-right!
    const bobOffset =
      this.grounded && hasMove
        ? Math.sin(this.activeBodySwing + (hand.side === 'left' ? 0 : Math.PI)) * 0.14
        : Math.sin(performance.now() * 0.0024 + (hand.side === 'left' ? 0 : 1.7)) * 0.025;

    this._restTarget
      .copy(this._shoulder)
      .addScaledVector(this._fwd, 0.78 + (hasMove ? Math.max(0, bobOffset * 0.75) : 0))
      .addScaledVector(this._right, sign * 0.14)
      .add(new THREE.Vector3(0, -0.3 + bobOffset * 0.45 - (input.crouch ? 0.04 : 0), 0));

    // When holding LMB/RMB, aim arm reach directly where the player is looking (+ subtle natural side splay!)
    if (held) {
      this._reachDir
        .copy(this._lookDir)
        .addScaledVector(this._right, sign * 0.22)
        .normalize();

      // If looking near horizon while grounded, bias slightly downward so slapping the floor feels effortless!
      if (this.grounded && this._lookDir.y > -0.22 && this._lookDir.y < 0.28) {
        this._reachDir.y = THREE.MathUtils.lerp(this._reachDir.y, -0.45, 0.52);
        this._reachDir.normalize();
      }

      this._desiredHand.copy(this._shoulder).addScaledVector(this._reachDir, this.maxArmReach);
    } else {
      this._desiredHand.copy(this._restTarget);
      hand.pinned = false;
      hand.touching = false;
      hand.grabbingDynamic = false;
    }

    // Cast ray in Rapier world from shoulder -> desired reach target!
    const castVec = this._tmpVec.copy(this._desiredHand).sub(this._shoulder);
    const castDist = castVec.length();
    if (castDist > 0.001) {
      castVec.divideScalar(castDist);
    }

    const ray = new RAPIER.Ray(
      { x: this._shoulder.x, y: this._shoulder.y, z: this._shoulder.z },
      { x: castVec.x, y: castVec.y, z: castVec.z },
    );

    const hit = this.world.castRayAndGetNormal(
      ray,
      castDist + this.handRadius,
      true,
      RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC,
    );

    // Also test bells so slapping a bell with LMB/RMB rings it!
    for (let i = 0; i < bells.length; i++) {
      const b = bells[i];
      if (b.cooldown > 0) continue;
      const distToBell = this._desiredHand.distanceTo(b.position);
      if (held && distToBell < 1.15) {
        b.cooldown = 0.7;
        b.ringTimer = 1.9;
        b.activated = true;
        events.onBellHit?.(b);
      }
    }

    // Check slapping dynamic Rapier physics balls & cubes!
    if (held && hand.pushCooldown <= 0.1 && !this.heldObjectId) {
      const youId = this.objectSync?.getYouId() ?? null;
      const isOnline = this.objectSync?.isConnected() ?? false;
      for (const entry of this.dynamicBodies) {
        // Cannot slap an object currently held in another player's hand
        if (entry.heldBy && entry.heldBy !== youId) continue;
        const bp = entry.body.translation();
        const dist = Math.hypot(
          this._desiredHand.x - bp.x,
          this._desiredHand.y - bp.y,
          this._desiredHand.z - bp.z,
        );
        if (dist < entry.def.radius + 0.78) {
          const impulse = 9.5;
          const ix = this._lookDir.x * impulse + this.velocity.x * 0.25;
          const iy = Math.max(0.45, this._lookDir.y + 0.55) * impulse * 0.75;
          const iz = this._lookDir.z * impulse + this.velocity.z * 0.25;
          const ax = (Math.random() - 0.5) * 4.5;
          const ay = (Math.random() - 0.5) * 4.5;
          const az = (Math.random() - 0.5) * 4.5;

          this.setBodyMode(entry, false);
          entry.body.setLinvel({ x: ix, y: iy, z: iz }, true);
          entry.body.setAngvel({ x: ax, y: ay, z: az }, true);
          entry.sleeping = false;
          entry.isLocalOwner = true;
          entry.ownerId = youId;
          entry.seq += 1;

          const rot = entry.body.rotation();
          if (isOnline && this.objectSync) {
            this.objectSync.onObjectImpulse(
              entry.def.id,
              { x: bp.x, y: bp.y, z: bp.z },
              { x: rot.x, y: rot.y, z: rot.z, w: rot.w },
              { x: ix, y: iy, z: iz },
              { x: ax, y: ay, z: az },
            );
          }

          hand.grabbingDynamic = true;
          hand.pushCooldown = 0.22;
          hand.slapTimer = 0.16;
          events.onHandSlap?.(hand.side, 'wood', 0.9, new THREE.Vector3(bp.x, bp.y, bp.z), this._lookDir);
          break;
        }
      }
    }

    // If Rapier static surface hit!
    if (hit && hit.timeOfImpact <= castDist + this.handRadius) {
      const hitDist = Math.max(0.32, hit.timeOfImpact - this.handRadius * 0.65);
      const hitX = this._shoulder.x + castVec.x * hitDist;
      const hitY = this._shoulder.y + castVec.y * hitDist;
      const hitZ = this._shoulder.z + castVec.z * hitDist;
      const nx = hit.normal.x;
      const ny = hit.normal.y;
      const nz = hit.normal.z;
      const surf = this.colliderSurfaceMap.get(hit.collider.handle) ?? 'stone';

      const wasTouching = hand.touching;
      hand.touching = true;
      hand.contactNormal.set(nx, ny, nz).normalize();
      hand.surface = surf;

      // On fresh grab or active push cooldown -> FIRE REAL GORILLA TAG PUSH IMPULSE!
      if (held && (!wasTouching || !wasActive) && hand.pushCooldown <= 0) {
        hand.pinned = true;
        hand.pinPos.set(hitX, hitY, hitZ);
        hand.slapTimer = 0.16;
        hand.pushCooldown = 0.18;

        const isCombo = this.pushComboTimer > 0 && this.lastPushSide !== hand.side;
        const comboBoost = isCombo ? 1.2 : 1.0;
        this.pushComboTimer = 0.45;
        this.lastPushSide = hand.side;

        const isFloor = ny > 0.55;
        if (isFloor) {
          // Ground slap push: propel forward along gaze/WASD + crisp bouncy arc!
          const horizX = hasMove ? this._moveDir.x : this._fwd.x;
          const horizZ = hasMove ? this._moveDir.z : this._fwd.z;
          const forwardPush = (input.crouch ? 7.8 : 6.4) * comboBoost;
          const upPush = (input.crouch ? 6.6 : 5.6) * comboBoost;
          this.velocity.x += horizX * forwardPush;
          this.velocity.z += horizZ * forwardPush;
          this.velocity.y = Math.max(this.velocity.y * 0.35, 0) + upPush;

          // Cap top speed so running feels blazing fast yet super controllable
          const hSpd = Math.hypot(this.velocity.x, this.velocity.z);
          if (hSpd > 18.5) {
            const s = 18.5 / hSpd;
            this.velocity.x *= s;
            this.velocity.z *= s;
          }
          this.grounded = false;
          this.headDip = 0.08;
          events.onHandSlap?.(hand.side, surf, 0.85, hand.pinPos, hand.contactNormal);
        } else {
          // Wall / Tree Trunk Hit!
          // If aiming slightly upward or alternating hands close to wall -> vertical climb pull!
          // Otherwise -> energetic wall-bounce along surface normal!
          const climbingUp = input.pitch < -0.15 || (this.leftHand.touching && this.rightHand.touching);
          if (climbingUp) {
            this.velocity.y = Math.max(this.velocity.y * 0.35, 0) + 9.2 * comboBoost;
            this.velocity.x += nx * 3.8 + this._fwd.x * 2.2;
            this.velocity.z += nz * 3.8 + this._fwd.z * 2.2;
            events.onHandSlap?.(hand.side, surf, 0.8, hand.pinPos, hand.contactNormal);
          } else {
            // Crisp Gorilla Tag Double-Wall Bounce!
            this.velocity.x = nx * 9.8 * comboBoost + this._fwd.x * 2.4;
            this.velocity.z = nz * 9.8 * comboBoost + this._fwd.z * 2.4;
            this.velocity.y = Math.max(this.velocity.y * 0.3, 0) + 9.8 * comboBoost;
            this.lastWallBounceTimer = 0.25;
            events.onWallBounce?.(hand.side, hand.pinPos, hand.contactNormal);
          }
          this.grounded = false;
          this.headDip = 0.06;
        }
      }

      // If hand stays pinned while holding button, apply direct mouse-drag VR leverage!
      if (held && hand.pinned) {
        const distFromShoulder = this._shoulder.distanceTo(hand.pinPos);
        if (distFromShoulder > this.maxArmReach * 1.25) {
          hand.pinned = false;
        } else {
          // Dragging mouse downward pulls your gorilla UP (just like pulling down on a VR controller!)
          const pullUp = Math.max(0, input.pitchDelta * 14.0);
          if (pullUp > 0.01) {
            this.velocity.y += Math.min(2.6, pullUp);
          }
          // Swiping yaw pushes along wall tangent gently
          if (Math.abs(input.yawDelta) > 0.002 && Math.abs(ny) < 0.6) {
            this._pushVec.set(-nz, 0, nx).multiplyScalar(-input.yawDelta * 8.0);
            this.velocity.x += THREE.MathUtils.clamp(this._pushVec.x, -1.6, 1.6);
            this.velocity.z += THREE.MathUtils.clamp(this._pushVec.z, -1.6, 1.6);
          }
        }
      }

      const targetPos = hand.pinned ? hand.pinPos : this._tmpVec.set(hitX, hitY, hitZ);
      hand.worldPos.lerp(targetPos, 1 - Math.exp(-32 * dt));
    } else {
      hand.touching = false;
      hand.pinned = false;
      hand.worldPos.lerp(this._desiredHand, 1 - Math.exp(-(held ? 22 : 14) * dt));
    }
  }

  public dispose() {
    this.world.free();
  }
}
