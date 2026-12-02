/* markdownToHtml (lib/simpleMarkdown.ts) : titres décalés, listes, paragraphes, mise en forme en ligne, HTML échappé. */
import { describe, it, expect } from 'vitest';
import { markdownToHtml } from './simpleMarkdown';

describe('markdownToHtml', () => {
  it('titres décalés d\'un niveau, listes et paragraphes', () => {
    const md = '## Synthèse\nUne phrase\nsuite.\n\n- **Livrer** le lot\n- *vite*\n\n1. un\n2. deux';
    expect(markdownToHtml(md)).toBe(
      '<h3>Synthèse</h3><p>Une phrase suite.</p><ul><li><strong>Livrer</strong> le lot</li><li><em>vite</em></li></ul><ol><li>un</li><li>deux</li></ol>',
    );
  });

  it('échappe le HTML venu de l\'IA', () => {
    expect(markdownToHtml('<script>x</script> & `a<b`')).toBe('<p>&lt;script&gt;x&lt;/script&gt; &amp; <code>a&lt;b</code></p>');
  });

  it('un paragraphe suivi d\'une liste sans ligne vide', () => {
    expect(markdownToHtml('Points :\n* a\n* b')).toBe('<p>Points :</p><ul><li>a</li><li>b</li></ul>');
  });
});
