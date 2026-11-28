// Procedural smart glasses (three.js) with the real G2 lens frame glowing on
// both lenses. render(t, pose) draws one deterministic frame (no RAF loop).
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js'

export function createGlasses(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(30, canvas.width / canvas.height, 0.1, 100)

  scene.add(new THREE.HemisphereLight(0xfff6ea, 0x3a3328, 1.4))
  const key = new THREE.DirectionalLight(0xffffff, 2.2)
  key.position.set(4, 6, 6)
  scene.add(key)
  const rim = new THREE.DirectionalLight(0x9effc0, 1.2)
  rim.position.set(-5, 2, -4)
  scene.add(rim)

  // Lens outline: a soft rounded rectangle (superellipse), G2-like proportions.
  const lensShape = (w, h, n = 2.7) => {
    const s = new THREE.Shape()
    const pts = 96
    for (let i = 0; i <= pts; i++) {
      const a = (i / pts) * Math.PI * 2
      const c = Math.cos(a), si = Math.sin(a)
      const x = (w / 2) * Math.sign(c) * Math.pow(Math.abs(c), 2 / n)
      const y = (h / 2) * Math.sign(si) * Math.pow(Math.abs(si), 2 / n)
      i ? s.lineTo(x, y) : s.moveTo(x, y)
    }
    return s
  }
  const W = 2.15, H = 1.42, GAP = 0.62
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x2b302d, roughness: 0.28, metalness: 0.75 })

  const glasses = new THREE.Group()
  scene.add(glasses)

  // HUD texture from the real lens framebuffer.
  const hudCanvas = document.createElement('canvas')
  hudCanvas.width = 1152
  hudCanvas.height = 760
  const hudCtx = hudCanvas.getContext('2d')
  const hudTex = new THREE.CanvasTexture(hudCanvas)
  hudTex.colorSpace = THREE.SRGBColorSpace

  for (const side of [-1, 1]) {
    const cx = side * (W / 2 + GAP / 2)
    // Rim: outer shape minus inner hole, extruded with a bevel.
    const outer = lensShape(W + 0.15, H + 0.15)
    outer.holes.push(lensShape(W, H))
    const rimGeo = new THREE.ExtrudeGeometry(outer, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 3, curveSegments: 64 })
    const rimMesh = new THREE.Mesh(rimGeo, frameMat)
    rimMesh.position.set(cx, 0, -0.05)
    glasses.add(rimMesh)
    // Glass: faint warm tint + reflections.
    const glass = new THREE.Mesh(
      new THREE.ShapeGeometry(lensShape(W, H), 64),
      new THREE.MeshPhysicalMaterial({ color: 0x07110c, transparent: true, opacity: 0.78, roughness: 0.08, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05 }),
    )
    glass.position.set(cx, 0, 0.01)
    glasses.add(glass)
    // HUD: the green display, additive so it glows over the scene.
    const hud = new THREE.Mesh(
      new THREE.PlaneGeometry(W * 0.86, H * 0.86),
      new THREE.MeshBasicMaterial({ map: hudTex, transparent: true, depthWrite: false }),
    )
    hud.position.set(cx, 0.02, 0.03)
    glasses.add(hud)
    // Temple arm.
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, 4.2), frameMat)
    arm.position.set(side * (W + GAP / 2 + 0.12), 0.34, -2.1)
    glasses.add(arm)
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.6, 0.12), frameMat)
    tip.position.set(side * (W + GAP / 2 + 0.12), 0.08, -4.15)
    tip.rotation.x = -0.35
    glasses.add(tip)
    // Hinge block.
    const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.26), frameMat)
    hinge.position.set(side * (W + GAP / 2 + 0.06), 0.34, -0.06)
    glasses.add(hinge)
  }
  // Bridge.
  const bridge = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(-GAP / 2 - 0.05, 0.3, 0), new THREE.Vector3(0, 0.55, 0.05), new THREE.Vector3(GAP / 2 + 0.05, 0.3, 0)), 32, 0.07, 12),
    frameMat,
  )
  glasses.add(bridge)

  let lastImg = null
  function setHud(img, glow = 1) {
    if (img === lastImg && glow === setHud.glow) return
    lastImg = img
    setHud.glow = glow
    hudCtx.clearRect(0, 0, hudCanvas.width, hudCanvas.height)
    if (!img) return (hudTex.needsUpdate = true)
    // Fit the 2:1 framebuffer into the lens with a phosphor glow.
    const w = hudCanvas.width, h = w / 2, y = (hudCanvas.height - h) / 2
    hudCtx.filter = `blur(6px) brightness(${1.2 * glow})`
    hudCtx.globalAlpha = 0.65
    hudCtx.drawImage(img, 0, y, w, h)
    hudCtx.filter = 'none'
    hudCtx.globalAlpha = Math.min(1, glow)
    hudCtx.drawImage(img, 0, y, w, h)
    hudTex.needsUpdate = true
  }

  /**
   * pose: { yaw, pitch, dist, tx, ty, lookX } in radians/units.
   * yaw 0 = facing the camera.
   */
  function render(pose) {
    const { yaw = 0, pitch = 0.08, dist = 13, tx = 0, ty = 0, lookX = 0, roll = 0 } = pose
    glasses.rotation.set(pitch, yaw, roll)
    glasses.position.set(tx, ty, 0)
    camera.position.set(lookX, 0.6, dist)
    camera.lookAt(lookX, 0, 0)
    renderer.render(scene, camera)
  }

  function resize(w, h) {
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }

  return { render, setHud, resize, lensCenterX: W / 2 + GAP / 2 }
}
