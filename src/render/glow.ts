/**
 * Drawing the frame, with light spilling out of anything brighter than white.
 *
 * At night that spill is most of what makes a lamp look like a lamp instead of a
 * white rectangle. The threshold sits above anything merely lit, so paint and
 * kerbs stay sharp and only emitters glow.
 */

import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'

export interface Glow {
  render: () => void
  resize: () => void
  dispose: () => void
}

export function createGlow(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
): Glow {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2())
  const target = new THREE.WebGLRenderTarget(size.x, size.y, {
    // Eleven bits a channel and no alpha: brighter than white still fits, in half
    // the memory of half floats. On integrated graphics that is most of the frame.
    type: THREE.UnsignedInt101111Type,
    format: THREE.RGBFormat,
    samples: 4,
  })
  const composer = new EffectComposer(renderer, target)
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.32, 0.55, 1.2)
  // The composer hands every pass the full size. A blur has no use for it.
  const fullSize = bloom.setSize.bind(bloom)
  bloom.setSize = (width, height) => fullSize(width / 2, height / 2)
  composer.addPass(new RenderPass(scene, camera))
  composer.addPass(bloom)
  composer.addPass(new OutputPass())

  return {
    render: () => composer.render(),
    resize() {
      composer.setPixelRatio(renderer.getPixelRatio())
      composer.setSize(window.innerWidth, window.innerHeight)
    },
    dispose() {
      bloom.dispose()
      composer.dispose()
      target.dispose()
    },
  }
}
