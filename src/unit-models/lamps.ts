// LAMPS — the head and tail lamps of a train that are lit, and the glare round them: it
// stands on the lens itself, seen from in front only, and grows in the dark.

import * as THREE from "three";

/** How dark it is round the eye, 0 to 1: at night, and in a tunnel. */
export const eyeInDark = { value: 0 };

/** Of the lens of a lamp that is lit. */
export function burning(color: THREE.ColorRepresentation, power: number): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });
  m.userData.burning = m.color.b > m.color.r / 4 ? "white" : "red";
  return m;
}

const GLARE = {
  vertexShader: `
    uniform float eyeInDark; varying vec2 vAt; varying float vSeen;
    void main() {
      vec4 eye = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      vSeen = smoothstep(0.02, 0.5, dot(normalize((viewMatrix * vec4(modelMatrix[0].xyz, 0.0)).xyz), normalize(-eye.xyz)));
      vAt = position.xy * 2.0;
      eye.xy += position.xy * length(modelMatrix[1].xyz) * mix(0.8, 1.35, eyeInDark);
      gl_Position = projectionMatrix * eye;
      // The front it stands on, rounded as it is, does not cut it.
      vec4 near = projectionMatrix * vec4(eye.xy, min(eye.z + 0.7, -0.05), 1.0);
      gl_Position.z = near.z / near.w * gl_Position.w;
    }`,
  fragmentShader: `
    uniform vec3 color; uniform float eyeInDark; varying vec2 vAt; varying float vSeen;
    void main() {
      float r = length(vAt), glare = (0.5 * exp(-11.0 * r) + 0.055 * exp(-3.2 * r)) * (1.0 - smoothstep(0.45, 1.0, r));
      gl_FragColor = vec4(color * glare * vSeen * mix(0.5, 1.0, eyeInDark), 1.0);
      #include <colorspace_fragment>
    }`,
};
const glare = (color: THREE.ColorRepresentation) => new THREE.ShaderMaterial({ ...GLARE, uniforms: { color: { value: new THREE.Color(color) }, eyeInDark }, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
const GLARES = { white: glare(0xffe6c0), red: glare(0xff2a14) };

/** Puts the glare on whatever lamps of a car are lit, each turned the way its lens faces, but for how far that leans back. */
export function addGlare(car: THREE.Object3D): void {
  const found: [THREE.Mesh, "white" | "red"][] = [];
  car.traverse((it) => { const lamp = it instanceof THREE.Mesh && !Array.isArray(it.material) && it.material.userData.burning; if (lamp) found.push([it as THREE.Mesh, lamp]); });
  for (const [lens, lamp] of found) {
    const { geometry } = lens, normal = geometry.getAttribute("normal"), faces = new THREE.Vector3(), one = new THREE.Vector3(), it = new THREE.Sprite(GLARES[lamp] as unknown as THREE.SpriteMaterial);
    for (let i = 0; i < normal.count; i++) faces.add(one.fromBufferAttribute(normal, i));
    geometry.computeBoundingSphere();
    const { center, radius } = geometry.boundingSphere!;
    it.name = lamp;
    it.position.copy(center).applyMatrix4(lens.matrix.compose(lens.position, lens.quaternion, lens.scale));
    it.quaternion.setFromUnitVectors(one.set(1, 0, 0), faces.applyQuaternion(lens.quaternion).setY(0).normalize());
    it.scale.setScalar(lamp === "white" ? 0.5 + 6 * radius : 0.35 + 4 * radius);
    lens.parent!.add(it);
  }
}
