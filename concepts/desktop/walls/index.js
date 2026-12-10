// the wallpapers you can pick: agartha's (tokens/wallpapers, synced) and, after them, light ones to test light mode on
// (the owner, 2026-12-10: "none of the wallpapers i can pick are light mode wallpapers. please find some to test"),
// from the owner's dotfiles by tools/test-wallpapers.py, with stand-in palettes. the test ones are not agartha's.
import agartha from '../../../tokens/wallpapers/index.json';
import agarthaThemes from '../../../tokens/wallpapers/palettes.json';
import testThemes from './palettes.json';

const urls = {
  ...import.meta.glob('../../../tokens/wallpapers/*.jpg', { eager: true, query: '?url', import: 'default' }),
  ...import.meta.glob('./*.jpg', { eager: true, query: '?url', import: 'default' }),
};
export const agarthaWalls = agartha;
export const testWalls = Object.keys(testThemes.palettes);
export const wallNames = [...agartha, ...testWalls];
export const wallPalettes = { ...agarthaThemes.palettes, ...testThemes.palettes };
export const isTestWall = (name) => testWalls.includes(name);
export const wallUrl = (name) => (isTestWall(name) ? urls[`./${name}.jpg`] : urls[`../../../tokens/wallpapers/${name}.jpg`]);
