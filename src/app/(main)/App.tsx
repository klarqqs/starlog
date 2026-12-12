'use client';
import { Text } from '@umami/react-zen';
import Script from 'next/script';
import { useEffect, useState, type ReactNode } from 'react';
import { SideNav } from '@/app/(main)/SideNav';
import { TopNav } from '@/app/(main)/TopNav';
import { PanelLeft } from '@/components/icons';
import {
  useConfig,
  useLoginQuery,
  useNavigation,
  useSubscription,
  useTeamQuery,
  useTwoFactorStatusQuery,
} from '@/components/hooks';
import { PasswordChangeRequiredModal } from '@/components/modals/PasswordChangeRequiredModal';
import { TwoFactorSetupModal } from '@/components/modals/TwoFactorSetupModal';
import { removeClientAuthToken } from '@/lib/client';
import { LAST_TEAM_CONFIG } from '@/lib/constants';
import { removeItem, setItem } from '@/lib/storage';
import { UpdateNotice } from './UpdateNotice';

export function App({ children }) {
  const { user, isLoading, error } = useLoginQuery();
  const config = useConfig();
  const { pathname, router, teamId } = useNavigation();
  const { billingStatus, isOwner, isLoading: isSubscriptionLoading } = useSubscription(teamId);
  const isBillingPastDue = config.cloudMode && billingStatus === 'past_due';
  const isBlockedTeam = !!teamId && isBillingPastDue;
  const { isLoading: isTeamLoading, error: teamError } = useTeamQuery(teamId, {
    enabled: !!teamId && (!config.cloudMode || (!isSubscriptionLoading && !isBlockedTeam)),
  });
  const { data: twoFactorStatus } = useTwoFactorStatusQuery(!!user && !config.cloudMode);
  const needsTwoFactorSetup = !!(twoFactorStatus?.isRequired && !twoFactorStatus?.isEnabled);
  const passwordChangeRequired = !!user?.passwordChangeRequired && !config.cloudMode;
  const accessBlocked = needsTwoFactorSetup || passwordChangeRequired;

  useEffect(() => {
    const move = () => {
      const portal = document.querySelector('nextjs-portal');
      const badge = portal?.shadowRoot?.querySelector('#devtools-indicator') as HTMLElement | null;
      if (!badge) return;
      badge.style.display = 'none';
    };
    move();
    const timer = window.setInterval(move, 400);
    const stop = window.setTimeout(() => window.clearInterval(timer), 5000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
    };
  }, [config.demoMode]);

  useEffect(() => {
    if (teamId) {
      setItem(LAST_TEAM_CONFIG, teamId);
    } else {
      removeItem(LAST_TEAM_CONFIG);
    }
  }, [teamId]);

  useEffect(() => {
    if (teamId && teamError) {
      removeItem(LAST_TEAM_CONFIG);
      router.replace('/');
    }
  }, [teamId, teamError, router]);

  useEffect(() => {
    if (isBillingPastDue && (!teamId || isOwner)) {
      window.location.href = `${process.env.cloudUrl}/settings/billing`;
    }
  }, [isBillingPastDue, isOwner, teamId]);

  if (isLoading || (config.cloudMode && isSubscriptionLoading) || (teamId && isTeamLoading)) {
    return (
      <div className="stellog-app stellog-boot">
        <aside className="stellog-boot-rail" />
        <div className="stellog-boot-main" />
      </div>
    );
  }

  if (error) {
    removeClientAuthToken();
    try {
      localStorage.removeItem('stellog.landing');
    } catch {}
    window.location.href = config.cloudMode
      ? `${process.env.cloudUrl}/login`
      : `${process.env.basePath || ''}/login`;
    return null;
  }

  if (!user) {
    return null;
  }

  if (teamId && teamError) {
    return null;
  }

  if (isBlockedTeam) {
    return (
      <Shell>
        <div className="stellog-blocked">
          <Text size="lg" weight="bold">
            This team is temporarily unavailable.
          </Text>
          <Text color="muted">
            This team&apos;s subscription payment is overdue. Please contact the team owner to
            restore access.
          </Text>
        </div>
      </Shell>
    );
  }

  return (
    <Shell className="stellog-app">
      <div aria-hidden={accessBlocked || undefined} style={accessBlocked ? { pointerEvents: 'none' } : undefined}>
        {children}
      </div>
      {needsTwoFactorSetup && <TwoFactorSetupModal required={true} />}
      {passwordChangeRequired && !needsTwoFactorSetup && <PasswordChangeRequiredModal />}
      <UpdateNotice user={user} config={config} />
      {process.env.NODE_ENV === 'production' && !pathname.includes('/share/') && (
        <Script src={`${process.env.basePath || ''}/telemetry.js`} />
      )}
      {process.env.selfTrack && (
        <Script
          async
          data-website-id={process.env.selfTrack}
          src={`${process.env.basePath || ''}/script.js`}
          data-cache="true"
          data-performance="true"
          data-errors="true"
        />
      )}
      {process.env.selfRecord && (
        <Script
          async
          data-website-id={process.env.selfRecord}
          data-sample-rate="1"
          src={`${process.env.basePath || ''}/recorder.js`}
        />
      )}
    </Shell>
  );
}

function Shell({ children, className }: { children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useNavigation();

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <div className={className ? `stellog-shell ${className}` : 'stellog-shell'}>
      <SideNav drawer={open} onNavigate={() => setOpen(false)} />
      {open && (
        <button type="button" className="stellog-scrim" aria-label="Close menu" onClick={() => setOpen(false)} />
      )}
      <div className="stellog-main">
        <div className="stellog-mobile-bar">
          <button type="button" className="stellog-menu" aria-label="Open menu" onClick={() => setOpen(true)}>
            <PanelLeft size={16} />
          </button>
        </div>
        <TopNav />
        {children}
      </div>
    </div>
  );
}
