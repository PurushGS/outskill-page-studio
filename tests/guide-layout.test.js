import test from 'node:test';
import assert from 'node:assert/strict';
import { GuideLayout } from '../packages/page-kit/src/components/showcase/GuideLayout.js';
import { PageStore } from '../apps/studio/src/PageStore.js';
import { createDefaultRegistry, IconLibrary, PageRenderer } from '../packages/page-kit/src/index.js';
import { templates } from '../templates/index.js';

const renderer = new PageRenderer({ registry: createDefaultRegistry(), icons: new IconLibrary() });

test('split steps move across the form, survive saving, and retain linked content', () => {
  const page = structuredClone(templates['staying-ahead-guide']);
  const group = page.blocks.find((block) => block.type === 'sc-guide-rest');
  const original = GuideLayout.steps(page, group).map(({ step }) => step.title);
  const ids = GuideLayout.split(page, group.id);
  assert.equal(ids.length, original.length);
  assert.equal(new Set(page.blocks.map((block) => block.id)).size, page.blocks.length);
  const selected = page.blocks.find((block) => block.id === ids[1]);
  page.blocks.splice(page.blocks.indexOf(selected), 1);
  page.blocks.splice(page.blocks.findIndex((block) => block.type === 'lead-form'), 0, selected);
  const reference = GuideLayout.steps(page, selected)[0];
  reference.step.title = 'Updated linked title';
  // Reordering the source list must not change which content the placed section references.
  const steps = reference.source.props.steps;
  [steps[2], steps[3]] = [steps[3], steps[2]];
  const saved = JSON.parse(JSON.stringify(page));
  assert.equal(GuideLayout.steps(saved, selected)[0].step.title, 'Updated linked title');
  const output = renderer.render(saved);
  const formId = saved.blocks.find((block) => block.type === 'lead-form').id;
  assert.ok(output.indexOf(`data-block-id="${selected.id}"`) < output.indexOf(`data-block-id="${formId}"`));
  assert.equal((output.match(/class="o-step o-lockstep"/g) || []).length, original.length);
  assert.equal((output.match(/Updated linked title/g) || []).length, 2, 'sidebar and locked section share the title');
  assert.deepEqual(GuideLayout.split(saved, selected.id), [], 'already split sections are not split again');
});

test('splitting is one undoable edit and leaves legacy rendering unchanged until requested', () => {
  const store = new PageStore();
  store.load(templates['guide-page']);
  const original = JSON.stringify(store.page);
  const output = renderer.render(store.page);
  const group = store.page.blocks.find((block) => block.type === 'sc-guide-rest');
  store.mutate((page) => GuideLayout.split(page, group.id));
  assert.equal(store.isDirty, true);
  store.undo();
  assert.equal(JSON.stringify(store.page), original);
  assert.equal(renderer.render(store.page), output);
  assert.equal(store.isDirty, false);
});
