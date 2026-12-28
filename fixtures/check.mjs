// Runs run-fixture.js against every fixture page and exits 1 if anything is wrong.
// Usage: npm test -- [chromium|firefox|webkit]
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as playwright from 'playwright';

const BASE = 'http://localhost:8199'; // the address run-fixture.js uses; nothing listens there
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const browserName = process.argv[2] ?? 'chromium';

// run-fixture.js is a bare `async (page) => {}` so it can also be pasted into playwright-cli.
const source = readFileSync(join(root, 'fixtures/run-fixture.js'), 'utf8').trim().replace(/;$/, '');
const fixtures = readdirSync(join(root, 'fixtures')).filter((name) => name.endsWith('.html'));

const browser = await playwright[browserName].launch();
const results = await Promise.all(
  fixtures.map(async (name) => {
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    page.setDefaultTimeout(15_000);
    await page.route(`${BASE}/**`, (route) =>
      route.fulfill({ path: join(root, new URL(route.request().url()).pathname) })
    );
    try {
      const run = new Function(`return (${source.replace('__MEO_URL__', `${BASE}/fixtures/${name}`)})`)();
      return { name, failures: (await run(page)).failures };
    } catch (error) {
      return { name, failures: [error.message] };
    }
  })
);
await browser.close();

for (const { name, failures } of results) {
  console.log(`${failures.length ? 'FAIL' : 'ok  '} ${browserName} ${name}`);
  for (const failure of failures) console.log(`       ${failure}`);
}
process.exitCode = results.some(({ failures }) => failures.length) ? 1 : 0;
