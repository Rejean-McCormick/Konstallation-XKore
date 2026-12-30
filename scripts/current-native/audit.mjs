// Full's current-native audit, run against XKore's reader and engine.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Engine } from '../../server/engine.mjs';
import { loadLenses } from '../../server/index.mjs';
import { loadCurrentReader } from '../../server/integrations/current-native.mjs';

const [file, seal, report] = process.argv.slice(2);
assert(file && seal && report, 'Usage: node audit.mjs MANIFEST sha256:HEX REPORT');
const reader = await loadCurrentReader(file, seal);
const locales = ['fr', 'en', 'es', 'it', 'fi', 'de'];
const result = {
  format: 'konstellation.current-native-audit/1',
  publication_authorized: false,
  qualification: 'NOT_EVALUATED',
  registry_digest: reader.manifest.registry_digest,
  manifest_sha256: seal,
  repositories: 45,
  kristals: 127,
  scopes: 0,
  graph_scopes: 0,
  native_scopes: 0,
  raw_artifacts_checked: 0,
  graph_assertions: 0,
  omitted_assertions: 0,
  by_locale: Object.fromEntries(locales.map(locale => [
    locale, { graph: 0, native: 0, selected: 0, missing: 0, fallback_en: 0 },
  ])),
  browser_tested: false,
};

for (const locale of locales) assert.equal(reader.items(locale).length, 127);
for (const [index, member] of reader.manifest.members.entries()) {
  try {
    for (const locale of locales) {
      const native = reader.native(member.id, locale);
      const counts = result.by_locale[locale];
      if (member.kind === 'graph') {
        const pack = reader.graphPack(member.id, locale);
        const engine = new Engine(pack);
        const lenses = loadLenses(engine, false);
        const boot = engine.bootstrap(lenses);
        const context = boot.context;
        const c1 = pack.integration.c1;
        assert.equal(boot.entities.length, pack.entities.length);
        assert.equal(c1.declared_assertions, c1.assertion_count + c1.omitted);
        assert.equal(c1.source.revision, member.revision);
        const page = engine.query({
          schemaVersion: '0.2', context,
          selection: { entityType: 'kristal_entity', filters: [], links: [] },
          order: 'entity_id_asc', pageSize: 24,
        });
        assert.equal(page.total.value, pack.entities.length);
        if (c1.entrypoint) {
          const view = engine.constellation({
            focus: { kind: 'entity', id: c1.entrypoint.id }, context, lensRef: lenses[0].id,
            limit: 8, c1Neighbors: true, neighborOffset: 0, neighborRelation: null,
            neighborDirection: 'all',
          }, lenses);
          assert(view.neighborPage.total > 0);
          assert.equal(view.center.label, engine.entities.get(c1.entrypoint.id).label);
        }
        result.graph_scopes++;
        counts.graph++;
        counts.selected += c1.coverage.selected;
        counts.missing += c1.coverage.missing;
        if (locale !== 'en') {
          counts.fallback_en += pack.entities.filter(
            entity => entity.c1Presentation.selected?.locale === 'en',
          ).length;
        }
        if (locale === 'fr') {
          result.graph_assertions += c1.declared_assertions;
          result.omitted_assertions += c1.omitted;
        }
      } else {
        assert.equal(native.kind, 'native');
        result.native_scopes++;
        counts.native++;
      }
      if (locale === 'fr') {
        for (const descriptor of native.items) {
          const artifact = reader.artifact(member.id, locale, descriptor.index, 0);
          assert.equal(artifact.sha256, descriptor.sha256);
          result.raw_artifacts_checked++;
        }
      }
      result.scopes++;
    }
    console.log(`AUDIT ${index + 1}/127 ${member.id} ${result.scopes}/762 scopes`);
  } catch (error) {
    throw new Error(`Scope refused: ${member.id} (${result.scopes}/762): ${error.message}`, {
      cause: error,
    });
  }
}

assert.equal(result.graph_scopes, 462);
assert.equal(result.native_scopes, 300);
assert.equal(result.scopes, 762);
fs.writeFileSync(report, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify(result, null, 2));
