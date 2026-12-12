import type { Metadata } from 'next';
import { AdsPage } from './AdsPage';

export default function AdsRoute() {
  return <AdsPage />;
}

export const metadata: Metadata = {
  title: 'Ads',
};
