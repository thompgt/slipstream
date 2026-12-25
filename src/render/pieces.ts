/**
 * Cutting lap-long instanced meshes into pieces the camera can skip.
 *
 * One mesh holding every tree on the lap is one draw call and also every tree on the
 * lap, every frame, most of them behind the car. Cut into squares a few hundred metres
 * across, only the ones ahead are drawn.
 */

import * as THREE from 'three'

/** Edge of a square, m. */
const SQUARE = 500

/**
 * @param range Metres past which a piece is not drawn at all: where what it is made of
 * has become smaller than a pixel.
 */
export function inPieces(
  whole: THREE.InstancedMesh,
  { square = SQUARE, range = Infinity } = {},
): THREE.InstancedMesh[] {
  const squares = new Map<string, number[]>()
  const matrix = new THREE.Matrix4()
  for (let i = 0; i < whole.count; i++) {
    whole.getMatrixAt(i, matrix)
    const key = [12, 14].map((k) => Math.floor(matrix.elements[k]! / square)).join()
    const members = squares.get(key)
    if (members) members.push(i)
    else squares.set(key, [i])
  }

  return [...squares.values()].map((members) => {
    // The shape is shared; only what differs from one instance to the next is split.
    const geometry = new THREE.BufferGeometry()
    geometry.setIndex(whole.geometry.getIndex())
    for (const [name, attribute] of Object.entries(whole.geometry.attributes)) {
      geometry.setAttribute(
        name,
        attribute instanceof THREE.InstancedBufferAttribute ? pick(attribute, members) : attribute,
      )
    }
    const piece = new THREE.InstancedMesh(geometry, whole.material, members.length)
    piece.instanceMatrix = pick(whole.instanceMatrix, members)
    if (whole.instanceColor) piece.instanceColor = pick(whole.instanceColor, members)
    piece.name = whole.name
    piece.castShadow = whole.castShadow
    piece.receiveShadow = whole.receiveShadow
    piece.computeBoundingSphere()
    return limited(piece, range)
  })
}

export const limited = <T extends THREE.Mesh>(mesh: T, range: number): T => {
  if (range < Infinity) mesh.userData.range = range
  return mesh
}

const boundsOf = (mesh: THREE.Mesh): THREE.Sphere => {
  if (mesh instanceof THREE.InstancedMesh) {
    if (!mesh.boundingSphere) mesh.computeBoundingSphere()
    return mesh.boundingSphere!
  }
  if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere()
  return mesh.geometry.boundingSphere!
}

/** Is this near enough to `x`, `z` to be worth drawing? */
export function inRange(mesh: THREE.Mesh, x: number, z: number): boolean {
  const range = mesh.userData.range as number | undefined
  if (range === undefined) return true
  const { center, radius } = boundsOf(mesh)
  return Math.hypot(center.x - x, center.z - z) - radius < range
}

function pick(
  from: THREE.InstancedBufferAttribute,
  members: number[],
): THREE.InstancedBufferAttribute {
  const size = from.itemSize
  const values = new Float32Array(members.length * size)
  members.forEach((member, i) => {
    for (let k = 0; k < size; k++) values[i * size + k] = from.array[member * size + k]!
  })
  return new THREE.InstancedBufferAttribute(values, size)
}
