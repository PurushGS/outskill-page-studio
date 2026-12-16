/**
 * The form's questions, as the backend describes them:
 *
 *   defaultStandardQuestion   shown first; the option picked decides which follow-ups appear
 *   standardQuestionsFlow     [{ optionId, followUpQuestions }]
 *   unconditionalQuestions    always shown
 *   scholarshipQuestions      always shown, after the unconditional ones
 *
 * Pure logic with no DOM, so it is easy to test and reuse.
 */
const CHOICE_CATEGORIES = new Set(['ONE_OF_MANY', 'DROPDOWN']);

export class QuestionFlow {
  constructor(data = {}) {
    this.standard = data?.defaultStandardQuestion?.options?.length ? { ...data.defaultStandardQuestion, isStandard: true } : null;
    this.flow = Array.isArray(data?.standardQuestionsFlow) ? data.standardQuestionsFlow : [];
    this.always = [...(data?.unconditionalQuestions || []), ...(data?.scholarshipQuestions || [])];
  }

  get isEmpty() {
    return !this.standard && this.always.length === 0;
  }

  /**
   * Every question on the form once, for the studio's "Questions on this form"
   * list (same order and filtering as the LP admin): the standard question,
   * then all follow-ups of every option, then the always-shown ones. Questions
   * without a title, or whose title is an unfilled [[placeholder]], are skipped.
   */
  all() {
    const seen = new Set();
    const out = [];
    const add = (questions) => questions.forEach((q) => {
      const real = q && typeof q === 'object' && q.title && !/^\[\[.*\]\]$/.test(String(q.title).trim());
      if (real && !seen.has(q.id)) {
        seen.add(q.id);
        out.push(q);
      }
    });
    add(this.standard ? [this.standard] : []);
    this.flow.forEach((block) => add(block.followUpQuestions || []));
    add(this.always);
    return out;
  }

  /**
   * Questions to show, in order, once `standardOptionId` is picked on the standard question (or null).
   * `extra` are the questions some answers bring on top (see conditionalOptionIds): shown after the follow-ups.
   */
  visible(standardOptionId = null, extra = []) {
    const followUps = this.#followUps(standardOptionId);
    const shown = new Set(followUps.map((q) => q.id));
    const extras = [];
    for (const question of extra) {
      if (shown.has(question.id)) continue; // already shown (as a follow-up, or listed twice)
      shown.add(question.id);
      extras.push(question);
    }
    return [
      ...(this.standard ? [this.standard] : []),
      ...followUps,
      ...extras,
      ...this.always.filter((q) => !shown.has(q.id)),
    ];
  }

  #followUps(standardOptionId) {
    return standardOptionId == null || standardOptionId === ''
      ? []
      : this.flow.find((block) => String(block.optionId) === String(standardOptionId))?.followUpQuestions || [];
  }

  /**
   * The option ids picked on questions that can bring extra questions (Founder, Student, "Coding"...): the standard
   * question and the follow-ups marked allowConditionality. They are what the backend's conditional-question call takes.
   * `values` maps a question id to the picked option id.
   */
  conditionalOptionIds(standardOptionId, values = new Map()) {
    const ids = [];
    if (this.standard?.allowConditionality && standardOptionId != null && /^\d+$/.test(String(standardOptionId))) ids.push(Number(standardOptionId));
    for (const question of this.#followUps(standardOptionId)) {
      const picked = values.get(question.id);
      if (question.allowConditionality && picked != null && /^\d+$/.test(String(picked))) ids.push(Number(picked));
    }
    return ids;
  }

  /**
   * The payload the backend's response API takes for one answer, or null if
   * there is nothing to send. `value` is the picked optionId or the typed text.
   */
  /**
   * An answer as one readable field for analytics: the question's title as a
   * snake_case key ("What do you currently do?" → what_do_you_currently_do)
   * and the picked option's title or the typed text. null when unanswered.
   */
  static fieldFor(question, value) {
    const answer = QuestionFlow.answerFor(question, value);
    if (!answer) return null;
    const key = String(question.title || `question_${question.id}`).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 50) || `question_${question.id}`;
    return [key, answer.responses.join(', ')];
  }

  static answerFor(question, value) {
    const base = {
      questionId: question.id,
      formsQuestionIdentityId: question.formsQuestionIdentityId,
      questionType: question.questionType,
      questionCategory: question.questionCategory,
    };
    if (question.options?.length && (CHOICE_CATEGORIES.has(question.questionCategory) || question.isStandard)) {
      const option = question.options.find((o) => String(o.optionId) === String(value));
      // Like the application form: custom questions are stored by their text (no option id), standard ones keep it.
      const custom = /^CUSTOM_/.test(String(question.questionType));
      return option ? { ...base, responses: [option.title], optionIds: custom ? [] : [option.optionId] } : null;
    }
    const text = String(value ?? '').trim();
    return text ? { ...base, responses: [text] } : null;
  }
}
