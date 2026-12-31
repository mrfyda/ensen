// LAMPS — the head and tail lamps of a train that are lit, and the glare round them: it
// stands on the lens itself, seen from in front only, and grows in the dark.

import * as THREE from "three";

/** How dark it is round the eye, 0 to 1: at night, and in a tunnel. */
export const eyeInDark = { value: 0 };

/** Of the lens of a lamp that is lit. */
export function burning(color: THREE.ColorRepresentation, power: number): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });
  m.userData.burning = m.color.b > m.color.r / 4 ? "white" : m.color.g > m.color.r / 16 ? "orange" : "red";
  return m;
}

/** A lamp that is lit: where it is on whatever carries the glare. */
interface Lit { name: "white" | "orange" | "red"; at: THREE.Vector3Tuple; faces: THREE.Vector3Tuple }
/** Those that a glare is of, if it is one. */
export const lampsOf = (it: THREE.Object3D): Lit[] | undefined => it.userData.lamps;

const glare = new THREE.ShaderMaterial({
  vertexShader: `
    attribute vec3 faces, tint, corner;
    uniform float eyeInDark; varying vec2 vAt; varying float vSeen; varying vec3 vTint;
    void main() {
      vec4 eye = modelViewMatrix * vec4(position, 1.0);
      vSeen = smoothstep(0.02, 0.5, dot(normalize((viewMatrix * modelMatrix * vec4(faces, 0.0)).xyz), normalize(-eye.xyz)));
      vAt = corner.xy * 2.0;
      vTint = tint;
      eye.xy += corner.xy * corner.z * length(modelMatrix[1].xyz) * mix(0.8, 1.35, eyeInDark);
      gl_Position = projectionMatrix * eye;
      // The front it stands on, rounded as it is, does not cut it.
      vec4 near = projectionMatrix * vec4(eye.xy, min(eye.z + 0.7, -0.05), 1.0);
      gl_Position.z = near.z / near.w * gl_Position.w;
    }`,
  fragmentShader: `
    uniform float eyeInDark; varying vec2 vAt; varying float vSeen; varying vec3 vTint;
    void main() {
      float r = length(vAt), glare = (0.5 * exp(-11.0 * r) + 0.055 * exp(-3.2 * r)) * (1.0 - smoothstep(0.45, 1.0, r));
      gl_FragColor = vec4(vTint * glare * vSeen * mix(0.5, 1.0, eyeInDark), 1.0);
      #include <colorspace_fragment>
    }`,
  uniforms: { eyeInDark }, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
});
const TINT = { white: new THREE.Color(0xffe6c0), orange: new THREE.Color(0xff8a1e), red: new THREE.Color(0xff2a14) };
const CORNERS = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];

/** Puts the glare on whatever lamps of a car are lit and shown, each turned the way its lens faces, but for how far that leans back. `on` is what they all stand on. */
export function addGlare(car: THREE.Object3D, on = car): void {
  const lamps: Lit[] = [], attributes: Record<string, number[]> = { position: [], faces: [], tint: [], corner: [] }, index: number[] = [], box = new THREE.Box3(), one = new THREE.Vector3(), own = new THREE.Matrix4();
  on.updateWorldMatrix(true, true);
  const back = on.matrixWorld.clone().invert();
  on.traverseVisible((lens) => {
    const name = lens instanceof THREE.Mesh && !Array.isArray(lens.material) && lens.material.userData.burning;
    if (!name) return;
    const { geometry } = lens as THREE.Mesh, normal = geometry.getAttribute("normal"), faces = new THREE.Vector3();
    for (let i = 0; i < normal.count; i++) faces.add(one.fromBufferAttribute(normal, i));
    geometry.computeBoundingSphere();
    const { center, radius } = geometry.boundingSphere!, size = name === "red" ? 0.35 + 4 * radius : 0.5 + 6 * radius, at = center.clone().applyMatrix4(own.multiplyMatrices(back, lens.matrixWorld));
    faces.applyQuaternion(lens.quaternion).setY(0).normalize().transformDirection(own.multiplyMatrices(back, lens.parent!.matrixWorld));
    lamps.push({ name, at: at.toArray(), faces: faces.toArray() });
    for (const [x, y] of CORNERS) {
      attributes.position.push(...at); attributes.faces.push(...faces); attributes.tint.push(...TINT[name as Lit["name"]].toArray()); attributes.corner.push(x, y, size);
      box.expandByPoint(one.copy(faces).multiplyScalar(x * size).add(at).setY(at.y + y * size));
    }
    index.push(...[0, 1, 2, 0, 2, 3].map((i) => i + 4 * (lamps.length - 1)));
  });
  if (!lamps.length) return;
  const g = new THREE.BufferGeometry(), it = new THREE.Mesh(g, glare), [x, y, z] = lamps[0].at;
  for (const [name, all] of Object.entries(attributes)) g.setAttribute(name, new THREE.Float32BufferAttribute(all, 3));
  g.setIndex(index);
  // It is drawn after what is further off than a lamp of its.
  g.translate(-x, -y, -z);
  it.position.set(x, y, z);
  g.boundingBox = box.translate(it.position.clone().negate());
  g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  g.boundingSphere.radius *= 1.5;
  it.userData.lamps = lamps.map((l) => ({ ...l, at: [l.at[0] - x, l.at[1] - y, l.at[2] - z] }));
  on.add(it);
}
