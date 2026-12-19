// Embedded fonts for the dice labels. Vite inlines the file as a data: URL
// when building – so the dice look the same offline, too.
import ebGaramond600 from '@fontsource/eb-garamond/files/eb-garamond-latin-600-normal.woff2?url';

let loaded = null;

/** Loads the fonts before the numbers are drawn into textures. */
export function loadFonts() {
  if (!loaded) {
    const face = new FontFace('DW Serif', `url(${ebGaramond600})`, { weight: '600' });
    loaded = face.load()
      .then((f) => { document.fonts.add(f); })
      .catch((e) => console.warn('Serif font not loaded, using system font', e));
  }
  return loaded;
}
