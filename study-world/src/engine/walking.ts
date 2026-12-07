import type { ModelKit } from './models.ts';

type Avatar = ReturnType<ModelKit['avatar']>;

export function animateFeet(avatar: Avatar, walked: number, sprinting: boolean, grounded: boolean, reducedMotion: boolean) {
  const cycle = Math.PI * 2 * walked / (sprinting ? 1.5 : 1.15);
  const stride = reducedMotion ? .42 : sprinting ? .74 : .67;
  const lift = reducedMotion ? .055 : .11;
  avatar.legs.forEach((leg, index) => {
    const phase = cycle + index * Math.PI;
    const walking = grounded && walked > 0;
    const swing = walking ? Math.sin(phase) * stride : 0;
    leg.rotation.x = grounded ? swing : (index === 0 ? .36 : -.32);
    leg.position.y = .51 + (walking
      ? .51 * (Math.cos(swing) - 1) + .20 * Math.abs(Math.sin(swing)) + lift * Math.max(0, Math.cos(phase))
      : 0);
  });
}
