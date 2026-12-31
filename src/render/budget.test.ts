/**
 * The performance budget, enforced.
 *
 * CLAUDE.md: "The performance budget below is the one thing that does not bend.
 * Simulation quality that drops the game under 60fps is not a win." It then
 * gives the numbers, 250 draw calls and 500k triangles, and until now nothing
 * checked them, so they were an intention rather than a constraint.
 *
 * This is not a rendering snapshot; it counts geometry, which is arithmetic with
 * a right answer. What it catches is the realistic failure: scenery is exactly
 * the sort of thing that gets added a handful at a time, each addition obviously
 * affordable, until the frame is gone and no single commit is to blame.
 *
 * Instanced meshes count as one draw call and all their instances' triangles,
 * which is how the GPU sees them. Scenery outside the view is not drawn, so it is
 * counted the way the renderer counts it: from a camera behind the car, every forty
 * metres round the lap, and the worst of those views has to fit.
 */

import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { marinaBay } from '../track/circuits/marinaBay'
import { buildCarMesh } from './carMesh'
import { CAR_MODELS } from './cars'
import { buildCity } from './city'
import { buildPaint } from './paint'
import { inRange } from './pieces'
import { buildGridPaint, buildKerbs, buildTrackMesh } from './trackMesh'
import { buildTrackside } from './trackside'

const MAX_DRAW_CALLS = 250
const MAX_TRIANGLES = 500_000

/**
 * Headroom for the grid.
 *
 * M4 puts five AI cars on track. They are the same mesh as the player's, so the
 * scene has to survive six of them — if the static scenery leaves less room than
 * that, the budget is already spent and nobody has noticed yet.
 */
const GRID_SIZE = 6

interface Cost {
  calls: number
  triangles: number
}

interface View {
  frustum: THREE.Frustum
  x: number
  z: number
}

const reach = new THREE.Sphere()

/** @param view Leave out whatever the renderer would, seen from here. */
function measure(objects: THREE.Object3D[], view?: View): Cost {
  let calls = 0
  let triangles = 0
  for (const object of objects) {
    object.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return
      if (view && !inRange(node, view.x, view.z)) return
      if (view && node.frustumCulled) {
        if (node instanceof THREE.InstancedMesh) {
          if (!node.boundingSphere) node.computeBoundingSphere()
          reach.copy(node.boundingSphere!)
        } else {
          if (!node.geometry.boundingSphere) node.geometry.computeBoundingSphere()
          reach.copy(node.geometry.boundingSphere!)
        }
        if (!view.frustum.intersectsSphere(reach)) return
      }
      calls++
      const geometry = node.geometry
      const vertices = geometry.index
        ? geometry.index.count
        : geometry.getAttribute('position').count
      const instances = node instanceof THREE.InstancedMesh ? node.count : 1
      triangles += (vertices / 3) * instances
    })
  }
  return { calls, triangles }
}

describe('scene budget at Marina Bay', async () => {
  const track = marinaBay()
  const city = buildCity(track)
  const scenery = [
    buildTrackMesh(track),
    buildPaint(track),
    buildKerbs(track),
    buildGridPaint(track),
    ...buildTrackside(track, (x, z) => !city.isTaken(x, z)).objects,
    ...city.objects,
  ]
  const models = await Promise.all(Object.values(CAR_MODELS).map((load) => load()))
  const cars = models.map((model) => measure([buildCarMesh(model).group]))
  // The dearest of them, six times over.
  const car: Cost = {
    calls: Math.max(...cars.map((each) => each.calls)),
    triangles: Math.max(...cars.map((each) => each.triangles)),
  }

  const camera = new THREE.PerspectiveCamera(80, 16 / 9, 0.1, 4500)
  const views = track.samples
    .filter((_, i) => i % 20 === 0)
    .map((s) => {
      camera.position.set(s.x - Math.sin(s.heading) * 6, 2.5, s.z - Math.cos(s.heading) * 6)
      camera.lookAt(s.x + Math.sin(s.heading) * 20, 1.5, s.z + Math.cos(s.heading) * 20)
      camera.updateMatrixWorld()
      const seen = new THREE.Matrix4().multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      )
      const { x, z } = camera.position
      city.update(x, z, 0)
      return measure(scenery, {
        frustum: new THREE.Frustum().setFromProjectionMatrix(seen),
        x,
        z,
      })
    })
  const worst = (of: keyof Cost): number => Math.max(...views.map((view) => view[of]))

  it('draws a full grid inside the draw-call budget', () => {
    expect(worst('calls') + car.calls * GRID_SIZE).toBeLessThanOrEqual(MAX_DRAW_CALLS)
  })

  it('draws a full grid inside the triangle budget', () => {
    expect(worst('triangles') + car.triangles * GRID_SIZE).toBeLessThanOrEqual(MAX_TRIANGLES)
  })

  it('keeps any one car cheap enough to multiply', () => {
    // The whole point of merging the bodywork by material. If a car ever costs
    // more than this, a grid stops fitting and the cause is here, not in the
    // scenery.
    expect(car.calls).toBeLessThanOrEqual(24)
    expect(car.triangles).toBeLessThanOrEqual(36_000)
  })
})
