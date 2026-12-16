import * as THREE from 'three';
import { createJet } from '../../../../features/assets/models/jetModel';

// Soft round glow texture used for engine flames and wingtip lights.
export function glowTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, inner);
  grd.addColorStop(0.25, inner.replace(/[\d.]+\)$/, '0.6)'));
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * The player's jet (features/assets/models/jetModel.ts). Nose points down -Z.
 * Returns { group, body, setThrust(0..1), update(t) }.
 */
export function buildShip() {
  const group = new THREE.Group();
  const jet = createJet({ scale: 1.2, exhaustLight: true });
  const body = jet.group; // gets visual bank/wobble on top of the flight attitude
  group.add(body);

  let thrust = 0.4;
  return {
    group,
    body,
    setThrust(v) { thrust = v; },
    // thrust 0.45 is cruise, 1 is boost: map onto the jet's 0 idle / 1 cruise / 2 afterburner
    update(t) { jet.update(t, Math.min(2, thrust / 0.45)); },
  };
}
