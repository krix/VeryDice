// Vierblättriges Kleeblatt als SVG-Pfade, Mittelpunkt (0, 0), Ausdehnung etwa ±31.
// Gemeinsame Vorlage für den Aufkleber auf dem Würfel, das Ladenbild und die Würfelleiste.
export const CLOVER_LEAF = 'M0 3C-5-4-16-9-16-19C-16-28-5-31 0-24C5-31 16-28 16-19C16-9 5-4 0 3Z';
export const CLOVER_VEIN = 'M0-9V-19';
export const CLOVER_STEM = 'M0 6Q1 20 8 29';
export const CLOVER_ANGLES = [45, 135, 225, 315];
export const CLOVER_COLORS = { leaf: '#35a552', dark: '#14602d', light: '#8be39b' };

/** SVG-Gruppe; `outline` ist die Breite des Rands um die ganze Form. */
export function cloverSvg({ outline = 0, outlineColor = '#fbfaf6' } = {}) {
  const c = CLOVER_COLORS;
  const leaves = (attrs) => CLOVER_ANGLES.map((a) => `<path d="${CLOVER_LEAF}" transform="rotate(${a})" ${attrs}/>`).join('');
  return `${outline ? `<g stroke="${outlineColor}" stroke-linejoin="round" stroke-linecap="round"><path d="${CLOVER_STEM}" fill="none" stroke-width="${4 + outline * 2}"/>${leaves(`fill="${outlineColor}" stroke-width="${outline * 2}"`)}</g>` : ''}
    <path d="${CLOVER_STEM}" fill="none" stroke="${c.dark}" stroke-width="4" stroke-linecap="round"/>${leaves(`fill="${c.leaf}" stroke="${c.dark}" stroke-width="1.6" stroke-linejoin="round"`)}
    ${CLOVER_ANGLES.map((a) => `<path d="${CLOVER_VEIN}" transform="rotate(${a})" fill="none" stroke="${c.light}" stroke-width="2" stroke-linecap="round"/>`).join('')}`;
}
