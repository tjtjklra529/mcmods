'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const {hearthTip, resolve} = require('../assets/install.js');
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
const data = JSON.parse(read('../install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const {files, cores} = data.hearth;
assert.deepEqual(data.hearth, JSON.parse(read('hearth.json')));
const sets = type => Object.keys(files).filter(k => files[k][0] === type);
const singles = sets('standalone'), main = sets('complete'), packs = sets('atelier'), base = sets('core');
assert.deepEqual([singles.length, main.length, packs.length, base.length], [40,76,7,48]);
let accepted = 0, rejected = 0, named = 0, plans = 0;
const check = (tip, file, core = null) => {
  const [, , mode, risk] = files[file];
  assert.equal(tip.file, file);
  assert.equal(tip.core, core);
  assert.equal(tip.mode, mode);
  assert.equal(tip.risk, core ? files[core][3] : risk);
  assert.equal(tip.url, 'https://wiki.mcmods.esmp.app/mods/grand-workshop-hearthworks/?hearth=' + file +
    (core ? '&core=' + core : '') + '#try-a-hearthworks-recipe');
  assert.equal(tip.text.includes('all four designs'), mode === 'shapeless');
  assert.equal(tip.text.includes('renamed furnaces'), tip.risk === true);
  assert.equal(tip.text.includes('Check your Core file'), tip.risk === null);
};
for (const file of singles) {
  check(hearthTip(data,[file]),file);
  for (const core of base) {
    const tip = hearthTip(data, new Set([+core, +file]));
    if (files[core][1] !== files[file][1]) {assert.equal(tip,null); continue;}
    if (!cores[file].includes(+core)) {assert.equal(tip,null); rejected++; continue;}
    check(tip,file,core);
    accepted++;
    if (tip.risk) named++;
  }
}
assert.deepEqual([accepted,rejected,named],[91,11,45]);
for (const file of main) {
  check(hearthTip(data,[file, +file]), file);
  for (const other of [...singles,...base,...main]) {
    if (file !== other) assert.equal(hearthTip(data,[file,other]),null);
  }
}
for (const id of base) assert.equal(hearthTip(data,[+id]),null);
for (const item of data.atelier) check(hearthTip(data,item.files,item.id),String(item.id));
for (const [pair, choices] of Object.entries(data.rows)) {
  for (const edition of ['grand-workshop-complete','grand-workshop-hearthworks']) {
    if (!choices[edition]) continue;
    const ids = resolve(data,pair,[edition]).mods.map(m=>m.id);
    check(hearthTip(data,ids),String(choices[edition]),edition.endsWith('complete') ? null : String(choices['grand-workshop-core']));
    plans++;
  }
}
assert.equal(plans,44);
assert.equal(hearthTip(data,[9966971,9983898]),null);
assert.equal(hearthTip(data,[8910554,8907285]),null);
assert.equal(hearthTip(data,[8910554],9978345),null);
assert.equal(hearthTip(data,[9972697,9854559,9364761]),null);
console.log('Hearthworks', {plans,accepted,rejected,named});
