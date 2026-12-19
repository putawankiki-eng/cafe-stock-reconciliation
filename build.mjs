import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { box, cli, digest, json, path, rules, sandbox, save } from './lib.mjs';

export async function build(out) {
  await sandbox(({ home, run }) => {
    const config = join(home, 'box.config.json');
    const skills = join(home, 'skills');
    const managed = join(home, 'empty');
    const exported = join(home, 'export');
    for (const dir of [skills, managed, exported]) mkdirSync(dir);
    // No user-level skill, memory, transcript or ledger directory is scanned.
    for (const id of Object.keys(rules)) {
      mkdirSync(join(skills, id));
      copyFileSync(path('rules', id, 'SKILL.md'), join(skills, id, 'SKILL.md'));
    }
    run(
      box,
      'init',
      '--config',
      config,
      '--skills',
      skills,
      '--managed-skills',
      managed,
      '--agent',
      'cafe'
    );
    run(box, 'build', '--config', config);
    run(
      box,
      'export',
      '--config',
      config,
      '--out',
      exported,
      '--license',
      'Apache-2.0'
    );
    const boxDir = join(home, '.knolo', 'box');
    const { sha256, stateRoot } = json(join(boxDir, 'pins.json')).scopes.skills;
    const image = join(exported, 'skills.v5');
    assert.equal(digest(readFileSync(image)), sha256);
    run(cli, 'verify', image);
    mkdirSync(out, { recursive: true });
    copyFileSync(image, join(out, 'skills.v5'));
    copyFileSync(join(boxDir, 'policy.json'), join(out, 'policy.json'));
    save(join(out, 'pin.json'), { sha256, stateRoot });
    console.log('Built', { sha256, stateRoot });
  });
}
if (import.meta.main) await build(path('.work', 'rebuild'));
