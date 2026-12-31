/**
 * The driver's own view: a camera behind the visor.
 *
 * A camera bolted at eye height is not a point of view. What makes one is that a
 * head is on a neck. It gets thrown outwards in a corner and forwards on the
 * brakes, it looks where the car is going to be, and it keeps itself level while
 * the car leans under it. And there is a helmet round it, with an edge you can see.
 */

import * as THREE from 'three'
import type { Car } from '../core/world'
import type { CameraRig } from './cameras'
import type { CarModel } from './carKit'
import { approach } from './carMotion'
import { LAMP_SPACING } from './lampLight'

/** Aim, as a drop over the distance ahead. Low enough to keep the dash in view. */
const AIM = { drop: 1.35, distance: 14 }

const NECK = {
  /** Metres of travel per g, and the most the shoulders allow. */
  sway: 0.0075,
  nod: 0.0065,
  limit: 0.032,
  /** Radians of head tilt per g, away from the corner. */
  lean: 0.011,
  /** Radians the eyes lead by, per rad/s of turning. */
  lead: 0.24,
  leadLimit: 0.26,
  /** 1/s. Looking is slower than being thrown about. */
  bodyRate: 9,
  lookRate: 4.5,
} as const

export interface Head {
  rig: CameraRig
  /** Move the head for this frame and return where it is looking from. */
  update: (car: Car, dt: number) => CameraRig
  /** Add the head's own tilt to an up vector, about the way the car points. */
  tilt: (up: THREE.Vector3, heading: number) => void
}

const limit = (value: number, most: number): number => Math.min(Math.max(value, -most), most)

/** @param at The driver's eyes, sitting still. */
export function createHead(at: CarModel['eye']): Head {
  const eye: [number, number, number] = [at.x, at.y, at.z]
  const look: [number, number, number] = [0, at.y - AIM.drop, AIM.distance]
  const rig: CameraRig = {
    view: 'cockpit',
    label: 'helmet',
    eye,
    look,
    stiffness: null,
    sprung: true,
    baseFov: 62,
    fovGain: 7,
    fovSpeed: 85,
    // A helmet damps more than a camera mount does.
    shake: 0.3,
  }
  let sway = 0
  let nod = 0
  let lean = 0
  let lead = 0
  const axis = new THREE.Vector3()

  return {
    rig,
    update(car, dt) {
      const { lateralG, longitudinalG } = car.telemetry
      // Thrown the other way from the acceleration, as anything loose would be.
      sway = approach(sway, limit(-lateralG * NECK.sway, NECK.limit), NECK.bodyRate, dt)
      nod = approach(nod, limit(-longitudinalG * NECK.nod, NECK.limit), NECK.bodyRate, dt)
      lean = approach(lean, lateralG * NECK.lean, NECK.bodyRate, dt)
      // Turning on the spot is not cornering, and neither is a spin.
      const cornering = car.telemetry.speed > 8 ? car.yawRate : 0
      lead = approach(lead, limit(cornering * NECK.lead, NECK.leadLimit), NECK.lookRate, dt)

      eye[0] = at.x + sway
      eye[1] = at.y - Math.abs(nod) * 0.35
      eye[2] = at.z + nod
      look[0] = eye[0] + Math.sin(lead) * AIM.distance
      look[1] = eye[1] - AIM.drop - nod * 9
      look[2] = eye[2] + Math.cos(lead) * AIM.distance
      return rig
    },
    tilt(up, heading) {
      axis.set(Math.sin(heading), 0, Math.cos(heading))
      up.applyAxisAngle(axis, lean)
    },
  }
}

/**
 * The helmet's edge and the visor's own colour, over the whole picture.
 *
 * Drawn as one rectangle in screen space rather than as geometry round the camera,
 * because the edge has to be out of focus, as anything a few centimetres from an
 * eye is.
 */
export function buildVisor(colours: CarModel['visor']): {
  mesh: THREE.Mesh
  update: (car: Car, dt: number) => void
  dispose: () => void
} {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      shift: { value: new THREE.Vector2() },
      travel: { value: 0 },
      pace: { value: 0 },
      bandColour: { value: new THREE.Vector3(...colours.band) },
      lineColour: { value: new THREE.Vector3(...colours.line) },
    },
    vertexShader: /* glsl */ `
      varying vec2 p;
      void main() {
        p = position.xy;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 p;
      uniform vec2 shift;
      uniform float travel;
      uniform float pace;
      uniform vec3 bandColour;
      uniform vec3 lineColour;

      void main() {
        vec2 q = p - shift;
        // The opening: nearly flat across the top, rounder at the bottom corners.
        vec2 span = vec2(1.06, q.y > 0.0 ? 0.95 : 1.04);
        float n = q.y > 0.0 ? 3.6 : 3.0;
        float d = pow(pow(abs(q.x) / span.x, n) + pow(abs(q.y) / span.y, n), 1.0 / n);

        // Lining, then the rubber seal catching a little light along its lip.
        float shell = smoothstep(0.972, 1.03, d);
        float lip = smoothstep(0.985, 1.0, d) * (1.0 - smoothstep(1.0, 1.03, d));
        vec3 lining = vec3(0.006, 0.006, 0.008) + vec3(0.05, 0.05, 0.055) * lip;

        // The strip along the top of the visor, in the helmet's own colours.
        float strip = smoothstep(0.895, 0.915, d) * smoothstep(0.15, 0.6, q.y);
        float line = strip * (1.0 - smoothstep(0.918, 0.932, d));
        vec3 band = mix(bandColour, lineColour, line);

        // Floodlights sliding over the outside of the visor as they pass.
        float lamp = fract(travel);
        float arc = q.x * q.x * 0.35 + q.y;
        float glint = exp(-pow((arc - mix(-0.3, 1.5, lamp)) * 5.0, 2.0));
        glint *= 0.016 * pace * smoothstep(0.25, 1.0, abs(q.x));

        vec3 colour = mix(vec3(0.004, 0.006, 0.010), band, strip);
        float alpha = max(0.07 + 0.16 * smoothstep(0.7, 1.0, d), strip * 0.93);
        colour += glint * vec3(1.0, 0.95, 0.85) / max(alpha, 0.07);
        gl_FragColor = vec4(mix(colour, lining, shell), max(alpha, shell));
      }
    `,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
  mesh.frustumCulled = false
  mesh.renderOrder = 1000
  const shift = material.uniforms.shift!.value as THREE.Vector2

  return {
    mesh,
    update(car, dt) {
      const { lateralG, longitudinalG, speed } = car.telemetry
      // The helmet lags the eyes inside it by a few millimetres.
      shift.x = approach(shift.x, limit(lateralG * 0.004, 0.018), 7, dt)
      shift.y = approach(shift.y, limit(longitudinalG * 0.005, 0.022), 7, dt)
      material.uniforms.travel!.value =
        ((material.uniforms.travel!.value as number) + (speed * dt) / LAMP_SPACING) % 1
      material.uniforms.pace!.value = Math.min(speed / 40, 1)
    },
    dispose() {
      mesh.geometry.dispose()
      material.dispose()
    },
  }
}
