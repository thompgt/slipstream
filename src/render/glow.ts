/**
 * Drawing the frame, with light spilling out of anything brighter than white.
 *
 * At night that spill is most of what makes a lamp look like a lamp instead of a
 * white rectangle. The threshold sits above anything merely lit, so paint and
 * kerbs stay sharp and only emitters glow.
 *
 * Written out by hand and not with three's `EffectComposer`, because of what the
 * composer cost: every pass went through a multisampled target the size of the
 * screen, and on integrated graphics that was more than the whole circuit. The
 * game answered by drawing fewer pixels, and the picture went soft. Here the scene
 * is resolved once, the glow is worked out at a quarter of the size and below,
 * and one last pass puts them together.
 */

import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'

export interface Glow {
  render: () => void
  resize: () => void
  dispose: () => void
}

/** Linear light above which something glows. */
const THRESHOLD = 1.2
const STRENGTH = 0.34
/** Blurred sizes, each half the last, starting at a quarter of the screen. */
const LEVELS = 5

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

/** Four taps, each already an average of four texels: a 4x4 box for the price of 4. */
const DOWN = /* glsl */ `
  uniform sampler2D source;
  uniform vec2 texel;
  uniform float threshold;
  varying vec2 vUv;
  vec3 bright(vec2 at) {
    vec3 c = texture2D(source, at).rgb;
    // Capped, or one pixel of lamp a mile off flashes as it crosses the grid.
    float peak = max(c.r, max(c.g, c.b));
    return min(c * max(peak - threshold, 0.0) / max(peak, 1e-4), vec3(12.0));
  }
  void main() {
    vec3 sum = bright(vUv + texel) + bright(vUv - texel)
      + bright(vUv + vec2(texel.x, -texel.y)) + bright(vUv + vec2(-texel.x, texel.y));
    gl_FragColor = vec4(sum * 0.25, 1.0);
  }
`

/** Back up a size: a tent over the smaller one, added to what is there. */
const UP = /* glsl */ `
  uniform sampler2D source;
  uniform vec2 texel;
  varying vec2 vUv;
  void main() {
    vec3 sum = texture2D(source, vUv).rgb * 4.0;
    for (int i = 0; i < 4; i++) {
      vec2 way = i == 0 ? vec2(1.0, 0.0) : i == 1 ? vec2(-1.0, 0.0) : i == 2 ? vec2(0.0, 1.0) : vec2(0.0, -1.0);
      sum += texture2D(source, vUv + way * texel).rgb * 2.0;
      sum += texture2D(source, vUv + (way + way.yx * vec2(1.0, -1.0)) * texel).rgb;
    }
    gl_FragColor = vec4(sum / 16.0, 1.0);
  }
`

const FINISH = /* glsl */ `
  uniform sampler2D source;
  uniform sampler2D glow;
  uniform vec2 texel;
  uniform float strength;
  uniform float sharpness;
  varying vec2 vUv;
  // Bright pixels count for less, so a lamp does not grow a dark ring.
  vec3 squash(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); }
  void main() {
    vec3 c = squash(texture2D(source, vUv).rgb);
    vec3 n = squash(texture2D(source, vUv + vec2(0.0, texel.y)).rgb);
    vec3 s = squash(texture2D(source, vUv - vec2(0.0, texel.y)).rgb);
    vec3 e = squash(texture2D(source, vUv + vec2(texel.x, 0.0)).rgb);
    vec3 w = squash(texture2D(source, vUv - vec2(texel.x, 0.0)).rgb);
    // Never past the brightest or darkest neighbour: crisper, but no halos.
    vec3 low = min(c, min(min(n, s), min(e, w)));
    vec3 high = max(c, max(max(n, s), max(e, w)));
    c = clamp(c + (c - (n + s + e + w) * 0.25) * sharpness, low, high);
    c /= max(1.0 - max(c.r, max(c.g, c.b)), 1e-3);
    gl_FragColor = vec4(c + texture2D(glow, vUv).rgb * strength, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function createGlow(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
): Glow {
  const size = new THREE.Vector2()
  const options = {
    // Eleven bits a channel and no alpha: brighter than white still fits, in half
    // the memory of half floats. On integrated graphics that is most of the frame.
    type: THREE.UnsignedInt101111Type,
    format: THREE.RGBFormat,
    depthBuffer: false,
  } as const
  const frame = new THREE.WebGLRenderTarget(1, 1, { ...options, depthBuffer: true, samples: 4 })
  const levels = Array.from({ length: LEVELS }, () => new THREE.WebGLRenderTarget(1, 1, options))

  const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
    new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader,
      uniforms: { source: { value: null }, texel: { value: new THREE.Vector2() }, ...uniforms },
      depthTest: false,
      depthWrite: false,
    })
  const down = pass(DOWN, { threshold: { value: 0 } })
  const up = pass(UP, {})
  up.blending = THREE.AdditiveBlending
  const finish = pass(FINISH, {
    glow: { value: levels[0]!.texture },
    strength: { value: STRENGTH },
    sharpness: { value: 0.5 },
  })
  const quad = new FullScreenQuad()

  const draw = (
    material: THREE.ShaderMaterial,
    from: THREE.WebGLRenderTarget,
    to: THREE.WebGLRenderTarget | null,
  ): void => {
    material.uniforms.source!.value = from.texture
    ;(material.uniforms.texel!.value as THREE.Vector2).set(1 / from.width, 1 / from.height)
    quad.material = material
    renderer.setRenderTarget(to)
    quad.render(renderer)
  }

  const resize = (): void => {
    renderer.getDrawingBufferSize(size)
    frame.setSize(size.x, size.y)
    levels.forEach((level, i) => {
      const shrink = 4 * 2 ** i
      level.setSize(
        Math.max(1, Math.ceil(size.x / shrink)),
        Math.max(1, Math.ceil(size.y / shrink)),
      )
    })
  }
  resize()

  return {
    render() {
      renderer.setRenderTarget(frame)
      renderer.render(scene, camera)
      const clear = renderer.autoClear
      renderer.autoClear = false
      down.uniforms.threshold!.value = THRESHOLD
      draw(down, frame, levels[0]!)
      down.uniforms.threshold!.value = 0
      for (let i = 1; i < LEVELS; i++) draw(down, levels[i - 1]!, levels[i]!)
      for (let i = LEVELS - 1; i > 0; i--) draw(up, levels[i]!, levels[i - 1]!)
      draw(finish, frame, null)
      renderer.autoClear = clear
    },
    resize,
    dispose() {
      for (const target of [frame, ...levels]) target.dispose()
      for (const material of [down, up, finish]) material.dispose()
      quad.dispose()
    },
  }
}
