import { expect, test, vi } from 'vitest';
import { render, screen } from '@/test/render';
import { ProfileSettings } from './ProfileSettings';

const mockUseLoginQuery = vi.fn();

vi.mock('@/components/hooks', async () => {
  const actual = await vi.importActual<typeof import('@/components/hooks')>('@/components/hooks');

  return {
    ...actual,
    useLoginQuery: () => mockUseLoginQuery(),
    useMessages: () => ({
      t: (value: string) => value,
      labels: {
        username: 'Username',
        role: 'Role',
        admin: 'Administrator',
        user: 'User',
      },
    }),
  };
});

test('renders user profile details without password field', () => {
  mockUseLoginQuery.mockReturnValue({
    user: {
      username: 'admin',
      role: 'admin',
    },
  });

  render(<ProfileSettings />);

  expect(screen.getByText('Username')).toBeInTheDocument();
  expect(screen.getByLabelText('Username')).toHaveValue('admin');
  expect(screen.getByText('Role')).toBeInTheDocument();
  expect(screen.getByText('Administrator')).toBeInTheDocument();
  expect(screen.getByText('Set by your organization')).toBeInTheDocument();
  expect(screen.queryByText('Password')).not.toBeInTheDocument();
});

test('shows Operator for the read-only operator role', () => {
  mockUseLoginQuery.mockReturnValue({
    user: {
      username: 'demo-operator',
      role: 'operator',
    },
  });

  render(<ProfileSettings />);

  expect(screen.getByText('Operator')).toBeInTheDocument();
});
