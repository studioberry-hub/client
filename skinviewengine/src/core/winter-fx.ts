// Снег и шапка новогоднего режима внутри сцены skinviewengine.
// Шапка — модель OptiFine JEM из пака, сидит на кости головы и едет вместе с анимацией.
import {
  BoxGeometry,
  BufferAttribute,
  ClampToEdgeWrapping,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NearestFilter,
  SRGBColorSpace,
  TextureLoader,
  type BufferGeometry,
  type Object3D,
  type Texture,
} from "three";
import { FLOOR_Y } from "./product-visuals.js";

const FLAKE_COUNT = 22;
const FALL_TOP = 18;
const DEG = Math.PI / 180;
// Внешний слой головы — куб 9 при основе 8, шапка ещё наклонена на 5°.
// Масштаб вокруг полей, чтобы борта и макушка накрыли overlay и шапка не уехала вверх.
const HAT_SCALE = 1.16;
const HAT_PIVOT_Y = 7;

interface JemBox {
  coordinates: number[];
  textureOffset?: number[];
  sizeAdd?: number;
}

interface JemNode {
  id?: string;
  invertAxis?: string;
  translate?: number[];
  rotate?: number[];
  boxes?: JemBox[];
  submodels?: JemNode[];
}

interface JemFile {
  textureSize?: number[];
  models?: JemNode[];
}

/** Лёгкий снег в объёме кадра и шапка из ресурс-пака. */
export class WinterFx {
  readonly snow = new Group();
  private readonly hat = new Group();
  private readonly hatModel = new Group();
  private headRoot: Object3D | null = null;
  private readonly flakes: Mesh[] = [];
  private readonly speeds: number[] = [];
  private readonly phase: number[] = [];
  private readonly flakeGeo = new BoxGeometry(1, 1, 1);
  private readonly flakeMat = new MeshBasicMaterial({
    color: 0xf5f8ff,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  private readonly hatGeos: BufferGeometry[] = [];
  private hatMat: MeshStandardMaterial | null = null;
  private hatMap: Texture | null = null;
  private snowOn = false;
  private headAttached = false;
  private hatToken = 0;
  private loadedKey = "";

  constructor() {
    this.snow.name = "ny-snow";
    this.hat.name = "ny-hat";
    this.hat.position.y = HAT_PIVOT_Y;
    this.hat.scale.setScalar(HAT_SCALE);
    this.hatModel.name = "ny-hat-model";
    this.hatModel.position.y = -HAT_PIVOT_Y;
    this.hat.add(this.hatModel);
    this.snow.visible = false;
    this.hat.visible = false;
    for (let i = 0; i < FLAKE_COUNT; i++) {
      const mesh = new Mesh(this.flakeGeo, this.flakeMat);
      mesh.name = "ny-snowflake";
      mesh.scale.setScalar(0.26 + Math.random() * 0.34);
      mesh.raycast = () => {};
      this.respawn(mesh, true);
      this.snow.add(mesh);
      this.flakes.push(mesh);
      this.speeds.push(1.5 + Math.random() * 1.7);
      this.phase.push(Math.random() * Math.PI * 2);
    }
  }

  /** Шапка следует за поворотом головы, а не за корнем модели. */
  attachHead(head: Object3D): void {
    if (this.headAttached) return;
    this.headRoot = head;
    head.add(this.hat);
    this.headAttached = true;
  }

  setSnow(on: boolean): void {
    this.snowOn = on;
    this.snow.visible = on;
  }

  setHat(on: boolean): void {
    this.hat.visible = on;
  }

  /**
   * Грузит JEM и PNG из каталога клиента (не из Downloads).
   * Берётся узел id=hat: голова персонажа уже есть у скина.
   */
  loadPackHat(modelUrl: string, textureUrl: string): void {
    const key = `${modelUrl}|${textureUrl}`;
    if (this.loadedKey === key) return;
    this.loadedKey = key;
    const token = ++this.hatToken;
    void this.fetchHat(modelUrl, textureUrl, token);
  }

  update(delta: number): void {
    if (!this.snowOn) return;
    const step = Math.min(0.05, Math.max(0, delta));
    for (let i = 0; i < this.flakes.length; i++) {
      const mesh = this.flakes[i]!;
      const speed = this.speeds[i]!;
      const phase = this.phase[i]!;
      mesh.position.y -= speed * step;
      mesh.position.x += Math.sin(mesh.position.y * 0.28 + phase) * 0.55 * step;
      mesh.rotation.y += step * 0.45;
      mesh.rotation.x += step * 0.22;
      if (mesh.position.y < FLOOR_Y - 0.6) this.respawn(mesh, false);
    }
  }

  dispose(): void {
    this.hatToken += 1;
    this.hat.removeFromParent();
    this.snow.removeFromParent();
    this.flakeGeo.dispose();
    this.flakeMat.dispose();
    this.clearHatModel();
    this.flakes.length = 0;
  }

  private async fetchHat(modelUrl: string, textureUrl: string, token: number): Promise<void> {
    try {
      const response = await fetch(modelUrl);
      if (!response.ok) throw new Error(`jem ${response.status}`);
      const model = (await response.json()) as JemFile;
      const texture = await loadNearestTexture(textureUrl);
      if (token !== this.hatToken) {
        texture.dispose();
        return;
      }
      this.clearHatModel();
      this.hatMap = texture;
      this.hatMat = this.skinSurfaceMaterial(texture);
      const texW = model.textureSize?.[0] ?? 64;
      const texH = model.textureSize?.[1] ?? 32;
      const hatNode = findHatNode(model.models ?? []);
      if (!hatNode) throw new Error("jem: нет узла hat");
      this.hatModel.add(this.buildNode(hatNode, texW, texH));
    } catch (error) {
      if (token === this.hatToken) this.loadedKey = "";
      console.warn("Новогодняя шапка не загрузилась", error);
    }
  }

  private buildNode(node: JemNode, texW: number, texH: number): Group {
    const invert = node.invertAxis ?? "";
    const group = new Group();
    group.name = node.id ? `ny-${node.id}` : "ny-hat-part";
    const move = translateToSkin(node.translate, invert);
    group.position.set(move[0], move[1], move[2]);
    const spin = rotateToSkin(node.rotate, invert);
    group.rotation.order = "ZYX";
    group.rotation.set(spin[0], spin[1], spin[2]);
    const material = this.hatMat;
    if (material) {
      for (const box of node.boxes ?? []) {
        const mesh = this.boxMesh(box, invert, texW, texH, material);
        group.add(mesh);
      }
    }
    for (const child of node.submodels ?? []) {
      group.add(this.buildNode(child, texW, texH));
    }
    return group;
  }

  private boxMesh(box: JemBox, invert: string, texW: number, texH: number, material: MeshStandardMaterial): Mesh {
    const coords = box.coordinates;
    const uvSize: [number, number, number] = [coords[3] ?? 1, coords[4] ?? 1, coords[5] ?? 1];
    const placed = boxToSkin(coords, invert, box.sizeAdd ?? 0);
    const geo = new BoxGeometry(placed.size[0], placed.size[1], placed.size[2]);
    const uv = box.textureOffset ?? [0, 0];
    setMinecraftBoxUVs(geo, uv[0] ?? 0, uv[1] ?? 0, uvSize[0], uvSize[1], uvSize[2], texW, texH);
    this.hatGeos.push(geo);
    const mesh = new Mesh(geo, material);
    mesh.name = "ny-hat-mesh";
    mesh.position.set(placed.pos[0], placed.pos[1], placed.pos[2]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  /**
   * Клон материала внутреннего слоя головы: roughness, metalness, envMap и onBeforeCompile.
   * Карта — текстура шапки, вырезы PNG остаются через alphaTest.
   */
  private skinSurfaceMaterial(map: Texture): MeshStandardMaterial {
    const found: MeshStandardMaterial[] = [];
    this.headRoot?.traverse((obj) => {
      if (found.length > 0 || !(obj instanceof Mesh) || obj.name !== "inner") return;
      const entry = obj.material;
      if (!Array.isArray(entry) && entry instanceof MeshStandardMaterial) found.push(entry);
    });
    const source = found[0];
    const mat = source ? source.clone() : new MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.55,
      metalness: 0.04,
    });
    mat.name = "ny-hat";
    mat.map = map;
    // Вырез прозрачных текселей. Проход скина эту карту больше не подменяет.
    mat.alphaTest = 0.4;
    mat.transparent = false;
    mat.depthWrite = true;
    mat.alphaToCoverage = false;
    mat.needsUpdate = true;
    return mat;
  }

  private clearHatModel(): void {
    while (this.hatModel.children.length > 0) {
      const child = this.hatModel.children[0];
      if (child) this.hatModel.remove(child);
    }
    for (const geo of this.hatGeos) geo.dispose();
    this.hatGeos.length = 0;
    this.hatMat?.dispose();
    this.hatMat = null;
    this.hatMap?.dispose();
    this.hatMap = null;
  }

  private respawn(mesh: Mesh, anywhere: boolean): void {
    mesh.position.set(
      (Math.random() - 0.5) * 22,
      anywhere ? FLOOR_Y + Math.random() * (FALL_TOP - FLOOR_Y) : FALL_TOP + Math.random() * 3,
      (Math.random() - 0.5) * 14,
    );
  }
}

function findHatNode(nodes: JemNode[]): JemNode | null {
  for (const node of nodes) {
    if (node.id === "hat" && ((node.boxes?.length ?? 0) > 0 || (node.submodels?.length ?? 0) > 0)) {
      return node;
    }
    const nested = findHatNode(node.submodels ?? []);
    if (nested) return nested;
  }
  return null;
}

/** JEM invertAxis → координаты skin3d: Y вверх, ось у шеи. */
function boxToSkin(
  coordinates: number[],
  invert: string,
  inflate: number,
): { pos: [number, number, number]; size: [number, number, number] } {
  let x = coordinates[0] ?? 0;
  let y = coordinates[1] ?? 0;
  let z = coordinates[2] ?? 0;
  let w = coordinates[3] ?? 1;
  let h = coordinates[4] ?? 1;
  let d = coordinates[5] ?? 1;
  x -= inflate;
  y -= inflate;
  z -= inflate;
  w += inflate * 2;
  h += inflate * 2;
  d += inflate * 2;
  if (invert.includes("x")) x = -x - w;
  if (invert.includes("y")) y = -y - h;
  if (invert.includes("z")) z = -z - d;
  return {
    pos: [x + w / 2, -(y + h / 2), z + d / 2],
    size: [w, h, d],
  };
}

function translateToSkin(value: number[] | undefined, invert: string): [number, number, number] {
  let x = value?.[0] ?? 0;
  let y = value?.[1] ?? 0;
  let z = value?.[2] ?? 0;
  if (invert.includes("x")) x = -x;
  if (invert.includes("y")) y = -y;
  if (invert.includes("z")) z = -z;
  return [x, -y, z];
}

function rotateToSkin(value: number[] | undefined, invert: string): [number, number, number] {
  let x = value?.[0] ?? 0;
  let y = value?.[1] ?? 0;
  let z = value?.[2] ?? 0;
  if (invert.includes("x")) x = -x;
  if (invert.includes("y")) y = -y;
  if (invert.includes("z")) z = -z;
  return [-x * DEG, y * DEG, -z * DEG];
}

function loadNearestTexture(url: string): Promise<Texture> {
  return new Promise((resolve, reject) => {
    new TextureLoader().load(
      url,
      (texture) => {
        texture.magFilter = NearestFilter;
        texture.minFilter = NearestFilter;
        texture.wrapS = ClampToEdgeWrapping;
        texture.wrapT = ClampToEdgeWrapping;
        texture.colorSpace = SRGBColorSpace;
        texture.generateMipmaps = false;
        texture.needsUpdate = true;
        resolve(texture);
      },
      undefined,
      () => reject(new Error(`texture ${url}`)),
    );
  });
}

/**
 * Развёртка куба Minecraft на гранях BoxGeometry (правая, левая, верх, низ, перед, зад).
 * Совпадает с порядком граней three.js, чтобы текстура пака легла как в игре.
 */
function setMinecraftBoxUVs(
  box: BoxGeometry,
  u: number,
  v: number,
  width: number,
  height: number,
  depth: number,
  textureWidth: number,
  textureHeight: number,
): void {
  const corner = (x1: number, y1: number, x2: number, y2: number): Array<[number, number]> => [
    [x1 / textureWidth, 1 - y2 / textureHeight],
    [x2 / textureWidth, 1 - y2 / textureHeight],
    [x2 / textureWidth, 1 - y1 / textureHeight],
    [x1 / textureWidth, 1 - y1 / textureHeight],
  ];
  const top = corner(u + depth, v, u + width + depth, v + depth);
  const bottom = corner(u + width + depth, v, u + width * 2 + depth, v + depth);
  const left = corner(u, v + depth, u + depth, v + depth + height);
  const front = corner(u + depth, v + depth, u + width + depth, v + depth + height);
  const right = corner(u + width + depth, v + depth, u + width + depth * 2, v + height + depth);
  const back = corner(u + width + depth * 2, v + depth, u + width * 2 + depth * 2, v + height + depth);
  const faces = [
    [right[3]!, right[2]!, right[0]!, right[1]!],
    [left[3]!, left[2]!, left[0]!, left[1]!],
    [top[3]!, top[2]!, top[0]!, top[1]!],
    [bottom[0]!, bottom[1]!, bottom[3]!, bottom[2]!],
    [front[3]!, front[2]!, front[0]!, front[1]!],
    [back[3]!, back[2]!, back[0]!, back[1]!],
  ];
  const data: number[] = [];
  for (const face of faces) {
    for (const uv of face) data.push(uv[0], uv[1]);
  }
  const uvAttr = box.attributes.uv as BufferAttribute;
  uvAttr.set(new Float32Array(data));
  uvAttr.needsUpdate = true;
}
