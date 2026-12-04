// Génère src/anims/blue/assets/buoy.glb (bouée de navigation low-poly).
// Usage (depuis WonderRooms-Template/) : node src/Test/tools/make-buoy.mjs
// Y en haut, origine au centre de la ligne de flottaison (y = 0).
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Polyfill minimal pour GLTFExporter (binary) dans Node
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = buf
        this.onloadend?.()
      })
    }
    readAsDataURL(blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = `data:${blob.type || 'application/octet-stream'};base64,${Buffer.from(buf).toString('base64')}`
        this.onloadend?.()
      })
    }
  }
}

const OUT = fileURLToPath(new URL('../../anims/blue/assets/buoy.glb', import.meta.url))

// Dimensions (largeur 1.0 : hauteur 2.2)
const RADIAL = 10 // nombre de facettes autour
const BOTTOM_Y = -0.704 // bas du lest (32 % de la hauteur sous l'eau)
const TOP_Y = 1.496 // haut de la lampe
const HULL_R = 0.5 // rayon max (flotteur)

// Couleurs
const RED = 0xd22a2a
const WHITE = 0xf2f2ee
const METAL = 0x3a3d42
const LAMP = 0xff2a1a

// Profil de lathe (r, y) -> géométrie facettée sans uv
function lathe(points, segments = RADIAL) {
  const g = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments)
  return flat(g)
}

function flat(g) {
  const src = (g.index ? g.toNonIndexed() : g).attributes.position
  // retire les triangles dégénérés (axe du lathe)
  const pos = []
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  for (let i = 0; i < src.count; i += 3) {
    a.fromBufferAttribute(src, i)
    b.fromBufferAttribute(src, i + 1)
    c.fromBufferAttribute(src, i + 2)
    if (new THREE.Triangle(a, b, c).getArea() < 1e-8) continue
    pos.push(...a.toArray(), ...b.toArray(), ...c.toArray())
  }
  const ng = new THREE.BufferGeometry()
  ng.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  ng.computeVertexNormals() // non indexé -> normales par face
  return ng
}

// Cylindre fin entre deux points (pieds du mât)
function strut(a, b, radius, segments = 4) {
  const dir = new THREE.Vector3().subVectors(b, a)
  const g = new THREE.CylinderGeometry(radius, radius, dir.length(), segments, 1, true)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()))
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
  return flat(g)
}

// Bandes du corps : profil continu découpé en anneaux rouge / blanc
// [rayon bas, y bas, rayon haut, y haut, couleur]
const BANDS = [
  [0.47, -0.18, 0.5, -0.1, 'red'],
  [0.5, -0.1, 0.5, 0.1, 'red'],
  [0.5, 0.1, 0.46, 0.14, 'red'],
  [0.43, 0.14, 0.38, 0.33, 'white'],
  [0.38, 0.33, 0.32, 0.52, 'red'],
  [0.32, 0.52, 0.27, 0.68, 'white'],
  [0.27, 0.68, 0.25, 0.75, 'red'],
]

const redParts = []
const whiteParts = []
const mastParts = []
const topParts = []
const lampParts = []

// Lest sous l'eau (métal) + jupe (rouge)
mastParts.push(lathe([[0, BOTTOM_Y], [0.1, BOTTOM_Y], [0.14, -0.6], [0.14, -0.5], [0, -0.5]], 8))
redParts.push(lathe([[0.14, -0.5], [0.3, -0.48], [0.47, -0.18]]))
// Épaulement du flotteur vers le cône
redParts.push(lathe([[0.46, 0.14], [0.43, 0.14]]))

for (const [r0, y0, r1, y1, c] of BANDS) {
  ;(c === 'red' ? redParts : whiteParts).push(lathe([[r0, y0], [r1, y1]]))
}
// Pont plat en haut du corps
redParts.push(lathe([[0.25, 0.75], [0, 0.75]]))

// Mât en treillis : 4 pieds convergents + 2 anneaux
const DECK_Y = 0.75
const MAST_TOP_Y = 1.12
const legs = 4
const ringAt = (t) => ({ y: DECK_Y + (MAST_TOP_Y - DECK_Y) * t, r: 0.17 + (0.07 - 0.17) * t })
for (let i = 0; i < legs; i++) {
  const a = (i / legs) * Math.PI * 2 + Math.PI / 4
  const p0 = new THREE.Vector3(Math.cos(a) * 0.17, DECK_Y, Math.sin(a) * 0.17)
  const p1 = new THREE.Vector3(Math.cos(a) * 0.07, MAST_TOP_Y, Math.sin(a) * 0.07)
  mastParts.push(strut(p0, p1, 0.022))
  // traverses horizontales
  for (const t of [0.45]) {
    const ra = ringAt(t)
    const a2 = ((i + 1) / legs) * Math.PI * 2 + Math.PI / 4
    mastParts.push(
      strut(
        new THREE.Vector3(Math.cos(a) * ra.r, ra.y, Math.sin(a) * ra.r),
        new THREE.Vector3(Math.cos(a2) * ra.r, ra.y, Math.sin(a2) * ra.r),
        0.016,
      ),
    )
  }
}
// Plateforme en haut du mât
mastParts.push(lathe([[0, MAST_TOP_Y], [0.12, MAST_TOP_Y], [0.12, MAST_TOP_Y + 0.025], [0, MAST_TOP_Y + 0.025]], 8))

// Marque de sommet : cône rouge
const TOP_Y0 = MAST_TOP_Y + 0.025
topParts.push(lathe([[0, TOP_Y0], [0.13, TOP_Y0], [0, TOP_Y0 + 0.24]], 8))
// Petit support + lampe
mastParts.push(lathe([[0.025, TOP_Y0 + 0.2], [0.025, 1.39]], 6))
lampParts.push(lathe([[0, 1.39], [0.05, 1.39], [0.05, 1.47], [0.03, TOP_Y], [0, TOP_Y]], 8))

function mat(name, color, extra = {}) {
  return new THREE.MeshStandardMaterial({ name, color, roughness: 0.5, metalness: 0, flatShading: true, ...extra })
}

const scene = new THREE.Scene()
const root = new THREE.Group()
root.name = 'Buoy'
scene.add(root)

const parts = [
  ['BuoyBody', redParts, mat('BuoyBody', RED)],
  ['BuoyStripe', whiteParts, mat('BuoyStripe', WHITE)],
  ['BuoyMast', mastParts, mat('BuoyMast', METAL, { roughness: 0.6, metalness: 0.3 })],
  ['BuoyTop', topParts, mat('BuoyTop', RED)],
  ['BuoyLamp', lampParts, mat('BuoyLamp', LAMP, { emissive: LAMP, emissiveIntensity: 1.5, roughness: 0.3 })],
]
for (const [name, geos, material] of parts) {
  const geo = mergeGeometries(geos)
  geo.name = name
  const mesh = new THREE.Mesh(geo, material)
  mesh.name = name
  root.add(mesh)
}

const exporter = new GLTFExporter()
const glb = await exporter.parseAsync(scene, { binary: true })
writeFileSync(OUT, Buffer.from(glb))
console.log(`wrote ${OUT} (${glb.byteLength} bytes)`)
