// Runs run-fixture.js against every fixture page and exits 1 if anything is wrong.
// Usage: npm test -- [chromium|firefox|webkit]
import { createServer } from 'node:http';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as playwright from 'playwright';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const browserName = process.argv[2] ?? 'chromium';
const CONTENT_TYPES = { '.html': 'text/html', '.js': 'text/javascript' };

const server = createServer((request, response) => {
  const path = normalize(join(root, new URL(request.url, 'http://localhost').pathname));
  try {
    if (!path.startsWith(root + sep)) throw new Error('outside the repo');
    const body = readFileSync(path);
    response.writeHead(200, { 'content-type': CONTENT_TYPES[extname(path)] ?? 'application/octet-stream' }).end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

// run-fixture.js is a bare `async (page) => {}` so it can also be pasted into playwright-cli.
const source = readFileSync(join(root, 'fixtures/run-fixture.js'), 'utf8')
  .trim()
  .replace(/;$/, '')
  .replaceAll('http://localhost:8199', base);
const fixtures = readdirSync(join(root, 'fixtures')).filter((name) => name.endsWith('.html'));

const browser = await playwright[browserName].launch();
const results = await Promise.all(
  fixtures.map(async (name) => {
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    page.setDefaultTimeout(15_000);
    try {
      const run = new Function(`return (${source.replace('__MEO_URL__', `${base}/fixtures/${name}`)})`)();
      return { name, failures: (await run(page)).failures };
    } catch (error) {
      return { name, failures: [error.message] };
    }
  })
);
await browser.close();
server.close();

for (const { name, failures } of results) {
  console.log(`${failures.length ? 'FAIL' : 'ok  '} ${browserName} ${name}`);
  for (const failure of failures) console.log(`       ${failure}`);
}
process.exitCode = results.some(({ failures }) => failures.length) ? 1 : 0;
