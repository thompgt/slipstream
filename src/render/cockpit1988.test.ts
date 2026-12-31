/** The hands, not the looks: one of them has to let go of the wheel to change gear. */

import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { createCar } from '../core/world'
import { buildCockpit1988 } from './cockpit1988'

describe('changing gear by lever', () => {
  /** How far the right wrist, the far end of the last arm, is from where it began. */
  const wristOf = (cockpit: ReturnType<typeof buildCockpit1988>, side: number): THREE.Vector3 => {
    const arm = cockpit.group.children.filter((child) => child.scale.z !== 1)[side]!
    arm.updateMatrixWorld(true)
    return new THREE.Vector3(0, 0, 1).applyMatrix4(arm.matrixWorld)
  }
  const cockpit = buildCockpit1988()
  const car = createCar(0, true)
  const run = (seconds: number): void => {
    for (let i = 0; i < seconds * 60; i++) cockpit.update(car, 1 / 60)
  }
  run(0.1)
  const [left, right] = [wristOf(cockpit, 0), wristOf(cockpit, 1)]

  it('takes the right hand to the lever and leaves the left on the wheel', () => {
    car.shiftTimer = 0.1
    run(0.2)
    expect(wristOf(cockpit, 1).distanceTo(right)).toBeGreaterThan(0.08)
    expect(wristOf(cockpit, 0).distanceTo(left)).toBeLessThan(1e-6)
  })

  it('brings it back', () => {
    car.shiftTimer = 0
    run(1)
    expect(wristOf(cockpit, 1).distanceTo(right)).toBeLessThan(0.001)
  })
})
