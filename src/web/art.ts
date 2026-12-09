// Line illustrations, drawn inline as SVG (no files, no scripts). White strokes, for royal blue backgrounds.

const car = (x: number, y: number, s = 1) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M2 18h4a5 5 0 0 1 10 0h18a5 5 0 0 1 10 0h4v-7l-6-2-7-7H15L8 9l-6 2z"/><circle cx="11" cy="18" r="3.5"/><circle cx="39" cy="18" r="3.5"/><path d="M17 9h9V4h-4zM29 9h7l-5-5h-2z"/></g>`;

/** A car carrier on the road, about 420×170. */
export const CARRIER = `<svg class="art-carrier" viewBox="0 0 420 170" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
<path d="M8 150h404" opacity=".35"/><path d="M40 160h60M150 160h40M260 160h80" opacity=".2"/>
<path d="M20 118h262v14H20z"/><path d="M20 118 34 72h240l8 46"/><path d="M34 72h240" />
<path d="M58 72v46M120 72v46M186 72v46M248 72v46" opacity=".5"/>
${car(40, 50, 1.25)}${car(150, 50, 1.25)}${car(58, 96, 1.2)}${car(178, 96, 1.2)}
<path d="M290 132V78a6 6 0 0 1 6-6h48l24 26h22a6 6 0 0 1 6 6v28z"/><path d="M302 84h36l16 16h-52z"/><path d="M282 132h118"/>
<circle cx="56" cy="138" r="10"/><circle cx="84" cy="138" r="10"/><circle cx="240" cy="138" r="10"/><circle cx="322" cy="138" r="10"/><circle cx="378" cy="138" r="10"/>
<circle cx="56" cy="138" r="3"/><circle cx="84" cy="138" r="3"/><circle cx="240" cy="138" r="3"/><circle cx="322" cy="138" r="3"/><circle cx="378" cy="138" r="3"/>
<path d="M392 104h6" stroke-width="3"/></svg>`;

/** A route: pin to pin with a dashed line, about 160×60. */
export const ROUTE = `<svg class="art-route" viewBox="0 0 160 60" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
<path d="M22 40c30-34 86 22 116-12" stroke-dasharray="4 6"/><path d="M22 46s-10-10-10-17a10 10 0 0 1 20 0c0 7-10 17-10 17z"/><circle cx="22" cy="29" r="3"/>
<path d="M138 34s-10-10-10-17a10 10 0 0 1 20 0c0 7-10 17-10 17z"/><circle cx="138" cy="17" r="3"/></svg>`;
