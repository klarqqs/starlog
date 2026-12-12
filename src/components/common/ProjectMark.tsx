'use client';

import { useState } from 'react';
import { Favicon } from '@/components/common/Favicon';

export function ProjectMark({ name, domain }: { name: string; domain: string | null }) {
  const letter = name.trim().charAt(0).toUpperCase() || '?';
  const [failed, setFailed] = useState(false);
  return (
    <span className="stellog-project-mark stellog-project-mark-table" aria-hidden="true">
      {domain && !failed ? (
        <Favicon domain={domain} onError={() => setFailed(true)} />
      ) : (
        <span className="stellog-project-initial">{letter}</span>
      )}
    </span>
  );
}
