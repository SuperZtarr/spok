/* Tests du découpage partagé d'une description par titres (@spok/shared descriptionSections) : source unique de
   l'aperçu de la modale « Éclater en sous-éléments » et de la route POST /items/:id/split. Arbre H1 › H2 › H3, premier
   niveau = titre le plus haut présent (H1 ajouté 2026-12-02) ; un sous-titre reste dans son parent sauf s'il est choisi. */
import { describe, it, expect } from 'vitest'
import { splitDescriptionSections, planDescriptionSplit, hasDescriptionHeadings } from '@spok/shared'

const html = '<p>Intro</p><h3>Avant</h3><p>x</p><h2>Alpha</h2><p>a</p><h3><strong>Beta</strong></h3><p>b</p><h3>Delta</h3><p>d</p><h2>Gamma</h2>'

describe('splitDescriptionSections', () => {
  it('une section par H2, qui embarque ses H3 ; un H3 avant le premier H2 reste dans le texte d\'avant', () => {
    const { preContent, sections } = splitDescriptionSections(html)
    expect(preContent).toBe('<p>Intro</p><h3>Avant</h3><p>x</p>')
    expect(sections.map((s) => s.title)).toEqual(['Alpha', 'Gamma'])
    expect(sections[0].level).toBe(2)
    expect(sections[0].body).toBe('<p>a</p><h3><strong>Beta</strong></h3><p>b</p><h3>Delta</h3><p>d</p>')
    expect(sections[0].intro).toBe('<p>a</p>')
    expect(sections[0].subsections.map((s) => s.title)).toEqual(['Beta', 'Delta'])
    expect(sections[0].subsections[0].headingHtml).toBe('<h3><strong>Beta</strong></h3>')
    expect(sections[1].body).toBe('')
    expect(sections[1].subsections).toEqual([])
  })

  it('H1 présent : premier niveau H1, puis H2, puis H3', () => {
    const { sections } = splitDescriptionSections('<h1>Un</h1><p>u</p><h2>Deux</h2><h3>Trois</h3><p>t</p><h1>Autre</h1>')
    expect(sections.map((s) => [s.title, s.level])).toEqual([['Un', 1], ['Autre', 1]])
    expect(sections[0].subsections[0].title).toBe('Deux')
    expect(sections[0].subsections[0].subsections[0].title).toBe('Trois')
  })

  it('H3 seuls (description issue de « Absorber les enfants ») : premier niveau H3', () => {
    const { sections } = splitDescriptionSections('<h3>Enfant A</h3><p>a</p><h3>Enfant B</h3>')
    expect(sections.map((s) => s.title)).toEqual(['Enfant A', 'Enfant B'])
  })

  it('titre : entités HTML décodées (« &amp; » → « & »)', () => {
    const { sections } = splitDescriptionSections('<h2>6. Encombrement &amp; Port d&#39;Objets</h2><h2>&lt;b&gt;&nbsp;&#x41;</h2>')
    expect(sections.map((s) => s.title)).toEqual(['6. Encombrement & Port d\'Objets', '<b> A'])
  })

  it('titre : code numérique hors Unicode laissé tel quel, sans lever', () => {
    const { sections } = splitDescriptionSections('<h2>A &#99999999; B &#xD800; C</h2>')
    expect(sections.map((s) => s.title)).toEqual(['A &#99999999; B &#xD800; C'])
  })

  it('« Éclater » proposé dès qu\'un H1, H2 ou H3 est présent', () => {
    expect(hasDescriptionHeadings('<p>x</p><h3>t</h3>')).toBe(true)
    expect(hasDescriptionHeadings('<h1>t</h1>')).toBe(true)
    expect(hasDescriptionHeadings('<hr><p>x</p><h4>t</h4>')).toBe(false)
    expect(hasDescriptionHeadings(html)).toBe(true)
  })
})

describe('planDescriptionSplit', () => {
  it('sans choix : tout le premier niveau devient sous-éléments, sous-titres embarqués', () => {
    const plan = planDescriptionSplit(html)
    expect(plan.children).toEqual([
      { title: 'Alpha', description: '<p>a</p><h3><strong>Beta</strong></h3><p>b</p><h3>Delta</h3><p>d</p>', path: [0], children: [] },
      { title: 'Gamma', description: null, path: [1], children: [] },
    ])
    expect(plan.parentDescription).toBe('<p>Intro</p><h3>Avant</h3><p>x</p>')
  })

  it('sous-titre choisi : sous-élément de son parent, retiré de sa description ; les autres y restent', () => {
    const plan = planDescriptionSplit(html, { paths: [[0], [1], [0, 1]] })
    expect(plan.children[0]).toEqual({
      title: 'Alpha', description: '<p>a</p><h3><strong>Beta</strong></h3><p>b</p>', path: [0],
      children: [{ title: 'Delta', description: '<p>d</p>', path: [0, 1], children: [] }],
    })
  })

  it('trois niveaux : H1 › H2 › H3 choisis', () => {
    const plan = planDescriptionSplit('<h1>Un</h1><p>u</p><h2>Deux</h2><h3>Trois</h3><p>t</p>', { paths: [[0], [0, 0], [0, 0, 0]] })
    expect(plan.children[0].description).toBe('<p>u</p>')
    expect(plan.children[0].children[0].description).toBeNull()
    expect(plan.children[0].children[0].children[0]).toEqual({ title: 'Trois', description: '<p>t</p>', path: [0, 0, 0], children: [] })
  })

  it('parent non choisi : il reste dans la description, seul son sous-titre choisi en sort (sous-élément de l\'origine)', () => {
    const plan = planDescriptionSplit(html, { paths: [[1], [0, 0]] })
    expect(plan.children.map((c) => [c.title, c.path])).toEqual([['Beta', [0, 0]], ['Gamma', [1]]])
    expect(plan.children[0].description).toBe('<p>b</p>')
    expect(plan.parentDescription).toBe('<p>Intro</p><h3>Avant</h3><p>x</p><h2>Alpha</h2><p>a</p><h3>Delta</h3><p>d</p>')
  })

  it('non-régression cmx87dzvc00gq12q4tdnkcm2c : un seul H1, un H2 choisi → la description d\'origine garde le reste', () => {
    const single = '<h1>Titre</h1><p>t</p><h2>A</h2><p>a</p><h2>B</h2><p>b</p><h3>B1</h3><p>b1</p>'
    const plan = planDescriptionSplit(single, { paths: [[0, 1]] })
    expect(plan.children).toEqual([{ title: 'B', description: '<p>b</p><h3>B1</h3><p>b1</p>', path: [0, 1], children: [] }])
    expect(plan.parentDescription).toBe('<h1>Titre</h1><p>t</p><h2>A</h2><p>a</p>')
    // H3 choisi seul, sous deux parents non choisis
    const deep = planDescriptionSplit(single, { paths: [[0, 1, 0]] })
    expect(deep.children.map((c) => c.title)).toEqual(['B1'])
    expect(deep.parentDescription).toBe('<h1>Titre</h1><p>t</p><h2>A</h2><p>a</p><h2>B</h2><p>b</p>')
  })

  it('tout éclaté sans texte d\'avant : description vidée', () => {
    expect(planDescriptionSplit('<h2>A</h2><p>a</p>').parentDescription).toBeNull()
  })
})
