/* Tests de la zone Contenus de la fiche (ItemContentsSection, contenus multiples lot 2) : regroupement dans l'ordre fixe
 * Images, Fichiers, Liens, Schémas ; menu « + Ajouter » ; ajout d'un lien ; retrait confirmé ; ordre dans une sorte ;
 * affichage seul sans droit ; élément non enregistré ; vignettes (aperçu de fichier, extension, site) dans les deux
 * modes (mise en forme en vignettes, 2026-11-11). API simulée (lib/api). */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, fireEvent, waitFor, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ItemContent } from '@spok/shared'

const api = vi.hoisted(() => ({
  add: vi.fn(),
  upload: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  reorder: vi.fn(),
}))
const items = vi.hoisted(() => ({ create: vi.fn(), delete: vi.fn() }))
vi.mock('../../lib/api', () => ({ itemContentsApi: api, itemsApi: items, itemSecretsApi: { list: vi.fn().mockResolvedValue([]) } }))

import { ItemContentsSection, ItemContentsRead, groupContents, formatSize } from './ItemContentsSection'

const at = '2026-11-08T00:00:00Z'
const c = (id: string, kind: ItemContent['kind'], position: number, extra: Partial<ItemContent> = {}): ItemContent =>
  ({ id, itemId: 'i1', kind, position, url: `https://x/${id}`, name: id, createdAt: at, updatedAt: at, ...extra })

const renderZone = (props: Partial<React.ComponentProps<typeof ItemContentsSection>> = {}) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ItemContentsSection spaceId="s1" itemId="i1" canEdit contents={[]} {...props} />
  </QueryClientProvider>,
)

describe('groupContents / formatSize', () => {
  it('ordre fixe des sortes puis position, sortes vides retirées', () => {
    const groups = groupContents([c('l1', 'LINK', 0), c('f2', 'FILE', 1), c('f1', 'FILE', 0), c('d1', 'DIAGRAM', 0)])
    expect(groups.map(([k, list]) => [k, list.map((x) => x.id)])).toEqual([
      ['FILE', ['f1', 'f2']], ['LINK', ['l1']], ['DIAGRAM', ['d1']],
    ])
  })
  it('taille lisible', () => {
    expect(formatSize(2048)).toBe('2 Ko')
    expect(formatSize(3 * 1024 * 1024)).toBe('3,0 Mo')
    expect(formatSize(null)).toBeNull()
  })
})

describe('ItemContentsSection', () => {
  beforeEach(() => { Object.values(api).forEach((f) => f.mockReset()) })

  it('titres de sortes dans l\'ordre Images, Fichiers, Liens', () => {
    renderZone({ contents: [c('l1', 'LINK', 0), c('f1', 'FILE', 0), c('m1', 'IMAGE', 0)] })
    const titles = screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)
    expect(titles).toEqual(['Images', 'Fichiers', 'Liens'])
  })

  it('menu « + Ajouter » : Images et fichiers, Lien, Schéma… ; un lien s\'ajoute', async () => {
    api.add.mockResolvedValue(c('l9', 'LINK', 0))
    const onTitleHint = vi.fn()
    renderZone({ onTitleHint })
    fireEvent.click(screen.getByRole('button', { name: /Ajouter/ }))
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent?.trim())).toEqual(['Images et fichiers', 'Lien', 'Téléphone', 'E-mail', 'Adresse', 'Schéma', 'Donnée sécurisée'])
    fireEvent.click(screen.getByRole('menuitem', { name: /Lien/ }))
    fireEvent.change(screen.getByLabelText('Adresse du lien'), { target: { value: 'https://exemple.fr/page' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter le lien' }))
    await waitFor(() => expect(api.add).toHaveBeenCalledWith('s1', 'i1', { kind: 'LINK', url: 'https://exemple.fr/page', name: null }))
    expect(onTitleHint).toHaveBeenCalled()
  })

  it('images et fichiers : plusieurs à la fois dans le même élément, images reconnues, zone refermée', async () => {
    api.upload.mockResolvedValue({ id: 'n' })
    renderZone()
    fireEvent.click(screen.getByRole('button', { name: /Ajouter/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Images et fichiers' }))
    const photo = new File(['x'], 'photo.png', { type: 'image/png' })
    const pdf = new File(['x'], 'devis.pdf', { type: 'application/pdf' })
    fireEvent.change(screen.getByLabelText('Images et fichiers à joindre'), { target: { files: [photo, pdf] } })
    await waitFor(() => expect(screen.queryByLabelText('Images et fichiers à joindre')).toBeNull())
    expect(api.upload.mock.calls.map((a) => [a[1], a[2], (a[3] as File).name])).toEqual([['i1', 'image', 'photo.png'], ['i1', 'file', 'devis.pdf']])
  })

  it('un envoi en échec : raison affichée, zone gardée, élément jamais supprimé', async () => {
    api.upload.mockRejectedValue(new Error('Un élément porte au plus 30 contenus'))
    renderZone()
    fireEvent.click(screen.getByRole('button', { name: /Ajouter/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Images et fichiers' }))
    fireEvent.change(screen.getByLabelText('Images et fichiers à joindre'), { target: { files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] } })
    expect(await screen.findByText(/au plus 30 contenus/)).toBeTruthy()
    expect(screen.getByLabelText('Images et fichiers à joindre')).toBeTruthy()
    expect(items.create).not.toHaveBeenCalled()
    expect(items.delete).not.toHaveBeenCalled()
  })

  it('Schéma : créé vide tout de suite', async () => {
    api.add.mockResolvedValue(c('d1', 'DIAGRAM', 0))
    renderZone()
    fireEvent.click(screen.getByRole('button', { name: /Ajouter/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Schéma/ }))
    await waitFor(() => expect(api.add).toHaveBeenCalledWith('s1', 'i1', { kind: 'DIAGRAM', xml: '' }))
  })

  it('retrait après confirmation ; placer après dans la sorte', async () => {
    api.remove.mockResolvedValue(undefined)
    api.reorder.mockResolvedValue([])
    renderZone({ contents: [c('f1', 'FILE', 0), c('f2', 'FILE', 1)] })
    fireEvent.click(screen.getAllByLabelText('Placer après')[0])
    await waitFor(() => expect(api.reorder).toHaveBeenCalledWith('s1', 'i1', ['f2', 'f1']))
    fireEvent.click(screen.getAllByLabelText('Retirer')[1])
    expect(api.remove).not.toHaveBeenCalled()
    const buttons = screen.getAllByRole('button', { name: 'Retirer' })
    fireEvent.click(buttons[buttons.length - 1])
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('s1', 'i1', 'f2'))
  })

  it('sans droit : affichage seul, rien si aucun contenu', () => {
    const { container, rerender } = renderZone({ canEdit: false, contents: [c('f1', 'FILE', 0)] })
    expect(screen.queryByRole('button', { name: /Ajouter/ })).toBeNull()
    expect(screen.queryByLabelText('Retirer')).toBeNull()
    expect(screen.getByText('f1').closest('a')?.getAttribute('href')).toBe('https://x/f1')
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <ItemContentsSection spaceId="s1" itemId="i1" canEdit={false} contents={[]} />
      </QueryClientProvider>,
    )
    expect(container.textContent).toBe('')
  })

  it('vignettes : fichier avec aperçu (1re page, clic = ouvrir), sans aperçu (extension), lien (site)', () => {
    renderZone({ contents: [
      c('f1', 'FILE', 0, { name: 'Rapport.pdf', previewUrl: 'https://x/p1.webp', size: 2048 }),
      c('f2', 'FILE', 1, { name: 'Archive.zip' }),
      c('l1', 'LINK', 0, { url: 'https://www.exemple.fr/page', name: 'Exemple' }),
    ] })
    const page = screen.getByLabelText('Rapport.pdf — Ouvrir')
    expect(page.getAttribute('href')).toBe('https://x/f1')
    expect(page.querySelector('img')?.getAttribute('src')).toBe('https://x/p1.webp')
    expect(screen.getByText('2 Ko')).toBeTruthy()
    expect(screen.getByLabelText('Archive.zip — Ouvrir').textContent).toContain('ZIP')
    expect(screen.getByText('exemple.fr')).toBeTruthy()
  })

  it('mode Afficher : mêmes vignettes, sans action', () => {
    render(<ItemContentsRead contents={[c('f1', 'FILE', 0, { name: 'CV.docx', excerpt: 'Début du texte' }), c('m1', 'IMAGE', 0)]} />)
    // Sans image de page : icône de l'application (Word) et extension, plus le début du texte (2026-11-25)
    const tile = screen.getByLabelText('CV.docx — Ouvrir')
    expect(tile.querySelector('rect[fill="#185ABD"]')).toBeTruthy()
    expect(tile.textContent).toContain('DOCX')
    expect(screen.queryByText('Début du texte')).toBeNull()
    expect(screen.getByAltText('m1')).toBeTruthy()
    expect(screen.queryByLabelText('Retirer')).toBeNull()
  })

  it('élément pas encore enregistré : pas d\'ajout, phrase d\'explication', () => {
    renderZone({ itemId: undefined })
    expect(screen.queryByRole('button', { name: /Ajouter/ })).toBeNull()
    expect(screen.getByText(/Enregistrez d'abord l'élément/)).toBeTruthy()
  })
})

describe('coordonnées (2026-11-25)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lecture : lignes cliquables tel:, mailto:, carte', () => {
    const { container } = render(<ItemContentsRead contents={[
      c('p1', 'PHONE', 0, { url: null, name: 'Standard', value: '+33 1 23 45' }),
      c('e1', 'EMAIL', 0, { url: null, name: null, value: 'a@b.test' }),
      c('a1', 'ADDRESS', 0, { url: null, name: null, value: '1 rue X\n75000 Paris' }),
    ]} />)
    const hrefs = [...container.querySelectorAll('a')].map((a) => a.getAttribute('href'))
    expect(hrefs).toEqual(['tel:+33123' + '45', 'mailto:a@b.test', 'https://www.google.com/maps/search/?api=1&query=1%20rue%20X%2C%2075000%20Paris'])
    expect(screen.getByText('Standard :')).toBeTruthy()
  })

  it('ajout d\'un e-mail : bouton actif seulement si la forme est valide, envoi kind EMAIL + value', async () => {
    api.add.mockResolvedValue({ id: 'n' })
    renderZone()
    fireEvent.click(screen.getByText('Ajouter'))
    fireEvent.click(screen.getByText('E-mail'))
    const input = screen.getByLabelText('E-mail')
    fireEvent.change(input, { target: { value: 'pas-un-mail' } })
    const btn = screen.getAllByText('Ajouter').at(-1)!.closest('button')!
    expect(btn.disabled).toBe(true)
    fireEvent.change(input, { target: { value: 'a@b.test' } })
    fireEvent.click(btn)
    await waitFor(() => expect(api.add).toHaveBeenCalledWith('s1', 'i1', { kind: 'EMAIL', value: 'a@b.test', name: null }))
  })

  it('modification d\'une adresse (2026-12-02) : formulaire prérempli, envoi value + name', async () => {
    api.update.mockResolvedValue({ id: 'a1' })
    renderZone({ contents: [c('a1', 'ADDRESS', 0, { url: null, name: 'Siège', value: '1 rue X\n75000 Paris' })] })
    fireEvent.click(screen.getByLabelText('Modifier'))
    const input = screen.getByLabelText('Adresse') as HTMLTextAreaElement
    expect(input.value).toBe('1 rue X\n75000 Paris')
    expect((screen.getByLabelText('Libellé') as HTMLInputElement).value).toBe('Siège')
    fireEvent.change(input, { target: { value: '2 rue Y\n69000 Lyon' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(api.update).toHaveBeenCalledWith('s1', 'i1', 'a1', { value: '2 rue Y\n69000 Lyon', name: 'Siège' }))
  })
})

describe('aperçu des liens (2026-11-25)', () => {
  it('lien avec image rangée : image affichée ; sans : icône ; adresse non sûre ignorée', () => {
    const { container } = render(<ItemContentsRead contents={[
      c('l1', 'LINK', 0, { url: 'https://a.test', previewUrl: 'https://r2.test/items/i1/p.webp' }),
      c('l2', 'LINK', 1, { url: 'https://b.test', previewUrl: 'javascript:alert(1)' }),
    ]} />)
    const imgs = [...container.querySelectorAll('img')].map((i) => i.getAttribute('src'))
    expect(imgs).toEqual(['https://r2.test/items/i1/p.webp'])
  })

  it('bouton « Actualiser l\'aperçu » sur un lien en mode Modifier', async () => {
    ;(api as any).refreshPreview = vi.fn().mockResolvedValue({ id: 'l1', previewFound: false })
    renderZone({ contents: [c('l1', 'LINK', 0, { url: 'https://a.test' })] })
    fireEvent.click(screen.getByLabelText("Actualiser l'aperçu"))
    await waitFor(() => expect((api as any).refreshPreview).toHaveBeenCalledWith('s1', 'i1', 'l1'))
  })
})
