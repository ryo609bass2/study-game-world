import { ModelKit } from '../src/engine/models.ts';
import { animateFeet } from '../src/engine/walking.ts';
import { defaultAvatar } from '../src/app/avatar.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { avatarRadius, groundAt, movement, overlapsAvatar, recoverPosition, stepAround } from '../src/worlds/geometry.ts';
import { maps } from '../src/worlds/maps.ts';

test('P1: 斜め移動とフレーム差を制限し建築をすり抜けない', () => {
  const d = movement(1, 1, 0, 4, 1);
  assert.ok(Math.abs(Math.hypot(d.x, d.z) - .2) < 1e-8);
  assert.deepEqual(stepAround({ x: -.4, z: 0 }, { x: .2, z: .1 }, [{ x: 0, z: 0, width: 2, depth: 2 }]), { x: -.3, z: .1 });
});
test('P1: 島の外縁に着地面がなく安全スポーンに着地面がある', () => {
  const { platforms, spawn } = maps.home;
  assert.equal(groundAt({ x: 24, z: 0 }, platforms, 0), -Infinity);
  assert.equal(groundAt(spawn, platforms, 0), 0);
});

test('薄い建物へ走り込んでも壁の手前で止まり、沿う方向には移動できる', () => {
  const wall = { x: 0, z: -2, width: .04, depth: 4 };
  const start = { x: -1, z: 0 };
  const result = stepAround(start, { x: 3, z: .6 }, [wall], avatarRadius);
  assert.deepEqual(result, { x: -avatarRadius, z: .6 });
  assert.equal(overlapsAvatar(wall, result), false);
  assert.deepEqual(stepAround(result, { x: .2, z: 0 }, [wall], avatarRadius), result);
});

test('接触判定を外さず、既に重なった位置を近くの空き地へ戻す', () => {
  const house = { x: -2, z: 4, width: 4, depth: 4 };
  const player = { x: 0, z: 7.75 };
  const { platforms, spawn } = maps.home;
  assert.equal(overlapsAvatar(house, player), true);
  const recovered = recoverPosition(player, spawn, [house], platforms);
  assert.deepEqual(recovered, { x: 0, z: 8 + avatarRadius });
  assert.equal(overlapsAvatar(house, recovered), false);
  assert.deepEqual(stepAround(recovered, { x: 0, z: -1 }, [house], avatarRadius), recovered);
});

test('足が交互に前へ出て、停止すると両足が地面に戻る', () => {
  const kit = new ModelKit();
  try {
    const avatar = kit.avatar(defaultAvatar);
    const [left, right] = avatar.legs;
    animateFeet(avatar, .22, false, true, false);
    assert.ok(left.rotation.x > .5 && right.rotation.x < -.5);
    assert.ok(left.position.y > right.position.y);
    animateFeet(avatar, .82, false, true, false);
    assert.ok(left.rotation.x < -.5 && right.rotation.x > .5);
    animateFeet(avatar, .22, false, true, true);
    assert.ok(left.rotation.x > .3);
    animateFeet(avatar, 0, false, true, false);
    assert.deepEqual([left.rotation.x, right.rotation.x, left.position.y, right.position.y], [0, 0, .51, .51]);
  } finally { kit.dispose(); }
});
