import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';
import { AuthContext, AuthProvider, type AuthContextType } from '../../contexts/AuthContext';
import { ThemeProvider } from '../../contexts/ThemeContext';
import AppRoutes from '../../routes/router';
import ForcePasswordChange from './ForcePasswordChange';
import { authService } from '../../services/auth.service';

vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const makeAuth = (overrides: Partial<AuthContextType> = {}): AuthContextType => ({
  user: { id: '1', name: 'Asha', username: '101.1@hostel', role: 'STUDENT', mustChangePassword: true },
  isLoading: false,
  error: null,
  login: vi.fn(),
  logout: vi.fn().mockResolvedValue(undefined),
  setSession: vi.fn(),
  updateUser: vi.fn(),
  isAuthenticated: true,
  ...overrides,
});

const renderWith = (auth: AuthContextType, ui: React.ReactNode, path = '/student/dashboard') =>
  render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
    </AuthContext.Provider>
  );

const fill = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('First-login password change', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('replaces protected pages while a change is pending', async () => {
    renderWith(makeAuth(), <AppRoutes />);
    expect(await screen.findByText('Set your own password')).toBeInTheDocument();
    // No navigation or close control: only the form and Log out.
    expect(screen.queryByText('Menu Voting')).not.toBeInTheDocument();
  });

  it('applies to admins too', async () => {
    const auth = makeAuth({ user: { id: '2', name: 'A', username: 'secadmin2@hostel', role: 'ADMIN', mustChangePassword: true } });
    renderWith(auth, <AppRoutes />, '/admin/users');
    expect(await screen.findByText('Set your own password')).toBeInTheDocument();
  });

  it('does not ask again for the password just used to sign in', async () => {
    const spy = vi.spyOn(authService, 'changePassword').mockRejectedValue(new Error('Current password is incorrect'));
    renderWith(makeAuth({ issuedPassword: 'abcdefgh' }), <ForcePasswordChange />);
    expect(screen.queryByLabelText(/^current password/i)).not.toBeInTheDocument();

    fill(/^new password/i, 'my-new-secret');
    fill(/confirm new password/i, 'my-new-secret');
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));

    await waitFor(() => expect(spy).toHaveBeenCalledWith('abcdefgh', 'my-new-secret'));
    // The server refused the remembered password, so the user can type it.
    expect(await screen.findByLabelText(/^current password/i)).toBeInTheDocument();
  });

  it('keeps the login form filled in after a wrong password', async () => {
    localStorage.clear();
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false, status: 401, json: async () => ({ message: 'Invalid username or password' }),
    }) as any;
    render(<ThemeProvider><AuthProvider><MemoryRouter initialEntries={['/login']}><AppRoutes /></MemoryRouter></AuthProvider></ThemeProvider>);

    fireEvent.change(await screen.findByLabelText(/username/i), { target: { value: '101.1@hostel' } });
    fireEvent.change(screen.getByLabelText(/^password/i), { target: { value: 'wrong-one' } });
    fireEvent.click(screen.getByRole('button', { name: /log in|sign in/i }));

    expect(await screen.findByText('Login failed')).toBeInTheDocument();
    expect(screen.getByLabelText(/username/i)).toHaveValue('101.1@hostel');
    expect(screen.getByLabelText(/^password/i)).toHaveValue('wrong-one');
  });

  it('blocks mismatched confirmation without calling the server', async () => {
    const spy = vi.spyOn(authService, 'changePassword');
    renderWith(makeAuth(), <ForcePasswordChange />);

    fill(/^current password/i, 'abcdefgh');
    fill(/^new password/i, 'my-new-secret');
    fill(/confirm new password/i, 'something-else');
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('do not match');
    expect(spy).not.toHaveBeenCalled();
  });

  it('shows the server error, e.g. reusing the default', async () => {
    vi.spyOn(authService, 'changePassword').mockRejectedValue(new Error('New password cannot be the default password.'));
    renderWith(makeAuth(), <ForcePasswordChange />);

    fill(/^current password/i, 'abcdefgh');
    fill(/^new password/i, 'welcome123');
    fill(/confirm new password/i, 'welcome123');
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('cannot be the default');
  });

  it('releases the user after a successful change', async () => {
    const auth = makeAuth();
    vi.spyOn(authService, 'changePassword').mockResolvedValue({
      id: '1', name: 'Asha', username: '101.1@hostel', role: 'STUDENT', mustChangePassword: false
    });
    renderWith(auth, <ForcePasswordChange />);

    fill(/^current password/i, 'abcdefgh');
    fill(/^new password/i, 'my-new-secret');
    fill(/confirm new password/i, 'my-new-secret');
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));

    await waitFor(() => {
      expect(authService.changePassword).toHaveBeenCalledWith('abcdefgh', 'my-new-secret');
      expect(auth.setSession).toHaveBeenCalledWith(expect.objectContaining({ mustChangePassword: false }));
    });
  });
});
