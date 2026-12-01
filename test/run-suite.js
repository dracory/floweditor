// Temporary single-suite runner for DEV verification: node test/run-suite.js <suite>
const pw = require('playwright');
const { results } = require('./helpers');

(async () => {
  const name = process.argv[2] || 'features';
  const browser = await pw.chromium.launch();
  try {
    await require('./suites/' + name)(browser, 'chromium');
  } finally {
    await browser.close();
  }
  for (const r of results) console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.name} ${r.info}`);
  console.log(`\n${results.filter(r => r.ok).length}/${results.length} ok`);
  process.exit(results.some(r => !r.ok) ? 1 : 0);
})().catch(e => { console.error('RUNNER', e); process.exit(2); });
