/** Квесты: выдача, шаги, завершение, подсказки. */

export class QuestSystem {
  constructor({ state, quests, onUpdate = () => {}, onNotify = () => {} }) {
    this.state = state;
    this.quests = Array.isArray(quests) ? quests : [];
    this.onUpdate = onUpdate;
    this.onNotify = onNotify;
  }

  getQuest(id) {
    return this.quests.find((quest) => quest.id === id) || null;
  }

  /** Все квесты с вычисленным статусом. */
  list() {
    return this.quests.map((quest) => {
      const saved = this.state.quests[quest.id];
      return {
        quest,
        status: saved?.status || 'none',
        steps: (quest.steps || []).map((step) => ({
          step,
          done: Boolean(saved?.steps?.[step.id]),
        })),
      };
    });
  }

  activeQuests() {
    return this.list().filter((item) => item.status === 'active');
  }

  availableFor(npcId) {
    return this.quests.find(
      (quest) => quest.giver === npcId && this.state.questStatus(quest.id) === 'none',
    );
  }

  /** Выдаёт квест: начисляет предметы, отмечает item-шаги. */
  start(questId) {
    const quest = this.getQuest(questId);
    if (!quest) return false;
    if (!this.state.startQuest(quest)) return false;
    this.onNotify('quest-start', quest);
    for (const step of quest.steps || []) {
      if (step.kind === 'item') {
        if (step.target === 'bouquet' || step.target === 'flowers') {
          this.state.addFlowers(1);
        } else if (step.target) {
          this.state.addItem(step.target);
        }
        this.state.completeStep(quest.id, step.id);
      }
    }
    this.onUpdate();
    return true;
  }

  /** Прогресс по событию: visit/talk/place/item. */
  progress(kind, targetId) {
    let changed = false;
    for (const [questId, saved] of Object.entries(this.state.quests)) {
      if (saved.status !== 'active') continue;
      const quest = this.getQuest(questId);
      if (!quest) continue;
      let allDone = true;
      for (const step of quest.steps || []) {
        if (saved.steps?.[step.id]) continue;
        if (step.kind === kind && step.target === targetId) {
          this.state.completeStep(questId, step.id);
          changed = true;
        }
        allDone = false;
      }
      this.checkCompletion(quest);
    }
    if (changed) this.onUpdate();
    return changed;
  }

  checkCompletion(quest) {
    const saved = this.state.quests[quest.id];
    if (!saved || saved.status !== 'active') return;
    const done = (quest.steps || []).every((step) => saved.steps?.[step.id]);
    if (!done) return;
    this.state.completeQuest(quest.id);
    const medal = quest.reward?.medal || '«За память»';
    this.state.addMedal(medal);
    const flowers = Number.isFinite(quest.reward?.flowers) ? quest.reward.flowers : 2;
    if (flowers > 0) this.state.addFlowers(flowers);
    this.onNotify('quest-done', quest);
    this.onUpdate();
  }

  /** Подсказка для HUD: ближайший незавершённый шаг активного квеста. */
  hint() {
    const active = this.activeQuests();
    if (active.length === 0) return null;
    const { quest, steps } = active[0];
    const next = steps.find((item) => !item.done);
    return {
      quest,
      text: next ? next.step.text : quest.title,
      remaining: steps.filter((item) => !item.done).length,
    };
  }
}
