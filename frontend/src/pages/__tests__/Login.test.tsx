import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import * as authApi from '../../api/auth'
import Login from '../Login'

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/dashboard" element={<div>Dashboard Page</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('Login page', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('shows validation error when fields are empty', async () => {
    const user = userEvent.setup()
    renderLogin()

    await user.click(screen.getByRole('button', { name: /^sign in$/i }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Please fill in both fields',
    )
  })

  it('stores tokens and navigates to dashboard on successful login', async () => {
    const user = userEvent.setup()
    const loginSpy = vi.spyOn(authApi, 'login').mockResolvedValue({
      access_token: 'access-123',
      refresh_token: 'refresh-456',
      token_type: 'bearer',
    })

    renderLogin()

    await user.type(screen.getByLabelText(/^username$/i), 'demo')
    await user.type(screen.getByLabelText(/^password$/i), 'demo1234')
    await user.click(screen.getByRole('button', { name: /^sign in$/i }))

    await waitFor(() => {
      expect(screen.getByText('Dashboard Page')).toBeInTheDocument()
    })

    expect(loginSpy).toHaveBeenCalledWith({
      username: 'demo',
      password: 'demo1234',
    })
    expect(localStorage.getItem('token')).toBe('access-123')
    expect(localStorage.getItem('refresh_token')).toBe('refresh-456')
  })

  it('supports Try the demo quick sign-in', async () => {
    const user = userEvent.setup()
    const demoSpy = vi.spyOn(authApi, 'loginDemo').mockResolvedValue({
      access_token: 'demo-access',
      refresh_token: 'demo-refresh',
      token_type: 'bearer',
    })

    renderLogin()
    await user.click(screen.getByRole('button', { name: /try the demo/i }))

    await waitFor(() => {
      expect(screen.getByText('Dashboard Page')).toBeInTheDocument()
    })
    expect(demoSpy).toHaveBeenCalled()
    expect(localStorage.getItem('token')).toBe('demo-access')
  })

  it('shows error alert when credentials fail', async () => {
    const user = userEvent.setup()
    vi.spyOn(authApi, 'login').mockRejectedValue(new Error('401'))

    renderLogin()

    await user.type(screen.getByLabelText(/^username$/i), 'demo')
    await user.type(screen.getByLabelText(/^password$/i), 'wrong')
    await user.click(screen.getByRole('button', { name: /^sign in$/i }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Invalid username or password',
      )
    })
  })
})
