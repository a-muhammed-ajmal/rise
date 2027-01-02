import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DurationPicker } from './DurationPicker'

afterEach(cleanup)

function open(value: number) {
  const onChange = vi.fn()
  render(<DurationPicker value={value} onChange={onChange} onClose={vi.fn()} />)
  const turn = (wheel: string, key: string) =>
    fireEvent.keyDown(screen.getByRole('listbox', { name: wheel }), { key })
  const save = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    return onChange.mock.calls[0][0]
  }
  return { turn, save }
}

describe('DurationPicker', () => {
  it('sets hours and five-minute steps on the wheels', () => {
    const { turn, save } = open(0)
    turn('Hours', 'ArrowDown')
    turn('Minutes', 'ArrowDown')
    turn('Minutes', 'ArrowDown')
    expect(screen.getByText('1h 10m')).toBeDefined()
    expect(save()).toBe(70)
  })

  it.each([33, 58, 1830])('saves an unusual length of %i minutes unchanged', (minutes) => {
    expect(open(minutes).save()).toBe(minutes)
  })
})
