/* Tests de AddItemsDialog (modale commune d'ajout : séance, Process, Article) : parcours de l'espace de départ,
 * rien coché par défaut (Process / Article) ou tout coché sauf le déjà-présent (séance), éléments déjà présents
 * bloqués avec alreadyDisabled (cocher le parent ne les coche pas), filtre (articles exclus), envoi des cochés dans
 * l'ordre de l'arbre avec l'espace parcouru. */
import { describe, it, expect, vi } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ComponentProps } from 'react'

const items = vi.hoisted(() => ({
  list: vi.fn(async () => ({ data: [
    { id: 'a', title: 'Accueil', parentId: null, position: 1, type: 'TASK' },
    { id: 'a1', title: 'Accueil 1', parentId: 'a', position: 1, type: 'TASK' },
    { id: 'a2', title: 'Accueil 2', parentId: 'a', position: 2, type: 'TASK' },
    { id: 'b', title: 'Bilan', parentId: null, position: 2, type: 'TASK' },
    { id: 'art', title: 'Un article', parentId: null, position: 3, type: 'ARTICLE' },
  ] })),
}))
const spaces = vi.hoisted(() => ({
  list: vi.fn(async () => [{ id: 'home', name: 'Maison', parentId: null, communityId: 'c1', community: { id: 'c1', name: 'Comm' } }]),
  get: vi.fn(async () => ({ id: 'home', communityId: 'c1' })),
}))
vi.mock('../lib/api', () => ({ itemsApi: items, spacesApi: spaces, searchApi: { advanced: vi.fn() } }))

import { AddItemsDialog } from './AddItemsDialog'

type Browse = NonNullable<ComponentProps<typeof AddItemsDialog>['browse']>
const renderDialog = (browse: Partial<Browse> = {}) => {
  const onAdd = vi.fn()
  const utils = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AddItemsDialog isOpen onClose={() => {}} title="Ajouter" devName="test" spaceId="home"
        search={{ actionLabel: 'Poser', onPick: vi.fn() }}
        browse={{ onAdd, ...browse }} />
    </QueryClientProvider>,
  )
  return { onAdd, ...utils }
}
const box = (getByText: (t: string) => HTMLElement, t: string) => getByText(t).previousElementSibling as HTMLInputElement

describe('AddItemsDialog', () => {
  it('rien coché par défaut ; cocher un parent coche sa descendance ; envoi dans l\'ordre de l\'arbre', async () => {
    const { findByText, getByText, onAdd } = renderDialog()
    await findByText('Accueil')
    getByText('Ajouter les cochés (0)')
    fireEvent.click(box(getByText, 'Bilan'))
    fireEvent.click(box(getByText, 'Accueil'))
    fireEvent.click(getByText('Ajouter les cochés (4)'))
    expect(onAdd).toHaveBeenCalledWith(['a', 'a1', 'a2', 'b'], 'home')
  })

  it('alreadyDisabled : le déjà-présent reste décoché et bloqué ; filter écarte les articles', async () => {
    const { findByText, getByText, getByLabelText, queryByText, onAdd } = renderDialog({
      alreadyIds: new Set(['a1']), alreadyLabel: 'déjà posé', alreadyDisabled: true, filter: (i) => i.type !== 'ARTICLE',
    })
    await findByText('Accueil')
    expect(queryByText('Un article')).toBeNull()
    fireEvent.click(getByLabelText('Déplier'))
    expect(box(getByText, 'Accueil 1').disabled).toBe(true)
    getByText('· déjà posé')
    fireEvent.click(box(getByText, 'Accueil'))
    fireEvent.click(getByText('Ajouter les cochés (2)'))
    expect(onAdd).toHaveBeenCalledWith(['a', 'a2'], 'home')
  })

  it('defaultChecked (séance) : tout coché sauf le déjà-présent', async () => {
    const { findByText, getByText, onAdd } = renderDialog({ alreadyIds: new Set(['b']), defaultChecked: true })
    await findByText('Accueil')
    fireEvent.click(getByText('Ajouter les cochés (4)'))
    expect(onAdd).toHaveBeenCalledWith(['a', 'a1', 'a2', 'art'], 'home')
  })
})
