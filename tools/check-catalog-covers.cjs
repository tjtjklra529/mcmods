// Run offline. An approved art change should update the project-specific reference below.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { JSDOM } = require(process.env.MCMODS_JSDOM || 'jsdom');
const dir = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(dir, f));
const origin = 'https://mcmods.esmp.app';
const expected = new Map([
  [
    1720494,
    "carry-quarry",
    "/assets/covers/carry-quarry.png?v=7102386b781c",
    "7102386b781c8ad77690fca20105bae8e6ea64ec8b4623c36da9662656fcb4cb",
    "https://media.forgecdn.net/avatars/2364/606/639342465378525816.png"
  ],
  [
    1762839,
    "cinder-tyrant",
    "/assets/covers/cinder-tyrant.png?v=8d131adbe38a",
    "8d131adbe38a3f93c38dcd3e47ffe4a57bdb5fc7b249b3136182c6aef142ba4f",
    "https://media.forgecdn.net/avatars/2364/605/639342465373647047.png"
  ],
  [
    1823067,
    "cinder-tyrant-server-edition",
    "/assets/covers/cinder-tyrant-server-edition.png?v=858d16e84cf8",
    "858d16e84cf84fbffc322d125b6e84f9ebab88de1b7b31d301ff3b9519d471c0",
    "https://media.forgecdn.net/avatars/2364/650/639342468663480352.png"
  ],
  [
    1700306,
    "grand-workshop",
    "/assets/covers/grand-workshop.png?v=c4664c3610e9",
    "c4664c3610e9604f95cede66796d27ec3cbc55c01311b14cfb0d3b7d0c822561",
    "https://media.forgecdn.net/avatars/2364/598/639342465056127148.png"
  ],
  [
    1700495,
    "grand-workshop-atelier",
    "/assets/covers/grand-workshop-atelier.png?v=ee942ab08748",
    "ee942ab08748d8908bcf15ae6d23ce3ae85e6d40bceb3b1d0cad4076ba4607ec",
    "https://media.forgecdn.net/avatars/2364/604/639342465369677142.png"
  ],
  [
    1700322,
    "grand-workshop-companions",
    "/assets/covers/grand-workshop-companions.png?v=24a0ba26f550",
    "24a0ba26f5508a3a695f1886573bd382576bfe3728e118a66fdae7c164361478",
    "https://media.forgecdn.net/avatars/2364/621/639342466679475587.png"
  ],
  [
    1700318,
    "grand-workshop-cultivation",
    "/assets/covers/grand-workshop-cultivation.png?v=cc476db00e15",
    "cc476db00e1533b9b8e029ec7be9229ffe5d5e92ab786a217a713dd4bbb85fb4",
    "https://media.forgecdn.net/avatars/2364/622/639342466679475587.png"
  ],
  [
    1700638,
    "grand-workshop-hearthworks",
    "/assets/covers/grand-workshop-hearthworks.png?v=33703694a617",
    "33703694a617cc66f35bee8d926db03ab34e4177f7c52c34cf87a1d76a960f5c",
    "https://media.forgecdn.net/avatars/2364/620/639342466677244899.png"
  ],
  [
    1700457,
    "grand-workshop-passageways",
    "/assets/covers/grand-workshop-passageways.png?v=b8f3b917166f",
    "b8f3b917166f6d732919f9ea7d4fea5c19235074e7986135d95be973c91e92c0",
    "https://media.forgecdn.net/avatars/2364/624/639342466726212930.png"
  ],
  [
    1700328,
    "grand-workshop-signalworks",
    "/assets/covers/grand-workshop-signalworks.png?v=dc34d7648a25",
    "dc34d7648a25384996a72804aeabb67e3632a8bfe090acedb4002d75c946501a",
    "https://media.forgecdn.net/avatars/2364/625/639342466727311349.png"
  ],
  [
    1821928,
    "heedless-horticulture",
    "/assets/covers/heedless-horticulture.png?v=5773428205c4",
    "5773428205c49a91374d40b00f988c009c701f1cdb0e32f8d4c9e1374d283009",
    "https://media.forgecdn.net/avatars/2364/628/639342466890384910.png"
  ],
  [
    1822031,
    "heedless-horticulture-server-edition",
    "/assets/covers/heedless-horticulture-server-edition.png?v=76e428283a21",
    "76e428283a21cab28ce2e3916ac22d3c791d9ab05d062decfd1516d053b20e1c",
    "https://media.forgecdn.net/avatars/2364/643/639342468472949519.png"
  ],
  [
    1699936,
    "ideas-workshop",
    "/assets/covers/ideas-workshop.png?v=5bb182309b50",
    "5bb182309b5085a282c0cc0b65a40c684412d30f06e84aef16d7f17615c04380",
    "https://media.forgecdn.net/avatars/2364/607/639342465426113175.png"
  ],
  [
    1699926,
    "more-ores-more-fun",
    "/assets/covers/more-ores-more-fun.png?v=7b8ed4a2503e",
    "7b8ed4a2503edb90612e481d882ea66918ce46620904592301a4c70b165465e0",
    "https://media.forgecdn.net/avatars/2364/626/639342466730657076.png"
  ],
  [
    1702292,
    "praseodymium",
    "/assets/covers/praseodymium.png",
    "d0dea3f3e3294c0a2029ba0d692e2721e62ed828813e86f1889cca8a32f09530",
    "https://media.forgecdn.net/avatars/2293/634/639326609096456074.png"
  ],
  [
    1822077,
    "useful-stuff-server-resources",
    "/assets/covers/useful-stuff-server-resources.png?v=242d4f2b276e",
    "242d4f2b276ea90014cf23839b73d440617d748c58657b1942695650abd08e65",
    "https://media.forgecdn.net/avatars/2364/659/639342469312292289.png"
  ],
  [
    1822067,
    "useful-stuff-server-tools",
    "/assets/covers/useful-stuff-server-tools.png?v=d489ebf252a5",
    "d489ebf252a544b7d2f17abd98a33a601d4a939440885727e2d5d4238d6010cc",
    "https://media.forgecdn.net/avatars/2364/642/639342468472833011.png"
  ],
  [
    1821831,
    "useful-stuff-tjtjklra529",
    "/assets/covers/useful-stuff-survival-tools.png?v=63aed2aa00f7",
    "63aed2aa00f7c052a13a88dd068009c5b7b35cd3cfc37e0a31e78ba68750c039",
    "https://media.forgecdn.net/avatars/2364/627/639342466889756155.png"
  ]
].map(([id, slug, src, digest, avatar]) =>
  [id, {slug, src, digest, avatar}]));
function page(name) {
  return new JSDOM(read(name).toString('utf8')).window;
}
function verify(projects) {
  assert.deepEqual(new Set(projects.map(p => p.id)), new Set(expected.keys()), 'Review cover references when changing the project list');
  assert.equal(projects.length, expected.size);
  const seen = new Set();
  for (const p of projects) {
    const art = expected.get(p.id);
    assert.equal(p.slug, art.slug, 'Check the project ID against its slug');
    assert.equal(p.logoUrl, art.avatar, 'Unexpected catalog cover for ' + p.slug);
    assert(!seen.has(p.logoUrl), 'A project is reusing another cover');
    seen.add(p.logoUrl);
  }
}
function main() {
  const {projects} = JSON.parse(read('catalog.json'));
  verify(projects);
  const home = page('index.html');
  const doc = home.document;
  assert.equal(doc.title, 'Pixistone’s mods & packs | Minecraft mod downloads');
  assert.equal(doc.querySelector('main h1').textContent.replace(/\s+/g,' ').trim(), 'Pixistone’s mods & packs');
  const share = doc.querySelector('meta[property="og:image"]').content;
  assert.equal(share, origin + '/assets/downloads-preview.png?v=' + createHash('sha256').update(read('assets/downloads-preview.png')).digest('hex').slice(0,12));
  for (const p of projects) {
    const {src, digest} = expected.get(p.id);
    const card = doc.querySelector('article.project h3 a[href="/projects/' + p.slug + '/"]');
    assert(card, 'Missing card for ' + p.slug);
    assert.equal(card.closest('article').querySelector('img.cover').getAttribute('src'), src);
    const png = read(new URL(src, origin).pathname.slice(1));
    assert.equal(createHash('sha256').update(png).digest('hex'), digest);
    const details = page('projects/' + p.slug + '/index.html');
    assert.equal(details.document.querySelector('meta[property="og:image"]').content, origin + src);
    details.close();
  }
  home.close();
  // Check that an imported catalog cannot silently replace a protected cover.
  for (const p of projects) {
    const changed = projects.map(x => x === p ? {...x, logoUrl: ''} : x);
    assert.throws(() => verify(changed), /Unexpected catalog cover/);
  }
  console.log(JSON.stringify({logos:projects.length, cards:projects.length,
    shareImages:projects.length + 1, rejectedReplacements:projects.length}));
}
if (require.main === module) main();
module.exports = {verify};
