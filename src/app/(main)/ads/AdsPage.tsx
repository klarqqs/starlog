'use client';

import { useToast } from '@umami/react-zen';
import { PageBody } from '@/components/common/PageBody';
import { ChartLine, GitMerge, Wallet } from '@/components/icons';

const NETWORKS = [
  {
    id: 'google',
    name: 'Google Ads',
    text: 'Search, display, and YouTube campaigns.',
  },
  {
    id: 'meta',
    name: 'Meta Ads',
    text: 'Facebook and Instagram campaigns.',
  },
  {
    id: 'x',
    name: 'X Ads',
    text: 'Promoted posts and follower campaigns.',
  },
  {
    id: 'linkedin',
    name: 'LinkedIn Ads',
    text: 'Sponsored content for B2B reach.',
  },
  {
    id: 'tiktok',
    name: 'TikTok Ads',
    text: 'Short video campaigns.',
  },
  {
    id: 'microsoft',
    name: 'Microsoft Advertising',
    text: 'Bing and partner network search.',
  },
] as const;

const NEXT = [
  {
    title: 'Spend next to visitors',
    text: 'See what each campaign costs per visit.',
    icon: ChartLine,
  },
  {
    title: 'Cost per wallet created',
    text: 'Tie ad spend to on-chain activity.',
    icon: Wallet,
  },
  {
    title: 'Campaign attribution',
    text: 'Match UTM tags to ledger events.',
    icon: GitMerge,
  },
];

function NetworkLogo({ id }: { id: (typeof NETWORKS)[number]['id'] }) {
  return (
    <span className={`stellog-ads-logo stellog-ads-logo-${id}`} aria-hidden="true">
      {id === 'google' && <GoogleAdsLogo />}
      {id === 'meta' && <MetaLogo />}
      {id === 'x' && <XLogo />}
      {id === 'linkedin' && <LinkedInLogo />}
      {id === 'tiktok' && <TikTokLogo />}
      {id === 'microsoft' && <MicrosoftLogo />}
    </span>
  );
}

function GoogleAdsLogo() {
  return (
    <svg viewBox="0 0 24 24">
      <path
        fill="#FBBC04"
        d="M3.9998 22.9291C1.7908 22.9291 0 21.1383 0 18.9293s1.7908-3.9998 3.9998-3.9998 3.9998 1.7908 3.9998 3.9998-1.7908 3.9998-3.9998 3.9998z"
      />
      <path
        fill="#4285F4"
        d="M23.4641 16.9287 15.4632 3.072C14.3586 1.1587 11.9121.5028 9.9988 1.6074S7.4295 5.1585 8.5341 7.0718l8.0009 13.8567c1.1046 1.9133 3.5511 2.5679 5.4644 1.4646 1.9134-1.1046 2.568-3.5511 1.4647-5.4644z"
      />
      <path
        fill="#34A853"
        d="M7.5137 4.8438 1.5645 15.1484A4.5 4.5 0 0 1 4 14.4297c2.5597-.0075 4.6248 2.1585 4.4941 4.7148l3.2168-5.5723-3.6094-6.25c-.4499-.7793-.6322-1.6394-.5878-2.4784z"
      />
    </svg>
  );
}

function MetaLogo() {
  return (
    <svg viewBox="0 0 24 24">
      <path
        fill="#0081FB"
        d="M6.915 4.03c-1.968 0-3.683 1.28-4.871 3.113C.704 9.208 0 11.883 0 14.449c0 .706.07 1.369.21 1.973a6.624 6.624 0 0 0 .265.86 5.297 5.297 0 0 0 .371.761c.696 1.159 1.818 1.927 3.593 1.927 1.497 0 2.633-.671 3.965-2.444.76-1.012 1.144-1.626 2.663-4.32l.756-1.339.186-.325c.061.1.121.196.183.3l2.152 3.595c.724 1.21 1.665 2.556 2.47 3.314 1.046.987 1.992 1.22 3.06 1.22 1.075 0 1.876-.355 2.455-.843a3.743 3.743 0 0 0 .81-.973c.542-.939.861-2.127.861-3.745 0-2.72-.681-5.357-2.084-7.45-1.282-1.912-2.957-2.93-4.716-2.93-1.047 0-2.088.467-3.053 1.308-.652.57-1.257 1.29-1.82 2.05-.69-.875-1.335-1.547-1.958-2.056-1.182-.966-2.315-1.303-3.454-1.303zm10.16 2.053c1.147 0 2.188.758 2.992 1.999 1.132 1.748 1.647 4.195 1.647 6.4 0 1.548-.368 2.9-1.839 2.9-.58 0-1.027-.23-1.664-1.004-.496-.601-1.343-1.878-2.832-4.358l-.617-1.028a44.908 44.908 0 0 0-1.255-1.98c.07-.109.141-.224.211-.327 1.12-1.667 2.118-2.602 3.358-2.602zm-10.201.553c1.265 0 2.058.791 2.675 1.446.307.327.737.871 1.234 1.579l-1.02 1.566c-.757 1.163-1.882 3.017-2.837 4.338-1.191 1.649-1.81 1.817-2.486 1.817-.524 0-1.038-.237-1.383-.794-.263-.426-.464-1.13-.464-2.046 0-2.221.63-4.535 1.66-6.088.454-.687.964-1.226 1.533-1.533a2.264 2.264 0 0 1 1.088-.285z"
      />
    </svg>
  );
}

function XLogo() {
  return (
    <svg viewBox="0 0 24 24">
      <path
        fill="currentColor"
        d="M14.234 10.162 22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299-.929-1.329L3.076 1.56h3.182l5.965 8.532.929 1.329 7.754 11.09h-3.182z"
      />
    </svg>
  );
}

function LinkedInLogo() {
  return (
    <svg viewBox="0 0 24 24">
      <path
        fill="#0A66C2"
        d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"
      />
    </svg>
  );
}

const TIKTOK =
  'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z';

function TikTokLogo() {
  return (
    <svg viewBox="-1 -1 26 26">
      <g transform="translate(-0.7 0.55)">
        <path fill="#25F4EE" d={TIKTOK} />
      </g>
      <g transform="translate(0.7 -0.45)">
        <path fill="#FE2C55" d={TIKTOK} />
      </g>
      <path fill="currentColor" d={TIKTOK} />
    </svg>
  );
}

function MicrosoftLogo() {
  return (
    <svg viewBox="0 0 24 24">
      <path fill="#F25022" d="M0 0v11.408h11.408V0z" />
      <path fill="#7FBA00" d="M12.594 0v11.408H24V0z" />
      <path fill="#00A4EF" d="M0 12.594V24h11.408V12.594z" />
      <path fill="#FFB900" d="M12.594 12.594V24H24V12.594z" />
    </svg>
  );
}

export function AdsPage() {
  const { toast } = useToast();
  const unavailable = (name: string) => {
    toast(`${name} is currently not available.`);
  };

  return (
    <PageBody>
      <div className="stellog-ads">
        <header className="stellog-settings-head">
          <h1>Ads</h1>
          <p>Connect your ad accounts to see spend and conversions next to your analytics.</p>
        </header>
        <div className="stellog-ads-grid">
          {NETWORKS.map(network => (
            <article key={network.id} className="stellog-card stellog-ads-card">
              <NetworkLogo id={network.id} />
              <span className="stellog-ads-copy">
                <h2>{network.name}</h2>
                <p>{network.text}</p>
              </span>
              <button type="button" className="stellog-pill" onClick={() => unavailable(network.name)}>
                Connect
              </button>
            </article>
          ))}
        </div>
        <section className="stellog-card stellog-settings-card">
          {NEXT.map(item => {
            const Icon = item.icon;
            return (
              <button key={item.title} type="button" className="stellog-settings-row stellog-ads-next" onClick={() => unavailable(item.title)}>
                <span className="stellog-ads-mark" aria-hidden="true">
                  <Icon size={16} />
                </span>
                <span>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                </span>
              </button>
            );
          })}
        </section>
      </div>
    </PageBody>
  );
}
