import * as T from './lib/three.module.min.js'
import { OrbitControls } from './lib/OrbitControls.js'
import { exterior } from './model.js'
const $ = (id) => document.getElementById(id),
  map = $('map'),
  stage = $('stage')
const v = (...a) => new T.Vector3(...a),
  solar = document.querySelector('.pv'),
  door = document.querySelector('.door')
function overlay(points) {
  const width = map.clientWidth,
    height = map.clientHeight
  const [p, a, b, d] = points
  function label(el, pos, dx, dy, leader, point) {
    const [x, y] = pos
    const hidden = x < 0 || x > width || y < 0 || y > height
    el.hidden = hidden
    $(leader).style.display = $(point).style.display = hidden ? 'none' : ''
    if (hidden) return
    const w = el.offsetWidth,
      h = el.offsetHeight
    let l = Math.min(width - w - 9, Math.max(9, x + dx * w))
    let top = Math.min(height - h - 9, Math.max(9, y + dy * h))
    if (l + w > width - 133 && top < 52) top = 52
    el.style.left = l + 'px'
    el.style.top = top + 'px'
    $(leader).setAttribute('d', 'M' + x + ' ' + y + 'L' + (l + w / 2) + ' ' + (top + h / 2))
    $(point).setAttribute('cx', x)
    $(point).setAttribute('cy', y)
  }
  label(solar, p, -2.51, -0.95, 'leader', 'p0')
  label(door, d, -0.28, 0.68, 'wire', 'p1')
  const path =
    'M' +
    [
      points[0],
      [(points[0][0] + points[1][0]) * 0.5, (points[0][1] + points[1][1]) * 0.5],
      ...points.slice(1),
    ]
      .map((q) => q.join(' '))
      .join('L')
  for (const key of ['under', 'path', 'motion']) $(key).setAttribute('d', path)
  if (!solar.hidden && !door.hidden) {
    const a = solar.getBoundingClientRect(),
      b = door.getBoundingClientRect()
    if (a.right > b.left && a.left < b.right && a.top < b.bottom && a.bottom > b.top)
      door.style.top =
        (b.top - map.getBoundingClientRect().top > b.height + 60
          ? Math.max(4, solar.offsetTop - b.height - 8)
          : solar.offsetTop + a.height + 6) + 'px'
  }
}
function init() {
  const r = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' })
  r.setPixelRatio(Math.min(2, devicePixelRatio))
  r.shadowMap.enabled = true
  r.shadowMap.type = T.PCFSoftShadowMap
  r.shadowMap.autoUpdate = false
  r.shadowMap.needsUpdate = true
  const s = new T.Scene(),
    house = exterior(),
    cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 160)
  s.add(house.root)
  const sky = new T.HemisphereLight(0xe6f1ff, 0xf3e8dc, 2.06),
    key = new T.DirectionalLight(0xfff0db, 2.28)
  key.position.set(8, 18, 12)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, { left: -12, right: 12, bottom: -12, top: 12, near: 0.1, far: 65 })
  key.shadow.normalBias = 0.009
  key.shadow.bias = -0.00016
  s.add(sky, key)
  const ctrl = new OrbitControls(cam, r.domElement)
  ctrl.minZoom = 0.62
  ctrl.maxZoom = 3.8
  ctrl.maxPolarAngle = 1.548
  ctrl.minPolarAngle = 0.02
  ctrl.rotateSpeed = 0.78
  ctrl.zoomSpeed = 0.94
  ctrl.screenSpacePanning = true
  const origin = v(0, 1.85, 0)
  const pts = house.points.map((p) => v(...p))
  function draw() {
    r.render(s, cam)
    overlay(
      pts.map((p) => {
        const { x, y } = p.clone().project(cam)
        return [(1 + x) * map.clientWidth * 0.5, (1 - y) * map.clientHeight * 0.5]
      }),
    )
  }
  function resize() {
    const w = map.clientWidth,
      h = map.clientHeight
    if (!w || !h) return
    const scale = Math.max(20.2 / w, 15.6 / h)
    Object.assign(cam, {
      left: (-w * scale) / 2,
      right: (w * scale) / 2,
      top: (h * scale) / 2,
      bottom: (-h * scale) / 2,
    })
    cam.updateProjectionMatrix()
    r.setSize(w, h, false)
    draw()
  }
  function reset() {
    cam.position.set(16, 17, 28)
    cam.zoom = 1
    cam.updateProjectionMatrix()
    ctrl.target.copy(origin)
    ctrl.update()
    resize()
  }
  ctrl.addEventListener('change', draw)
  $('plus').onclick = () => {
    cam.zoom = Math.min(3.8, cam.zoom * 1.24)
    cam.updateProjectionMatrix()
    draw()
  }
  $('minus').onclick = () => {
    cam.zoom = Math.max(0.62, cam.zoom / 1.24)
    cam.updateProjectionMatrix()
    draw()
  }
  $('reset').onclick = reset
  reset()
  stage.replaceChildren(r.domElement)
  new ResizeObserver(resize).observe(map)
  r.domElement.addEventListener('webglcontextrestored', () => {
    r.shadowMap.needsUpdate = true
    draw()
  })
}
try {
  init()
} catch (err) {
  console.warn('3D unavailable', err.message)
  document.querySelector('.tools').hidden = true
  $('help').textContent = 'Static view · 3D needs WebGL 2'

  const camera = new T.OrthographicCamera(-10.1, 10.1, 7.8, -7.8, 0.01, 160)
  camera.position.set(16, 17, 28)
  camera.lookAt(0, 1.85, 0)
  camera.updateMatrixWorld()
  const projected = exterior().points.map((p) => v(...p).project(camera))
  new ResizeObserver(() => {
    const w = map.clientWidth,
      h = map.clientHeight,
      scale = Math.min(w / 20.2, h / 15.6)
    overlay(projected.map((p) => [w / 2 + p.x * 10.1 * scale, h / 2 - p.y * 7.8 * scale]))
  }).observe(map)
}
