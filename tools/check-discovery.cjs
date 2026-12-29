// Verify public canonical routes and link previews from the built files. No requests.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const site = 'https://mcmods.esmp.app';
const { projects } = JSON.parse(read('catalog.json'));
const pages = new Map([['/', '/assets/downloads-preview.png']]);

function expectCover(route, slug) {
  assert(!pages.has(route), route);
  pages.set(route, '/assets/covers/' + slug + '.png');
}
for (const project of projects.filter(p => p.files.length)) {
  assert.match(project.slug, /^[a-z0-9][a-z0-9-]*$/);
  const cover = project.slug === 'useful-stuff-tjtjklra529' ? 'useful-stuff-survival-tools' : project.slug;
  expectCover('/projects/' + project.slug + '/', cover);
}
for (const [slug, routes] of Object.entries({
  'carry-quarry': ['cargo', 'quarry', 'quarry/trip'],
  'cinder-tyrant': ['dodge', 'hunt'],
  'cinder-tyrant-server-edition': ['launch', 'pair', 'server-plugins'],
  'grand-workshop': ['collections', 'install', 'workshop', 'workshop/room'],
  'ideas-workshop': ['ideas'],
  'more-ores-more-fun': ['inlays'],
  praseodymium: ['hotbars'],
  'useful-stuff-server-resources': ['resource-packs'],
  'useful-stuff-survival-tools': ['fletching', 'horizon']
})) {
  for (const route of routes) expectCover('/' + route + '/', slug);
}

expectCover('/projects/make-n-partake/', 'make-n-partake');
const robots = read('robots.txt').split(/\r?\n/).filter(Boolean);
assert.deepEqual(robots, ['User-agent: *', 'Disallow: /tools/', 'Sitemap: ' + site + '/sitemap.xml']);
const xml = new JSDOM(read('sitemap.xml'), { contentType: 'application/xml' });
const list = xml.window.document.documentElement;
assert.equal(list.namespaceURI, 'http://www.sitemaps.org/schemas/sitemap/0.9');
assert.equal(list.localName, 'urlset');
const addresses = Array.from(list.children, node => {
  assert.equal(node.localName, 'url');
  assert.equal(node.namespaceURI, list.namespaceURI);
  assert.equal(node.children.length, 1);
  assert.equal(node.firstElementChild.localName, 'loc');
  assert.equal(node.firstElementChild.namespaceURI, list.namespaceURI);
  return node.firstElementChild.textContent;
});
assert.deepEqual(addresses.sort(), Array.from(pages.keys(), route => site + route).sort());
xml.window.close();

const images = new Set(), titles = new Set(), descriptions = new Set();
for (const [route, art] of pages) {
  const page = read(route.slice(1) + 'index.html');
  const end = page.indexOf('</head>');
  assert(end > 0, route);
  const dom = new JSDOM(page.slice(0, end + 7));
  const head = dom.window.document.head;
  function one(selector, attribute = 'content') {
    const tags = head.querySelectorAll(selector);
    assert.equal(tags.length, 1, route + ' ' + selector);
    const value = tags[0].getAttribute(attribute);
    assert(value && value.trim(), route + ' ' + attribute);
    return value;
  }
  const og = name => one('meta[property="og:' + name + '"]');
  assert.equal(one('link[rel="canonical"]', 'href'), site + route);
  assert.equal(og('url'), site + route);
  assert.equal(og('title'), dom.window.document.title);
  assert.equal(og('description'), one('meta[name="description"]'));
  assert.equal(og('type'), 'website');
  assert.equal(og('image'), site + art);
  assert(og('image:alt').trim().length > 5);
  for (const tag of head.querySelectorAll('meta[name="robots"]')) {
    assert.doesNotMatch(tag.content, /\b(noindex|none)\b/i, route);
  }
  titles.add(og('title'));
  descriptions.add(og('description'));
  dom.window.close();
  if (!images.has(art)) {
    const bytes = fs.readFileSync(path.join(root, art.slice(1)));
    assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', art);
    if (art === '/assets/covers/make-n-partake.png') {
      // Reuse the official project thumbnail at its actual size.
      assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [256, 256]);
      assert.equal(require('node:crypto').createHash('sha256').update(bytes).digest('hex'), '1b026eca802da59f639a791d48c2e81cfd8e32b7217097967a29756b83d4a3dd');
    } else assert(bytes.readUInt32BE(16) >= 400 && bytes.readUInt32BE(20) >= 400, art);
    images.add(art);
  }
}
assert.equal(titles.size, pages.size);
assert.equal(descriptions.size, pages.size);
console.log(JSON.stringify({ canonical: addresses.length, projects: projects.filter(p => p.files.length).length,
  previews: pages.size, uniqueImages: images.size, titles: titles.size, descriptions: descriptions.size }));
