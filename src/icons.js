// Icons drawn by script, from the same Phosphor set index.html inlines at build time. Phosphor has no fridge, so
// that one is drawn here in its regular style: a 256 grid and a 16 stroke.
import cube from '@phosphor-icons/core/assets/regular/cube.svg?raw';
import box from '@phosphor-icons/core/assets/regular/package.svg?raw';
import drop from '@phosphor-icons/core/assets/regular/drop.svg?raw';
import grains from '@phosphor-icons/core/assets/regular/grains.svg?raw';
import suitcase from '@phosphor-icons/core/assets/regular/suitcase-rolling.svg?raw';
import tv from '@phosphor-icons/core/assets/regular/television-simple.svg?raw';
import washer from '@phosphor-icons/core/assets/regular/washing-machine.svg?raw';
import couch from '@phosphor-icons/core/assets/regular/couch.svg?raw';
import bed from '@phosphor-icons/core/assets/regular/bed.svg?raw';
import lockers from '@phosphor-icons/core/assets/regular/lockers.svg?raw';
import table from '@phosphor-icons/core/assets/regular/table.svg?raw';
import chair from '@phosphor-icons/core/assets/regular/chair.svg?raw';
import minus from '@phosphor-icons/core/assets/bold/minus-bold.svg?raw';
import plus from '@phosphor-icons/core/assets/bold/plus-bold.svg?raw';

const fridge = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none" stroke="currentColor" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"><rect x="56" y="24" width="144" height="208" rx="16"/><line x1="56" y1="96" x2="200" y2="96"/><line x1="88" y1="52" x2="88" y2="68"/><line x1="88" y1="124" x2="88" y2="156"/></svg>';

const SVG = {
  cube, package: box, drop, grains, 'suitcase-rolling': suitcase, 'television-simple': tv, 'washing-machine': washer,
  fridge, couch, bed, lockers, table, chair, minus, plus,
};

/** The icon as markup, sized and hidden from screen readers like the ones in index.html. */
export const icon = (name) => SVG[name].replace('<svg ', '<svg class="icon" aria-hidden="true" focusable="false" ');
