import { ART, type ArtStage } from '@/lib/art';

/** What ART.stage(state, { id, tier, clears }) draws. */
export type PlantLook = { id: string; state: ArtStage; tier: number; clears?: number };

const OUT = 'cubic-bezier(.23, 1, .32, 1)';
const IN_OUT = 'cubic-bezier(.45, 0, .2, 1)';
const LONGEST = 1200; // docs/design.md: celebrations take up to 1.2 s
const RANK: Record<ArtStage, number> = { stone: 0, refresh: 1, learning: 1, 'getting-there': 2, mastered: 3 };
const running = new WeakMap<HTMLElement, () => void>();

const all = (root: Element, selector: string) => [...root.querySelectorAll<SVGGraphicsElement>(selector)];
// The stage's own plant, not the little garden sprigs inside a tier.
const body = (svg: Element) => all(svg, ':scope > .sway, :scope > .droop, :scope > .seedling');

/**
 * Shows the `from` look over a row's `.plant`, whose art is already `to`, and changes it on play().
 * Animates only opacity, translate, scale, rotate and one stroke, so the art's own loops keep their place.
 * Not for reduced motion: do not call it there.
 */
export function plantChange(plant: HTMLElement, from: PlantLook, to: PlantLook): { play(): Promise<void>; cancel(): void } {
  running.get(plant)?.();
  const now = plant.querySelector<SVGSVGElement>('svg.art');
  const animations: Animation[] = [];
  let old: HTMLSpanElement | undefined;

  const add = (element: Element, frames: Keyframe[], options: KeyframeAnimationOptions) => {
    const animation = element.animate(frames, { easing: OUT, fill: 'backwards', ...options });
    animation.pause();
    animations.push(animation);
  };
  // From the given state into whatever the art looks like on its own.
  const enter = (elements: Element[], start: Keyframe, delay: number, duration: number, stagger = 0) =>
    elements.forEach((element, i) => add(element, [{ ...start, offset: 0 }], { delay: delay + i * stagger, duration }));
  // For the old layer: hold the end state until the layer is removed.
  const leave = (element: Element, frames: Keyframe[], delay: number, duration: number, easing = IN_OUT) =>
    add(element, frames, { delay, duration, easing, fill: 'both' });

  const showOld = (look: PlantLook) => {
    old = document.createElement('span');
    old.setAttribute('aria-hidden', 'true');
    old.style.cssText = 'position:absolute;inset:0;pointer-events:none';
    old.innerHTML = ART.stage(look.state, { id: look.id, tier: look.tier, clears: look.clears, next: !!plant.closest('.current') });
    plant.append(old);
    return old.querySelector('svg')!;
  };
  // The new art waits out of sight, then the old layer fades away above it.
  const swap = (at: number, duration = 220) => {
    add(now!, [{ opacity: 0 }, { opacity: 0 }], { duration: at || 1 });
    leave(old!, [{ opacity: 1 }, { opacity: 0 }], at, duration);
  };

  const ringFill = (svg: Element, delay: number, duration: number) => all(svg, '.seg-new').forEach(segment =>
    add(segment, [{ strokeDashoffset: 1, opacity: 0 }, { opacity: 1, offset: 0.05 }, { strokeDashoffset: 0, opacity: 1 }], { delay, duration }));

  const hop = (svg: Element, delay: number) => body(svg).forEach(element => add(element, [
    { scale: '1 1' }, { scale: '1.07 .92', offset: 0.2 }, { scale: '.95 1.1', offset: 0.5 }, { scale: '1.03 .97', offset: 0.75 }, { scale: '1 1' },
  ], { delay, duration: 560, easing: IN_OUT }));

  // Petals, leaves, bud and shine opening, for whichever of them the new art has.
  const open = (svg: Element, at: number) => {
    enter(all(svg, ':scope > .sway .leaf'), { scale: 0.2 }, at, 380, 80);
    all(svg, '.bud').forEach(bud => add(bud, [{ scale: 0.45, transformOrigin: '60px 48px' }, { scale: 1, transformOrigin: '60px 48px' }], { delay: at + 60, duration: 420 }));
    all(svg, ':scope > .sway .petal').forEach(petal => {
      const order = Number.parseFloat(petal.style.animationDelay) || 0; // the art already says who opens first
      add(petal, [{ scale: 0.3, rotate: '-28deg', opacity: 0, offset: 0 }], { delay: at + order * 0.5, duration: 420 });
    });
    enter(all(svg, ':scope > .sway .heart-of'), { scale: 0.4, opacity: 0 }, at, 320);
    enter(all(svg, '.halo'), { scale: 0.5, opacity: 0 }, at + 250, 500);
    enter(all(svg, '.sparkle'), { scale: 0.3, opacity: 0 }, at + 420, 360, 90);
  };

  // Extra garden detail pops up from the ground.
  const tiers = (svg: Element, shown: number, at: number) => all(svg, ':scope > .tier').slice(shown).forEach((tier, i) => {
    const box = tier.getBBox();
    const transformOrigin = `${box.x + box.width / 2}px ${box.y + box.height}px`;
    add(tier, [
      { scale: 0.3, opacity: 0, transformOrigin }, { scale: 1.12, opacity: 1, transformOrigin, offset: 0.7 }, { scale: 1, opacity: 1, transformOrigin },
    ], { delay: at + i * 140, duration: 520 });
  });

  // Thirsty to well: the drop soaks in, the gloom lifts, the head comes up and the flower reopens.
  const recover = () => {
    const before = showOld(from);
    all(before, '.drop').forEach(drop => leave(drop, [
      { translate: '0 0', scale: 1, opacity: 1, transformOrigin: '109px 45px' },
      { translate: '-29px 24px', scale: 0.25, opacity: 0, transformOrigin: '109px 45px' },
    ], 0, 340, 'cubic-bezier(.5, 0, .9, .6)'));
    all(before, '.aozame, .glow, .tatesen').forEach(gloom => leave(gloom, [{ opacity: 1 }, { opacity: 0 }], 120, 340));
    body(before).forEach(element => leave(element, [{ rotate: '0deg', scale: '1 1' }, { rotate: '-12deg', scale: '1.02 1.1' }], 200, 380));
    swap(470, 110);
    body(now!).forEach(element => add(element, [
      { rotate: '24deg', scale: '1 .9' }, { rotate: '-4deg', scale: '.97 1.07', offset: 0.55 }, { rotate: '1.5deg', scale: '1.01 .98', offset: 0.8 }, { rotate: '0deg', scale: '1 1' },
    ], { delay: 470, duration: 760, easing: IN_OUT }));
    all(now!, ':scope > .sway .petal').forEach((petal, i) => add(petal, [{ scale: 0.7, offset: 0 }], { delay: 620 + (i % 8) * 25, duration: 420 }));
    enter(all(now!, '.halo'), { scale: 0.5, opacity: 0 }, 760, 540);
    enter(all(now!, '.sparkle'), { scale: 0.3, opacity: 0 }, 900, 360, 100);
  };

  // A step up: the old plant gathers itself, the new one springs from the soil and opens.
  const grow = () => {
    // The clear that finishes a stage fills the last part of the ring before the flower opens.
    const last = from.clears !== undefined && to.clears === undefined;
    const before = showOld(last ? { ...from, clears: from.clears! + 1 } : from);
    const wait = last ? 360 : 0;
    if (last) ringFill(before, 0, 340);
    body(before).forEach(element => leave(element, [{ scale: '1 1' }, { scale: '1.12 .84', offset: 0.6 }, { scale: '.92 1.12' }], wait, 300));
    swap(wait + 250, 180);
    const small = from.state === 'stone' ? '.2 .1' : '.7 .6';
    body(now!).forEach(element => add(element, [
      { scale: small }, { scale: '.96 1.1', offset: 0.55 }, { scale: '1.03 .97', offset: 0.8 }, { scale: '1 1' },
    ], { delay: wait + 260, duration: 620 }));
    open(now!, wait + 380);
    tiers(now!, 0, wait + 900);
    if (from.clears !== undefined && to.clears !== undefined && to.clears > from.clears) ringFill(now!, wait + 700, 500);
  };

  if (now) {
    if (from.state === 'refresh' && to.state !== 'refresh') recover();
    else if (RANK[to.state] > RANK[from.state]) grow();
    else if (from.state !== to.state) { showOld(from); swap(0, 400); } // a step back: just a quiet fade
    else if ((to.clears ?? 0) > (from.clears ?? 0)) { ringFill(now, 0, 600); hop(now, 250); enter(all(now, '.sparkle'), { scale: 0.3, opacity: 0 }, 480, 360, 90); }
    else if (to.tier > from.tier) { hop(now, 0); tiers(now, Math.max(0, Math.min(from.tier, 3)), 200); enter(all(now, ':scope > .sparkle'), { scale: 0.3, opacity: 0 }, 420, 360, 90); }
  }

  const length = Math.max(0, ...animations.map(animation => Number(animation.effect!.getComputedTiming().endTime)));
  if (length > LONGEST) for (const animation of animations) animation.playbackRate = length / LONGEST;

  let over = false;
  const cancel = () => {
    if (over) return;
    over = true;
    running.delete(plant);
    for (const animation of animations) animation.cancel();
    old?.remove();
  };
  // Read `finished` now: cancel() swaps in a fresh promise that would never settle.
  const done = Promise.all(animations.map(animation => animation.finished)).then(cancel, cancel);
  running.set(plant, cancel);

  return {
    play() {
      if (!over) for (const animation of animations) animation.play();
      return done;
    },
    cancel,
  };
}
