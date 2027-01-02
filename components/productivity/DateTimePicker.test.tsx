import { describe, it, expect, vi, afterEach } from 'vitest'
import { fireEvent, render, cleanup, within } from '@testing-library/react'
import { DateTimePicker } from './DateTimePicker'

afterEach(cleanup)

describe('DateTimePicker', () => {
  it('hides time in date-only mode and returns hasTime=false', () => {
    const onSave = vi.fn()
    const { container } = render(
      <DateTimePicker
        initialDate={new Date('2026-06-23T12:00:00Z')}
        mode="date"
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    )
    const view = within(container)
    expect(view.queryByText('Add time')).toBeNull()
    fireEvent.click(view.getByRole('button', { name: /save/i }))
    expect(onSave.mock.calls[0][0]).toBeInstanceOf(Date)
    expect(onSave.mock.calls[0][1]).toBe(false)
  })

  it('shows "Add time" toggle when hasInitialTime=false', () => {
    const onSave = vi.fn()
    const { container } = render(
      <DateTimePicker
        initialDate={new Date('2026-06-23')}
        hasInitialTime={false}
        mode="datetime"
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    )
    const view = within(container)
    expect(view.getByText('Add time')).toBeTruthy()
    fireEvent.click(view.getByRole('button', { name: /save/i }))
    expect(onSave.mock.calls[0][1]).toBe(false)
  })

  it('starts with time open when hasInitialTime=true', () => {
    const onSave = vi.fn()
    const { container } = render(
      <DateTimePicker
        initialDate={new Date('2026-06-23T10:30:00')}
        hasInitialTime={true}
        mode="datetime"
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    )
    const view = within(container)
    expect(view.queryByText('Add time')).toBeNull()
    fireEvent.click(view.getByRole('button', { name: /save/i }))
    expect(onSave.mock.calls[0][1]).toBe(true)
  })

  it('can toggle time off with X and saves hasTime=false', () => {
    const onSave = vi.fn()
    const { container } = render(
      <DateTimePicker
        initialDate={new Date('2026-06-23T09:00:00')}
        hasInitialTime={true}
        mode="datetime"
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    )
    const view = within(container)
    fireEvent.click(view.getByRole('button', { name: /remove time/i }))
    expect(view.getByText('Add time')).toBeTruthy()
    fireEvent.click(view.getByRole('button', { name: /save/i }))
    expect(onSave.mock.calls[0][1]).toBe(false)
  })

  function openAt(iso: string, hasInitialTime = true) {
    const onSave = vi.fn()
    const { container } = render(
      <DateTimePicker
        initialDate={new Date(iso)}
        hasInitialTime={hasInitialTime}
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    )
    const view = within(container)
    const turn = (wheel: string, key: string, times = 1) => {
      for (let i = 0; i < times; i++) fireEvent.keyDown(view.getByRole('listbox', { name: wheel }), { key })
    }
    const savedTime = () => {
      fireEvent.click(view.getByRole('button', { name: /save/i }))
      const date: Date = onSave.mock.calls[0][0]
      return [date.getHours(), date.getMinutes()]
    }
    return { container, view, turn, savedTime }
  }

  it('has nothing to type in: the time is turned on three wheels', () => {
    const { container, view } = openAt('2026-06-23T22:05:00')
    expect(container.querySelector('input')).toBeNull()
    const chosen = view.getAllByRole('option', { selected: true }).map((o) => o.textContent)
    expect(chosen).toEqual(['10', '05', 'PM'])
  })

  it('saves the time the wheels show', () => {
    const { turn, savedTime } = openAt('2026-06-23T10:30:00')
    turn('Hour', 'ArrowDown')
    turn('Minute', 'ArrowUp', 2)
    turn('AM or PM', 'ArrowDown')
    expect(savedTime()).toEqual([23, 28])
  })

  it('goes round past 12 and past 59 without changing AM or PM', () => {
    const { turn, savedTime } = openAt('2026-06-23T11:59:00')
    turn('Hour', 'ArrowDown')
    turn('Minute', 'ArrowDown')
    expect(savedTime()).toEqual([0, 0])
  })

  it('keeps 12 PM at noon and 12 AM at midnight', () => {
    expect(openAt('2026-06-23T12:15:00').savedTime()).toEqual([12, 15])
    cleanup()
    const { turn, savedTime } = openAt('2026-06-23T12:15:00')
    turn('AM or PM', 'ArrowUp')
    expect(savedTime()).toEqual([0, 15])
  })

  it('moves the minute to the next multiple of five with the mouse wheel', () => {
    const { view, savedTime } = openAt('2026-06-23T10:33:00')
    fireEvent.wheel(view.getByRole('listbox', { name: 'Minute' }), { deltaY: 100 })
    expect(savedTime()).toEqual([10, 35])
  })

  it('starts a newly added time on the next full hour', () => {
    const { view, savedTime } = openAt('2026-06-23T12:33:00', false)
    fireEvent.click(view.getByText('Add time'))
    expect(savedTime()).toEqual([13, 0])
  })
})
