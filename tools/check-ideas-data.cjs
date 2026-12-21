// Public IDEAS recipe declarations. Compare every ordered pair of published files.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {status, slots, dynamic, compare} = require('../assets/ideas.js');

const read = file => JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8'));
const digests = read('tools/release-digests.json');
const project = read('catalog.json').projects.find(p => p.id === 1699936);
const ids = project.files.filter(f => f.role === 'Primary').map(f => f.id);
const book = read('assets/ideas-book.json');
const initial = JSON.stringify(book);
assert.equal(ids.length, 47);
assert.deepEqual(new Set(Object.keys(book.files)), new Set(ids.map(String)));
assert.equal(book.sets.length, 17);
assert.equal(book.rows.length, 2318);
const totals = {files: ids.length, sets: book.sets.length, rows: book.rows.length,
  declarations: 0, fixed: 0, dynamic: 0, maps: 0, water: 0, bindles: 0,
  slots: 0, choices: 0, tags: 0, outputs: 0, carry: 0};
const owners = {}, used = new Set(), tables = new Map();

// Classify special recipes by their resource keys and known variable-output rules.
// Map cloning carries a result item even when the number of copies is variable.
function variable(key, rec) {
  if (key === 'ideas:colored_water') {
    totals.water++;
    assert.equal(rec.type, 'ideas:colored_water');
    assert.equal(rec.result, undefined);
    return true;
  }
  if (key.endsWith('_map_cloning')) {
    totals.maps++;
    if (rec.type === 'minecraft:crafting_transmute') {
      assert.equal(rec.add_material_count_to_result, true);
      assert.deepEqual(rec.material_count, {min: 1, max: 8});
      assert.equal(rec.material, 'minecraft:map');
    } else assert.equal(rec.type, 'ideas:explorer_map_cloning');
    return true;
  }
  if (rec.color) {
    totals.bindles++;
    assert.equal(rec.requires, 'carryandquarry');
    assert.equal(rec.type, 'ideas:carry_quarry_bindle_recoloring');
    assert.equal(rec.result, undefined);
    return true;
  }
  return false;
}

// Quantities count ingredient groups. A choice is one slot, not one of each item.
function fixedInputs(r) {
  switch (r.type) {
    case 'minecraft:crafting_shaped': return r.grid.flat().filter(x => x !== null);
    case 'minecraft:crafting_shapeless': return r.ingredients;
    case 'moredyes:recoloring':
    case 'minecraft:crafting_transmute': return [r.input, r.material];
    case 'nemos_woodcutter:woodcutting':
      assert.ok([1, 4, 8].includes(r.inputCount));
      return Array(r.inputCount).fill(r.ingredient);
    case 'minecraft:blasting':
    case 'minecraft:smoking':
    case 'minecraft:smelting':
    case 'ideas:counted_smelting':
    case 'minecraft:stonecutting': return [r.ingredient];
    default: assert.fail('Unexpected fixed serializer ' + r.type);
  }
}

// Include all rule fields. Source provenance and warnings are independent of the recipe.
function canonical(x) {
  if (Array.isArray(x)) return x.map(canonical);
  if (!x || typeof x !== 'object') return x;
  return Object.fromEntries(Object.keys(x).sort().map(k => [k, canonical(x[k])]));
}
const keys = book.rows.map(([id, {also, optional, ...body}]) => JSON.stringify(canonical(body)));
for (const id of ids) {
  const ref = book.files[id];
  assert.equal(ref.sha256, digests[id], String(id));
  assert.match(ref.sha256, /^[a-f0-9]{64}$/);
  const items = new Map();
  for (const index of book.sets[ref.set]) {
    const row = book.rows[index];
    const [key, r, owner] = row;
    assert.ok(!items.has(key), id + ' duplicate ' + key);
    items.set(key, index);
    used.add(index);
    totals.declarations++;
    owners[owner] = (owners[owner] || 0) + 1;
    if (r.requires) {
      totals.carry++;
      assert.equal(r.requires, 'carryandquarry');
    }
    const special = variable(key, r);
    assert.equal(dynamic(row), special, key);
    if (special) {
      totals.dynamic++;
      continue;
    }
    totals.fixed++;
    const expected = fixedInputs(r), actual = slots(r);
    assert.deepEqual(actual, expected, key);
    assert.ok(actual.every(s => typeof s === 'string' && s.length > 0));
    totals.slots += actual.length;
    totals.choices += actual.filter(s => s.includes('|')).length;
    totals.tags += actual.filter(s => s.includes('#')).length;
    totals.outputs += r.result[1];
  }
  tables.set(id, items);
}
assert.equal(used.size, book.rows.length);
assert.deepEqual(owners, {ideas:84176, mo_glass:4576, moreladders:870, moredyes:163,
  ideas_glassworks:6, ideas_farmhand:3, ideas_trailcraft:3});
assert.deepEqual(totals, {files:47, sets:17, rows:2318, declarations:89797, fixed:88841,
  dynamic:956, maps:701, water:47, bindles:208, slots:335477, choices:1551, tags:6797,
  outputs:251902, carry:400});

// Every classification that can occur for one resource key, including either missing side.
const variants = new Map();
for (const [i, [key]] of book.rows.entries()) {
  if (!variants.has(key)) variants.set(key, []);
  variants.get(key).push(i);
}
let decisions = 0;
for (const indexes of variants.values()) {
  for (const i of indexes) {
    const row = book.rows[i];
    assert.equal(status(row, undefined), 'left');
    assert.equal(status(undefined, row), 'right');
    assert.equal(status(row, [row[0], {...row[1], also:['minecraft:air'], optional:true}, 'other']), 'same');
    decisions += 3;
    for (const j of indexes) {
      assert.equal(status(row, book.rows[j]), keys[i] === keys[j] ? 'same' : 'changed', row[0]);
      decisions++;
    }
  }
}

const pairs = {pairs:0, same:0, changed:0, left:0, right:0, identical:0};
for (const [left, a] of tables) for (const [right, b] of tables) {
  let shared = 0, exact = 0;
  for (const [key, index] of a) {
    if (!b.has(key)) continue;
    shared++;
    if (keys[index] === keys[b.get(key)]) exact++;
  }
  const expected = {same:exact, changed:shared-exact, left:a.size-shared, right:b.size-shared};
  assert.deepEqual(compare(book, left, right), expected, left + ' to ' + right);
  for (const s of Object.keys(expected)) pairs[s] += expected[s];
  if (exact === a.size && exact === b.size) pairs.identical++;
  pairs.pairs++;
}
assert.deepEqual(pairs, {pairs:2209, same:4057201, changed:42176, left:121082, right:121082, identical:221});
// The 32 warning-only differences here never change a shared recipe body.
assert.deepEqual(compare(book,9858754,9858587), {same:1946, changed:0, left:112, right:4});
// First snapshot used a separate More Dyes mod. Only eight shared bodies actually changed.
assert.deepEqual(compare(book,9030711,9858587), {same:1844, changed:8, left:0, right:98});
assert.deepEqual(compare(book,9350603,10018497), {same:1863, changed:0, left:0, right:16});
assert.deepEqual(compare(book,9858754,9859202), {same:1833, changed:37, left:188, right:9});
assert.ok(JSON.stringify(book) === initial, 'recipe comparison mutated the input data');
console.log(JSON.stringify({...totals, ...pairs, decisions}));
