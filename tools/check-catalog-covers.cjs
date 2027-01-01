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
    "/assets/covers/carry-quarry.png?v=9f24c590334e",
    "9f24c590334e7342aa6a82f9c83c6a67c9df39264c59f8a6c7c02d24ff839c06",
    "https://mcmods.esmp.app/assets/covers/carry-quarry.png?v=9f24c590334e"
  ],
  [
    1762839,
    "cinder-tyrant",
    "/assets/covers/cinder-tyrant.png?v=827bf8b834d3",
    "827bf8b834d37d961a04383f7f7d5a793ae49085725b32247dd86f1104841dae",
    "https://mcmods.esmp.app/assets/covers/cinder-tyrant.png?v=827bf8b834d3"
  ],
  [
    1823067,
    "cinder-tyrant-server-edition",
    "/assets/covers/cinder-tyrant-server-edition.png?v=f4f464e0d200",
    "f4f464e0d2000232de72245d14033b7e69be5bf904035e194dbd737c0d885dad",
    "https://mcmods.esmp.app/assets/covers/cinder-tyrant-server-edition.png?v=f4f464e0d200"
  ],
  [
    1700306,
    "grand-workshop",
    "/assets/covers/grand-workshop.png?v=5c1055c73fb2",
    "5c1055c73fb2ce7eabc93f8517fdba0112e5e033b6f082dc0c26923b4fd9d625",
    "https://mcmods.esmp.app/assets/covers/grand-workshop.png?v=5c1055c73fb2"
  ],
  [
    1700495,
    "grand-workshop-atelier",
    "/assets/covers/grand-workshop-atelier.png?v=16426a09ef5d",
    "16426a09ef5d108c29114eff6b7bbdc05db246c2755bac6c90c88708cea695dc",
    "https://mcmods.esmp.app/assets/covers/grand-workshop-atelier.png?v=16426a09ef5d"
  ],
  [
    1700322,
    "grand-workshop-companions",
    "/assets/covers/grand-workshop-companions.png?v=76b965201138",
    "76b96520113869aa1c1064c7fe3bc4d88dcdbfaddb3fd4fab53611b5f81aec6b",
    "https://mcmods.esmp.app/assets/covers/grand-workshop-companions.png?v=76b965201138"
  ],
  [
    1700318,
    "grand-workshop-cultivation",
    "/assets/covers/grand-workshop-cultivation.png?v=e0e30363168d",
    "e0e30363168d625d335093b456603ccc9f7687dd0dff5aa50af8646b58b334d4",
    "https://mcmods.esmp.app/assets/covers/grand-workshop-cultivation.png?v=e0e30363168d"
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
    "/assets/covers/grand-workshop-signalworks.png?v=6464e07bde87",
    "6464e07bde871306fb0a3af2a7343c8dff019818ffdc577febace249693c89db",
    "https://mcmods.esmp.app/assets/covers/grand-workshop-signalworks.png?v=6464e07bde87"
  ],
  [
    1821928,
    "heedless-horticulture",
    "/assets/covers/heedless-horticulture.png?v=1e3438641982",
    "1e343864198265ff9275ed3c8f95a7f6c68f365c6a7114f17f2ae0b1ddb54f66",
    "https://mcmods.esmp.app/assets/covers/heedless-horticulture.png?v=1e3438641982"
  ],
  [
    1822031,
    "heedless-horticulture-server-edition",
    "/assets/covers/heedless-horticulture-server-edition.png?v=7d74a97b358d",
    "7d74a97b358dbfcda17b4d9a0f529ed1943c1ae615fa75933a26d894c384691c",
    "https://mcmods.esmp.app/assets/covers/heedless-horticulture-server-edition.png?v=7d74a97b358d"
  ],
  [
    1699936,
    "ideas-workshop",
    "/assets/covers/ideas-workshop.png?v=1872ddfc8667",
    "1872ddfc86673ed3aecddf62fb73b5ea82b702ebd6daf72e98e8e782e9f7dae0",
    "https://mcmods.esmp.app/assets/covers/ideas-workshop.png?v=1872ddfc8667"
  ],
  [
    1699926,
    "more-ores-more-fun",
    "/assets/covers/more-ores-more-fun.png?v=143ff1a24467",
    "143ff1a24467070e6604e439cc2aeb6f6d2d7b6374a1c3783350646a6f0124d3",
    "https://mcmods.esmp.app/assets/covers/more-ores-more-fun.png?v=143ff1a24467"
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
  // These three guide cards have no project file list in catalog.json.
  const guides = {
    "more-ores-more-fun-adventure-addons": "3e4fe9272bd7f3615ecdb021e6d1f7b865fa46803ccca944f68d874e1559b5e1",
    "ideas-workshop-collection": "b3113b71b4f7ec1e99dd4c9d9373c6bf041f5d2c3053b2a081fdcfbe4c097711",
    "ideas-trailcraft": "f51556d671e30becf1b8cfbfc302f0a57e980d92883cc5efd100be59f243eadc"
  };
  for (const [slug, digest] of Object.entries(guides)) {
    const card = doc.querySelector('article.project h3 a[href="https://wiki.mcmods.esmp.app/mods/' + slug + '/"]');
    assert(card, 'Missing guide card for ' + slug);
    const asset = 'assets/covers/' + slug + '.png';
    const source = '/' + asset + '?v=' + digest.slice(0,12);
    assert.equal(card.closest('article').querySelector('img.cover').getAttribute('src'), source);
    assert.equal(createHash('sha256').update(read(asset)).digest('hex'), digest);
  }
  assert(read('assets/quarry.js').toString('utf8').includes(expected.get(1720494).src));
  home.close();
  // Check that an imported catalog cannot silently replace a protected cover.
  for (const p of projects) {
    const changed = projects.map(x => x === p ? {...x, logoUrl: ''} : x);
    assert.throws(() => verify(changed), /Unexpected catalog cover/);
  }
  console.log(JSON.stringify({logos:projects.length, cards:projects.length, guideCovers:Object.keys(guides).length,
    shareImages:projects.length + 1, rejectedReplacements:projects.length}));
}
if (require.main === module) main();
module.exports = {verify};
