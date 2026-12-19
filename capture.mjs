import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { cli, digest, json, path, rules, sandbox, server } from './lib.mjs';

// Keep the client local. Each awaited request has at most one outstanding response.
export async function capture(dir, out) {
  return sandbox(async ({ home, env, run }) => {
    const config = join(home, 'receiver.json');
    const image = join(dir, 'skills.v5');
    const { sha256, stateRoot } = json(join(dir, 'pin.json'));
    assert.equal(digest(readFileSync(image)), sha256);
    mkdirSync(join(home, 'audit'));
    run(
      cli,
      'mount',
      'add',
      'sha256:' + sha256,
      '--path',
      image,
      '--policy',
      join(dir, 'policy.json'),
      '--config',
      config,
      '--id',
      'skills',
      '--agent',
      'cafe-reviewer',
      '--audit-dir',
      join(home, 'audit')
    );
    const child = spawn(process.execPath, [server, '--config', config], {
      cwd: home,
      env,
      stdio: ['pipe', 'pipe', 'inherit'],
    });
    const exited = once(child, 'exit');
    const lines = createInterface({ input: child.stdout })[
      Symbol.asyncIterator
    ]();
    let id = 0;
    const send = (payload) =>
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...payload }) + '\n');
    async function request(method, params) {
      send({ method, params, id: ++id });
      const timer = setTimeout(() => child.kill(), 20000);
      try {
        for (;;) {
          const { value, done } = await lines.next();
          if (done) throw new Error('MCP closed before reply to ' + method);
          const message = JSON.parse(value);
          if (message.id !== id) continue;
          if (message.error || message.result?.isError) throw new Error(value);
          return message.result;
        }
      } finally {
        clearTimeout(timer);
      }
    }
    try {
      await request('initialize', {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'cafe-reviewer', version: '1.0.0' },
      });
      send({ method: 'notifications/initialized' });
      mkdirSync(out, { recursive: true });
      for (const [rule, query] of Object.entries(rules)) {
        const { structuredContent } = await request('tools/call', {
          name: 'knolo_search',
          arguments: { query, imageIds: ['skills'] },
        });
        const hit = structuredContent.hits[0];
        assert.equal(hit?.imageId, 'skills');
        assert.ok(
          hit.excerpt.toLowerCase().includes(query),
          'Unexpected first hit for ' + query
        );
        const loaded = await request('tools/call', {
          name: 'knolo_get',
          arguments: {
            imageId: hit.imageId,
            objectId: hit.objectId,
            stateRoot: hit.stateRoot,
          },
        });
        const source = readFileSync(
          path('rules', rule, 'SKILL.md'),
          'utf8'
        ).trim();
        assert.ok(
          loaded.structuredContent.content.includes(source),
          'Read-back failed for ' + rule
        );
        const { receiptId } = structuredContent.receipts[0];
        assert.match(receiptId, /^qr_[a-z0-9]+$/);
        const target = join(out, rule + '.json');
        run(
          cli,
          'receipt',
          'export',
          receiptId,
          '--config',
          config,
          '--redact',
          '--out',
          target
        );
        const verified = run(cli, 'receipt', 'verify', target, '--pack', image);
        const cited = run(cli, 'receipt', 'cite', target, '--pack', image);
        assert.equal(JSON.parse(cited).pack.stateRoot, stateRoot);
        writeFileSync(join(out, rule + '.verify.txt'), verified + '\n');
        writeFileSync(join(out, rule + '.cite.json'), cited + '\n');
        console.log(query, receiptId, 'OK');
      }
    } finally {
      child.stdin.end();
      const timer = setTimeout(() => child.kill(), 2000);
      await exited.finally(() => clearTimeout(timer));
    }
  });
}
if (import.meta.main)
  await capture(path('image'), path('.work', 'receipts-' + Date.now()));
