// Project the pinned RDF fixture: the read-only host's inventory and, where --mock-data <file> names one, the data
// file of a clickable layout reference.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createServer } from 'vite';

const root = dirname(createRequire(import.meta.url).resolve('@linked.archi/kernel/package.json'));
const fixtures = join(root, 'fixtures/interoperability');
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  ssr: { noExternal: ['@linked.archi/kernel'] },
});

const kernelModule = path => server.ssrLoadModule('/node_modules/@linked.archi/kernel/src/' + path + '.ts');
const sortFindings = findings => [...findings].sort((a, b) =>
  a.focusNode.localeCompare(b.focusNode) || a.sourceShape.localeCompare(b.sourceShape) || a.message.localeCompare(b.message));

let model;
try {
  const { EditableModel } = await server.ssrLoadModule('/src/model/editor-session.ts');
  const { readCapabilityReport } = await server.ssrLoadModule('/src/model/capability-report.ts');
  const { readDependencyMatrix } = await server.ssrLoadModule('/src/model/dependency-matrix.ts');
  const { readInterfaceFlow } = await server.ssrLoadModule('/src/model/interface-flow.ts');
  const { hasDatedLifecycleFields } = await server.ssrLoadModule('/src/sources/element-lifecycle.ts');
  const { readLifecycleRoadmap } = await server.ssrLoadModule('/src/sources/lifecycle-roadmap.ts');
  const { plotLifecycleRoadmap } = await server.ssrLoadModule('/src/features/reports/lifecycle-roadmap-chart.ts');
  const { readPortfolioProfile, compatiblePortfolioAxes, readPortfolio } = await server.ssrLoadModule('/src/sources/portfolio-report.ts');
  const { plotPortfolio } = await server.ssrLoadModule('/src/features/reports/portfolio-chart.ts');
  const { REPORT_ROW_LIMIT } = await server.ssrLoadModule('/src/model/report-answer.ts');
  const { IRI, nn } = await kernelModule('model-manager/vocabulary');
  const { NAMESPACES } = await kernelModule('rdf-engine/namespaces');
  const { buildQuery } = await kernelModule('model-manager/questions');
  const { SparqlViewpointManager } = await kernelModule('metamodel-manager/viewpoint-manager');
  const text = await readFile(join(fixtures, 'archimate4-demo.trig'), 'utf8');
  model = await EditableModel.open(text, 'archimate4-demo.trig', { assetMode: 'offline' });
  assert.deepEqual(model.errors, []);

  const contents = model.contents();
  const elements = contents.elements.map(element => {
    const fields = model.fields(element.iri);
    return {
      ...element,
      fields: fields.filter(field => field.groupIri).map(field => ({
        path: field.path,
        label: field.label,
        group: field.group,
        groupIri: field.groupIri,
        values: model.values(element.iri, field.path),
      })),
    };
  });

  const elementLabel = model.labelOf(IRI.Element);
  const web = elements.find(e => e.iri.endsWith('/web-shop'));
  assert.ok(web, 'The layout example needs its selected element');
  const allowed = elements.filter(e => e !== web).map(e => ({
    iri: e.iri,
    label: e.label,
    types: model.permitted(web.iri, e.iri).map(({ iri, label }) => ({ iri, label })),
  }));

  const validation = await model.validate();
  assert.ok(validation);
  const findings = sortFindings(validation.results.map(result => ({
    focusNode: result.focusNode.value,
    resultPath: result.resultPath.value,
    sourceShape: result.sourceShape.value,
    message: result.message,
    severity: result.severity,
    ...(result.sourceConstraintComponent ? { sourceConstraintComponent: result.sourceConstraintComponent.value } : {}),
    ...(result.withinShape ? { withinShape: result.withinShape.value } : {}),
  })));
  const expected = JSON.parse(await readFile(join(fixtures, 'expected-findings.json'), 'utf8'));
  assert.deepEqual(findings, sortFindings(expected));

  const usedTypes = new Set(elements.map(e => e.typeIri));
  const elementGroups = [];
  for (const group of model.palette.elementGroups) {
    const types = [];
    for (const type of group.elements.filter(e => usedTypes.has(e.iri))) {
      const path = type.iconSymbol?.bundledPath;
      const glyph = path && 'data:image/svg+xml;base64,' + (await readFile(join(root, 'assets', path))).toString('base64');
      types.push({ iri: type.iri, label: type.label, fillColor: type.style?.fillColor, glyph });
    }
    if (types.length) elementGroups.push({ category: group.category, elements: types });
  }

  const modelQuestions = model.questions();
  const orphansQuestion = modelQuestions.find(q => q.identifier === 'core/orphans');
  assert.ok(orphansQuestion, 'The core questions include the orphans query');
  const orphans = model.query(buildQuery(orphansQuestion, { model: model.iri })).results;
  assert.equal(orphans?.length, 0, 'Every shop element participates in a relationship');
  const capabilityQuestion = modelQuestions.find(q => q.identifier === 'notation/archimate4/capability-realisation');
  assert.ok(capabilityQuestion, 'The default question set includes capability realization');
  const answer = model.query(buildQuery(capabilityQuestion, { model: model.iri }, { limit: REPORT_ROW_LIMIT }));
  const landscape = readCapabilityReport(model, 'mock fixture', capabilityQuestion, answer);
  assert.ok(landscape, 'The authored answer fits the capability report');
  const dependencyQuestion = modelQuestions.find(q => q.identifier === 'notation/archimate4/application-dependencies');
  assert.ok(dependencyQuestion, 'The default question set includes application dependencies');
  const dependencies = model.query(buildQuery(dependencyQuestion, { model: model.iri }, { limit: REPORT_ROW_LIMIT }));
  const matrix = readDependencyMatrix(model, dependencyQuestion, dependencies);
  assert.ok(matrix, 'The authored answer fits the dependency matrix');
  const interfaceQuestion = modelQuestions.find(q => q.identifier === 'notation/archimate4/interface-flows');
  const interfaceFlow = interfaceQuestion && readInterfaceFlow(model, interfaceQuestion, model.query(
    buildQuery(interfaceQuestion, { model: model.iri }, { limit: REPORT_ROW_LIMIT }),
  ));
  const datedPhases = hasDatedLifecycleFields(model) ? readLifecycleRoadmap(model) : null;
  const portfolioProfile = readPortfolioProfile(model);
  const horizontal = portfolioProfile.axes[0];
  const vertical = horizontal && compatiblePortfolioAxes(portfolioProfile, horizontal.path)[0];
  const portfolio = vertical ? readPortfolio(model, portfolioProfile, horizontal.path, vertical.path) : null;

  const data = {
    model: model.iri,
    label: model.label,
    metamodel: model.session.metamodelIris()[0],
    elementLabel,
    fixtureSha256: createHash('sha256').update(text).digest('hex'),
    assets: Object.fromEntries(Object.entries(model.assetDigests).sort(([a], [b]) => a.localeCompare(b))),
    elements,
    relationships: contents.relationships,
    views: contents.views.map(view => ({
      ...view,
      nodes: model.views.getNodes(view.iri),
      links: model.views.getLinks(view.iri),
    })),
    palette: {
      elementGroups,
      relationshipTypes: model.palette.relationshipTypes.map(({ iri, label }) => ({ iri, label })),
    },
    allowed,
    findings,
    viewpoints: new SparqlViewpointManager(model.store).getViewpoints().map(({ iri, label }) => ({ iri, label })),
    deliverables: model.store.getQuads(null, nn(IRI.rdfType), nn(NAMESPACES.arch + 'DeliverableTemplate'))
      .map(q => ({ iri: q.subject.value, label: model.labelOf(q.subject.value) }))
      .sort((a, b) => a.iri.localeCompare(b.iri)),
    questions: modelQuestions.map(({ iri, identifier, label, stage, description, answers, doesNotProve }) =>
      ({ iri, identifier, label, stage, description, answers, doesNotProve })),
    capabilityReport: {
      question: capabilityQuestion.iri,
      cards: landscape.data.capabilities.map(({ iri, label }) => ({ iri, label, supporters: landscape.supporters.get(iri) })),
    },
    dependencyMatrix: { question: dependencyQuestion.iri, columns: matrix.columns, rows: matrix.rows },
    interfaceFlow: interfaceFlow ? { question: interfaceQuestion.iri, flows: interfaceFlow.flows } : null,
    lifecycleRoadmap: datedPhases ? { rows: datedPhases, chart: plotLifecycleRoadmap(datedPhases) } : null,
    portfolio: portfolio ? { ...portfolio, horizontal, vertical, chart: plotPortfolio(portfolio.rows) } : null,
    orphanCount: orphans.length,
    withoutDefinition: elements.filter(e => !model.values(e.iri, IRI.definition).length).length,
  };
  const output = '// Generated by scripts/build-mock-data.mjs from the installed kernel.\nwindow.WORKSPACE_MOCK_DATA = '
    + JSON.stringify(data, null, 2) + ';\n';
  const inventory = JSON.stringify({
    model: model.iri,
    label: model.label,
    metamodels: model.metamodelIris(),
    rows: contents.elements.map(({ iri, label, typeIri }) => ({ iri, label, type: typeIri })),
  }, null, 2) + '\n';
  const option = process.argv.indexOf('--mock-data');
  const mockData = option < 0 ? undefined : process.argv[option + 1];
  assert(option < 0 || (mockData && !mockData.startsWith('--')), '--mock-data takes a file.');
  for (const [path, content] of [
    ...(mockData ? [[mockData, output]] : []),
    ['src/sources/demo-inventory.json', inventory],
  ]) {
    if (process.argv.includes('--check')) {
      if (await readFile(path, 'utf8') !== content) throw new Error('Run node scripts/build-mock-data.mjs to refresh ' + path);
    } else {
      await writeFile(path, content);
    }
  }
  console.log(data.elements.length + ' elements, ' + data.relationships.length + ' relationships, '
    + data.views.length + ' views, ' + data.findings.length + ' informational findings.');
} finally {
  model?.dispose();
  await server.close();
}
