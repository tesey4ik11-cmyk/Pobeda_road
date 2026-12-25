/** Взаимодействие: поиск ближайшего объекта и обработка клавиши E. */

import { dist2 } from '../core/utils.js?v=2026-12-25-10';

export class Interaction {
  constructor({ world, player, npcs = [], onPrompt = () => {} }) {
    this.world = world;
    this.player = player;
    this.npcs = npcs;
    this.onPrompt = onPrompt;
    this.target = null;
    this.lastTargetKey = '';
  }

  setNPCs(npcs) {
    this.npcs = npcs;
  }

  /** Обновляет цель и текст подсказки. */
  update() {
    const position = this.player.position;
    let best = null;
    let bestScore = Infinity;

    for (const monument of this.world.monuments) {
      const d = Math.sqrt(dist2(position.x, position.z, monument.position.x, monument.position.z));
      const radius = monument.radius;
      const score = d / radius;
      if (score <= 1 && score < bestScore) {
        bestScore = score;
        best = { type: 'monument', ref: monument, label: 'осмотреть' };
      }
    }
    for (const npc of this.npcs) {
      if (npc.def?.ambient) continue;
      const d = Math.sqrt(dist2(position.x, position.z, npc.position.x, npc.position.z));
      const score = d / 3.2;
      if (score <= 1 && score < bestScore) {
        bestScore = score;
        best = { type: 'npc', ref: npc, label: `поговорить · ${npc.name}` };
      }
    }
    if (Array.isArray(this.world.ferryPiers)) {
      for (const pier of this.world.ferryPiers) {
        const d = Math.sqrt(dist2(position.x, position.z, pier.x, pier.z));
        const score = d / 10;
        if (score <= 1 && score < bestScore) {
          const ferry = this.world.ferry;
          const docked = ferry && !ferry.moving && ferry.side === pier.side;
          bestScore = score;
          best = { type: 'ferry', ref: pier, label: docked ? 'сесть на паром' : 'вызвать паром' };
        }
      }
    }

    const key = best ? `${best.type}:${best.ref.id || best.ref.name}` : '';
    if (key !== this.lastTargetKey) {
      this.lastTargetKey = key;
      this.onPrompt(best);
    }
    this.target = best;
    return best;
  }

  interact() {
    if (!this.target) return null;
    return this.target;
  }
}
