import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const clips = {};

// Load a Mixamo file once; we read limb directions from its own skeleton
function load(key, file) {
  new FBXLoader().load(file, fbx => {
    const bones = {};
    fbx.traverse(o => { const m = o.name.match(/^mixamorig\d*:?(\w+)$/); if (m) bones[m[1]] = o; });
    const clip = fbx.animations[0];
    const mixer = new THREE.AnimationMixer(fbx);
    mixer.clipAction(clip).play();
    clips[key] = { fbx, bones, mixer, length: clip.duration };
  }, undefined, () => console.warn(file + ' not loaded, using built-in motion'));
}
load('walk', 'walk.fbx');
load('run', 'Running.fbx');

export function createRig(model, holder) {
  const B = {};
  model.traverse(o => {
    if (!o.isBone) return;
    // remember the bind pose (clones copy it, so restarts stay correct)
    o.userData.rest ??= o.quaternion.toArray();
    o.quaternion.fromArray(o.userData.rest);
    B[o.name.replace(/_\d+$/, '')] = o;
  });
  const baseY = model.position.y;
  const local = bone => holder.worldToLocal(bone.getWorldPosition(V()));
  const footY = () => Math.min(local(B.LeftToe).y, local(B.RightToe).y);
  holder.updateMatrixWorld(true);
  const restFootY = footY();
  const last = holder.position.clone();
  let phase = 0, move = 0, runMix = 0, aimMix = 0, turn = 0;
  const gunPos = V(), gunQuat = Q();

  function point(bone, child, dir) {
    bone.updateWorldMatrix(true, true);
    const now = child.getWorldPosition(V()).sub(bone.getWorldPosition(V())).normalize();
    const want = dir.clone().normalize().applyQuaternion(holder.getWorldQuaternion(Q()));
    const world = Q().setFromUnitVectors(now, want).multiply(bone.getWorldQuaternion(Q()));
    bone.quaternion.copy(bone.parent.getWorldQuaternion(Q()).invert().multiply(world));
    bone.updateMatrixWorld(true);
  }

  // two-bone IK: put the wrist on target, elbow bent towards pole
  function reach(side, target, pole) {
    const arm = B[side + 'Arm'], fore = B[side + 'ForeArm'], hand = B[side + 'Hand'];
    arm.updateWorldMatrix(true, true);
    const a = local(arm), l1 = a.distanceTo(local(fore)), l2 = local(fore).distanceTo(local(hand));
    const dir = target.clone().sub(a);
    const d = THREE.MathUtils.clamp(dir.length(), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.001);
    dir.normalize();
    const cos = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
    const side2 = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
    const elbow = a.clone().addScaledVector(dir, l1 * cos).addScaledVector(side2, l1 * Math.sin(Math.acos(cos)));
    point(arm, fore, elbow.sub(a));
    point(fore, hand, target.clone().sub(local(fore)));
  }

  function sample(key) {
    const c = clips[key];
    if (!c) return null;
    c.mixer.setTime((phase % 1) * c.length);
    c.fbx.updateMatrixWorld(true);
    return (from, to) => c.bones[to].getWorldPosition(V()).sub(c.bones[from].getWorldPosition(V())).normalize();
  }

  function update(dt, { run = false, aim = false, pitch = 0, recoil = 0, air = false } = {}) {
    if (dt <= 0) return;
    const ease = (v, goal, rate) => v + (goal - v) * Math.min(1, dt * rate);
    // measure real movement so the feet match it (also walking backwards or sideways)
    const step = holder.position.clone().sub(last); step.y = 0;
    last.copy(holder.position);
    const speed = Math.min(step.length() / dt, 7);
    let angle = 0, direction = 1;
    if (speed > 0.2) {
      step.applyQuaternion(holder.quaternion.clone().invert());
      angle = Math.atan2(step.x, step.z);
      if (Math.abs(angle) > Math.PI * 0.55) { angle -= Math.sign(angle) * Math.PI; direction = -1; }
    }
    turn = ease(turn, angle, 10);
    move = ease(move, speed > 0.2 ? 1 : 0, 10);
    runMix = ease(runMix, run && speed > 3 ? 1 : 0, 8);
    aimMix = ease(aimMix, aim ? 1 : 0, 12);
    phase = (phase + direction * dt * speed / THREE.MathUtils.lerp(1.5, 3, runMix) + 1) % 1;

    model.traverse(o => { if (o.isBone) o.quaternion.fromArray(o.userData.rest); });
    model.position.y = baseY;
    holder.updateMatrixWorld(true);

    const lean = THREE.MathUtils.lerp(0.05, 0.28, runMix) + aimMix * 0.1;
    point(B.Spine2, B.Head, V(0, 1, lean));

    const walk = sample('walk'), walkDirs = {};
    const names = side => [[side + 'UpLeg', side + 'Leg'], [side + 'Leg', side + 'Foot'], [side + 'Foot', side + 'ToeBase']];
    if (walk) for (const s of ['Left', 'Right']) walkDirs[s] = names(s).map(([a, b]) => walk(a, b));
    const running = sample('run');

    for (const [side, x, offset] of [['Left', 1, 0], ['Right', -1, Math.PI]]) {
      const cycle = phase * Math.PI * 2 + offset;
      const swing = Math.sin(cycle) * (0.45 + 0.35 * runMix);
      const bend = Math.max(0, Math.cos(cycle)) * (0.8 + 0.7 * runMix);
      let thigh = V(0, -Math.cos(swing), Math.sin(swing));
      let shin = V(0, -Math.cos(swing - bend), Math.sin(swing - bend));
      let foot = V(0, -0.45, 1);
      if (walkDirs[side]) [thigh, shin, foot] = walkDirs[side].map(d => d.clone());
      if (running && runMix > 0.01) {
        const [a, b, c] = names(side).map(([f, t]) => running(f, t));
        thigh.lerp(a, runMix); shin.lerp(b, runMix); foot.lerp(c, runMix);
      }
      // standing pose: relaxed, or a staggered bent-knee firing stance
      const st = V(x * 0.08, -1, 0).lerp(V(x * 0.16, -1, x > 0 ? 0.28 : -0.06), aimMix);
      const ss = V(x * 0.05, -1, -0.02).lerp(V(x * 0.1, -1, x > 0 ? -0.08 : -0.26), aimMix);
      thigh = st.normalize().lerp(thigh.applyAxisAngle(V(0, 1, 0), turn), move);
      shin = ss.normalize().lerp(shin.applyAxisAngle(V(0, 1, 0), turn), move);
      foot = V(x * 0.15, -0.45, 1).normalize().lerp(foot.applyAxisAngle(V(0, 1, 0), turn), move);
      if (air) { thigh.set(x * 0.08, -0.7, x > 0 ? 0.7 : 0.2); shin.set(x * 0.05, -0.8, -0.6); }
      point(B[side + 'Leg'], B[side + 'Knee'], thigh);
      point(B[side + 'Knee'], B[side + 'Foot'], shin);
      point(B[side + 'Foot'], B[side + 'Toe'], foot);
    }

    if (!air) model.position.y = baseY + restFootY - footY(); // keep feet on the ground
    holder.updateMatrixWorld(true);

    // rifle: low-ready when moving around, shouldered when aiming
    const chest = local(B.Spine2);
    const sway = Math.sin(phase * Math.PI * 4) * 0.015 * move;
    gunPos.copy(chest).add(V(-0.08, -0.02, 0.2).lerp(V(-0.09, 0.12, 0.24), aimMix));
    gunPos.y += sway;
    gunPos.z -= recoil * 0.06;
    gunQuat.setFromEuler(new THREE.Euler(
      THREE.MathUtils.lerp(0.4, pitch * 0.55 - recoil * 0.08, aimMix),
      THREE.MathUtils.lerp(0.55, 0, aimMix), 0, 'YXZ'));
    const grip = (x, y, z) => V(x, y, z).applyQuaternion(gunQuat).add(gunPos);
    reach('Right', grip(-0.03, -0.11, -0.15), V(-0.8, -1, -0.2));
    reach('Left', grip(0.04, -0.08, THREE.MathUtils.lerp(0.05, 0.17, aimMix)), V(0.6, -1, 0));
  }

  function placeGun(gun) {
    const pos = holder.localToWorld(gunPos.clone());
    const quat = holder.getWorldQuaternion(Q()).multiply(gunQuat);
    gun.parent.updateWorldMatrix(true, false);
    gun.position.copy(gun.parent.worldToLocal(pos));
    gun.quaternion.copy(gun.parent.getWorldQuaternion(Q()).invert().multiply(quat));
  }

  return { update, placeGun };
}