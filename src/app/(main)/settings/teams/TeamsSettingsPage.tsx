'use client';
import { TeamsAddButton } from '@/app/(main)/teams/TeamsAddButton';
import { TeamsJoinButton } from '@/app/(main)/teams/TeamsJoinButton';
import { TeamsDataTable } from '@/app/(main)/teams/TeamsDataTable';
import { useLoginQuery } from '@/components/hooks';
import { ROLES } from '@/lib/constants';

export function TeamsSettingsPage() {
  const { user } = useLoginQuery();

  return (
    <div className="stellog-settings">
      <header className="stellog-settings-head">
        <h1>Team members</h1>
        <p>People who can open the projects you belong to.</p>
      </header>
      <section className="stellog-card stellog-settings-card">
        <div className="stellog-settings-row">
          <div>
            <h3>Teams</h3>
            <p>Create a project team or join one with an invite.</p>
          </div>
          <div className="stellog-settings-actions">
            <TeamsJoinButton />
            {user?.role !== ROLES.viewOnly && <TeamsAddButton />}
          </div>
        </div>
        <div className="stellog-settings-table">
          <TeamsDataTable />
        </div>
      </section>
    </div>
  );
}
