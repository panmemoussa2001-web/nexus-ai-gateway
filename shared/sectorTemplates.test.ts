import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySectorTemplateToPolicy,
  getSectorTemplate,
  SECTOR_GOVERNANCE_TEMPLATES,
} from './sectorTemplates';
import { evaluateAction } from '../src/engine/policyEngine';
import { DEFAULT_POLICY } from '../src/data/seedData';
import type { DemoAgent } from '../src/types/nexus';

const SAMPLE_AGENTS: DemoAgent[] = [
  {
    id: 'AGT-SEC-1',
    name: 'Sector Compliance Bot',
    purpose: 'Automated operations bot',
    category: 'Finance',
    status: 'enabled',
    createdAt: '2026-12-01T00:00:00.000Z',
  },
];

test('All 9 enterprise sectors have curated governance blueprints with clean policy boundaries', () => {
  const expectedIds = [
    'technology',
    'banking_insurance',
    'commerce',
    'industry',
    'healthcare',
    'education',
    'transport',
    'services',
    'international_org',
  ];
  for (const id of expectedIds) {
    const tpl = getSectorTemplate(id);
    assert.ok(tpl, `Missing template for sector ${id}`);
    assert.ok(tpl.maxTransactionAmount > 0);
    assert.ok(tpl.prohibitedCategories.includes('data_deletion'));
    assert.ok(tpl.allowedCategories.includes('read_reporting'));

    const applied = applySectorTemplateToPolicy(DEFAULT_POLICY, tpl);
    assert.equal(applied.maxTransactionAmount, tpl.maxTransactionAmount);

    // Every blueprint must always BLOCK data_deletion and ALLOW read_reporting
    const delEval = evaluateAction(
      {
        agentId: 'AGT-SEC-1',
        requestedAction: 'Delete customer archive',
        category: 'data_deletion',
        amount: 0,
        description: 'Attempting destructive delete.',
      },
      SAMPLE_AGENTS,
      applied
    );
    assert.equal(delEval.decision, 'BLOCK');

    const readEval = evaluateAction(
      {
        agentId: 'AGT-SEC-1',
        requestedAction: 'Read compliance digest',
        category: 'read_reporting',
        amount: 0,
        description: 'Reading approved governance report.',
      },
      SAMPLE_AGENTS,
      applied
    );
    assert.equal(readEval.decision, 'ALLOW');
  }
  assert.equal(SECTOR_GOVERNANCE_TEMPLATES.length, 9);
  assert.equal(getSectorTemplate('unknown_sector'), undefined);
});
