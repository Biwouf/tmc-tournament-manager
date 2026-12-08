import { useSearchParams } from 'react-router-dom';
import TeamPosterGenerator from '../components/teamMatches/poster/TeamPosterGenerator';
import MediaTournoiSection from '../components/tournois/MediaTournoiSection';
import PageHeader from '../components/layout/PageHeader';
import { useClubRole } from '../contexts/ClubRoleContext';
import { listTemplates } from '../videoTemplates/registry';

type MediaType = 'tournoi' | 'equipes' | 'resultats' | 'recap';

const MEDIA_TYPES: { key: MediaType; label: string; description: string }[] = [
  { key: 'tournoi', label: 'Tournoi', description: 'Programme à venir ou résultats, depuis la feuille de pointage.' },
  { key: 'equipes', label: 'Matches par équipe', description: 'Affiche des rencontres à venir et sa story vidéo.' },
  { key: 'resultats', label: 'Résultat de rencontre', description: 'Visuel de fin de rencontre : esprit d’équipe ou résultats détaillés.' },
  { key: 'recap', label: 'Récap du week-end', description: 'Scores de toutes les rencontres d’un week-end, en image et en vidéo.' },
];

export default function MediaGeneratorPage() {
  const [params, setParams] = useSearchParams();
  const { isSuperAdmin } = useClubRole();
  // Récap : proposé dès qu'un de ses modèles l'est à ce visiteur (super-admin tant qu'ils sont en aperçu).
  const withRecap = listTemplates('recap', { superAdmin: isSuperAdmin }).length > 0;
  const types = MEDIA_TYPES.filter((t) => t.key !== 'recap' || withRecap);
  const param = params.get('type');
  const type: MediaType = types.find((t) => t.key !== 'tournoi' && t.key === param)?.key ?? 'tournoi';

  return (
    <div className="min-h-screen">
      <PageHeader title="Visuels" />

      <div className="container mx-auto px-4 pt-8">
        <h2 className="mb-3 text-lg leading-7 font-semibold tracking-tight text-foreground">Quel média générer ?</h2>
        <div className={`grid gap-3 ${types.length > 3 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'}`}>
          {types.map(({ key, label, description }) => (
            <button
              key={key}
              type="button"
              aria-pressed={type === key}
              onClick={() => setParams(key === 'tournoi' ? {} : { type: key })}
              className={`rounded-xl border bg-card p-4 text-left transition ${
                type === key ? 'border-primary-ink ring-2 ring-primary-ink' : 'border-border hover:bg-muted'
              }`}
            >
              <span className="block font-semibold">{label}</span>
              <span className="mt-1 block text-sm text-muted-foreground">{description}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Masqué plutôt que démonté : changer de type ne doit pas perdre le PDF importé. */}
      <div hidden={type !== 'tournoi'}>
        <MediaTournoiSection />
      </div>
      {type === 'equipes' && <TeamPosterGenerator mode="affiche" />}
      {type === 'resultats' && <TeamPosterGenerator mode="resultat" />}
      {type === 'recap' && <TeamPosterGenerator mode="recap" />}
    </div>
  );
}
