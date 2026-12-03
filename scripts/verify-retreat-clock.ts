/**
 * Retreat orders are scheduled on simTimeMs. A wall-clock stamp never elapses
 * inside movementTick, and auto-chase must not replace the flee step.
 *
 * Run: npx tsx scripts/verify-retreat-clock.ts
 */
import { getVolleyFireBonus } from '../src/lib/combat';
import { movementTick, stampRetreatOrder } from '../src/lib/military';
import { RETREAT_DELAY_MS, tileKey, type Tile, type Unit } from '../src/types/game';

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

function plains(q: number, r: number): Tile {
  return {
    q,
    r,
    biome: 'plains',
    elevation: 0,
    height: 0,
    hasRoad: false,
    hasRuins: false,
    hasVillage: false,
    isProvinceCenter: false,
    hasQuarryDeposit: false,
    hasMineDeposit: false,
    hasAncientCity: false,
    hasGoldMineDeposit: false,
    hasWoodDeposit: false,
    isIsland: false,
  };
}

function infantry(partial: Partial<Unit> & Pick<Unit, 'id' | 'ownerId' | 'q' | 'r'>): Unit {
  return {
    type: 'infantry',
    hp: 10,
    maxHp: 10,
    xp: 0,
    level: 0,
    status: 'idle',
    stance: 'aggressive',
    nextMoveAt: 0,
    ...partial,
  };
}

function landAroundOrigin(): Map<string, Tile> {
  const tiles = new Map<string, Tile>();
  for (const [q, r] of [
    [0, 0],
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, -1],
    [-1, 1],
  ] as const) {
    const t = plains(q, r);
    tiles.set(tileKey(q, r), t);
  }
  return tiles;
}

const tiles = landAroundOrigin();

// Wall-clock retreatAt is still in the future for the whole match.
const stuck = infantry({
  id: 'stuck',
  ownerId: 'player_human',
  q: 0,
  r: 0,
  retreatAt: Date.now() + RETREAT_DELAY_MS,
});
movementTick([stuck], [], tiles, [], [], 5_000);
assert(stuck.q === 0 && stuck.r === 0, 'wall-clock retreatAt must not move on the sim clock');
assert(stuck.retreatAt != null, 'wall-clock retreat stays pending');

// Sim-clock stamp elapses after RETREAT_DELAY_MS of sim time, and the unit steps off the enemy.
const enemy = infantry({ id: 'enemy', ownerId: 'player_ai', q: 1, r: 0 });
const fleeing = infantry({
  id: 'flee',
  ownerId: 'player_human',
  q: 0,
  r: 0,
  retaliateUnitId: enemy.id,
  attackWaveHold: {
    waitForUnitIds: ['wave1'],
    cityId: 'c',
    rallyQ: 4,
    rallyR: 0,
    centerQ: 5,
    centerR: 0,
    attackStyle: 'siege',
  },
});
stampRetreatOrder(fleeing, 1_000);
assert(fleeing.retreatAt === 1_000 + RETREAT_DELAY_MS, 'retreat is simTimeMs + delay');
assert(fleeing.retaliateUnitId == null, 'issuing retreat clears auto-chase');
assert(fleeing.attackWaveHold == null, 'issuing retreat clears siege wave hold');

movementTick([fleeing, enemy], [], tiles, [], [], 1_000 + RETREAT_DELAY_MS);
assert(fleeing.retreatAt == null, 'elapsed sim retreat clears the timer');
assert(fleeing.q !== 0 || fleeing.r !== 0, 'elapsed sim retreat steps off the hex');
assert(!(fleeing.q === 1 && fleeing.r === 0), 'retreat does not step onto the enemy');
assert(fleeing.retaliateUnitId == null, 'executing retreat does not restore auto-chase');

// An in-progress march is not rewritten to the shooter.
const marcher = infantry({
  id: 'march',
  ownerId: 'player_human',
  q: 0,
  r: 0,
  status: 'moving',
  targetQ: 0,
  targetR: -1,
  nextMoveAt: 99_000,
  retaliateUnitId: enemy.id,
});
const shooter = infantry({ id: enemy.id, ownerId: 'player_ai', q: 1, r: 0 });
movementTick([marcher, shooter], [], tiles, [], [], 1_000);
assert(marcher.targetQ === 0 && marcher.targetR === -1, 'auto-chase must not replace an explicit march');
assert(marcher.q === 0 && marcher.r === 0, 'march still waiting on nextMoveAt stays put');

// Idle units still chase.
const idle = infantry({
  id: 'idle',
  ownerId: 'player_human',
  q: 0,
  r: 0,
  retaliateUnitId: shooter.id,
});
movementTick([idle, shooter], [], tiles, [], [], 1_000);
assert(idle.targetQ === shooter.q && idle.targetR === shooter.r, 'idle unit still auto-chases');
assert(idle.status === 'moving', 'auto-chase starts a march');

// Volley damage follows the same clock combat already passes in (simTimeMs).
const volley = infantry({
  id: 'volley',
  ownerId: 'player_human',
  q: 0,
  r: 0,
  type: 'ranged',
  abilityActive: true,
  abilityActiveUntil: 4_000,
});
assert(getVolleyFireBonus(volley, 1_000) === 1.5, 'volley is active before its sim expiry');
assert(getVolleyFireBonus(volley, 4_001) === 1, 'volley expires once sim time passes abilityActiveUntil');
const wallClockVolley = infantry({
  id: 'volley-wall',
  ownerId: 'player_human',
  q: 0,
  r: 0,
  type: 'ranged',
  abilityActive: true,
  abilityActiveUntil: Date.now() + 3_000,
});
assert(
  getVolleyFireBonus(wallClockVolley, 5_000) === 1.5,
  'a wall-clock ability stamp never expires against sim time',
);

console.log('verify-retreat-clock: ok');
