// Node-RED-style node card rendering for Drawflow: icon + label header,
// appearance props (l/icon), compact component port markers and output
// port labels. Pure presentation helpers — no application semantics.
// Load dist/drawflow-nodecard.min.js after Drawflow and use the
// DrawflowNodeCard global.

/** Escape a string for safe interpolation into node HTML. */
export function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/**
 * Normalize a stored icon reference to a Font Awesome class suffix.
 * Font Awesome 6 keeps the renamed FA4/5 names as aliases, so legacy
 * Node-RED imports (sign-in-alt, cog, …) render without translation.
 */
export function normalizeIcon(icon) {
  let v = String(icon || '').trim();
  if (!v) return '';
  // Node-RED stores font-awesome icons as "font-awesome/fa-<name>"
  v = v.replace(/^font-awesome\//, '');
  v = v.replace(/^fa-/, '');
  // Node-RED also stores icons as paths to its own svg/png gallery
  // ("node-red/parser-html.svg", "node-red/white-globe.svg") — no Font
  // Awesome name carries a slash, a dot or whitespace, so anything still
  // shaped like a path is not renderable as an FA glyph. Returning ''
  // lets the card fall back to the type default icon instead of emitting
  // a bogus fa-<path> class that renders a blank icon-only node.
  if (/[\s/.]/.test(v)) return '';
  return v;
}

/**
 * Node card HTML. The header shows the node's icon — custom (data.icon)
 * when set, otherwise the type default — and data.l === false hides the
 * label text, collapsing the card to a compact icon-only node (Node-RED
 * appearance parity). opts:
 *   id        node type id (css class)
 *   color     header background
 *   icon      type default icon (FA suffix or full class)
 *   data      node data ({ name, icon, l })
 *   known     false renders the unknown-type badge
 *   summary   pre-escaped summary line html ('' omits)
 *   extra     extra body html (fire buttons, badges; '' omits)
 */
export function cardHTML(opts) {
  const data = opts.data || {};
  const iconName = normalizeIcon(data.icon) || normalizeIcon(opts.icon);
  const iconHtml = iconName ? `<i class="fas fa-${iconName} node-icon"></i>` : '';
  const hideLabel = data.l === false;
  // Node-RED cards carry no type text or internal ids — the icon + color
  // identify the type. Unknown types keep a small badge as the one
  // diagnostic worth surfacing on the canvas.
  const unknownBadge = opts.known === false ? ' <span class="badge text-bg-secondary node-unknown-badge">unknown</span>' : '';
  const summaryHtml = opts.summary ? `<div class="node-summary">${opts.summary}</div>` : '';
  const bodyBits = summaryHtml + (opts.extra || '');
  const bodyHtml = bodyBits.trim() ? `<div class="node-body">${bodyBits}</div>` : '';
  // Icon-only nodes (label hidden) reveal the label on hover — Node-RED
  // behaviour, and the only way to tell compact chips apart.
  const titleAttr = hideLabel ? ` title="${escapeHtml(data.name)}"` : '';
  return `
    <div class="flow-node ${opts.id || ''}${opts.known === false ? ' flow-node-unknown' : ''}${hideLabel ? ' label-hidden' : ''}"${titleAttr}>
      <div class="node-header" style="background:${opts.color || '#999'}">${iconHtml}<span class="node-label">${escapeHtml(data.name)}</span>${unknownBadge}</div>
      ${bodyHtml}
    </div>`;
}

/**
 * Compact Node-RED-style component port marker: number badge + optional
 * label, no node card chrome. dir is 'in' or 'out'.
 */
export function portHTML(dir, data) {
  const portNo = (typeof (data || {}).portIndex === 'number' ? data.portIndex : 0) + 1;
  const cls = dir === 'in' ? 'componentIn' : 'componentOut';
  return `
    <div class="component-port ${cls}">
      <span class="port-number">${portNo}</span>
      <span class="port-label">${escapeHtml((data || {}).portLabel || '')}</span>
    </div>`;
}

/** Default labels for a node with the given output count. */
export function defaultOutputLabels(count) {
  if (count === 2) return ['true', 'false'];
  const labels = [];
  for (let i = 1; i <= count; i++) labels.push(String(i));
  return labels;
}

/**
 * Inject a label span next to each output port of a rendered node
 * element (the #node-<id> wrapper). Labels come from node data outputs;
 * empty entries remove any existing span.
 */
export function applyOutputLabels(nodeElement, labels) {
  const list = Array.isArray(labels) ? labels : [];
  nodeElement.querySelectorAll('.outputs .output').forEach((outputEl, i) => {
    let labelEl = outputEl.querySelector('.output-label');
    const text = list[i];
    if (!text) {
      if (labelEl) labelEl.remove();
      return;
    }
    if (!labelEl) {
      labelEl = document.createElement('span');
      labelEl.className = 'output-label';
      outputEl.appendChild(labelEl);
    }
    labelEl.textContent = text;
  });
}

/**
 * Update an already-rendered card after a data change: header icon +
 * label, the label-hidden class and the optional port label.
 */
export function refreshCard(nodeElement, type, data) {
  const iconName = normalizeIcon((data || {}).icon) || normalizeIcon((type || {}).icon);
  const header = nodeElement.querySelector('.node-header');
  if (header) {
    header.innerHTML = (iconName ? `<i class="fas fa-${iconName} node-icon"></i>` : '') +
      `<span class="node-label">${escapeHtml((data || {}).name)}</span>`;
  }
  const flowNode = nodeElement.querySelector('.flow-node');
  if (flowNode) {
    const hidden = (data || {}).l === false;
    flowNode.classList.toggle('label-hidden', hidden);
    if (hidden) flowNode.setAttribute('title', String((data || {}).name || ''));
    else flowNode.removeAttribute('title');
  }
  const portLabel = nodeElement.querySelector('.component-port .port-label');
  if (portLabel) portLabel.textContent = String((data || {}).portLabel || '');
}

export default {
  escapeHtml, normalizeIcon, cardHTML, portHTML,
  defaultOutputLabels, applyOutputLabels, refreshCard
};
