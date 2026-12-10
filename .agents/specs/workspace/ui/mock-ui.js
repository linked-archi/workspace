/* Populate the original screen regions with the pinned fixture's projection. */
const data = window.WORKSPACE_MOCK_DATA;
const byId = id => document.getElementById(id);
const text = (id, value) => { byId(id).textContent = value ?? ''; };
const html = (id, value) => { byId(id).innerHTML = value; };
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));
const local = iri => iri.split(/[\/#]/).pop();
const elements = new Map(data.elements.map(element => [element.iri, element]));
const selected = data.elements.find(element => local(element.iri) === 'web-shop');
const types = new Map(data.palette.elementGroups.flatMap(group => group.elements.map(type => [type.iri, type])));
const selectedDomain = data.palette.elementGroups.find(group => group.elements.some(type => type.iri === selected.typeIri));
const relationships = new Map(data.relationships.map(relation => [relation.iri, relation]));
const mainView = data.views.find(view => view.iri.endsWith('/view-service-realization'));
const viewpoint = data.viewpoints.find(item => item.iri === mainView.viewpointIri);
const selectedViews = data.views.filter(view => view.nodes.some(node => node.elementIri === selected.iri));
const findingsFor = iri => data.findings.filter(finding => finding.focusNode === iri);
const realizations = data.relationships.filter(relation => local(relation.typeIri) === 'Realization');
const realizing = new Set(realizations.map(relation => relation.sourceIri));

function glyph(typeIri) {
  const type = types.get(typeIri);
  if (!type?.glyph) return '';
  return '<span class="glyph" style="background:' + esc(type.fillColor) + '"><img src="' + esc(type.glyph)
    + '" width="16" height="16" alt=""></span>';
}

function elementLink(element) {
  const name = esc(element.label);
  if (element.iri !== selected.iri) return name;
  return '<a href="#" data-go="factsheet">' + name + '</a>';
}

document.querySelectorAll('[data-element-label]').forEach(node => { node.textContent = data.elementLabel; });
document.querySelector('.chip[title]').textContent = data.label + ' · local';

const typeCounts = new Map([...types.keys()].map(iri => [iri, data.elements.filter(element => element.typeIri === iri).length]));
html('facet-type', data.palette.elementGroups.filter(group => group.elements.some(type => typeCounts.get(type.iri))).map(group =>
  '<details open><summary class="layer">' + esc(group.category) + '</summary>' + group.elements.filter(type => typeCounts.get(type.iri)).map(type =>
    '<label class="sub"><input type="checkbox" data-type="' + esc(type.iri) + '"> ' + esc(type.label)
    + ' <span class="n">' + typeCounts.get(type.iri) + '</span></label>').join('') + '</details>').join(''));
text('facet-findings', data.elements.filter(element => findingsFor(element.iri).length).length);
text('facet-realization', realizing.size);

const inventoryOptions = {
  findings: { label: 'Findings · Information', test: element => findingsFor(element.iri).length > 0 },
  realization: { label: 'Realizes a Service', test: element => realizing.has(element.iri) },
};
const inventoryOptionLabel = input => input.dataset.type
  ? types.get(input.dataset.type).label : inventoryOptions[input.dataset.filter].label;
const mockFilterPicker = byId('mock-filter-picker');
const mockFilterSearch = byId('mock-filter-search');

function showFilterChoices() {
  const query = mockFilterSearch.value.trim().toLowerCase();
  const choices = [...document.querySelectorAll('.facets input')].filter(input => inventoryOptionLabel(input).toLowerCase().includes(query));
  html('mock-filter-choices', choices.map(input =>
    '<button type="button" class="btn">' + esc(inventoryOptionLabel(input)) + '</button>').join(''));
  byId('mock-filter-choices').querySelectorAll('button').forEach((button, index) => {
    button.addEventListener('click', () => {
      choices[index].checked = !choices[index].checked;
      mockFilterPicker.open = false;
      mockFilterSearch.value = '';
      inventory();
    });
  });
}

function inventory() {
  const requestedTypes = [...document.querySelectorAll('#facet-type input:checked')].map(input => input.dataset.type);
  const filters = [...document.querySelectorAll('.facets input[data-filter]:checked')].map(input => input.dataset.filter);
  const visible = data.elements.filter(element => (!requestedTypes.length || requestedTypes.includes(element.typeIri))
    && filters.every(filter => inventoryOptions[filter].test(element)));
  html('rows', visible.map(element => {
    const definition = element.fields.find(field => field.path.endsWith('#definition'))?.values[0]?.value;
    const viewCount = data.views.filter(view => view.nodes.some(node => node.elementIri === element.iri)).length;
    const findings = findingsFor(element.iri).length;
    const link = element.iri === selected.iri ? ' class="link" data-go="factsheet"' : '';
    return '<tr' + link + '><td><input type="checkbox" aria-label="Select ' + esc(element.label) + '"></td>'
      + '<td><span class="name">' + glyph(element.typeIri) + elementLink(element) + '</span></td>'
      + '<td class="type"><span class="inventory-type">' + esc(element.typeLabel) + '</span></td><td>' + (definition ? esc(definition) : '<span class="missing">Missing</span>') + '</td>'
      + '<td class="num muted">—</td><td>' + viewCount + '</td>'
      + '<td>' + (findings ? findings + ' info' : '') + '</td><td class="mono muted">' + esc(local(element.iri)) + '</td></tr>';
  }).join(''));
  const active = [...document.querySelectorAll('.facets input:checked')].map(input => ({
    input,
    label: inventoryOptionLabel(input),
  }));
  text('count', visible.length + (active.length ? ' of ' + data.elements.length : '') + ' results');
  html('active-filters', active.length ? active.map(({ label }, index) =>
    '<span class="filter"><button type="button" data-edit="' + index + '">' + esc(label)
    + '</button><button type="button" data-remove="' + index + '" aria-label="Remove ' + esc(label) + ' filter">×</button></span>'
  ).join('') + '<button type="button" data-remove="all" class="btn ghost">Clear all filters</button>' : '');
  byId('active-filters').querySelectorAll('[data-edit]').forEach(button => {
    button.addEventListener('click', () => {
      mockFilterPicker.open = true;
      mockFilterSearch.value = active[Number(button.dataset.edit)].label;
      showFilterChoices();
      mockFilterSearch.focus();
    });
  });
  byId('active-filters').querySelectorAll('[data-remove]').forEach(button => {
    button.addEventListener('click', () => {
      const selectedOptions = button.dataset.remove === 'all' ? active : [active[Number(button.dataset.remove)]];
      for (const { input } of selectedOptions) input.checked = false;
      inventory();
    });
  });
}

document.querySelector('.facets').addEventListener('change', inventory);
mockFilterPicker.addEventListener('toggle', showFilterChoices);
mockFilterSearch.addEventListener('input', showFilterChoices);
byId('mock-mobile-filters').addEventListener('click', event => {
  const visible = document.querySelector('.facets').classList.toggle('is-open');
  event.currentTarget.setAttribute('aria-expanded', String(visible));
});
inventory();

text('element-crumb', selectedDomain.category + ' › ' + selected.typeLabel);
html('element-glyph', glyph(selected.typeIri));
text('element-title', selected.label);
text('element-type', selected.typeLabel);
text('element-id', local(selected.iri));
text('element-iri', selected.iri);
text('element-views-tab', 'Views · ' + selectedViews.length);
text('element-validation-tab', 'Validation · ' + findingsFor(selected.iri).length);
html('element-views', selectedViews.map(view => '<a href="#" data-go="diagrams">' + esc(view.label) + '</a>').join(''));
byId('copy-iri').addEventListener('click', () => navigator.clipboard?.writeText(selected.iri));

const fieldGroups = new Map();
for (const field of selected.fields) {
  if (!fieldGroups.has(field.groupIri)) fieldGroups.set(field.groupIri, { label: field.group, fields: [] });
  fieldGroups.get(field.groupIri).fields.push(field);
}

function fieldValues(field) {
  if (!field.values.length) return '<span class="missing">Add ' + esc(field.label.toLowerCase()) + '…</span>';
  return field.values.map(value => esc(value.value) + (value.language ? ' <span class="muted">· ' + esc(value.language) + '</span>' : '')).join(', ');
}

html('field-sections', [...fieldGroups.values()].map(group =>
  '<div class="section"><h2>' + esc(group.label) + ' <span>from the metamodel</span></h2>'
  + '<div class="fields">' + group.fields.map(field =>
    '<div class="k">' + esc(field.label) + '</div><div>' + fieldValues(field) + '</div>').join('')
  + '</div></div>').join(''));

html('element-relations', data.relationships.filter(relation => relation.sourceIri === selected.iri || relation.targetIri === selected.iri)
  .map(relation => {
    const out = relation.sourceIri === selected.iri;
    const target = elements.get(out ? relation.targetIri : relation.sourceIri);
    return '<div class="relgroup"><div class="rt">' + (out ? '' : '← ') + '<b>' + esc(relation.typeLabel) + '</b>'
      + (out ? ' →' : '') + '</div><div class="relitems"><div class="relitem">' + glyph(target.typeIri)
      + elementLink(target) + '<small>' + esc(target.typeLabel) + '</small></div></div></div>';
  }).join(''));

const relationTypes = [...new Map(data.allowed.flatMap(target => target.types).map(type => [type.iri, type])).values()];
html('relation-types', relationTypes.map(type => '<li><button class="btn ghost" data-relation="' + esc(type.iri) + '">'
  + esc(type.label) + '</button></li>').join(''));

function chooseRelation(iri) {
  document.querySelectorAll('[data-relation]').forEach(button => {
    button.parentElement.classList.toggle('is-on', button.dataset.relation === iri);
    button.setAttribute('aria-pressed', String(button.dataset.relation === iri));
  });
  html('relation-targets', data.allowed.filter(target => target.types.some(type => type.iri === iri)).map(target => {
    const existing = data.relationships.some(relation =>
      relation.typeIri === iri && relation.sourceIri === selected.iri && relation.targetIri === target.iri);
    return '<li>' + glyph(elements.get(target.iri).typeIri) + esc(target.label) + (existing ? '<small>already</small>' : '') + '</li>';
  }).join(''));
}
if (relationTypes.length) chooseRelation(relationTypes[0].iri);

text('model-summary', data.label + ' · Inventory: ' + data.elements.length
  + ' · ' + data.relationships.length + ' relationships · ' + data.views.length + ' views · ArchiMate 4.0');
text('attention-findings', data.findings.length + ' services have a single realizing component');
text('attention-orphans', data.orphanCount + ' elements take part in no relationship');
text('attention-definitions', data.withoutDefinition + ' elements have no definition');
text('review-violations', data.findings.filter(finding => finding.severity === 'Violation').length);
text('review-info', data.findings.filter(finding => finding.severity === 'Info').length);

const domainCounts = data.palette.elementGroups.map(group => ({
  label: group.category,
  count: group.elements.reduce((sum, type) => sum + typeCounts.get(type.iri), 0),
  color: group.elements[0].fillColor,
}));
text('glance-domains', 'By domain · ' + data.elements.length);
html('domain-counts', domainCounts.map(domain => '<span style="flex:' + domain.count
  + ';background:' + esc(domain.color || '#eef1f7') + '">' + domain.count + '</span>').join(''));
html('domain-legend', domainCounts.map(domain => '<span>' + esc(domain.label) + ' ' + domain.count + '</span>').join(''));

function reportButtons(items) {
  return items.map(item => '<button disabled>' + esc(item.label) + '</button>').join('');
}

const orphans = data.questions.find(question => question.identifier === 'core/orphans');
text('orphans-menu', orphans.label);
text('orphans-title', orphans.label);
text('orphans-description', orphans.description);
text('orphans-answers', orphans.answers);
text('orphans-limit', orphans.doesNotProve);
text('orphan-count', data.orphanCount);
text('orphan-finding', data.orphanCount + ' of ' + data.elements.length + ' take part in no relationship');
text('report-model-label', data.label);
html('quality-questions', reportButtons(data.questions.filter(q => q !== orphans && q.stage?.endsWith('#QualityStage')).slice(0, 3)));
const capabilityQuestion = data.questions.find(question => question.iri === data.capabilityReport.question);
const capabilityCards = data.capabilityReport.cards;
text('capability-report-menu', capabilityQuestion.label);
text('capability-report-title', capabilityQuestion.label);
text('capability-report-description', capabilityQuestion.description);
text('capability-report-model', data.label);
text('capability-report-empty', capabilityCards.length ? '' : 'No capabilities were returned by this question.');
html('capability-report-cards', capabilityCards.map(card => '<div class="cap"><h3>' + esc(card.label)
  + '</h3><div class="supp">' + card.supporters.map(item => '<div>' + esc(item.label) + '</div>').join('') + '</div></div>').join(''));
const matrix = data.dependencyMatrix;
const dependencyQuestion = data.questions.find(question => question.iri === matrix.question);
text('dependency-matrix-menu', dependencyQuestion.label);
text('dependency-matrix-title', dependencyQuestion.label);
text('dependency-matrix-description', dependencyQuestion.description);
text('dependency-matrix-model', data.label);
html('dependency-matrix-columns', '<th scope="col">Provider ↓ / Consumer →</th>' + matrix.columns.map(column =>
  '<th scope="col">' + elementLink(column) + '</th>').join(''));
html('dependency-matrix-rows', matrix.rows.map(({ provider, cells }) =>
  '<tr><th scope="row">' + elementLink(provider) + '</th>' + cells.map(cell =>
    '<td colspan="' + cell.span + '">' + (cell.paths?.map(path => esc(path.label)
      + (path.via ? ' via ' + elementLink({ iri: path.via.link, label: path.via.label }) : '')).join('<br>') ?? '—')
    + '</td>').join('') + '</tr>').join(''));
text('data-quality-model', data.label);
text('data-quality-counts', ['Violation', 'Warning', 'Info'].map(level =>
  level + ' ' + data.findings.filter(finding => finding.severity === level).length).join(' · '));
byId('data-quality-grid').hidden = data.findings.length === 0;
byId('data-quality-empty').hidden = data.findings.length > 0;
html('data-quality-rows', data.findings.map(finding => {
  const element = elements.get(finding.focusNode);
  const resource = element ? elementLink(element) : esc(finding.focusNode);
  const shape = finding.withinShape ?? finding.sourceShape;
  return '<tr><td>' + esc(finding.severity) + '</td><td>' + resource + '</td><td>' + esc(finding.message)
    + '</td><td><code title="' + esc(shape) + '">' + esc(local(shape)) + '</code></td><td class="mono">'
    + esc(finding.focusNode) + '</td></tr>';
}).join(''));
const flowQuestion = data.questions.find(question => question.iri === data.interfaceFlow?.question);
const flowRows = data.interfaceFlow?.flows ?? [];
text('interface-flow-menu', flowQuestion?.label ?? 'Interface flow');
text('interface-flow-title', flowQuestion?.label ?? 'Interface flow');
text('interface-flow-description', flowQuestion?.description);
text('interface-flow-model', data.label);
text('interface-flow-empty', flowQuestion ? 'No interface flows were returned for this model.'
  : 'The loaded metamodel provides no interface flow question.');
byId('interface-flow-empty').hidden = flowRows.length > 0;
byId('interface-flow-grid').hidden = flowRows.length === 0;
html('interface-flow-rows', flowRows.map(({ source, target, label }) =>
  '<tr><td>' + elementLink(source) + '</td><td>' + esc(label) + ' →</td><td>' + elementLink(target) + '</td></tr>').join(''));
const roadmap = data.lifecycleRoadmap;
const roadmapRows = roadmap?.rows ?? [];
const roadmapChart = roadmap?.chart;
text('roadmap-model', data.label);
text('roadmap-status', !roadmap ? 'No lifecycle phase date fields declared.'
  : !roadmapRows.length ? 'No recorded lifecycle phase dates in this model.' : 'No unambiguous calendar dates to plot.');
byId('roadmap-status').hidden = !!roadmapChart;
byId('roadmap-range').hidden = !roadmapChart;
if (roadmapChart) text('roadmap-range', roadmapChart.first === roadmapChart.last
  ? roadmapChart.first : roadmapChart.first + ' to ' + roadmapChart.last);
byId('road').hidden = roadmapRows.length === 0;
function roadmapBand(band) {
  if (!band) return '—';
  const line = '<path d="M 2 7 H 98" class="track" vector-effect="non-scaling-stroke"/>';
  const marks = band.range
    ? '<rect class="phase-range" x="' + band.range.left + '" width="' + band.range.width + '" y="3" height="8"/>'
    : band.points.map(x => '<line class="phase-point" x1="' + x + '" x2="' + x
      + '" y1="2" y2="12" vector-effect="non-scaling-stroke"/>').join('');
  return '<svg viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true">' + line + marks + '</svg>';
}
html('roadmap-rows', roadmapRows.map(({ element, stage, start, end }, index) =>
  '<tr><td>' + elementLink(element) + '</td><td>' + esc(stage.label) + (stage.current ? ' (current stage)' : '')
    + '</td><td>' + roadmapBand(roadmapChart?.bands[index]) + '</td><td>' + esc(start.values.join(' · ') || '—')
    + '</td><td>' + esc(end.values.join(' · ') || '—') + '</td></tr>').join(''));
const portfolio = data.portfolio;
text('portfolio-model', data.label);
text('portfolio-status', !portfolio ? 'No two numeric fields apply to a common element type.'
  : portfolio.chart ? (portfolio.omitted ? 'Elements without one finite numeric value per axis (' + portfolio.omitted + ').' : '')
    : 'No elements have one finite numeric value on each selected axis.');
if (portfolio) {
  const x = portfolio.horizontal.label;
  const y = portfolio.vertical.label;
  byId('portfolio-axes').hidden = false;
  text('portfolio-axes', 'X · ' + x + ' / Y · ' + y);
  text('portfolio-x', 'X · ' + x);
  text('portfolio-y', 'Y · ' + y);
  html('portfolio-rows', portfolio.rows.map(row => '<tr><td>' + elementLink(row) + '</td><td>' + esc(row.x.lexical)
    + '</td><td>' + esc(row.y.lexical) + '</td><td class="mono">' + esc(row.iri) + '</td></tr>').join(''));
  const plot = portfolio.chart;
  if (plot) {
    byId('portfolio-plot').hidden = false;
    byId('portfolio-table').hidden = false;
    const { left, top, right, bottom } = plot;
    const horizontal = plot.xTicks.map(tick => `<line x1="${tick.at}" x2="${tick.at}" y1="${top}" y2="${bottom}"/>
      <text x="${tick.at}" y="${bottom + 27}" text-anchor="middle">${esc(tick.label)}</text>`).join('');
    const vertical = plot.yTicks.map(tick => `<line x1="${left}" x2="${right}" y1="${tick.at}" y2="${tick.at}"/>
      <text x="${left - 11}" y="${tick.at + 4}" text-anchor="end">${esc(tick.label)}</text>`).join('');
    const points = plot.marks.map(({ x, y, rows }) => `<circle cx="${x}" cy="${y}" r="${rows.length > 1 ? 12 : 6}"/>
      ${rows.length > 1 ? `<text class="point-count" x="${x}" y="${y}" dy=".35em" text-anchor="middle">${rows.length}</text>` : ''}`).join('');
    html('portfolio-plot', `<svg viewBox="0 0 ${plot.width} ${plot.height}" role="img" aria-label="${esc('Portfolio plot with ' + x + ' horizontally and ' + y + ' vertically')}">
      <path d="M ${left} ${top} V ${bottom} H ${right}"/>${horizontal}${vertical}${points}</svg>`);
  }
}
html('analysis-questions', reportButtons(data.questions.filter(q =>
  q !== capabilityQuestion && q !== dependencyQuestion && q !== flowQuestion && q.stage?.endsWith('#AnalysisStage')).slice(0, 2)));
html('deliverable-list', reportButtons(data.deliverables.slice(0, 3)));
text('viewpoint-menu', viewpoint.label);
text('viewpoint-title', viewpoint.label);
html('viewpoint-list', reportButtons(data.viewpoints.filter(v => v !== viewpoint && v.iri.includes('/archimate4/')).slice(0, 4)));
const services = data.elements.filter(element => local(element.typeIri) === 'Service');
const providers = service => realizations.filter(relation => relation.targetIri === service.iri).map(relation => elements.get(relation.sourceIri));
text('service-finding', services.filter(service => providers(service).length > 0).length + ' of '
  + services.length + ' services have a realizing component');
html('service-cards', services.map(service => '<div class="cap"><h3>' + glyph(service.typeIri) + esc(service.label)
  + '</h3><div class="supp">' + providers(service).map(provider => '<div>' + glyph(provider.typeIri)
    + elementLink(provider) + '<span class="via">realizes</span></div>').join('') + '</div></div>').join(''));

function center(bounds) {
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
}

function edge(bounds, toward) {
  const point = center(bounds);
  const dx = toward.x - point.x;
  const dy = toward.y - point.y;
  const scale = Math.min(bounds.width / (2 * Math.abs(dx)), bounds.height / (2 * Math.abs(dy)));
  return Number.isFinite(scale) ? { x: point.x + dx * scale, y: point.y + dy * scale } : point;
}

function diagram(view, marker = 'mock-arrow', labels = new Map()) {
  const nodes = new Map(view.nodes.map(node => [node.nodeIri, node]));
  const width = Math.max(...view.nodes.map(node => node.bounds.x + node.bounds.width)) + 35;
  const height = Math.max(...view.nodes.map(node => node.bounds.y + node.bounds.height)) + 35;
  let svg = '<svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="' + esc(view.label) + '">'
    + '<defs><marker id="' + marker + '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7"'
    + ' orient="auto"><path d="M0,1 L9,5 L0,9" fill="none" stroke="#52677b"/></marker></defs>';
  for (const link of view.links) {
    const relation = relationships.get(link.relationshipIri);
    const a = nodes.get(link.sourceNodeIri)?.bounds;
    const b = nodes.get(link.targetNodeIri)?.bounds;
    if (!a || !b || !relation) continue;
    const start = edge(a, center(b));
    const end = edge(b, center(a));
    const color = relation.sourceIri === selected.iri || relation.targetIri === selected.iri ? '#00a08c' : '#9aa9b7';
    const arrow = local(relation.typeIri) === 'Association' ? '' : ' marker-end="url(#' + marker + ')"';
    svg += '<line x1="' + start.x + '" y1="' + start.y + '" x2="' + end.x + '" y2="' + end.y
      + '" stroke="' + color + '"' + arrow + '/><text x="' + (start.x + end.x) / 2
      + '" y="' + ((start.y + end.y) / 2 - 6) + '" text-anchor="middle" font-size="10" fill="#52677b">'
      + esc(relation.typeLabel) + '</text>';
  }
  for (const node of view.nodes) {
    const element = elements.get(node.elementIri);
    if (!element) continue;
    const b = node.bounds;
    const type = types.get(element.typeIri);
    const active = element.iri === selected.iri;
    svg += '<g><rect x="' + b.x + '" y="' + b.y + '" width="' + b.width + '" height="' + b.height
      + '" rx="4" fill="' + esc(type?.fillColor || '#eef1f7') + '" stroke="' + (active ? '#00a08c' : '#52677b')
      + '" stroke-width="' + (active ? 2.5 : 1) + '"/>'
      + '<text x="' + (b.x + 8) + '" y="' + (b.y + b.height / 2 + 4) + '" font-size="12">' + esc(labels.get(element.iri) ?? element.label) + '</text>'
      + (type?.glyph ? '<image href="' + esc(type.glyph) + '" x="' + (b.x + b.width - 19) + '" y="' + (b.y + 4) + '" width="14" height="14"/>' : '')
      + '</g>';
  }
  return svg + '</svg>';
}

const payment = data.elements.find(element => local(element.iri) === 'payments');
const reviewView = { ...mainView, nodes: mainView.nodes.map(node => node.elementIri === payment.iri
  ? { ...node, bounds: { ...node.bounds, y: node.bounds.y + 48 } } : node) };
text('review-view-name', mainView.label);
text('review-view-type', mainView.type);
html('review-view-before', diagram(mainView, 'review-before-arrow'));
html('review-view-after', diagram(reviewView, 'review-after-arrow',
  new Map([[selected.iri, 'Online shop'], [payment.iri, 'Payment processing']])));

html('mock-views', data.views.map(view => '<a href="#"' + (view === mainView ? ' class="is-on"' : '') + '><span>'
  + esc(view.label) + '</span><small>' + esc(view.type) + '</small></a>').join(''));
text('diagram-title', mainView.label);
text('diagram-viewpoint', '· ' + viewpoint.label);
text('diagram-summary', mainView.nodes.length + ' placements · ' + mainView.links.length + ' links in this view · '
  + data.relationships.length + ' relationships in the model');
html('canvas', diagram(mainView));
html('mock-palette', '<h3>Relationships</h3>' + data.palette.relationshipTypes.slice(0, 7)
  .map(type => '<div class="rel">' + esc(type.label) + '</div>').join('')
  + data.palette.elementGroups.map(group => '<h3>' + esc(group.category) + '</h3>' + group.elements
    .map(type => '<div class="pi">' + glyph(type.iri) + esc(type.label) + '</div>').join('')).join(''));

const NAV = { home: 'home', inventory: 'inventory', factsheet: 'inventory', reports: 'reports', diagrams: 'diagrams' };
function show(id) {
  document.querySelectorAll('.screen').forEach(screen => screen.classList.toggle('is-on', screen.id === id));
  document.querySelectorAll('.mocktab').forEach(button => button.classList.toggle('is-on', button.dataset.screen === id));
  document.querySelectorAll('.nav a').forEach(link => link.classList.toggle('is-on', link.dataset.go === NAV[id]));
  window.scrollTo(0, 0);
}

function pickReport(id) {
  document.querySelectorAll('.report').forEach(report => report.classList.toggle('is-on', report.id === 'rep-' + id));
  document.querySelectorAll('.replist [data-rep]').forEach(button => button.classList.toggle('is-on', button.dataset.rep === id));
}

document.querySelectorAll('.mocktab').forEach(button => button.addEventListener('click', () => show(button.dataset.screen)));
document.addEventListener('click', event => {
  const relation = event.target.closest('[data-relation]');
  if (relation) chooseRelation(relation.dataset.relation);
  const report = event.target.closest('[data-rep]');
  if (report) pickReport(report.dataset.rep);
  const link = event.target.closest('[data-go]');
  if (link) {
    event.preventDefault();
    if (link.dataset.report) pickReport(link.dataset.report);
    show(link.dataset.go);
  }
});

function toggle(buttonId, panelId, onToggle) {
  const button = byId(buttonId);
  button.addEventListener('click', () => {
    const open = byId(panelId).classList.toggle('is-open');
    button.setAttribute('aria-expanded', String(open));
    onToggle?.(button, open);
  });
}

toggle('addrel', 'relpop');
toggle('trigbtn', 'trig', (button, open) => {
  button.textContent = open ? 'Hide the TriG' : 'Show the change set as TriG';
});
show('home');
