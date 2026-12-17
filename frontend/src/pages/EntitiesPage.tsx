import { PagePlaceholder } from '../components/layout/PagePlaceholder';

export function EntitiesPage() {
  return (
    <PagePlaceholder
      title="Entities"
      description="View customers, suppliers, and products referenced in business knowledge and verify pending entities."
      endpoints={[
        'GET /knowledge/entities',
        'PUT /knowledge/entities/{entity_id}/verify',
      ]}
    />
  );
}
