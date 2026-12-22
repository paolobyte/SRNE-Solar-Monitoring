// Generic illustration. Coordinates are in scene units and do not describe an installation.
import * as T from './lib/three.module.min.js'

export function exterior() {
  const root = new T.Group()
  const cube = new T.BoxGeometry(),
    leaf = new T.IcosahedronGeometry(1, 1),
    trunk = new T.CylinderGeometry(0.7, 1, 1, 8)
  const batches = new Map()
  function part(g, c, x, y, z, w, h, d, angle = 0, parent = root) {
    const item = new T.Object3D()
    item.position.set(x, y, z)
    item.scale.set(w, h, d)
    item.rotation.x = angle
    parent.add(item)
    const key = g.uuid + c
    if (!batches.has(key)) batches.set(key, { g, c, items: [] })
    batches.get(key).items.push(item)
  }
  const box = (...args) => part(cube, ...args)
  const white = 0xf9f4e7,
    frame = 0x253441,
    timber = 0xb77045,
    glass = 0x58859b
  // Plinth, lawn and paving
  box(0x9ca9a6, 0, -0.34, 0, 14, 0.56, 12)
  box(0x96b77d, 0, -0.04, 0, 13.95, 0.12, 11.95)
  box(0xece6d8, -0.35, 0.065, 0, 11.65, 0.13, 7.45)
  for (let i = 0; i < 5; i++) box(0xd8d7c8, -0.1, 0.06, 3.95 + i * 0.45, 1.34, 0.09, 0.37)
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 5; j++) box(0xb6bfbd, 2.4 + i * 1.12, 0.05, 3.2 + j * 0.61, 1.09, 0.07, 0.59)
  // Main gable and a low flat-roof workshop
  box(white, -1.65, 1.76, 0, 7.3, 3.32, 6.6)
  const gable = new T.Shape()
  gable.moveTo(-3.3, 0)
  gable.lineTo(0, 2.05)
  gable.lineTo(3.3, 0)
  gable.closePath()
  const end = new T.Mesh(
    new T.ExtrudeGeometry(gable, { depth: 7.3, bevelEnabled: false }),
    new T.MeshStandardMaterial({ color: white }),
  )
  end.rotation.y = Math.PI / 2
  end.position.set(-5.3, 3.42, 0)
  end.castShadow = true
  root.add(end)
  box(white, 3.65, 1.55, -0.25, 3.7, 2.88, 6.6)
  box(frame, 3.73, 3.09, -0.25, 4.05, 0.23, 7.05)
  box(0x536571, 3.73, 3.22, -0.25, 3.93, 0.06, 6.93)
  for (let i = 0; i < 12; i++) box(0x394954, 2.1 + i * 0.3, 3.265, -0.25, 0.022, 0.04, 6.85)
  box(frame, 3.6, 1.42, 3.07, 3.13, 2.6, 0.1)
  for (let i = 0; i < 14; i++)
    box(i % 2 ? 0xbd8657 : 0xc58d5a, 3.6, 0.22 + i * 0.18, 3.135, 3, 0.163, 0.04)
  const pitch = Math.atan2(2.05, 3.3)
  const roof = new T.Group()
  roof.position.set(-1.65, 5.54, 0)
  roof.rotation.x = pitch
  root.add(roof)
  for (const side of [1, -1]) {
    box(frame, -1.65, 4.38, side * 1.87, 8.1, 0.19, 4.45, side * pitch)
    for (let i = 0; i < 23; i++)
      box(0x394957, -5.5 + i * 0.35, 4.476, side * 1.89, 0.027, 0.065, 4.42, side * pitch)
  }
  box(0x192c3a, -1.65, 5.625, 0, 8.14, 0.12, 0.19)
  // Twelve flush solar modules with aluminium edges and cell dividers.
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 2; j++) {
      const x = (i - 2.5) * 1.18,
        z = 1.23 + 1.97 * j
      box(0xb2c7d0, x, 0.187, z, 1.16, 0.075, 1.94, 0, roof)
      box((i + j) % 2 ? 0x193753 : 0x203e60, x, 0.234, z, 1.105, 0.022, 1.886, 0, roof)
      for (let k = -2; k <= 2; k++) box(0x597d96, x + k * 0.185, 0.248, z, 0.009, 0.005, 1.875, 0, roof)
      for (let k = -4; k <= 4; k++) box(0x597d96, x, 0.248, z + k * 0.19, 1.1, 0.005, 0.01, 0, roof)
    }
  function windowBay(x, z, w, n) {
    box(frame, x, 1.59, z, w, 2.26, 0.12)
    for (let i = 0; i < n; i++) {
      const a = x - w / 2 + ((i + 0.5) * w) / n
      box(glass, a, 1.59, z + Math.sign(z) * 0.068, w / n - 0.095, 2.08, 0.03)
      box(0x83a8b4, a, 2.32, z + Math.sign(z) * 0.086, w / n - 0.095, 0.57, 0.012)
    }
    box(0xd4d4cb, x, 0.44, z, w + 0.18, 0.12, 0.33)
  }
  windowBay(-3.2, 3.32, 3.32, 3)
  windowBay(-2.95, -3.32, 3.9, 4)
  windowBay(0.45, -3.32, 1.54, 2)
  for (let i = 0; i < 21; i++)
    box(i % 2 ? timber : 0xcc8855, -1.15 + 0.128 * i, 1.73, 3.355, 0.11, 3.16, 0.11)
  box(frame, -0.1, 1.43, 3.46, 1.28, 2.65, 0.1)
  box(0x96512f, -0.1, 1.42, 3.52, 1.13, 2.51, 0.04)
  box(0x222e36, 0.32, 1.48, 3.58, 0.04, 0.68, 0.05)
  box(frame, -0.1, 2.99, 3.65, 2.33, 0.11, 1.05)
  box(0xe7e0cb, -0.1, 0.15, 3.57, 2.2, 0.18, 0.69)
  for (const z of [-1.55, 1.55]) {
    box(frame, -5.31, 1.83, z, 0.11, 1.8, 1.84)
    box(glass, -5.38, 1.83, z, 0.05, 1.65, 1.68)
  }
  // Outdoor inverter and cabinet
  box(0xe2e6e3, 5.68, 0.79, 0.35, 0.4, 1.35, 1.56)
  box(0x334857, 5.91, 1.29, 0.35, 0.08, 0.12, 1.34)
  box(0xf8f9f7, 5.68, 2.12, 0.35, 0.4, 1.02, 0.86)
  box(frame, 5.9, 2.18, 0.35, 0.07, 0.28, 0.8)
  box(0x42cbbc, 5.95, 2.2, 0.35, 0.04, 0.12, 0.32)
  for (const z of [0.1, 0.55]) box(frame, 5.61, 1.53, z, 0.08, 0.34, 0.08)
  function tree(x, z, h) {
    part(trunk, 0x795538, x, h * 0.36, z, 0.107, h * 0.7, 0.107)
    for (const [dx, dy, dz, k, c] of [
      [0, 0.78, 0.08, 0.29, 0x427951],
      [-0.12, 0.86, 0, 0.23, 0x64964f],
      [0.12, 0.8, -0.09, 0.23, 0x54864c],
      [0.025, 1, 0, 0.21, 0x8bb556],
    ]) {
      part(leaf, c, x + h * dx, dy * h, z + h * dz, k * h, k * h * 1.22, k * h)
    }
  }
  tree(-5.68, 4.62, 2.35)
  tree(-5.68, -4.4, 3.55)
  tree(5.56, -4.5, 3)
  for (let i = 0; i < 9; i++) {
    const x = -4.65 + i * 0.39
    part(leaf, i % 2 ? 0x769844 : 0x416f49, x, 0.36, 3.97, 0.32, 0.36 + 0.12 * Math.cos(i * 2), 0.4)
  }
  for (const [x, z] of [
    [1.27, 4.2],
    [5.98, 4.45],
    [-2, 5],
    [4.15, -4.6],
    [-4, -4.48],
  ]) {
    for (let j = 0; j < 3; j++)
      part(
        leaf,
        [0x618741, 0x83a543, 0x5d934e][j],
        x + 0.24 * j,
        0.28,
        z + 0.17 * Math.sin(j * 3.9),
        0.33,
        0.31 + 0.15 * j,
        0.27,
      )
  }
  root.updateMatrixWorld(true)
  const meshes = new T.Group()
  for (const { g, c, items } of batches.values()) {
    const mesh = new T.InstancedMesh(g, new T.MeshStandardMaterial({ color: c }), items.length)
    items.forEach((node, i) => mesh.setMatrixAt(i, node.matrixWorld))
    mesh.castShadow = true
    mesh.receiveShadow = true
    meshes.add(mesh)
  }
  return {
    root: meshes,
    points: [
      [-1.66, 4.72, 1.82],
      [1.99, 4.71, 1.82],
      [5.96, 3.27, 1.82],
      [5.96, 2.2, 0.35],
    ],
  }
}
