export interface Point { x: number; z: number }
export interface Rect extends Point { width: number; depth: number }
export interface Platform extends Rect { top: number; color: number }

export function contains(area: Rect, point: Point, margin = 0): boolean {
  return point.x >= area.x - margin && point.x < area.x + area.width + margin &&
    point.z >= area.z - margin && point.z < area.z + area.depth + margin;
}

export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x &&
    a.z < b.z + b.depth && a.z + a.depth > b.z;
}

export function movement(x: number, z: number, yaw: number, speed: number, dt: number): Point {
  const length = Math.max(1, Math.hypot(x, z));
  const scale = speed * Math.min(dt, 0.05) / length;
  return { x: (x * Math.cos(yaw) + z * Math.sin(yaw)) * scale, z: (z * Math.cos(yaw) - x * Math.sin(yaw)) * scale };
}

export const avatarRadius = .48;
const collisionTolerance = 1e-7;

export function overlapsAvatar(box: Rect, point: Point, radius = avatarRadius) {
  return point.x > box.x - radius + collisionTolerance &&
    point.x < box.x + box.width + radius - collisionTolerance &&
    point.z > box.z - radius + collisionTolerance &&
    point.z < box.z + box.depth + radius - collisionTolerance;
}

export function stepAround(position: Point, delta: Point, obstacles: Rect[], radius = .3): Point {
  const next = { ...position };
  for (const axis of ['x', 'z'] as const) {
    const move = delta[axis];
    if (!move) continue;
    const cross = axis === 'x' ? 'z' : 'x';
    const extent = axis === 'x' ? 'width' : 'depth';
    const crossExtent = axis === 'x' ? 'depth' : 'width';
    const start = next[axis];
    let end = start + move;
    for (const box of obstacles) {
      if (next[cross] <= box[cross] - radius + collisionTolerance ||
          next[cross] >= box[cross] + box[crossExtent] + radius - collisionTolerance) continue;
      const low = box[axis] - radius;
      const high = box[axis] + box[extent] + radius;
      if (start > low + collisionTolerance && start < high - collisionTolerance) return { ...position };
      if (move > 0 && start <= low + collisionTolerance) end = Math.min(end, low);
      if (move < 0 && start >= high - collisionTolerance) end = Math.max(end, high);
    }
    next[axis] = end;
  }
  return next;
}

export function recoverPosition(position: Point, spawn: Point, obstacles: Rect[], platforms: Platform[]) {
  const intersecting = obstacles.filter(box => overlapsAvatar(box, position));
  if (!intersecting.length) return position;
  const xs = [position.x], zs = [position.z];
  for (const box of intersecting) {
    xs.push(box.x - avatarRadius, box.x + box.width + avatarRadius);
    zs.push(box.z - avatarRadius, box.z + box.depth + avatarRadius);
  }
  let best = spawn, shortest = Infinity;
  for (const x of xs) for (const z of zs) {
    const point = { x, z };
    const distance = Math.hypot(x - position.x, z - position.z);
    if (distance < shortest && platforms.some(platform => contains(platform, point)) &&
        !obstacles.some(box => overlapsAvatar(box, point))) {
      best = point;
      shortest = distance;
    }
  }
  return { ...best };
}

export function groundAt(point: Point, platforms: Platform[], feet: number): number {
  return Math.max(-Infinity, ...platforms.filter(p => p.top <= feet + 0.3 && contains(p, point)).map(p => p.top));
}
