// Assembles index.html: one self-contained page (Three.js + scene + styles).
const fs = require('fs'), path = require('path'), esbuild = require('esbuild');
const src = (f) => path.join(__dirname, 'src', f);

const three = esbuild.buildSync({ entryPoints: [src('three-entry.js')], bundle: true, minify: true, format: 'iife', write: false, legalComments: 'inline' }).outputFiles[0].text;
// order matters: each file uses functions from the ones before it
const scene = ['lib', 'geo', 'tex', 'fx', 'scene'].map((n) => fs.readFileSync(src(`scene/${n}.js`), 'utf8').replace(/^export\s+/mg, '')).join('\n');

const html = fs.readFileSync(src('page.html'), 'utf8')
  .replace('__THREE_GLOBAL_SCRIPT__', () => three.replace(/<\/script/gi, '<\\/script'))
  .replace('__SCENE_CODE__', () => scene);
fs.writeFileSync(path.join(__dirname, 'index.html'), html);
console.log(`index.html: ${(html.length / 1024).toFixed(0)} KB`);
