/**
 * What a street circuit's surface looks like after three days of running.
 *
 * Vertex colours say what each strip is made of. This draws what has happened to
 * it: rubber where the cars run, skids into the corners, resurfaced patches and
 * their joints, stained concrete against the wall, and the light of the lamps. It
 * is drawn in metres along and across the lap, so it is as sharp a metre from the
 * tyre as it is on the horizon, and costs no texture.
 */

import * as THREE from 'three'
import type { TrackData } from '../track/spline'
import { LAMP_GLSL, NOISE_GLSL } from './lampLight'
import { asphaltRelief, surfaceGrain } from './surfaceTexture'

/**
 * Where the rubber goes down, m right of the centreline at each sample.
 *
 * Not a computed racing line: close to the inside where the road bends most, and
 * out wide where it is about to bend or just has.
 */
export function rubberLine(track: TrackData): Float32Array {
  const { samples, spacing } = track
  const count = samples.length
  const average = (values: ArrayLike<number>, metres: number): Float32Array => {
    const reach = Math.max(1, Math.round(metres / spacing))
    const out = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      let sum = 0
      for (let k = -reach; k <= reach; k++) sum += values[(((i + k) % count) + count) % count]!
      out[i] = sum / (reach * 2 + 1)
    }
    return out
  }
  const bend = samples.map((s) => Math.tanh(s.curvature * 70))
  const here = average(bend, 14)
  const around = average(bend, 75)
  const line = average(
    samples.map((_, i) => Math.max(-1, Math.min(1, 1.9 * here[i]! - 1.3 * around[i]!))),
    18,
  )
  return line.map((at, i) => at * Math.max(samples[i]!.width - 1.5, 0))
}

/** @param over Drawn on top of the road: paint, and the pit lane. */
export function roadMaterial(over = false): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    polygonOffset: over,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    vertexColors: true,
    // Multiplies the band colours: the lines stay painted, they stop being flat.
    map: surfaceGrain(),
    normalMap: asphaltRelief(),
    normalScale: new THREE.Vector2(0.17, 0.17),
    roughness: 0.8,
    envMapIntensity: 0.35,
    metalness: 0,
  })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        // Across the road, half its width, the rubber line and the lamps: metres.
        attribute vec4 across;
        // Metres round the lap, then the road's direction as cosine and sine.
        attribute vec3 along;
        varying vec4 vAcross;
        varying vec3 vAlong;
        varying vec3 vRoad;
        `,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        vAcross = across;
        vAlong = along;
        vRoad = position;
        `,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec4 vAcross;
        varying vec3 vAlong;
        varying vec3 vRoad;
        float wear;
        ${NOISE_GLSL}
        ${LAMP_GLSL}
        // A painted or sawn line, never thinner than a pixel.
        float stripe(float distance, float half_) {
          float px = fwidth(distance);
          return falling(half_, half_ + px, abs(distance)) * min(1.0, half_ * 2.0 / max(px, 1e-4));
        }
        `,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        {
          float x = vAcross.x;
          float w = vAcross.y;
          float s = vAlong.x;
          float road = 1.0 - smoothstep(w - 0.03, w + 0.03, abs(x));
          float broad = noise21(vec2(x * 0.45, s * 0.07));
          float fine = noise21(vec2(x * 7.0, s * 0.35));

          // Lanes resurfaced at different times, and the joints between them.
          float third = w * 0.6667;
          float lane = floor((x + w) / third);
          float length_ = 31.0 + lane * 13.0;
          float patch_ = hash21(vec2(lane, floor(s / length_)));
          float joint = max(
            stripe(mod(x + w + third * 0.5, third) - third * 0.5, 0.012),
            stripe(mod(s + length_ * 0.5, length_) - length_ * 0.5, 0.014));
          float tone = (0.86 + 0.2 * patch_) * (0.86 + 0.28 * broad) * (1.0 - 0.22 * joint);

          // Rubber: a broad dark band with the two wheel tracks darker inside it.
          float o = x - vAcross.z;
          float tracks = exp(-pow((abs(o) - 0.78) / 0.34, 2.0));
          wear = road * (0.62 * exp(-o * o / 5.5) + 0.38 * tracks) * (0.62 + 0.55 * fine);
          tone *= 1.0 - 0.42 * wear;

          // Skids, in pairs, here and there.
          float cell = floor(s / 26.0);
          float dice = hash21(vec2(cell, 3.7));
          if (dice > 0.42) {
            float from = hash21(vec2(cell, 9.1)) * 8.0;
            float run = 7.0 + dice * 10.0;
            float at = s - cell * 26.0 - from;
            float drift = vAcross.z + (hash21(vec2(cell, 5.3)) - 0.5) * 3.4 + at * (dice - 0.7) * 0.06;
            float fade = smoothstep(0.0, 2.5, at) * falling(run - 1.5, run, at);
            float skid = stripe(x - drift - 0.78, 0.13) + stripe(x - drift + 0.78, 0.13);
            tone *= 1.0 - 0.42 * road * fade * skid * (0.55 + 0.6 * fine);
          }

          // Beyond the line: poured slabs, stained, with dust and marbles swept
          // off the racing line and a tide mark at the foot of the wall.
          float slab = max(stripe(mod(s, 6.0) - 3.0, 0.012), stripe(abs(x) - w - 1.2, 0.02));
          float stain = noise21(vec2(x * 0.9, s * 0.22)) * noise21(vec2(x * 3.1, s * 1.3));
          float off = (0.74 + 0.5 * stain) * (1.0 - 0.5 * slab) * (0.94 + 0.12 * fine);
          diffuseColor.rgb *= mix(off, tone, road);
          float marbles = step(0.9, noise21(vec2(x, s) * 34.0)) * falling(0.2, 1.6, abs(abs(x) - w + 0.9));
          diffuseColor.rgb *= 1.0 - 0.35 * marbles;
        }
        `,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        // Laid rubber is smoother than the stone it fills.
        float roughnessFactor = roughness - 0.16 * wear;
        `,
      )
      .replace(
        '#include <lights_fragment_end>',
        /* glsl */ `
        #include <lights_fragment_end>
        {
          // The scene is drawn mirrored in x; the road's axes are not.
          vec3 n = inverseTransformDirection(normal, viewMatrix);
          vec3 eye = normalize(vec3(-cameraPosition.x, cameraPosition.yz) - vRoad);
          vec2 cs = vAlong.yz;
          vec3 roadNormal = vec3(-n.x * cs.x - n.z * cs.y, n.y, -n.x * cs.y + n.z * cs.x);
          vec3 roadEye = vec3(eye.x * cs.x - eye.z * cs.y, eye.y, eye.x * cs.y + eye.z * cs.x);
          // Far off a stone is smaller than a pixel, and would only sparkle.
          float far = 0.7 + 0.3 * smoothstep(1.0, 9.0, distance(vec3(-cameraPosition.x, cameraPosition.yz), vRoad));
          roadNormal = normalize(mix(roadNormal, vec3(0.0, 1.0, 0.0), far));
          vec3 p = vec3(vAcross.x, 0.0, vAlong.x);
          reflectedLight.directDiffuse +=
            LAMP_COLOUR * diffuseColor.rgb * lampPool(p, roadNormal, vAcross.w) * 0.82;
          reflectedLight.directSpecular +=
            LAMP_COLOUR * lampSheen(p, roadNormal, roadEye, roughnessFactor - 0.16, vAcross.w) * 0.15;
        }
        `,
      )
  }
  return material
}
