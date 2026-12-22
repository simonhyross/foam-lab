// Keeps the 3D subject centred in whatever part of the screen the controls leave free.
import { MathUtils } from "three";

export const view = { W: 1, H: 1, free: { x: 0, y: 0, w: 1, h: 1 } };

// Aims the camera's centre at the free area and returns how far back it must stand to fit `fit`.
export function frame(camera, fit) {
  const { W, H } = view, u = camera.userData, k = u.size === W + "x" + H ? .14 : 1;   // glide when the controls change size, jump on resize
  u.size = W + "x" + H; u.free ??= { ...view.free };
  for (const a in view.free) u.free[a] += (view.free[a] - u.free[a]) * k;
  const free = u.free, cx = free.x + free.w / 2, cy = free.y + free.h / 2;
  if (camera.aspect !== W / H) camera.aspect = W / H;
  camera.setViewOffset(W, H, W / 2 - cx, H / 2 - cy, W, H);
  const unitsPerPx = Math.max(fit.h / free.h, fit.w / free.w);
  return unitsPerPx * H / (2 * Math.tan(MathUtils.degToRad(camera.fov / 2)));
}
