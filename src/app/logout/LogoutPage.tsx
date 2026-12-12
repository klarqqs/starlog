'use client';
import { useEffect } from 'react';
import { signOut } from '@/lib/sign-out';

export function LogoutPage() {
  useEffect(() => {
    signOut();
  }, []);

  return null;
}
