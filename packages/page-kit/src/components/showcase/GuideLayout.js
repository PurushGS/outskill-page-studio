import { GuideSteps } from './GuideSteps.js';

/** Resolves guide references independently of their visual position on the page. */
export class GuideLayout {
  static source(page, block) {
    return (page.blocks || []).find((entry) => entry.type === GuideSteps.type
      && (!block.props?.sourceId || entry.id === block.props.sourceId));
  }

  static steps(page, block) {
    const source = this.source(page, block);
    if (!source) return [];
    const props = { ...GuideSteps.defaults, ...source.props };
    const open = GuideSteps.openCount(props);
    return props.steps.map((step, index) => ({ step, index, source }))
      .filter(({ step, index }) => index >= open && (!block.props?.stepId || step.id === block.props.stepId));
  }

  /** Mutates a draft in one transaction; callers supply undo/persistence. Existing pages need no migration. */
  static split(page, blockId) {
    const position = page.blocks.findIndex((block) => block.id === blockId);
    const block = page.blocks[position];
    if (block?.type !== 'sc-guide-rest' || block.props?.stepId) return [];
    const source = this.source(page, block);
    if (!source || !this.steps(page, block).length) return [];
    source.props = { ...GuideSteps.defaults, ...source.props };
    source.props.steps = structuredClone(source.props.steps);
    const stepIds = new Set(source.props.steps.map((step) => step.id).filter(Boolean));
    for (const step of source.props.steps) {
      if (step.id) continue;
      step.id = this.uniqueId('step', stepIds);
      stepIds.add(step.id);
    }
    const blockIds = new Set(page.blocks.map((entry) => entry.id));
    const sections = this.steps(page, block).map(({ step }, index) => {
      const id = index === 0 ? block.id : this.uniqueId(`${block.id}-step`, blockIds);
      blockIds.add(id);
      return { ...structuredClone(block), id, props: { ...block.props, sourceId: source.id, stepId: step.id } };
    });
    page.blocks.splice(position, 1, ...sections);
    return sections.map((section) => section.id);
  }

  static uniqueId(prefix, taken) {
    let index = 1;
    while (taken.has(`${prefix}-${index}`)) index++;
    return `${prefix}-${index}`;
  }
}
