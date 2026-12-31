// Проигрыватель формата emote.json. Движок EmoteCraft не копируется: кости считаем сами.
import { Euler, Matrix4, Quaternion } from 'three';
import type { SkinAnimation } from 'skinviewengine';

export interface EmotePart {
  x?: number;
  y?: number;
  z?: number;
  pitch?: number;
  yaw?: number;
  roll?: number;
  bend?: number;
  axis?: string;
}

export interface EmoteMove {
  tick: number;
  easing?: string;
  head?: EmotePart;
  torso?: EmotePart;
  rightArm?: EmotePart;
  leftArm?: EmotePart;
  rightLeg?: EmotePart;
  leftLeg?: EmotePart;
}

export interface EmoteDocument {
  name?: string;
  author?: string;
  emote?: {
    beginTick?: number;
    endTick?: number;
    stopTick?: number;
    isLoop?: boolean | string;
    returnTick?: number;
    degrees?: boolean;
    moves?: EmoteMove[];
  };
}

export interface EmoteEntry {
  id: string;
  name: string;
  document: EmoteDocument;
}

type PartName = 'head' | 'torso' | 'rightArm' | 'leftArm' | 'rightLeg' | 'leftLeg';

const PARTS: PartName[] = ['head', 'torso', 'rightArm', 'leftArm', 'rightLeg', 'leftLeg'];

const SKIN_PART: Record<PartName, string> = {
  head: 'head',
  torso: 'body',
  rightArm: 'rightArm',
  leftArm: 'leftArm',
  rightLeg: 'rightLeg',
  leftLeg: 'leftLeg',
};

interface Pose {
  px: number | null;
  py: number | null;
  pz: number | null;
  rx: number;
  ry: number;
  rz: number;
}

const ZERO: Pose = { px: null, py: null, pz: null, rx: 0, ry: 0, rz: 0 };
const POS_SCALE = 0.55;
const ROT_SCALE = 1;
const BEND_SCALE = 1;
const MC_REST: Record<PartName, { x: number; y: number; z: number }> = {
  head: { x: 0, y: 0, z: 0 },
  torso: { x: 0, y: 0, z: 0 },
  rightArm: { x: -5, y: 2, z: 0 },
  leftArm: { x: 5, y: 2, z: 0 },
  rightLeg: { x: -1.9, y: 12, z: 0.1 },
  leftLeg: { x: 1.9, y: 12, z: 0.1 },
};
const FLIP_YZ = new Matrix4().makeScale(1, -1, -1);
const EULER = new Euler();
const MATRIX = new Matrix4();
const QUAT = new Quaternion();
const REST = new WeakMap<object, Record<string, { x: number; y: number; z: number }>>();

function ease(name: string | undefined, t: number): number {
  const x = Math.max(0, Math.min(1, t));
  const key = String(name || 'linear').toLowerCase().replace(/ease/g, '');
  if (key.includes('constant')) return 0;
  if (key.includes('inout') && key.includes('sine')) return -(Math.cos(Math.PI * x) - 1) / 2;
  if (key.includes('in') && key.includes('sine')) return 1 - Math.cos((x * Math.PI) / 2);
  if (key.includes('out') && key.includes('sine')) return Math.sin((x * Math.PI) / 2);
  if (key.includes('inout') && key.includes('cubic')) return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  if (key.includes('out') && key.includes('cubic')) return 1 - Math.pow(1 - x, 3);
  if (key.includes('in') && key.includes('cubic')) return x * x * x;
  if (key.includes('inout') && key.includes('quad')) return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  if (key.includes('out') && key.includes('quad')) return 1 - (1 - x) * (1 - x);
  if (key.includes('in') && key.includes('quad')) return x * x;
  return x;
}

function toPose(part: EmotePart | undefined, degrees: boolean): Pose {
  if (!part) return { ...ZERO };
  const scale = degrees ? Math.PI / 180 : 1;
  const bend = (Number(part.bend) || 0) * scale * BEND_SCALE;
  const axis = String(part.axis || 'x').toLowerCase();
  let rx = (Number(part.pitch) || 0) * scale;
  let ry = (Number(part.yaw) || 0) * scale;
  let rz = (Number(part.roll) || 0) * scale;
  if (axis === 'y') ry += bend;
  else if (axis === 'z') rz += bend;
  else rx += bend;
  const hasPos = part.x != null || part.y != null || part.z != null;
  return {
    px: hasPos ? Number(part.x) || 0 : null,
    py: hasPos ? Number(part.y) || 0 : null,
    pz: hasPos ? Number(part.z) || 0 : null,
    rx,
    ry,
    rz,
  };
}

function minecraftEulerToThree(pitch: number, yaw: number, roll: number): [number, number, number] {
  EULER.set(pitch, yaw, roll, 'ZYX');
  MATRIX.makeRotationFromEuler(EULER);
  MATRIX.premultiply(FLIP_YZ);
  MATRIX.multiply(FLIP_YZ);
  QUAT.setFromRotationMatrix(MATRIX);
  EULER.setFromQuaternion(QUAT, 'ZYX');
  return [EULER.x, EULER.y, EULER.z];
}

function lerpPose(a: Pose, b: Pose, t: number): Pose {
  const mix = (from: number, to: number) => from + (to - from) * t;
  const mixPos = (from: number | null, to: number | null) => {
    if (from == null && to == null) return null;
    return mix(from ?? 0, to ?? 0);
  };
  return {
    px: mixPos(a.px, b.px),
    py: mixPos(a.py, b.py),
    pz: mixPos(a.pz, b.pz),
    rx: mix(a.rx, b.rx),
    ry: mix(a.ry, b.ry),
    rz: mix(a.rz, b.rz),
  };
}

function samplePart(moves: EmoteMove[], part: PartName, tick: number, degrees: boolean): Pose {
  let prev: EmoteMove | null = null;
  let next: EmoteMove | null = null;
  for (const move of moves) {
    if (!move[part]) continue;
    if (move.tick <= tick) prev = move;
    if (move.tick >= tick) {
      next = move;
      break;
    }
  }
  if (!prev && !next) return { ...ZERO };
  const from = prev || next!;
  const to = next || prev!;
  if (from === to || from.tick === to.tick) return toPose(from[part], degrees);
  const span = to.tick - from.tick || 1;
  const t = ease(from.easing, (tick - from.tick) / span);
  return lerpPose(toPose(from[part], degrees), toPose(to[part], degrees), t);
}

/** Свои клипы в том же JSON, без ключевых кадров из EmoteCraft. */
export function bundledEmotes(label: (id: string) => string): EmoteEntry[] {
  const clip = (id: string, moves: EmoteMove[], endTick: number, loop = true): EmoteEntry => ({
    id,
    name: label(id),
    document: {
      name: label(id),
      author: 'Undefined Client',
      emote: {
        beginTick: 0,
        endTick,
        stopTick: endTick + 8,
        isLoop: loop,
        returnTick: 0,
        degrees: true,
        moves,
      },
    },
  });
  return [
    clip('wave', [
      { tick: 0, easing: 'easeOutCubic', rightArm: { roll: 0, yaw: 0 } },
      { tick: 8, easing: 'easeInOutSine', rightArm: { roll: -140, pitch: -15 } },
      { tick: 16, easing: 'easeInOutSine', rightArm: { roll: -100, yaw: 28 } },
      { tick: 24, easing: 'easeInOutSine', rightArm: { roll: -150, yaw: -24 } },
      { tick: 32, easing: 'easeInOutSine', rightArm: { roll: -110, yaw: 22 } },
      { tick: 40, easing: 'linear', rightArm: { roll: -140, yaw: 0 } },
    ], 40),
    clip('nod', [
      { tick: 0, easing: 'easeInOutSine', head: { pitch: 0 } },
      { tick: 8, easing: 'easeInOutSine', head: { pitch: 22 } },
      { tick: 16, easing: 'easeInOutSine', head: { pitch: -8 } },
      { tick: 24, easing: 'easeInOutSine', head: { pitch: 18 } },
      { tick: 32, easing: 'linear', head: { pitch: 0 } },
    ], 32),
    clip('clap', [
      { tick: 0, easing: 'easeOutCubic', rightArm: { yaw: 0, roll: 0 }, leftArm: { yaw: 0, roll: 0 } },
      { tick: 6, easing: 'easeInOutSine', rightArm: { yaw: -70, roll: -20, pitch: -40 }, leftArm: { yaw: 70, roll: 20, pitch: -40 } },
      { tick: 10, easing: 'easeInQuad', rightArm: { yaw: -10, roll: -8, pitch: -50 }, leftArm: { yaw: 10, roll: 8, pitch: -50 } },
      { tick: 16, easing: 'easeOutCubic', rightArm: { yaw: -70, roll: -20, pitch: -40 }, leftArm: { yaw: 70, roll: 20, pitch: -40 } },
      { tick: 22, easing: 'linear', rightArm: { yaw: -8, pitch: -48 }, leftArm: { yaw: 8, pitch: -48 } },
    ], 22),
    clip('cheer', [
      { tick: 0, easing: 'easeOutCubic', rightArm: { roll: 0 }, leftArm: { roll: 0 }, head: { pitch: 0 } },
      { tick: 10, easing: 'easeInOutSine', rightArm: { roll: -170, pitch: -10 }, leftArm: { roll: 170, pitch: -10 }, head: { pitch: -12 } },
      { tick: 18, easing: 'easeInOutSine', rightArm: { roll: -150, yaw: 15 }, leftArm: { roll: 150, yaw: -15 }, head: { pitch: -6 } },
      { tick: 28, easing: 'linear', rightArm: { roll: -170 }, leftArm: { roll: 170 }, head: { pitch: -12 } },
    ], 28),
    clip('bow', [
      { tick: 0, easing: 'easeOutCubic', torso: { pitch: 0 }, head: { pitch: 0 }, rightArm: { pitch: 0 }, leftArm: { pitch: 0 } },
      { tick: 12, easing: 'easeInOutSine', torso: { pitch: 38 }, head: { pitch: 20 }, rightArm: { pitch: 20 }, leftArm: { pitch: 20 } },
      { tick: 28, easing: 'easeInOutCubic', torso: { pitch: 38 }, head: { pitch: 16 } },
      { tick: 40, easing: 'linear', torso: { pitch: 0 }, head: { pitch: 0 } },
    ], 40, false),
    clip('think', [
      { tick: 0, easing: 'easeOutCubic', rightArm: { pitch: 0, yaw: 0 }, head: { yaw: 0, pitch: 0 } },
      { tick: 12, easing: 'easeInOutSine', rightArm: { pitch: -115, yaw: -18, roll: 12 }, head: { yaw: 14, pitch: 8 }, torso: { yaw: -8 } },
      { tick: 28, easing: 'easeInOutSine', rightArm: { pitch: -108, yaw: -10, roll: 18 }, head: { yaw: 8, pitch: 10 } },
      { tick: 40, easing: 'linear', rightArm: { pitch: -115, yaw: -18 }, head: { yaw: 14, pitch: 8 } },
    ], 40),
  ];
}

export function emoteFromUser(row: { id?: string; name?: string; document?: EmoteDocument }): EmoteEntry | null {
  const moves = row.document?.emote?.moves;
  if (!row.id || !Array.isArray(moves) || moves.length === 0) return null;
  return {
    id: String(row.id),
    name: String(row.name || row.document?.name || row.id),
    document: row.document as EmoteDocument,
  };
}

/** Клип emote.json: все части через тот же поворот ModelPart, сгиб — добавка к оси. */
export class EmoteClipAnimation implements SkinAnimation {
  speed = 1;
  paused = false;
  progress = 0;
  readonly controlsLegs = true;
  private readonly moves: EmoteMove[];
  private readonly degrees: boolean;
  private readonly endTick: number;
  private readonly loop: boolean;
  private readonly returnTick: number;

  constructor(document: EmoteDocument) {
    const emote = document.emote || {};
    this.moves = (emote.moves || []).slice().sort((a, b) => a.tick - b.tick);
    this.degrees = emote.degrees !== false;
    const last = this.moves.length ? this.moves[this.moves.length - 1].tick : 20;
    this.endTick = Number(emote.endTick ?? last) || last;
    this.loop = emote.isLoop === true || emote.isLoop === 'true';
    this.returnTick = Math.min(Number(emote.returnTick ?? 0) || 0, this.endTick);
  }

  update(player: any, deltaTime: number): void {
    if (this.paused) return;
    this.progress += deltaTime * this.speed;
    let tick = this.progress * 20;
    if (this.loop) {
      const span = Math.max(1, this.endTick - this.returnTick);
      if (tick > this.endTick) tick = this.returnTick + ((tick - this.returnTick) % span);
    } else if (tick > this.endTick) {
      tick = this.endTick;
    }
    const skin = player?.skin;
    if (!skin) return;
    let rest = REST.get(skin);
    if (!rest) {
      rest = {};
      for (const part of PARTS) {
        const node = skin[SKIN_PART[part]];
        if (!node?.position) continue;
        rest[part] = { x: node.position.x, y: node.position.y, z: node.position.z };
      }
      REST.set(skin, rest);
    }
    for (const part of PARTS) {
      const pose = samplePart(this.moves, part, tick, this.degrees);
      const node = skin[SKIN_PART[part]];
      if (!node?.rotation) continue;
      const mc = MC_REST[part];
      const [rx, ry, rz] = minecraftEulerToThree(pose.rx * ROT_SCALE, pose.ry * ROT_SCALE, pose.rz * ROT_SCALE);
      node.rotation.order = 'ZYX';
      node.rotation.set(rx, ry, rz);
      const turned = node.quaternion.clone();
      node.rotation.order = 'XYZ';
      node.quaternion.copy(turned);
      const origin = rest[part];
      if (node.position && origin && pose.px != null && pose.py != null && pose.pz != null) {
        node.position.x = origin.x + (pose.px - mc.x) * POS_SCALE;
        node.position.y = origin.y - (pose.py - mc.y) * POS_SCALE;
        node.position.z = origin.z - (pose.pz - mc.z) * POS_SCALE;
      } else if (node.position && origin) {
        node.position.set(origin.x, origin.y, origin.z);
      }
    }
    if (player.cape?.rotation) {
      player.cape.rotation.x = (10.8 * Math.PI) / 180;
      player.cape.rotation.y = Math.PI;
    }
  }
}
