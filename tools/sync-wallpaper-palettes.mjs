import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, extname, join, resolve } from 'node:path';

// usage: node tools/sync-wallpaper-palettes.mjs <agartha assets/wallpapers> > tokens/wallpapers/palettes.json
const source = process.argv[2];
if (!source) throw new Error('pass the path to agartha’s assets/wallpapers');

const roles = ['surface', 'surface_container', 'on_surface', 'primary', 'on_primary', 'tertiary'];
const scheme = 'scheme-neutral';
const dir = mkdtempSync(join(tmpdir(), 'agartha-matugen-'));
try {
  const config = join(dir, 'config.toml');
  writeFileSync(config, '[config]\n[templates]\n');
  const palettes = {};
  for (const file of readdirSync(source).filter((name) => /\.jpe?g$/i.test(name)).sort()) {
    const args = ['--config', config, '--type', scheme, '--mode', 'dark', '--dry-run',
      '--json', 'hex', '--source-color-index', '0', 'image', resolve(source, file)];
    const { colors } = JSON.parse(execFileSync('matugen', args, { encoding: 'utf8' }));
    palettes[basename(file, extname(file))] = Object.fromEntries(roles.map((role) => [role, colors[role].dark.color]));
  }
  const version = execFileSync('matugen', ['--version'], { encoding: 'utf8' }).trim();
  process.stdout.write(JSON.stringify({ _source: `${version}, ${scheme}, dark, source colour index 0`, palettes }, null, 2) + '\n');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
