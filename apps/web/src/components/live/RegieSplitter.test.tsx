/* Tests de RegieSplitter : bornes, clavier, double-clic, largeur mémorisée. */
import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { RegieSplitter, SIDE_DEFAULT, clampSide, useSideWidth } from './RegieSplitter';

function Harness() {
  const [width, setWidth] = useSideWidth();
  return <RegieSplitter width={width} onChange={setWidth} />;
}
const now = () => Number(screen.getByRole('separator').getAttribute('aria-valuenow'));

describe('RegieSplitter', () => {
  beforeEach(() => { localStorage.clear(); window.innerWidth = 1400; });

  it('garde de la place des deux côtés', () => {
    expect(clampSide(50, 1400)).toBe(280);
    expect(clampSide(5000, 1400)).toBe(1080);
    expect(clampSide(5000, 400)).toBe(280);
  });

  it('flèches : élargit et rétrécit, retrouvé à la prochaine ouverture ; double-clic : largeur d\'origine', () => {
    const { unmount } = render(<Harness />);
    expect(now()).toBe(SIDE_DEFAULT);
    fireEvent.keyDown(screen.getByRole('separator'), { key: 'ArrowLeft' });
    expect(now()).toBe(SIDE_DEFAULT + 32);
    unmount();
    render(<Harness />);
    expect(now()).toBe(SIDE_DEFAULT + 32);
    fireEvent.doubleClick(screen.getByRole('separator'));
    expect(now()).toBe(SIDE_DEFAULT);
  });
});
