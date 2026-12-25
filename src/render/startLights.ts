/**
 * The start lights.
 *
 * Five housings hang from a gantry past the line, four lamps in each, hooded so that
 * they show against the floodlights. The lower pairs come on a column at a time, one a
 * second, hold, and go out together: that is the start. Nothing holds the car here or
 * looks for a jump start. They are a signal, as the rest of `render/` is.
 */

import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export const COLUMNS = 5
/** Seconds before the first column, between columns, and with all five lit. */
const SEQUENCE = { wait: 1, step: 1, hold: 1.4 } as const

/** How many columns are lit, `seconds` after the car is put on the line. */
export function columnsLit(seconds: number): number {
  const on = Math.floor((seconds - SEQUENCE.wait) / SEQUENCE.step) + 1
  if (on < 1) return 0
  const out = SEQUENCE.wait + (COLUMNS - 1) * SEQUENCE.step + SEQUENCE.hold
  return seconds >= out ? 0 : Math.min(on, COLUMNS)
}

const PITCH = 0.78
/** Heights of the lamps, m above the road. The lower two rows are the start. */
const ROWS = [5.05, 5.45, 5.95, 6.35] as const
const RADIUS = 0.15

export interface StartLights {
  objects: THREE.Mesh[]
  /** Light the first `lit` columns. */
  show: (lit: number) => void
}

/** Built facing -z, at the car coming to the line; `put` moves a part to its place. */
export function buildStartLights(
  put: (part: THREE.BufferGeometry) => THREE.BufferGeometry,
): StartLights {
  const cases: THREE.BufferGeometry[] = []
  const lenses: THREE.BufferGeometry[] = []
  for (let c = 0; c < COLUMNS; c++) {
    const x = (c - (COLUMNS - 1) / 2) * PITCH
    cases.push(new THREE.BoxGeometry(0.52, 1.95, 0.26).translate(x, 5.7, 0))
    // Its bracket, up to the truss.
    cases.push(new THREE.BoxGeometry(0.09, 0.5, 0.09).translate(x, 6.88, 0))
    ROWS.forEach((y, row) => {
      // The hood: the top two thirds of a tube, so it shades without hiding.
      cases.push(
        new THREE.CylinderGeometry(
          RADIUS + 0.035,
          RADIUS + 0.035,
          0.3,
          12,
          1,
          true,
          -Math.PI * 0.67,
          Math.PI * 1.34,
        )
          .rotateX(-Math.PI / 2)
          .rotateZ(Math.PI)
          .translate(x, y, -0.27),
      )
      const lens = new THREE.SphereGeometry(RADIUS, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2)
        .scale(1, 0.45, 1)
        .rotateX(-Math.PI / 2)
        .translate(x, y, -0.13)
      const count = lens.getAttribute('position').count
      // Which column this lamp belongs to, or none for the upper pairs.
      const column = new Float32Array(count).fill(row < 2 ? c + 1 : 99)
      lens.setAttribute('column', new THREE.BufferAttribute(column, 1))
      lenses.push(lens)
    })
  }

  const lit: THREE.IUniform<number> = { value: 0 }
  const glass = new THREE.MeshStandardMaterial({ color: 0x3a0705, roughness: 0.18 })
  glass.onBeforeCompile = (shader) => {
    shader.uniforms.lit = lit
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\n attribute float column; uniform float lit; varying float vLit; varying float vDome;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n vLit = step(column, lit + 0.5); vDome = uv.y;',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n varying float vLit; varying float vDome;')
      .replace(
        '#include <emissivemap_fragment>',
        // Hottest in the middle, where the lamp is behind the glass.
        '#include <emissivemap_fragment>\n totalEmissiveRadiance += vLit * mix(vec3(3.0, 0.05, 0.02), vec3(9.0, 0.7, 0.4), smoothstep(0.1, 1.0, vDome));',
      )
  }
  const black = new THREE.Mesh(
    put(mergeGeometries(cases)),
    new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.55, side: THREE.DoubleSide }),
  )
  black.name = 'startLightCases'
  const lamps = new THREE.Mesh(put(mergeGeometries(lenses)), glass)
  lamps.name = 'startLights'
  return {
    objects: [black, lamps],
    show(columns) {
      lit.value = columns
    },
  }
}
