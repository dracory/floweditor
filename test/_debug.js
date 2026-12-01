const pw = require('playwright');
const { page } = require('./helpers');
(async () => {
  const b = await pw.chromium.launch();
  const p = await page(b);
  const r = await p.evaluate(() => {
    const df = new Drawflow(document.getElementById('d')); df.start();
    const queue = ['node-a', 'node-b'];
    df.getUuid = () => queue.shift();
    try {
      const idA = df.addNode('a', 1, 1, 50, 50, 'a', {}, 'A');
      const idB = df.addNode('b', 1, 1, 300, 50, 'b', {}, 'B');
      df.addConnection(idA, idB, 'output_1', 'input_1');
      return { ok: true, idA, idB };
    } catch (e) { return { err: e.message, stack: e.stack }; }
  });
  console.log(JSON.stringify(r, null, 2));
  await b.close();
})();
