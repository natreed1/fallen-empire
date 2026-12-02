/**
 * A new explicit order must drop attackWaveHold. Otherwise releaseAttackWaveHolds
 * treats a dead wave-1 unit as arrived and retargets the reissued order to the old rally.
 *
 * Run: npx tsx scripts/verify-stale-wave-hold.ts
 */
import { releaseAttackWaveHolds } from '../src/lib/siege';
import { withoutStaleMarchHolds } from '../src/lib/garrison';
import type { Unit } from '../src/types/game';

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

function heldUnit(id: string): Unit {
  return {
    id,
    type: 'infantry',
    q: 0,
    r: 0,
    ownerId: 'player_human',
    hp: 10,
    maxHp: 10,
    xp: 0,
    level: 0,
    status: 'moving',
    stance: 'aggressive',
    targetQ: 8,
    targetR: 0,
    nextMoveAt: 0,
    assaulting: true,
    attackWaveHold: {
      waitForUnitIds: ['wave1-dead'],
      cityId: 'enemy-city',
      rallyQ: 2,
      rallyR: 0,
      centerQ: 5,
      centerR: 0,
      attackStyle: 'siege',
    },
  };
}

const hijacked = heldUnit('wave2');
releaseAttackWaveHolds([hijacked], []);
assert(hijacked.targetQ === 2 && hijacked.targetR === 0, 'dead wave-1 releases hold onto the old rally');
assert(hijacked.assaulting === false, 'release clears the new assault flag');
assert(hijacked.siegingCityId === 'enemy-city', 'release restores siege at the old rally');
assert(hijacked.attackWaveHold == null, 'release consumes the hold');

const reissued = withoutStaleMarchHolds(heldUnit('wave2-reissued'));
assert(reissued.attackWaveHold == null, 'new order drops the stale hold');
assert(reissued.targetQ === 8 && reissued.assaulting === true, 'new order target is kept');
const after = { ...reissued };
releaseAttackWaveHolds([after], []);
assert(after.targetQ === 8 && after.targetR === 0, 'release does not retarget a cleared order');
assert(after.assaulting === true, 'assault flag survives the next movement tick');
assert(after.siegingCityId == null, 'stale siege is not restored');

console.log('verify-stale-wave-hold: ok');
