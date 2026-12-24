/**
 * Textures drawn with the 2D canvas.
 *
 * Returns null where there is no `document`. The budget and geometry tests build
 * these meshes in Node, and a missing texture changes neither triangles nor draw
 * calls, so the materials simply go without.
 */

import * as THREE from 'three'

export function paintTexture(
  width: number,
  height: number,
  draw: (g: CanvasRenderingContext2D) => void,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const g = canvas.getContext('2d')
  if (!g) return null
  draw(g)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}
