// All the screen furniture lives here: the gem pips, the gravity card, the
// skyline altimeter, the block belt, toasts, and the title, loading, pause and
// ending overlays. The WebGL view never touches the DOM.

import { BUILD_ORDER, BLOCKS } from './blockbook.js';
import { VOID_LIMITS } from './config.js';

const find = (id) => document.getElementById(id);

function cssColor(tone) {
  const toByte = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255);
  return `rgb(${toByte(tone[0])}, ${toByte(tone[1])}, ${toByte(tone[2])})`;
}

export class Screen {
  constructor(handlers) {
    this.handlers = handlers;
    this.pockets = [];
    this.altitudeSpan = VOID_LIMITS.above - VOID_LIMITS.below;
    this.el = {
      hud: find('hud'),
      title: find('title-screen'),
      loading: find('loading-screen'),
      loadFill: find('loading-fill'),
      loadNote: find('loading-note'),
      pause: find('pause-screen'),
      end: find('end-screen'),
      endKicker: find('end-kicker'),
      endTitle: find('end-title'),
      endCopy: find('end-copy'),
      endStats: find('end-stats'),
      again: find('btn-again'),
      seed: find('seed-readout'),
      gemRow: find('gem-row'),
      gemCount: find('gem-count'),
      gravityCard: find('gravity-card'),
      gravityWord: find('gravity-word'),
      flipHint: find('flip-hint'),
      altTick: find('alt-tick'),
      altBand: find('alt-band'),
      objective: find('objective-text'),
      nearest: find('nearest-gem'),
      belt: find('belt'),
      toasts: find('toast-stack'),
      tagline: find('tagline'),
    };

    for (let i = 0; i < 6; i++) {
      const pip = document.createElement('span');
      pip.className = 'gem';
      this.el.gemRow.appendChild(pip);
    }

    find('btn-enter').addEventListener('click', () => handlers.onEnter());
    find('btn-reseed').addEventListener('click', () => handlers.onReseed());
    find('btn-again').addEventListener('click', () => handlers.onAgain());
    find('btn-fresh').addEventListener('click', () => handlers.onReseed());
    this.el.pause.addEventListener('click', () => handlers.onResume());

    this.setSkylineBand();
  }

  setSkylineBand() {
    const floor = ((28 - VOID_LIMITS.below) / this.altitudeSpan) * 100;
    const ceiling = ((59 - VOID_LIMITS.below) / this.altitudeSpan) * 100;
    this.el.altBand.style.bottom = floor + '%';
    this.el.altBand.style.height = (ceiling - floor) + '%';
  }

  setSeed(seed) {
    this.el.seed.textContent = String(seed);
  }

  buildBelt() {
    this.el.belt.innerHTML = '';
    this.pockets = BUILD_ORDER.map((id) => {
      const def = BLOCKS[id];
      const pocket = document.createElement('div');
      pocket.className = 'pocket';
      const chip = document.createElement('span');
      chip.className = 'pocket__chip';
      chip.style.background = `linear-gradient(155deg, ${cssColor(def.crown)}, ${cssColor(def.flank)} 62%, ${cssColor(def.underside)})`;
      const name = document.createElement('span');
      name.className = 'pocket__name';
      name.textContent = def.short;
      const count = document.createElement('span');
      count.className = 'pocket__count';
      pocket.append(chip, name, count);
      this.el.belt.appendChild(pocket);
      return { pocket, count, id };
    });
  }

  updateBelt(counts, selected) {
    this.pockets.forEach((slot, index) => {
      slot.pocket.classList.toggle('is-held', index === selected);
      const amount = counts[slot.id];
      slot.count.textContent = amount === Infinity ? '\u221E' : String(amount ?? 0);
      slot.count.style.opacity = amount > 0 ? '1' : '0.35';
    });
  }

  setGems(count) {
    const pips = this.el.gemRow.children;
    for (let i = 0; i < pips.length; i++) pips[i].classList.toggle('is-lit', i < count);
    this.el.gemCount.textContent = `${count} / 6`;
  }

  setGravity(sign) {
    this.el.gravityWord.textContent = sign > 0 ? 'DOWN' : 'UP';
    this.el.gravityCard.classList.toggle('is-up', sign < 0);
  }

  setFlipAvailable(available) {
    this.el.flipHint.classList.toggle('is-hidden', !available);
  }

  setAltitude(y) {
    const t = (y - VOID_LIMITS.below) / this.altitudeSpan;
    const clamped = Math.max(0, Math.min(1, t));
    this.el.altTick.style.bottom = `calc(${clamped * 100}% - 1px)`;
  }

  setObjective(text, nearest) {
    this.el.objective.textContent = text;
    this.el.nearest.textContent = nearest || '';
  }

  setTagline(text) {
    this.el.tagline.textContent = text;
  }

  showTitle(visible) {
    this.el.title.classList.toggle('is-hidden', !visible);
  }

  showHud(visible) {
    this.el.hud.classList.toggle('is-hidden', !visible);
  }

  showLoading(visible) {
    this.el.loading.classList.toggle('is-hidden', !visible);
  }

  setLoading(progress, note) {
    const percent = Math.max(3, Math.min(100, Math.round(progress * 100)));
    this.el.loadFill.style.width = percent + '%';
    if (note) this.el.loadNote.textContent = note;
  }

  showPause(visible) {
    this.el.pause.classList.toggle('is-hidden', !visible);
  }

  toast(message, milliseconds = 2100) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    this.el.toasts.appendChild(toast);
    window.setTimeout(() => toast.classList.add('is-leaving'), milliseconds);
    window.setTimeout(() => toast.remove(), milliseconds + 500);
  }

  showEnding({ kicker, title, copy, stats, failure, again }) {
    this.el.endKicker.textContent = kicker;
    this.el.endKicker.classList.toggle('is-failure', Boolean(failure));
    this.el.endTitle.textContent = title;
    this.el.endCopy.textContent = copy;
    this.el.endStats.innerHTML = '';
    for (const stat of stats) {
      const wrapper = document.createElement('div');
      const term = document.createElement('dt');
      term.textContent = stat.label;
      const value = document.createElement('dd');
      value.textContent = stat.value;
      wrapper.append(term, value);
      this.el.endStats.appendChild(wrapper);
    }
    this.el.again.textContent = again;
    this.el.end.classList.remove('is-hidden');
  }

  hideEnding() {
    this.el.end.classList.add('is-hidden');
  }
}
