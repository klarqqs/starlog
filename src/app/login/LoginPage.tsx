'use client';
import { Column } from '@umami/react-zen';
import { useEffect } from 'react';
import { useLoginQuery } from '@/components/hooks';
import { LoginForm } from './LoginForm';
import { PropsWithChildren } from 'react';

function homeFor(user: { role?: string; isAdmin?: boolean; isOperator?: boolean }) {
  if (user.isAdmin || user.isOperator || user.role === 'admin' || user.role === 'operator') {
    return '/admin/overview';
  }
  return '/overview';
}

export function LoginPageWrapper({ children }: PropsWithChildren) {
  const { user, isLoading } = useLoginQuery();

  useEffect(() => {
    if (user) {
      window.location.replace(homeFor(user));
    }
  }, [user]);

  if (isLoading || user) {
    return <Column className="stellog-auth" height="100vh" />;
  }

  return (
    <Column
      className="stellog-auth"
      alignItems="center"
      justifyContent="flex-start"
      height="100vh"
      backgroundColor="surface-raised"
      style={{ paddingTop: '15vh' }}
    >
      {children}
    </Column>
  );
}

export function LoginPage() {
  return (
    <LoginPageWrapper>
      <LoginForm />
    </LoginPageWrapper>
  );
}
