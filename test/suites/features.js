// Features of the fork: zoomFit, autoLayout, editing tools, labels, history, previews, minimap
const { check, page, DIST } = require('../helpers');

module.exports = async function (browser, B) {
  // zoomFit (#863, #821): tudo visível, inclusive posições negativas e fluxos maiores que zoom_min
  try {
    for (const origin of ['', '0 0']) {
      const p = await page(browser, '<div id="d" style="width:800px;height:500px;position:relative;margin:30px"></div>');
      const r = await p.evaluate(origin => {
        const df = new Drawflow(document.getElementById('d')); df.start();
        if (origin) df.precanvas.style.transformOrigin = origin; // como o hubDataGateway faz
        const ids = [df.addNode('a', 1, 1, -600, -300, 'a', {}, 'A'), df.addNode('b', 1, 1, 400, 200, 'b', {}, 'B'), df.addNode('c', 1, 1, 2600, 1700, 'c', {}, 'C')];
        df.addConnection(ids[0], ids[1], 'output_1', 'input_1'); df.addConnection(ids[1], ids[2], 'output_1', 'input_1');
        const res = df.zoomFit({ padding: 20, minZoom: 0.05 });
        const c = df.container.getBoundingClientRect();
        const inside = [...document.querySelectorAll('.drawflow-node, .input, .output')].every(e => { const b = e.getBoundingClientRect(); return b.left >= c.left + 19 && b.top >= c.top + 19 && b.right <= c.right - 19 && b.bottom <= c.bottom - 19; });
        // centrado: sobra igual dos dois lados no eixo que limita
        const nodes = [...document.querySelectorAll('.drawflow-node, .input, .output')].map(e => e.getBoundingClientRect());
        const l = Math.min(...nodes.map(b => b.left)) - c.left, rgt = c.right - Math.max(...nodes.map(b => b.right));
        const t = Math.min(...nodes.map(b => b.top)) - c.top, btm = c.bottom - Math.max(...nodes.map(b => b.bottom));
        const single = (() => { df.clear(); df.addNode('x', 1, 1, 100, 100, 'x', {}, 'X'); return df.zoomFit(); })();
        return { zoom: res.zoom, belowMin: res.zoom < df.zoom_min, inside, centered: Math.abs(l - rgt) < 2 || Math.abs(t - btm) < 2, single: single.zoom };
      }, origin);
      check(B, 'zoomFit mostra tudo' + (origin ? ' (transform-origin 0 0)' : ''), r.inside && r.belowMin && r.centered && r.single === 1, r);
      await p.close();
    }
  } catch (e) { check(B, 'execução', false, e.message.split('\n')[0]); }

  // autoLayout (#781, #685, #759): camadas sem sobreposição, direção, reroute limpo, enquadrado
  try {
    const p = await page(browser);
    await p.addScriptTag({ path: require.resolve('@dagrejs/dagre/dist/dagre.min.js') });
    const r = await p.evaluate(() => {
      const df = new Drawflow(document.getElementById('d')); df.reroute = true; df.start();
      // tudo empilhado no mesmo lugar, como num import sem posições
      const a = df.addNode('a', 1, 2, 0, 0, 'a', {}, 'A'), b = df.addNode('b', 1, 1, 0, 0, 'b', {}, 'B');
      const c = df.addNode('c', 1, 1, 0, 0, 'c', {}, 'C'), d = df.addNode('d', 2, 1, 0, 0, 'd', {}, 'D');
      df.addConnection(a, b, 'output_1', 'input_1'); df.addConnection(a, c, 'output_2', 'input_1');
      df.addConnection(b, d, 'output_1', 'input_1'); df.addConnection(c, d, 'output_1', 'input_2');
      df.drawflow.drawflow.Home.data[a].outputs.output_1.connections[0].points = [{ pos_x: 999, pos_y: 999 }];
      let err = null; try { df.autoLayout(null); } catch (e) { err = e.message; }
      const pos = df.autoLayout(dagre, { fit: false });
      const rects = [...document.querySelectorAll('.drawflow-node')].map(e => e.getBoundingClientRect());
      const overlap = rects.some((x, i) => rects.some((y, j) => i < j && x.left < y.right && y.left < x.right && x.top < y.bottom && y.top < x.bottom));
      const lr = pos[a].pos_x < pos[b].pos_x && pos[b].pos_x < pos[d].pos_x && pos[b].pos_y < pos[c].pos_y; // saída 1 acima da saída 2
      const points = document.querySelectorAll('.point').length + (df.export().drawflow.Home.data[a].outputs.output_1.connections[0].points ? 1 : 0);
      const data = df.getNodeFromId(d).pos_x === pos[d].pos_x;
      df.connection_direction = 'vertical';
      const v = df.autoLayout(dagre);
      const c2 = df.container.getBoundingClientRect();
      const visible = [...document.querySelectorAll('.drawflow-node')].every(e => { const x = e.getBoundingClientRect(); return x.left >= c2.left && x.right <= c2.right && x.top >= c2.top && x.bottom <= c2.bottom; });
      return { err, overlap, lr, points, data, tb: v[a].pos_y < v[b].pos_y && v[b].pos_y < v[d].pos_y, visible };
    });
    check(B, 'autoLayout exige o dagre', r.err && r.err.includes('needs dagre'), r);
    check(B, 'autoLayout em camadas, sem sobreposição, na ordem das saídas', !r.overlap && r.lr && r.data, r);
    check(B, 'autoLayout remove pontos de reroute', r.points === 0, r);
    check(B, 'autoLayout vertical e enquadrado', r.tb && r.visible, r);
    await p.close();
  } catch (e) { check(B, 'execução', false, e.message.split('\n')[0]); }

  // Proteção, travar, selecionar, grade, limites, multisseleção
  try {
    const p = await page(browser);
    await p.evaluate(() => {
      const df = new Drawflow(document.getElementById('d')); df.multiselect = true; df.start(); window.df = df;
      df.addNode('a', 1, 1, 50, 50, 'a', {}, 'A'); df.addNode('b', 1, 1, 350, 50, 'b', {}, 'B'); df.addNode('c', 1, 1, 50, 300, 'c', {}, 'C');
      df.addConnection(1, 2, 'output_1', 'input_1'); df.addConnection(1, 3, 'output_1', 'input_1');
    });
    const r = await p.evaluate(() => {
      const res = {};
      df.node_remove_validator = id => id !== '2';
      df.connection_remove_validator = c => c.input_id !== '3';
      res.blockedNode = df.removeNodeId(2) === false && !!document.getElementById('node-2');
      res.blockedConn = df.removeSingleConnection(1, 3, 'output_1', 'input_1') === false && document.querySelectorAll('.connection').length === 2;
      df.setNodeLocked(3); res.locked = [df.isNodeLocked('node-3'), document.getElementById('node-3').classList.contains('locked'), df.removeNodeId(3)];
      res.exported = df.export().drawflow.Home.data[3].locked === true;
      const data = df.export(); df.import(data); res.lockedImport = document.getElementById('node-3').classList.contains('locked');
      df.setNodeLocked(3, false);
      res.select = [df.selectNode(2), document.getElementById('node-2').classList.contains('selected'), df.getSelectedNodes().join()];
      df.centerNode(2); const c = df.container.getBoundingClientRect(), b = document.getElementById('node-2').getBoundingClientRect();
      res.center = [Math.abs(b.left + b.width / 2 - c.left - c.width / 2) < 2, Math.abs(b.top + b.height / 2 - c.top - c.height / 2) < 2];
      df.setCanvasPosition(0, 0); df.clearSelection(); df.node_remove_validator = null; df.connection_remove_validator = null;
      return res;
    });
    check(B, 'node_remove_validator', r.blockedNode, r);
    check(B, 'connection_remove_validator', r.blockedConn, r);
    check(B, 'travar nó', r.locked[0] && r.locked[1] && r.locked[2] === false && r.exported && r.lockedImport, r);
    check(B, 'selectNode', r.select.join() === 'true,true,2', r);
    check(B, 'centerNode', r.center.join() === 'true,true', r);
    // arrasto: travado não move; grade; limites
    const dragBy = async (sel, dx, dy) => { const b = await p.locator(sel).boundingBox(); await p.mouse.move(b.x + 60, b.y + 15); await p.mouse.down(); await p.mouse.move(b.x + 60 + dx, b.y + 15 + dy, { steps: 6 }); await p.mouse.up(); };
    await p.evaluate(() => df.setNodeLocked(3));
    await dragBy('#node-3', 40, 40);
    const lockedPos = await p.evaluate(() => [df.getNodeFromId(3).pos_x, df.getNodeFromId(3).pos_y]);
    await p.evaluate(() => { df.setNodeLocked(3, false); df.snap_grid = 25; });
    await dragBy('#node-3', 33, 41);
    const snapped = await p.evaluate(() => [df.getNodeFromId(3).pos_x % 25, df.getNodeFromId(3).pos_y % 25]);
    await p.evaluate(() => { df.snap_grid = 0; df.node_bounds = { min_x: 30, min_y: 30 }; });
    await dragBy('#node-1', -30, -30);
    const bounded = await p.evaluate(() => { const n = df.getNodeFromId(1); df.node_bounds = null; return [n.pos_x, n.pos_y]; });
    check(B, 'nó travado não arrasta', lockedPos.join() === '50,300', lockedPos);
    check(B, 'encaixe em grade', snapped.join() === '0,0', snapped);
    check(B, 'limite de área', bounded.join() === '30,30', bounded);
    // multisseleção: ctrl+clique, arrastar o grupo, Delete, caixa com shift
    await p.evaluate(() => { df.setNodePosition(1, 50, 50); df.setNodePosition(2, 350, 50); df.setNodePosition(3, 50, 300); df.clearSelection(); });
    for (const sel of ['#node-1', '#node-2']) { const b = await p.locator(sel).boundingBox(); await p.keyboard.down('Control'); await p.mouse.click(b.x + 60, b.y + 15); await p.keyboard.up('Control'); }
    const sel1 = await p.evaluate(() => df.getSelectedNodes().join());
    await dragBy('#node-1', 30, 20);
    const group = await p.evaluate(() => [df.getNodeFromId(1).pos_x, df.getNodeFromId(2).pos_x, df.getNodeFromId(3).pos_x]);
    await p.mouse.click(700, 600);
    const cleared = await p.evaluate(() => df.getSelectedNodes().length);
    await p.keyboard.down('Shift'); await p.mouse.move(20, 200); await p.mouse.down(); await p.mouse.move(300, 500, { steps: 5 }); await p.mouse.up(); await p.keyboard.up('Shift');
    const boxed = await p.evaluate(() => [df.getSelectedNodes().join(), document.querySelectorAll('.drawflow-selection-box').length, df.canvas_x]);
    await p.keyboard.press('Delete');
    const deleted = await p.evaluate(() => Object.keys(df.export().drawflow.Home.data).join());
    check(B, 'multisseleção com ctrl+clique', sel1 === '1,2', sel1);
    check(B, 'arrastar o grupo', group.join() === '80,380,50', group);
    check(B, 'clique no canvas limpa a seleção', cleared === 0, cleared);
    check(B, 'caixa de seleção com shift', boxed.join() === '3,0,0', boxed);
    check(B, 'Delete apaga a seleção', deleted === '1,2', deleted);
    check(B, 'sem erros (seleção)', p.errors.length === 0, p.errors);
    await p.close();
  } catch (e) { check(B, 'execução', false, e.message.split('\n')[0]); }

  // Etiquetas nas ligações e variáveis CSS
  try {
    const p = await page(browser);
    const r = await p.evaluate(() => {
      const df = new Drawflow(document.getElementById('d')); df.reroute = true; df.start();
      df.addNode('a', 1, 2, 50, 50, 'a', {}, 'A'); df.addNode('b', 2, 1, 450, 250, 'b', {}, 'B');
      df.addConnection(1, 2, 'output_1', 'input_1'); df.addConnection(1, 2, 'output_2', 'input_2');
      const res = {};
      res.set = df.setConnectionLabel(1, 2, 'output_1', 'input_1', '<b>yes</b>');
      const l = () => document.querySelector('.connection-label');
      res.text = [l().textContent, l().children.length, df.getConnectionLabel(1, 2, 'output_1', 'input_1')];
      const center = () => { const b = l().getBoundingClientRect(), n1 = document.querySelector('#node-1 .output_1').getBoundingClientRect(), n2 = document.querySelector('#node-2 .input_1').getBoundingClientRect(); return Math.abs((b.left + b.width / 2) - (n1.left + n2.right) / 2) < 12; };
      res.middle = center();
      df.setNodePosition(2, 600, 300); res.follows = center();
      const data = df.export(); res.saved = data.drawflow.Home.data[1].outputs.output_1.connections[0].label;
      df.clear(); df.import(data); res.imported = l() ? l().textContent : null;
      df.removeSingleConnection(1, 2, 'output_2', 'input_2'); res.other = document.querySelectorAll('.connection-label').length;
      df.removeNodeId(2); res.removed = document.querySelectorAll('.connection-label').length;
      return res;
    });
    check(B, 'etiqueta: texto seguro, no meio da ligação', r.set && r.text[0] === '<b>yes</b>' && r.text[1] === 0 && r.text[2] === '<b>yes</b>' && r.middle, r);
    check(B, 'etiqueta acompanha o nó', r.follows, r);
    check(B, 'etiqueta salva no export e volta no import', r.saved === '<b>yes</b>' && r.imported === '<b>yes</b>', r);
    check(B, 'etiqueta some com a ligação', r.other === 1 && r.removed === 0, r);
    const v = await p.evaluate(() => {
      const df = new Drawflow(document.getElementById('d')); document.getElementById('d').innerHTML = ''; const e = new Drawflow(document.getElementById('d')); e.start();
      e.addNode('a', 1, 1, 50, 50, 'a', {}, 'A'); e.addNode('b', 1, 1, 350, 50, 'b', {}, 'B'); e.addConnection(1, 2, 'output_1', 'input_1');
      const path = document.querySelector('.connection .main-path'), node = document.getElementById('node-1');
      const before = [getComputedStyle(path).stroke, getComputedStyle(node).backgroundColor];
      document.documentElement.style.setProperty('--drawflow-connection-color', 'rgb(1, 2, 3)');
      document.documentElement.style.setProperty('--drawflow-node-background', 'rgb(4, 5, 6)');
      return [before, getComputedStyle(path).stroke, getComputedStyle(node).backgroundColor];
    });
    check(B, 'variáveis CSS: padrão igual e troca de cor', v[0][0] === 'rgb(70, 130, 180)' && v[0][1] === 'rgb(0, 255, 255)' && v[1] === 'rgb(1, 2, 3)' && v[2] === 'rgb(4, 5, 6)', v);
    await p.close();
  } catch (e) { check(B, 'execução', false, e.message.split('\n')[0]); }

  // Desfazer e refazer
  try {
    const p = await page(browser);
    const r = await p.evaluate(async () => {
      const wait = () => new Promise(f => setTimeout(f, 220));
      const df = new Drawflow(document.getElementById('d')); df.history = true; df.start(); window.df = df;
      const n = () => Object.keys(df.export().drawflow.Home.data).length, c = () => document.querySelectorAll('.connection').length;
      const res = { start: [df.canUndo(), df.canRedo()] };
      df.addNode('a', 1, 1, 50, 50, 'a', {}, 'A'); await wait();
      df.addNode('b', 1, 1, 350, 50, 'b', {}, 'B'); df.addConnection(1, 2, 'output_1', 'input_1'); await wait();
      df.removeNodeId(2); await wait();
      res.removed = [n(), c()];
      df.undo(); res.undo1 = [n(), c()];
      df.undo(); res.undo2 = [n(), c()];
      df.redo(); res.redo = [n(), c()];
      df.setNodePosition(1, 200, 200); df.undo(); res.flush = df.getNodeFromId(1).pos_x;
      df.undo(); df.addNode('z', 1, 1, 0, 0, 'z', {}, 'Z'); await wait(); res.branch = df.canRedo();
      return res;
    });
    check(B, 'histórico: desfazer e refazer', r.start.join() === 'false,false' && r.removed.join() === '1,0' && r.undo1.join() === '2,1' && r.undo2.join() === '1,0' && r.redo.join() === '2,1', r);
    check(B, 'histórico: mudança pendente entra no desfazer', r.flush === 50 && r.branch === false, r);
    await p.mouse.click(600, 500); await p.keyboard.press('Control+z');
    const k = await p.evaluate(() => df.canRedo());
    check(B, 'histórico: Ctrl+Z', k === true, k);
    check(B, 'sem erros (histórico)', p.errors.length === 0, p.errors);
    await p.close();
  } catch (e) { check(B, 'execução', false, e.message.split('\n')[0]); }

  // Miniatura e minimapa
  try {
    const p = await page(browser);
    await p.addScriptTag({ path: DIST + '/drawflow-minimap.min.js' });
    const r = await p.evaluate(async () => {
      const df = new Drawflow(document.getElementById('d')); df.start(); window.df = df;
      df.addNode('a', 1, 1, 50, 50, 'a', {}, 'A'); df.addNode('b', 1, 1, 400, 200, 'b', {}, 'B'); df.addNode('c', 1, 1, 1500, 900, 'c', {}, 'C');
      df.addConnection(1, 2, 'output_1', 'input_1'); df.addConnection(2, 3, 'output_1', 'input_1');
      const box = document.createElement('div'); document.body.appendChild(box);
      const res = {};
      const out = df.renderPreview(box, { color: n => n.name === 'b' ? 'rgb(9, 9, 9)' : null });
      res.preview = [box.querySelectorAll('rect').length, box.querySelectorAll('path').length, box.querySelector('rect.b').style.fill, out.bounds.width > 1400];
      const exported = df.export();
      df.addModule('Sub'); res.other = df.renderPreview(box, { data: exported }) !== null && box.querySelectorAll('rect').length === 3;
      res.empty = df.renderPreview(box, { module: 'Sub' }) === null;
      window.mm = new DrawflowMinimap(df);
      await new Promise(f => setTimeout(f, 60));
      const view = () => { const v = document.querySelector('.drawflow-minimap-view'); return [parseFloat(v.style.left), parseFloat(v.style.width)]; };
      res.mini = [document.querySelectorAll('.drawflow-minimap rect').length, view()[1] > 10];
      const before = view()[0];
      df.setCanvasPosition(-800, -300); await new Promise(f => setTimeout(f, 60));
      res.follows = view()[0] > before;
      df.addNode('d', 1, 1, 700, 100, 'd', {}, 'D'); await new Promise(f => setTimeout(f, 60));
      res.newNode = document.querySelectorAll('.drawflow-minimap rect').length;
      return res;
    });
    check(B, 'renderPreview', r.preview.join() === '3,2,rgb(9, 9, 9),true' && r.other && r.empty, r);
    check(B, 'minimapa mostra o fluxo e a área visível', r.mini.join() === '3,true' && r.follows && r.newNode === 4, r);
    const m = await p.locator('.drawflow-minimap').boundingBox();
    const t0 = await p.evaluate(() => [df.canvas_x, df.node_selected]);
    await p.mouse.click(m.x + 20, m.y + 30);
    const t1 = await p.evaluate(() => [df.canvas_x, document.querySelectorAll('.selected').length]);
    check(B, 'clique no minimapa move a tela', t1[0] !== t0[0] && t1[1] === 0, { t0, t1 });
    const d = await p.evaluate(() => { mm.destroy(); return document.querySelectorAll('.drawflow-minimap').length; });
    check(B, 'minimapa destroy', d === 0, d);
    check(B, 'sem erros (minimapa)', p.errors.length === 0, p.errors);
    await p.close();
  } catch (e) { check(B, 'execução', false, e.message.split('\n')[0]); }

  // Editor sem tamanho no momento do desenho (aba ou painel oculto)
  try {
    const p = await page(browser, '<div id="w" style="height:0;overflow:hidden"><div id="d" style="width:800px;height:100%;position:relative"></div></div>');
    const r = await p.evaluate(async () => {
      const df = new Drawflow(document.getElementById('d')); df.start();
      df.addNode('a', 1, 1, 50, 100, 'a', {}, 'A'); df.addNode('b', 1, 1, 400, 100, 'b', {}, 'B'); df.addConnection(1, 2, 'output_1', 'input_1');
      const fit = df.zoomFit();
      document.getElementById('w').style.height = '500px';
      await new Promise(f => setTimeout(f, 150));
      const d = document.querySelector('.main-path').getAttribute('d').trim().split(/\s+/), c = document.querySelector('#node-1 .output_1').getBoundingClientRect(), pc = df.precanvas.getBoundingClientRect();
      df.clear(); df.addNode('x', 1, 1, 10, 10, 'x', {}, 'X');
      return { fit, y: Number(d[2]), port: c.top + c.height / 2 - pc.top, zoom: df.zoom };
    });
    check(B, 'editor sem tamanho: zoomFit não age e as linhas se ajustam ao aparecer', r.fit === null && r.zoom === 1 && Math.abs(r.y - r.port) < 1, r);
    await p.close();
  } catch (e) { check(B, 'execução', false, e.message.split('\n')[0]); }
  // sanitize_html: the HTML of nodes passes through the function given by the application (addNode and import)
  try {
    const p = await page(browser);
    const r = await p.evaluate(() => {
      const df = new Drawflow(document.getElementById('d'));
      const calls = [];
      df.sanitize_html = html => { calls.push(html); return html.replace(/ on\w+="[^"]*"/g, ''); };
      df.start();
      const bad = '<img src="x" onerror="window.hit = 1"><b>ok</b>';
      const id = df.addNode('a', 1, 1, 50, 50, 'a', {}, bad);
      const added = document.querySelector('#node-' + id + ' .drawflow_content_node').innerHTML;
      const data = df.export();
      df.import(data);
      const imported = document.querySelector('#node-' + id + ' .drawflow_content_node').innerHTML;
      const plain = new Drawflow(document.createElement('div'));
      return { added, imported, calls: calls.length, kept: df.getNodeFromId(id).html === bad, plainDefault: plain.sanitize_html };
    });
    check(B, 'sanitize_html no addNode e no import', !r.added.includes('onerror') && !r.imported.includes('onerror') && r.added.includes('<b>ok</b>') && r.calls === 2, r);
    check(B, 'sanitize_html desligado por padrão; export guarda o HTML original', r.plainDefault === null && r.kept, r);
    await p.close();
  } catch (e) { check(B, 'execução', false, e.message.split('\n')[0]); }

  // Backend ids starting with 'node-': the model keeps them verbatim, so
  // nodeKey must not strip the prefix — a getNodeFromId inside nodeCreated
  // used to miss and throw, aborting the render loop after the first node
  try {
    const p = await page(browser);
    const r = await p.evaluate(() => {
      const df = new Drawflow(document.getElementById('d')); df.start();
      // Host apps supply their own ids through getUuid (nodeadmin pattern)
      const queue = ['node-a', 'node-b'];
      df.useuuid = true;
      df.getUuid = () => queue.shift();
      const errors = [];
      df.on('nodeCreated', id => { try { df.getNodeFromId(id); } catch (e) { errors.push(e.message); } });
      const idA = df.addNode('a', 1, 1, 50, 50, 'a', {}, 'A');
      const idB = df.addNode('b', 1, 1, 300, 50, 'b', {}, 'B');
      df.addConnection(idA, idB, 'output_1', 'input_1');
      const data = df.export().drawflow.Home.data;
      return {
        idA, idB, errors,
        keys: Object.keys(data),
        domA: !!document.getElementById('node-node-a'),
        domB: !!document.getElementById('node-node-b'),
        byModelId: df.getNodeFromId('node-a').name,
        byDomId: df.getNodeFromId('node-node-b').name,
        connections: data['node-a'].outputs.output_1.connections.length,
        svgs: document.querySelectorAll('.connection').length,
      };
    });
    check(B, 'ids node-a/node-b: dois addNode não abortam o render', r.idA === 'node-a' && r.idB === 'node-b' && r.keys.join() === 'node-a,node-b' && r.domA && r.domB, r);
    check(B, 'getNodeFromId aceita id do modelo e id do DOM com prefixo node-', r.errors.length === 0 && r.byModelId === 'a' && r.byDomId === 'b' && r.connections === 1 && r.svgs === 1, r);
    await p.close();
  } catch (e) { check(B, 'execução', false, e.message.split('\n')[0]); }

  // Same collision through import(): model keys 'node-*' resolve and draw
  try {
    const p = await page(browser);
    const r = await p.evaluate(() => {
      const df = new Drawflow(document.getElementById('d')); df.start();
      const out = o => ({ output_1: { connections: o } });
      df.import({ drawflow: { Home: { data: {
        'node-a': node('node-a', {}, out([{ node: 'node-b', output: 'input_1' }]), 50, 50),
        'node-b': node('node-b', { input_1: { connections: [{ node: 'node-a', input: 'output_1' }] } }, {}, 300, 50) } } } });
      const errors = p => { try { df.getNodeFromId(p); return null; } catch (e) { return e.message; } };
      return {
        nodes: document.querySelectorAll('.drawflow-node').length,
        svgs: document.querySelectorAll('.connection').length,
        errA: errors('node-a'), errB: errors('node-node-b'),
        pos: (() => { df.setNodePosition('node-a', 80, 60); return df.export().drawflow.Home.data['node-a'].pos_x + '|' + document.getElementById('node-node-a').style.left; })(),
      };
    });
    check(B, 'import com ids node-* renderiza os dois nós e resolve lookups', r.nodes === 2 && r.svgs === 1 && !r.errA && !r.errB && r.pos === '80|80px', r);
    await p.close();
  } catch (e) { check(B, 'execução', false, e.message.split('\n')[0]); }

  // dispatch() propagates a throwing listener and skips the rest of the
  // listener list — host apps must isolate their own handlers or one
  // fault aborts the render/addNode call site mid-loop
  try {
    const p = await page(browser);
    const r = await p.evaluate(() => {
      const df = new Drawflow(document.getElementById('d')); df.start();
      let second = 0;
      df.on('nodeCreated', () => { throw new Error('boom'); });
      df.on('nodeCreated', () => { second++; });
      let threw = false, added = null;
      try { added = df.addNode('a', 1, 1, 50, 50, 'a', {}, 'A'); } catch (e) { threw = true; }
      return { threw, second, added };
    });
    check(B, 'dispatch propaga throw de listener e pula os seguintes', r.threw === true && r.second === 0 && r.added === null, r);
    await p.close();
  } catch (e) { check(B, 'execução', false, e.message.split('\n')[0]); }
  // Node-RED parity: nodes size to their content — a long single-line
  // label widens its card instead of wrapping at a fixed width, a
  // short label shrinks to the minimum. Regression guard for the
  // fixed 160px width that wrapped long titles into multiple lines.
  try {
    const p = await page(browser);
    const r = await p.evaluate(() => {
      const df = new Drawflow(document.getElementById('d')); df.start();
      // repeated-character labels: width scales linearly with length in
      // any font, so the strict ordering holds on every platform
      const wide = '<span class="node-label">' + 'x'.repeat(60) + '</span>';
      const narrow = '<span class="node-label">x</span>';
      const mid = '<span class="node-label">' + 'x'.repeat(30) + '</span>';
      const w = df.addNode('w', 1, 1, 50, 50, 'w', {}, wide);
      const n = df.addNode('n', 1, 1, 50, 150, 'n', {}, narrow);
      const m = df.addNode('m', 1, 1, 50, 250, 'm', {}, mid);
      const mw = document.getElementById('node-' + w).getBoundingClientRect();
      const mn = document.getElementById('node-' + n).getBoundingClientRect();
      const mm = document.getElementById('node-' + m).getBoundingClientRect();
      const lw = document.querySelector('#node-' + w + ' .node-label').getBoundingClientRect();
      return { wide: mw.width, narrow: mn.width, mid: mm.width, labelW: lw.width, wideH: mw.height, narrowH: mn.height };
    });
    check(B, 'nodes size to content width', r.wide > r.mid && r.mid > r.narrow && r.narrow >= 99 && r.wide !== 160, r);
    check(B, 'wide label stays one line', Math.abs(r.wideH - r.narrowH) < 12, r);
    await p.close();
  } catch (e) { check(B, 'execução', false, e.message.split('\n')[0]); }

  // Node-RED parity: wire control points cap at curvature*100px instead of
  // scaling with wire length — long wires straighten in the middle instead
  // of sweeping big circles around neighbouring nodes.
  try {
    const p = await page(browser);
    const r = await p.evaluate(() => {
      const df = new Drawflow(document.getElementById('d')); df.curvature_backward = true; df.start();
      const cps = d => { const m = d.match(/M\s*(-?[\d.e+-]+)\s+(-?[\d.e+-]+)\s+C\s+(-?[\d.e+-]+)\s+(-?[\d.e+-]+)\s+(-?[\d.e+-]+)\s+(-?[\d.e+-]+)\s+(-?[\d.e+-]+)\s+(-?[\d.e+-]+)/); return m ? m.slice(1).map(Number) : null; };
      // long forward wire, nodes ~600px apart
      const a = df.addNode('a', 1, 1, 0, 0, 'a', {}, 'A');
      const b = df.addNode('b', 1, 1, 600, 0, 'b', {}, 'B');
      df.addConnection(a, b, 'output_1', 'input_1');
      const longD = cps(document.querySelector('.connection .main-path').getAttribute('d'));
      // short forward wire: far enough apart that the wire actually runs
      // forward (nodes are ~134px wide), close enough that delta < 100
      df.clear();
      const c = df.addNode('c', 1, 1, 0, 0, 'c', {}, 'C');
      const e = df.addNode('e', 1, 1, 220, 0, 'e', {}, 'E');
      df.addConnection(c, e, 'output_1', 'input_1');
      const shortD = cps(document.querySelector('.connection .main-path').getAttribute('d'));
      // backward wire: input behind the output — routed around, shallow dip
      df.clear();
      const f = df.addNode('f', 1, 1, 500, 0, 'f', {}, 'F');
      const g = df.addNode('g', 1, 1, 0, 0, 'g', {}, 'G');
      df.addConnection(f, g, 'output_1', 'input_1');
      const backD = document.querySelector('.connection .main-path').getAttribute('d');
      const nums = backD.match(/-?[\d.e+-]+/g).map(Number);
      const ys = nums.filter((v, i) => i % 2 === 1);
      const dip = Math.max(...ys) - Math.max(ys[0], ys[ys.length - 1]);
      return {
        longOff1: longD[2] - longD[0], longOff2: longD[6] - longD[4], longDx: longD[6] - longD[0],
        shortOff1: shortD[2] - shortD[0], shortDx: shortD[6] - shortD[0],
        dip };
    });
    check(B, 'long wire control points capped at 50px', r.longOff1 <= 50.5 && r.longOff2 <= 50.5 && r.longOff1 > 0 && r.longOff2 > 0, r);
    check(B, 'short wire scales down', r.shortOff1 < r.longOff1 && r.shortOff1 > 0 && r.shortDx > 0, r);
    check(B, 'backward wire dips shallowly', r.dip <= 70, r);
    await p.close();
  } catch (e) { check(B, 'execução', false, e.message.split('\n')[0]); }

  // interaction_mode 'select' (Node-RED): left-drag on empty canvas lassos,
  // middle/Shift-drag pans, wheel scrolls and only Ctrl+wheel zooms.
  // 'pan' (classic default) keeps left-drag pan and wheel zoom.
  try {
    const p = await page(browser);
    await p.evaluate(() => {
      const df = new Drawflow(document.getElementById('d'));
      df.multiselect = true; df.interaction_mode = 'select'; df.start(); window.df = df;
      df.addNode('a', 1, 1, 50, 50, 'a', {}, 'A'); df.addNode('b', 1, 1, 350, 300, 'b', {}, 'B');
    });
    const box = await p.locator('#d').boundingBox();
    const empty = { x: box.x + 800, y: box.y + 550 };
    const state = () => p.evaluate(() => ({ x: df.canvas_x, y: df.canvas_y, zoom: df.zoom, sel: df.getSelectedNodes().length, box: !!document.querySelector('.drawflow-selection-box') }));
    const drag = async (button, dx, dy, key) => {
      if (key) await p.keyboard.down(key);
      await p.mouse.move(empty.x, empty.y);
      await p.mouse.down({ button });
      await p.mouse.move(empty.x + dx, empty.y + dy, { steps: 4 });
      const mid = await state();
      await p.mouse.up();
      if (key) await p.keyboard.up(key);
      return mid;
    };
    const r = {};
    const s0 = await state();
    const during = await drag('left', -760, -510);           // lasso up-left over both nodes: box visible mid-drag, no pan
    r.lassoBox = during.box;
    r.lassoNoPan = during.x === s0.x && during.y === s0.y;
    r.lassoSelects = (await state()).sel === 2;              // box covered both nodes
    const s1 = await state();
    await drag('middle', 60, 40);                            // middle-drag pans
    const s2 = await state();
    r.middlePans = s2.x !== s1.x || s2.y !== s1.y;
    await drag('left', 60, 40, 'Shift');                     // Shift+left-drag pans (touchpad fallback)
    const s3 = await state();
    r.shiftPans = s3.x !== s2.x || s3.y !== s2.y;
    const z0 = (await state()).zoom;
    await p.mouse.move(empty.x, empty.y);
    await p.mouse.wheel(0, 120);                             // plain wheel scrolls, no zoom
    const s4 = await state();
    r.wheelScrolls = s4.y !== s3.y && s4.zoom === z0;
    await p.keyboard.down('Control');
    await p.mouse.wheel(0, -120);                            // Ctrl+wheel zooms
    await p.keyboard.up('Control');
    r.ctrlWheelZooms = (await state()).zoom !== z0;
    // live flip to classic: left-drag pans again, plain wheel zooms
    // (zoom_use_ctrl_key off, the classic upstream wheel configuration)
    await p.evaluate(() => { df.interaction_mode = 'pan'; df.zoom_use_ctrl_key = false; });
    const s5 = await state();
    await drag('left', 50, 50);
    const s6 = await state();
    r.panModePans = s6.x !== s5.x || s6.y !== s5.y;
    const z1 = (await state()).zoom;
    // move before wheeling: a wheel at the exact drag-release point is
    // swallowed even upstream (pre-existing quirk), real users move first
    await p.mouse.move(empty.x - 100, empty.y - 100);
    await p.mouse.wheel(0, -120);
    r.panModeWheelZooms = (await state()).zoom !== z1;
    check(B, "select mode: left-drag lassos without panning", r.lassoBox && r.lassoNoPan, r);
    check(B, "select mode: lasso selects enclosed nodes", r.lassoSelects, r);
    check(B, "select mode: middle-drag and Shift-drag pan", r.middlePans && r.shiftPans, r);
    check(B, "select mode: wheel scrolls, Ctrl+wheel zooms", r.wheelScrolls && r.ctrlWheelZooms, r);
    check(B, "pan mode: left-drag pans, wheel zooms (live flip)", r.panModePans && r.panModeWheelZooms, r);
    await p.close();
  } catch (e) { check(B, 'execução', false, e.message.split('\n')[0]); }

  // Node-RED imports store icons as svg/png paths ("node-red/parser-html.svg"):
  // not renderable as Font Awesome glyphs, so the card must fall back to the
  // type default instead of emitting a bogus fa-<path> class — icon-only
  // nodes (l:false) otherwise render as blank colored rectangles.
  try {
    const p = await page(browser);
    await p.addScriptTag({ path: require('path').resolve(__dirname, '../../dist/drawflow-nodecard.min.js') });
    const r = await p.evaluate(() => {
      const ni = DrawflowNodeCard.normalizeIcon;
      const html = DrawflowNodeCard.cardHTML({ id: 'template', color: '#000', icon: 'file-alt', data: { name: 'x', icon: 'node-red/parser-html.svg' } });
      const htmlFa = DrawflowNodeCard.cardHTML({ id: 'change', color: '#000', icon: 'edit', data: { name: 'y', icon: 'font-awesome/fa-cog' } });
      return {
        pathEmpty: ni('node-red/parser-html.svg') === '',
        globeEmpty: ni('node-red/white-globe.svg') === '',
        faKept: ni('font-awesome/fa-edit') === 'edit',
        plainKept: ni('code') === 'code',
        fallback: html.includes('fa-file-alt') && !html.includes('parser-html'),
        customFaWins: htmlFa.includes('fa-cog'),
      };
    });
    check(B, 'node-red svg icon paths fall back to the type default icon', r.pathEmpty && r.globeEmpty && r.faKept && r.plainKept && r.fallback && r.customFaWins, r);
    await p.close();
  } catch (e) { check(B, 'execução', false, e.message.split('\n')[0]); }

  // Group bounds hug measured node sizes; label dblclick dispatches rename
  try {
    const p = await page(browser);
    await p.evaluate(() => {
      const df = new Drawflow(document.getElementById('d')); df.start(); window.df = df;
      df.addNode('a', 1, 1, 100, 100, 'a', {}, 'A');
      df.addNode('b', 1, 1, 500, 100, 'b', {}, 'B');
      window.fired = null;
      df.on('groupLabelDblclick', g => { window.fired = g.id; });
      window.gid = df.addGroup('g1', [1, 2]);
    });
    const bounds = await p.evaluate(() => {
      const g = df.getGroupFromId(window.gid);
      const b = df.groupBounds(g);
      const el = document.getElementById('node-2');
      const n = df.getNodeFromId(2);
      // Right edge should hug node 2's measured right edge + 24px padding,
      // NOT pos_x + the phantom 200px assumption + padding.
      const expected = n.pos_x + el.offsetWidth + 24;
      return { w: b.w, right: b.x + b.w, expected, phantom: n.pos_x + 200 + 24 };
    });
    check(B, 'group bounds hug measured node sizes', Math.abs(bounds.right - bounds.expected) < 2 && Math.abs(bounds.right - bounds.phantom) > 20, bounds);
    // dblclick on the label dispatches groupLabelDblclick (a plain click
    // must not re-render the overlay and break the second click)
    const lb = await p.locator('.drawflow-group-label').boundingBox();
    await p.mouse.click(lb.x + 20, lb.y + 8);
    await p.mouse.dblclick(lb.x + 20, lb.y + 8);
    const r = await p.evaluate(() => ({ fired: window.fired, gid: window.gid }));
    check(B, 'group label dblclick dispatches rename event', r.fired === r.gid, r);
    // a real drag still re-renders and dispatches groupMoved
    await p.evaluate(() => { window.moved = 0; df.on('groupMoved', () => window.moved++); });
    await p.mouse.move(lb.x + 20, lb.y + 8); await p.mouse.down();
    await p.mouse.move(lb.x + 60, lb.y + 8, { steps: 4 }); await p.mouse.up();
    const mv = await p.evaluate(() => window.moved);
    check(B, 'group drag still dispatches groupMoved', mv === 1, mv);
    check(B, 'sem erros (grupos)', p.errors.length === 0, p.errors);
    await p.close();
  } catch (e) { check(B, 'execução', false, e.message); }

  // Grid backdrop: follows drag-pan, resets on changeModule; snap_grid shape
  try {
    const p = await page(browser);
    await p.evaluate(() => {
      const df = new Drawflow(document.getElementById('d'));
      df.snap_grid = 20; df.start(); window.df = df;
    });
    const shape = await p.evaluate(() => {
      const keys = Object.keys(df);
      return { pub: keys.includes('snap_grid'), priv: keys.includes('_snap_grid'), val: df.snap_grid };
    });
    check(B, 'snap_grid enumerable, backing field hidden', shape.pub && !shape.priv && shape.val === 20, shape);
    const bp0 = await p.evaluate(() => df.container.style.backgroundPosition);
    const box = await p.locator('#d').boundingBox();
    await p.mouse.move(box.x + 900, box.y + 650);
    await p.mouse.down();
    await p.mouse.move(box.x + 900 + 53, box.y + 650 + 37, { steps: 4 }); // pan 53/37px: not grid multiples
    await p.mouse.up();
    const r1 = await p.evaluate(() => {
      const bp = df.container.style.backgroundPosition.split(' ').map(parseFloat);
      return { bp, x: df.canvas_x, y: df.canvas_y, size: 20 * df.zoom };
    });
    const expectX = r1.x % r1.size, expectY = r1.y % r1.size;
    check(B, 'grid follows drag-pan', r1.x !== 0 && r1.bp.join() !== bp0.split(' ').map(parseFloat).join() && Math.abs(r1.bp[0] - expectX) < 1 && Math.abs(r1.bp[1] - expectY) < 1, { bp: r1.bp, expectX, expectY });
    const r2 = await p.evaluate(() => {
      const before = df.container.style.backgroundPosition.split(' ').map(parseFloat);
      df.addModule('Other'); df.changeModule('Other');
      return { before, bp: df.container.style.backgroundPosition.split(' ').map(parseFloat), x: df.canvas_x };
    });
    // 'before' must be non-zero (the pan above moved the backdrop) or the
    // reset assertion is vacuous
    check(B, 'grid resets on changeModule', r2.x === 0 && (r2.before[0] !== 0 || r2.before[1] !== 0) && Math.abs(r2.bp[0]) < 1 && Math.abs(r2.bp[1]) < 1, r2);
    check(B, 'sem erros (grade)', p.errors.length === 0, p.errors);
    await p.close();
  } catch (e) { check(B, 'execução', false, e.message.split('\n')[0]); }

  // Group drag: pointercancel cleans up the body class and the listeners
  try {
    const p = await page(browser);
    await p.evaluate(() => {
      const df = new Drawflow(document.getElementById('d')); df.start(); window.df = df;
      df.addNode('a', 1, 1, 100, 100, 'a', {}, 'A');
      df.addNode('b', 1, 1, 500, 100, 'b', {}, 'B');
      window.gid = df.addGroup('g1', [1, 2]);
    });
    const lb = await p.locator('.drawflow-group-label').boundingBox();
    await p.mouse.move(lb.x + 20, lb.y + 8);
    await p.mouse.down();
    await p.mouse.move(lb.x + 60, lb.y + 8, { steps: 4 }); // drag in flight: body class on
    const during = await p.evaluate(() => ({
      cls: document.body.classList.contains('drawflow-group-dragging'),
      x: df.getNodeFromId(1).pos_x
    }));
    // cancel the gesture instead of releasing it
    await p.evaluate(() => document.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true })));
    await p.mouse.move(lb.x + 160, lb.y + 8, { steps: 3 }); // listeners gone: this must not move the members
    await p.mouse.up();
    const after = await p.evaluate(() => ({
      cls: document.body.classList.contains('drawflow-group-dragging'),
      x: df.getNodeFromId(1).pos_x
    }));
    check(B, 'group drag cancel: body class cleaned', during.cls && !after.cls, { during, after });
    check(B, 'group drag cancel: move listeners removed', after.x === during.x, { during, after });
    check(B, 'sem erros (cancelamento)', p.errors.length === 0, p.errors);
    await p.close();
  } catch (e) { check(B, 'execução', false, e.message.split('\n')[0]); }

  // Group measurement with dotted node ids ('a.b'): a naive '#node-a.b'
  // selector parses as id+class and matches nothing, silently falling back
  // to the phantom 200px width. Escaped, it must measure the real element.
  // (Whitespace ids are out of scope: node ids are encoded into class
  // names across the library, and a class token cannot contain spaces.)
  try {
    const p = await page(browser);
    const r = await p.evaluate(() => {
      const df = new Drawflow(document.getElementById('d')); df.start(); window.df = df;
      df.import({ drawflow: { Home: { data: {
        'a.b': node('a.b', {}, {}, 100, 100),
        'c.d': node('c.d', {}, {}, 400, 100)
      }}}});
      let err = null, gid = null;
      try { gid = df.addGroup('g1', ['a.b', 'c.d']); } catch (e) { err = e.message; }
      if (err) return { err };
      const g = df.getGroupFromId(gid);
      const b = df.groupBounds(g);
      const el = document.getElementById('node-c.d');
      const measured = 400 + el.offsetWidth + 24;
      return { err, right: b.x + b.w, measured, phantom: 400 + 200 + 24 };
    });
    check(B, 'group measurement escapes dotted ids', !r.err && Math.abs(r.right - r.measured) < 2 && Math.abs(r.right - r.phantom) > 20, r);
    check(B, 'sem erros (ids com ponto)', p.errors.length === 0, p.errors);
    await p.close();
  } catch (e) { check(B, 'execução', false, e.message.split('\n')[0]); }

  // Two editors on one page share numeric node ids: group measurement must
  // read THIS editor's DOM, not the first matching element in the document
  try {
    const p = await page(browser, '<div id="a" style="width:1000px;height:300px;position:relative"></div><div id="b" style="width:1000px;height:300px;position:relative"></div>');
    const r = await p.evaluate(() => {
      const dfA = new Drawflow(document.getElementById('a')); dfA.start();
      const dfB = new Drawflow(document.getElementById('b')); dfB.start(); window.dfB = dfB;
      dfA.addNode('narrow', 1, 1, 100, 100, 'a', {}, 'A');                          // id 1 in editor A, narrow
      dfB.addNode('wide', 1, 1, 100, 100, 'b', {}, 'B'.repeat(60));                 // id 1 in editor B, wide
      const gid = dfB.addGroup('g1', [1]);
      const b = dfB.groupBounds(dfB.getGroupFromId(gid));
      const wide = document.getElementById('b').querySelector('.drawflow-node').offsetWidth;
      const narrow = document.getElementById('a').querySelector('.drawflow-node').offsetWidth;
      return { w: b.w, wide, narrow, same: narrow === wide };
    });
    // padding is 24px each side: width = node width + 48
    check(B, 'group measurement scoped to its own editor', !r.same && Math.abs(r.w - (r.wide + 48)) < 2, r);
    // dragging B's group must move B's node 1 and leave A's node 1 alone
    const d = await p.evaluate(() => ({ a: document.querySelector('#a #node-1').style.left, b: document.querySelector('#b #node-1').style.left }));
    const lb = await p.locator('#b .drawflow-group-label').boundingBox();
    await p.mouse.move(lb.x + 20, lb.y + 8); await p.mouse.down();
    await p.mouse.move(lb.x + 80, lb.y + 8, { steps: 4 }); await p.mouse.up();
    const d2 = await p.evaluate(() => ({ a: document.querySelector('#a #node-1').style.left, b: document.querySelector('#b #node-1').style.left }));
    check(B, 'group drag in one editor does not move the other editor\'s node', d2.b !== d.b && d2.a === d.a, { before: d, after: d2 });
    check(B, 'sem erros (dois editores)', p.errors.length === 0, p.errors);
    await p.close();
  } catch (e) { check(B, 'execução', false, e.message.split('\n')[0]); }

  // Dotted node ids in connection and port code: the wire follows its nodes,
  // and removing it works (class-token selectors must be escaped)
  try {
    const p = await page(browser);
    const r = await p.evaluate(() => {
      const df = new Drawflow(document.getElementById('d')); df.start(); window.df = df;
      df.import({ drawflow: { Home: { data: {
        'a.b': node('a.b', {}, { output_1: { connections: [{ node: 'c.d', output: 'input_1' }] } }, 100, 100),
        'c.d': node('c.d', { input_1: { connections: [{ node: 'a.b', input: 'output_1' }] } }, {}, 400, 100)
      }}}});
      const pathD = () => (document.querySelector('.connection .main-path') || {}).getAttribute?.('d') || '';
      const before = pathD();
      df.setNodePosition('c.d', 500, 300);
      const moved = pathD();
      const drawn = document.querySelectorAll('.connection').length;
      df.removeSingleConnection('a.b', 'c.d', 'output_1', 'input_1');
      return { drawn, wireMoved: before !== '' && moved !== before, left: document.querySelectorAll('.connection').length };
    });
    check(B, 'dotted ids: wire draws, follows its node, and is removable', r.drawn === 1 && r.wireMoved && r.left === 0, r);
    check(B, 'sem erros (ids com ponto, conexão)', p.errors.length === 0, p.errors);
    await p.close();
  } catch (e) { check(B, 'execução', false, e.message.split('\n')[0]); }

  // Group style (Node-RED parity): fill/stroke/color/label-position render,
  // hidden labels leave the border strips as the drag/rename handle
  try {
    const p = await page(browser);
    const r = await p.evaluate(() => {
      const df = new Drawflow(document.getElementById('d')); df.start(); window.df = df;
      df.addNode('a', 1, 1, 100, 100, 'a', {}, 'A');
      df.addNode('b', 1, 1, 400, 100, 'b', {}, 'B');
      const gid = df.addGroup('styled', [1, 2]);
      df.updateGroup(gid, { style: {
        stroke: '#ff0000', fill: '#00ff00', 'fill-opacity': 0.5,
        color: '#123456', 'label-position': 'se'
      }});
      const paint = document.querySelector('.drawflow-group');
      const label = document.querySelector('.drawflow-group-label');
      const res = {
        border: paint.style.borderColor,
        bg: paint.style.background,
        color: label.style.color,
        posClass: label.className.includes('gp-se'),
        strips: document.querySelectorAll('.drawflow-group-edge').length,
      };
      // hidden label: label element gone, strips remain and still fire rename
      df.updateGroup(gid, { style: { label: false } });
      res.hiddenLabelGone = !document.querySelector('.drawflow-group-label');
      res.stripsAfterHide = document.querySelectorAll('.drawflow-group-edge').length;
      window.fired = null;
      df.on('groupLabelDblclick', g => { window.fired = g.id; });
      document.querySelector('.drawflow-group-edge').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
      res.stripRename = window.fired;
      res.gid = gid;
      // fill none: transparent background
      df.updateGroup(gid, { style: { fill: 'none' } });
      res.fillNone = document.querySelector('.drawflow-group').style.background;
      // persistence through export
      res.exported = df.export().drawflow.Home.groups[gid].style.fill === 'none';
      return res;
    });
    check(B, 'group style renders stroke/fill/color/position',
      r.border === 'rgb(255, 0, 0)' && r.bg.includes('rgba(0, 255, 0, 0.5)') && r.color === 'rgb(18, 52, 86)' && r.posClass && r.strips === 4, r);
    check(B, 'hidden label: strips keep rename alive',
      r.hiddenLabelGone && r.stripsAfterHide === 4 && r.stripRename === r.gid, r);
    check(B, 'fill none renders transparent and style persists through export',
      r.fillNone.includes('transparent') && r.exported, r);
    check(B, 'sem erros (estilo de grupo)', p.errors.length === 0, p.errors);
    await p.close();
  } catch (e) { check(B, 'execução', false, e.message.split('\n')[0]); }
};
